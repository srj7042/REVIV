import { randomUUID } from 'node:crypto';
import { CheckpointEngine } from '../domain/checkpoint.js';
import { FailureClassifier } from '../domain/classifier.js';
import { CompensationManager } from '../domain/compensation.js';
import { IdempotencyManager } from '../domain/idempotency.js';
import { PolicyEngine } from '../domain/policies.js';
import { RecoveryPlanner } from '../domain/recovery-planner.js';
import { ExecutionStateMachine } from '../domain/state-machine.js';
import {
  ApprovalRequest,
  CompensationHandler,
  ExecutionCheckpoint,
  ExecutionEvent,
  ExecutionRecord,
  ExecutionStep,
  FailureClassification,
  RecoveryMetrics,
  RecoveryPlan,
  SideEffectType,
} from '../types/index.js';
import {
  CreateExecutionInput,
  IRevivRepository,
  RecordStepInput,
  RecordStepResultInput,
} from '../types/repository.js';

export class RevivExecutionCoordinator {
  constructor(private readonly repo: IRevivRepository) {}

  // 1. create_execution
  async createExecution(input: CreateExecutionInput): Promise<ExecutionRecord> {
    return this.repo.createExecution(input);
  }

  // 2. start_execution
  async startExecution(tenantId: string, executionId: string): Promise<ExecutionRecord> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    if (exec.state === 'CREATED') {
      await this.repo.updateExecutionState(tenantId, executionId, 'READY', exec.stateVersion);
      const readyExec = await this.repo.getExecution(tenantId, executionId);
      return this.repo.updateExecutionState(tenantId, executionId, 'RUNNING', readyExec!.stateVersion);
    } else if (exec.state === 'READY') {
      return this.repo.updateExecutionState(tenantId, executionId, 'RUNNING', exec.stateVersion);
    } else {
      throw new Error(`Execution ${executionId} cannot be started from state [${exec.state}]`);
    }
  }

  // 3. record_step
  async recordStep(
    tenantId: string,
    params: {
      executionId: string;
      stepNumber: number;
      stepName: string;
      toolName?: string;
      sideEffectType?: SideEffectType;
      idempotencyKey?: string;
      inputPayload: Record<string, unknown>;
    }
  ): Promise<{ step: ExecutionStep; cachedResponse?: Record<string, unknown>; requiresReconciliation?: boolean }> {
    const exec = await this.repo.getExecution(tenantId, params.executionId);
    if (!exec) throw new Error(`Execution ${params.executionId} not found`);

    if (exec.state !== 'RUNNING') {
      throw new Error(`Cannot record step for execution in state [${exec.state}]. Must be RUNNING.`);
    }

    const sideEffect = params.sideEffectType || 'READ_ONLY';
    const idempotencyKey =
      params.idempotencyKey ||
      IdempotencyManager.generateKey(tenantId, exec.workflowId, exec.id, params.stepNumber, params.inputPayload);

    // Check idempotency record
    const existingRecord = await this.repo.getIdempotencyRecord(tenantId, idempotencyKey);
    const safety = IdempotencyManager.evaluateExecutionSafety(existingRecord, sideEffect, params.inputPayload);

    if (!safety.canExecute) {
      if (safety.cachedResponse) {
        // Return cached result without re-executing
        const step = await this.repo.recordStep({
          tenantId,
          executionId: params.executionId,
          stepNumber: params.stepNumber,
          stepName: params.stepName,
          toolName: params.toolName,
          sideEffectType: sideEffect,
          idempotencyKey,
          inputPayload: params.inputPayload,
        });
        await this.repo.recordStepResult({
          tenantId,
          executionId: params.executionId,
          stepNumber: params.stepNumber,
          isSuccess: true,
          outputResult: safety.cachedResponse,
        });
        return { step, cachedResponse: safety.cachedResponse };
      }

      if (safety.requiresReconciliation) {
        // Crash window detected!
        await this.repo.updateExecutionState(tenantId, params.executionId, 'NEEDS_RECONCILIATION', exec.stateVersion, {
          failureReason: safety.reason,
        });
        throw new Error(`CRASH WINDOW DETECTED: ${safety.reason}`);
      }

      throw new Error(`Idempotency guard rejected execution: ${safety.reason}`);
    }

    // Record step as executing
    const step = await this.repo.recordStep({
      tenantId,
      executionId: params.executionId,
      stepNumber: params.stepNumber,
      stepName: params.stepName,
      toolName: params.toolName,
      sideEffectType: sideEffect,
      idempotencyKey,
      inputPayload: params.inputPayload,
    });

    // Save initial executing record in idempotency registry
    const executingRecord = IdempotencyManager.createExecutingRecord({
      tenantId,
      executionId: params.executionId,
      stepId: step.id,
      operationName: params.stepName,
      sideEffectType: sideEffect,
      providedIdempotencyKey: idempotencyKey,
      requestPayload: params.inputPayload,
    });
    await this.repo.saveIdempotencyRecord(executingRecord);

    return { step };
  }

  // 4. record_step_result
  async recordStepResult(
    tenantId: string,
    params: {
      executionId: string;
      stepNumber: number;
      isSuccess: boolean;
      outputResult?: Record<string, unknown>;
      errorMessage?: string;
      errorDetails?: Record<string, unknown>;
    }
  ): Promise<ExecutionStep> {
    const step = await this.repo.recordStepResult({
      tenantId,
      executionId: params.executionId,
      stepNumber: params.stepNumber,
      isSuccess: params.isSuccess,
      outputResult: params.outputResult,
      errorMessage: params.errorMessage,
      errorDetails: params.errorDetails,
    });

    const exec = await this.repo.getExecution(tenantId, params.executionId);
    if (!exec) return step;

    // Update idempotency record
    if (step.idempotencyKey) {
      const idemRecord = await this.repo.getIdempotencyRecord(tenantId, step.idempotencyKey);
      if (idemRecord) {
        idemRecord.operationState = params.isSuccess ? 'SUCCEEDED' : 'FAILED';
        if (params.isSuccess && params.outputResult) {
          idemRecord.responsePayload = params.outputResult;
        }
        idemRecord.updatedAt = new Date().toISOString();
        await this.repo.saveIdempotencyRecord(idemRecord);
      }
    }

    if (!params.isSuccess) {
      // Classify failure
      const classification = FailureClassifier.classify(params.errorMessage || 'Step failed', {
        message: params.errorMessage,
        toolName: step.toolName,
      });

      const updatedStep = await this.repo.updateStep(tenantId, params.executionId, params.stepNumber, {
        failureCategory: classification.category,
      });
      step.failureCategory = updatedStep.failureCategory;

      // Update execution state to FAILED
      await this.repo.updateExecutionState(tenantId, params.executionId, 'FAILED', exec.stateVersion, {
        failureReason: params.errorMessage,
        failureCategory: classification.category,
      });

      await this.repo.appendEvent(
        tenantId,
        params.executionId,
        exec.workflowId,
        'FAILURE_CLASSIFIED',
        {
          stepNumber: params.stepNumber,
          category: classification.category,
          confidence: classification.confidence,
          isRetryable: classification.isRetryable,
          explanation: classification.explanation,
        },
        exec.correlationId
      );
    }

    return step;
  }

  // 5. create_checkpoint
  async createCheckpoint(
    tenantId: string,
    params: {
      executionId: string;
      workflowState: Record<string, unknown>;
      lastCompletedStepNumber: number;
      metadata?: Record<string, unknown>;
    }
  ): Promise<ExecutionCheckpoint> {
    return this.repo.createCheckpoint(
      tenantId,
      params.executionId,
      params.workflowState,
      params.lastCompletedStepNumber,
      params.metadata
    );
  }

  // 6. get_execution
  async getExecution(tenantId: string, executionId: string): Promise<ExecutionRecord | null> {
    return this.repo.getExecution(tenantId, executionId);
  }

  // 7. get_execution_timeline
  async getExecutionTimeline(
    tenantId: string,
    executionId: string
  ): Promise<{ execution: ExecutionRecord; steps: ExecutionStep[]; events: ExecutionEvent[]; checkpoints: ExecutionCheckpoint[] }> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    const steps = await this.repo.listSteps(tenantId, executionId);
    const events = await this.repo.getEvents(tenantId, executionId);
    const checkpoints = await this.repo.listCheckpoints(tenantId, executionId);

    return { execution: exec, steps, events, checkpoints };
  }

  // 8. classify_failure
  async classifyFailure(
    tenantId: string,
    executionId: string,
    errorDetails: { message: string; statusCode?: number; stack?: string }
  ): Promise<FailureClassification> {
    const classification = FailureClassifier.classify(errorDetails.message, errorDetails);
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (exec) {
      await this.repo.appendEvent(
        tenantId,
        executionId,
        exec.workflowId,
        'FAILURE_CLASSIFIED',
        { ...classification },
        exec.correlationId
      );
    }
    return classification;
  }

  // 9. analyze_recovery
  async analyzeRecovery(tenantId: string, executionId: string): Promise<RecoveryPlan> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    const steps = await this.repo.listSteps(tenantId, executionId);
    const latestCp = await this.repo.getLatestCheckpoint(tenantId, executionId);
    const policy = await this.repo.getPolicy(tenantId, exec.workflowId);
    const effectivePolicy = {
      ...policy,
      maxRetries: Math.min(exec.maxRetries ?? 3, policy.maxRetries),
    };

    const classification = exec.failureReason
      ? FailureClassifier.classify(exec.failureReason)
      : {
          category: 'UNKNOWN' as const,
          confidence: 0.5,
          explanation: 'No explicit failure reason recorded on execution',
          isRetryable: false,
        };

    const plan = RecoveryPlanner.generatePlan({
      execution: exec,
      steps,
      latestCheckpoint: latestCp || undefined,
      policy: effectivePolicy,
      failureClassification: classification,
    });

    await this.repo.saveRecoveryPlan(plan);
    return plan;
  }

  // 10. retry_step
  async retryStep(tenantId: string, executionId: string, stepNumber: number): Promise<ExecutionRecord> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    if (exec.state !== 'FAILED' && exec.state !== 'RECOVERING' && exec.state !== 'PAUSED') {
      throw new Error(`Execution ${executionId} in state [${exec.state}] cannot be retried. Must be FAILED or RECOVERING.`);
    }

    const step = await this.repo.getStep(tenantId, executionId, stepNumber);
    if (!step) throw new Error(`Step ${stepNumber} not found`);

    const policy = await this.repo.getPolicy(tenantId, exec.workflowId);
    const effectiveMaxRetries = Math.min(exec.maxRetries ?? 3, policy.maxRetries);
    if (exec.retryCount >= effectiveMaxRetries) {
      throw new Error(`Max retry budget (${effectiveMaxRetries}) exhausted for execution ${executionId}`);
    }

    // Transition state: FAILED -> RECOVERING -> RUNNING
    let currentExec = await this.repo.updateExecutionState(tenantId, executionId, 'RECOVERING', exec.stateVersion, {
      retryCount: exec.retryCount + 1,
    });

    currentExec = await this.repo.updateExecutionState(tenantId, executionId, 'RUNNING', currentExec.stateVersion);

    // Persist step reset to RUNNING
    const updatedStep = await this.repo.updateStep(tenantId, executionId, stepNumber, {
      status: 'RUNNING',
      operationState: 'EXECUTING',
      retryCount: step.retryCount + 1,
      errorMessage: undefined,
      errorDetails: undefined,
    });

    await this.repo.appendEvent(
      tenantId,
      executionId,
      exec.workflowId,
      'STEP_RETRIED',
      { stepNumber, retryCount: updatedStep.retryCount },
      exec.correlationId
    );

    return currentExec;
  }

  // 11. resume_execution
  async resumeExecution(tenantId: string, executionId: string, checkpointId: string): Promise<ExecutionRecord> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    const checkpoint = await this.repo.getCheckpoint(tenantId, checkpointId);
    if (!checkpoint) throw new Error(`Checkpoint ${checkpointId} not found`);

    if (checkpoint.executionId !== executionId) {
      throw new Error(
        `Checkpoint ${checkpointId} belongs to execution ${checkpoint.executionId}, not ${executionId}`
      );
    }

    if (
      exec.state !== 'FAILED' &&
      exec.state !== 'NEEDS_RECONCILIATION' &&
      exec.state !== 'RECOVERING' &&
      exec.state !== 'PAUSED'
    ) {
      throw new Error(`Execution ${executionId} in state [${exec.state}] cannot be resumed`);
    }

    // Verify integrity
    const integrity = CheckpointEngine.validateIntegrity(checkpoint);
    if (!integrity.valid) {
      throw new Error(`Checkpoint ${checkpointId} cryptographic verification failed (hash mismatch)`);
    }

    // Verify compatibility
    const compat = CheckpointEngine.validateCompatibility(checkpoint, exec.workflowVersion, exec.stateSchemaVersion);
    if (!compat.compatible) {
      throw new Error(`Checkpoint incompatible: ${compat.reason}`);
    }

    // Transition state: FAILED/NEEDS_RECONCILIATION -> RECOVERING -> RUNNING, or PAUSED/RECOVERING -> RUNNING
    let currentExec = exec;
    if (currentExec.state === 'FAILED' || currentExec.state === 'NEEDS_RECONCILIATION') {
      currentExec = await this.repo.updateExecutionState(tenantId, executionId, 'RECOVERING', currentExec.stateVersion, {
        currentStepNumber: checkpoint.lastCompletedStepNumber,
        currentStateSnapshot: checkpoint.workflowState,
      });
    }

    currentExec = await this.repo.updateExecutionState(tenantId, executionId, 'RUNNING', currentExec.stateVersion, {
      currentStepNumber: checkpoint.lastCompletedStepNumber,
      currentStateSnapshot: checkpoint.workflowState,
    });

    await this.repo.appendEvent(
      tenantId,
      executionId,
      exec.workflowId,
      'EXECUTION_RESUMED',
      {
        checkpointId: checkpoint.id,
        checkpointNumber: checkpoint.checkpointNumber,
        restoredStepNumber: checkpoint.lastCompletedStepNumber,
      },
      exec.correlationId
    );

    return currentExec;
  }

  // 12. approve_recovery
  async approveRecovery(
    tenantId: string,
    approvalId: string,
    reviewedBy: string,
    reviewComment?: string
  ): Promise<ApprovalRequest> {
    const approval = await this.repo.resolveApproval(tenantId, approvalId, 'APPROVED', reviewedBy, reviewComment);
    const exec = await this.repo.getExecution(tenantId, approval.executionId);

    if (exec && (exec.state === 'WAITING_APPROVAL' || exec.state === 'NEEDS_RECONCILIATION')) {
      await this.repo.updateExecutionState(tenantId, exec.id, 'RECOVERING', exec.stateVersion);
    }
    return approval;
  }

  // 13. reject_recovery
  async rejectRecovery(
    tenantId: string,
    approvalId: string,
    reviewedBy: string,
    reviewComment?: string
  ): Promise<ApprovalRequest> {
    const approval = await this.repo.resolveApproval(tenantId, approvalId, 'REJECTED', reviewedBy, reviewComment);
    const exec = await this.repo.getExecution(tenantId, approval.executionId);

    if (exec && exec.state === 'WAITING_APPROVAL') {
      await this.repo.updateExecutionState(tenantId, exec.id, 'FAILED', exec.stateVersion, {
        failureReason: `Recovery approval rejected by ${reviewedBy}: ${reviewComment || 'No comment provided'}`,
      });
    }
    return approval;
  }

  // 14. cancel_execution
  async cancelExecution(tenantId: string, executionId: string, reason?: string): Promise<ExecutionRecord> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    return this.repo.updateExecutionState(tenantId, executionId, 'CANCELLED', exec.stateVersion, {
      failureReason: reason || 'Execution cancelled by user or operator',
    });
  }

  // 15. register_compensation
  async registerCompensation(
    tenantId: string,
    params: {
      executionId: string;
      stepId: string;
      stepNumber: number;
      actionName: string;
      handlerType: 'API_CALL' | 'TOOL_INVOCATION' | 'CUSTOM_SCRIPT' | 'MANUAL';
      targetEndpointOrTool: string;
      compensationPayload: Record<string, unknown>;
    }
  ): Promise<CompensationHandler> {
    const exec = await this.repo.getExecution(tenantId, params.executionId);
    if (!exec) throw new Error(`Execution ${params.executionId} not found`);

    const handler = CompensationManager.registerHandler({
      tenantId,
      executionId: params.executionId,
      stepId: params.stepId,
      stepNumber: params.stepNumber,
      actionName: params.actionName,
      handlerType: params.handlerType,
      targetEndpointOrTool: params.targetEndpointOrTool,
      compensationPayload: params.compensationPayload,
    });
    await this.repo.registerCompensation(handler);
    return handler;
  }

  // 16. execute_compensation
  async executeCompensation(
    tenantId: string,
    executionId: string
  ): Promise<{ success: boolean; handlersExecuted: number; errors?: string[] }> {
    const exec = await this.repo.getExecution(tenantId, executionId);
    if (!exec) throw new Error(`Execution ${executionId} not found`);

    const handlers = await this.repo.listCompensations(tenantId, executionId);
    if (!handlers.length) {
      throw new Error(`No compensation handlers registered for execution ${executionId}`);
    }

    // Transition to COMPENSATING
    let currentExec = await this.repo.updateExecutionState(tenantId, executionId, 'COMPENSATING', exec.stateVersion);

    // Order in reverse LIFO
    const ordered = CompensationManager.orderForCompensation(handlers);
    const errors: string[] = [];
    let executedCount = 0;

    for (const h of ordered) {
      try {
        await this.repo.updateCompensationStatus(tenantId, h.id, 'EXECUTING');
        // Simulate safe compensation dispatch
        await this.repo.updateCompensationStatus(tenantId, h.id, 'SUCCEEDED');
        executedCount++;
      } catch (err: any) {
        errors.push(`Compensation '${h.actionName}' failed: ${err.message}`);
        await this.repo.updateCompensationStatus(tenantId, h.id, 'FAILED', err.message);
      }
    }

    if (errors.length > 0) {
      await this.repo.updateExecutionState(tenantId, executionId, 'FAILED', currentExec.stateVersion, {
        failureReason: `Compensation failed: ${errors.join(', ')}`,
      });
      return { success: false, handlersExecuted: executedCount, errors };
    }

    // All compensations succeeded -> transition to COMPENSATED terminal state
    await this.repo.updateExecutionState(tenantId, executionId, 'COMPENSATED', currentExec.stateVersion);
    return { success: true, handlersExecuted: executedCount };
  }

  // 17. reconcile_operation
  async reconcileOperation(
    tenantId: string,
    params: {
      executionId: string;
      stepNumber: number;
      verificationStatus: 'CONFIRMED_SUCCESS' | 'CONFIRMED_FAILED' | 'RECONCILIATION_ABORT';
      externalResult?: Record<string, unknown>;
      explanation: string;
    }
  ): Promise<ExecutionRecord> {
    const exec = await this.repo.getExecution(tenantId, params.executionId);
    if (!exec) throw new Error(`Execution ${params.executionId} not found`);

    const step = await this.repo.getStep(tenantId, params.executionId, params.stepNumber);
    if (!step) throw new Error(`Step ${params.stepNumber} not found`);

    if (params.verificationStatus === 'CONFIRMED_SUCCESS') {
      await this.repo.recordStepResult({
        tenantId,
        executionId: params.executionId,
        stepNumber: params.stepNumber,
        isSuccess: true,
        outputResult: params.externalResult || { reconciled: true },
      });

      // Clear crash window block: transition from NEEDS_RECONCILIATION -> RUNNING
      return this.repo.updateExecutionState(tenantId, params.executionId, 'RUNNING', exec.stateVersion);
    } else {
      await this.repo.recordStepResult({
        tenantId,
        executionId: params.executionId,
        stepNumber: params.stepNumber,
        isSuccess: false,
        errorMessage: `Reconciled as failed: ${params.explanation}`,
      });

      // Transition to FAILED so recovery planner can take over
      return this.repo.updateExecutionState(tenantId, params.executionId, 'FAILED', exec.stateVersion, {
        failureReason: params.explanation,
      });
    }
  }

  // 18. get_recovery_metrics
  async getRecoveryMetrics(tenantId: string): Promise<RecoveryMetrics> {
    return this.repo.getMetrics(tenantId);
  }
}
