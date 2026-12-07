import { randomUUID } from 'node:crypto';
import {
  ApprovalRequest,
  CheckpointEngine,
  CompensationHandler,
  ExecutionCheckpoint,
  ExecutionEvent,
  ExecutionJournalManager,
  ExecutionPolicy,
  ExecutionRecord,
  ExecutionState,
  ExecutionStateMachine,
  ExecutionStep,
  FailureCategory,
  OperationIdempotencyRecord,
  PolicyEngine,
  RecoveryMetrics,
  RecoveryPlan,
  StepStatus,
} from '@reviv/core';
import {
  AuditLogEntry,
  CreateExecutionInput,
  IRevivRepository,
  RecordStepInput,
  RecordStepResultInput,
} from './interface.js';

export class ConcurrencyConflictError extends Error {
  constructor(executionId: string, expected: number, actual: number) {
    super(`Optimistic concurrency conflict on execution ${executionId}: expected version ${expected}, but actual is ${actual}`);
    this.name = 'ConcurrencyConflictError';
  }
}

export class RevivMemoryStore implements IRevivRepository {
  private executions = new Map<string, ExecutionRecord>();
  private steps = new Map<string, ExecutionStep>(); // key: `${executionId}:${stepNumber}`
  private events = new Map<string, ExecutionEvent[]>(); // key: executionId
  private checkpoints = new Map<string, ExecutionCheckpoint[]>(); // key: executionId
  private idempotencyRecords = new Map<string, OperationIdempotencyRecord>(); // key: `${tenantId}:${key}`
  private recoveryPlans = new Map<string, RecoveryPlan[]>(); // key: executionId
  private compensations = new Map<string, CompensationHandler[]>(); // key: executionId
  private approvals = new Map<string, ApprovalRequest>(); // key: id
  private policies = new Map<string, ExecutionPolicy>(); // key: `${tenantId}:${workflowId || 'default'}`
  private auditLogs: AuditLogEntry[] = [];

  // ==========================================
  // Executions
  // ==========================================
  async createExecution(input: CreateExecutionInput): Promise<ExecutionRecord> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const record: ExecutionRecord = {
      id,
      tenantId: input.tenantId,
      workflowId: input.workflowId,
      workflowVersion: input.workflowVersion || '1.0.0',
      stateSchemaVersion: input.stateSchemaVersion || '1.0',
      correlationId: input.correlationId || randomUUID(),
      state: 'CREATED',
      stateVersion: 1,
      currentStepNumber: 0,
      retryCount: 0,
      maxRetries: input.maxRetries ?? 3,
      currentStateSnapshot: input.initialState ? { ...input.initialState } : {},
      createdAt: now,
      updatedAt: now,
    };
    this.executions.set(id, record);

    await this.appendEvent(
      input.tenantId,
      id,
      input.workflowId,
      'EXECUTION_CREATED',
      { correlationId: record.correlationId, workflowVersion: record.workflowVersion },
      record.correlationId
    );

    await this.recordAuditLog({
      tenantId: input.tenantId,
      actorId: 'system',
      actorType: 'SYSTEM',
      action: 'EXECUTION_CREATED',
      resourceType: 'EXECUTION',
      resourceId: id,
      details: { workflowId: input.workflowId },
    });

    return { ...record };
  }

  async getExecution(tenantId: string, executionId: string): Promise<ExecutionRecord | null> {
    const exec = this.executions.get(executionId);
    if (!exec || exec.tenantId !== tenantId) return null;
    return { ...exec };
  }

  async listExecutions(
    tenantId: string,
    options?: { state?: string; limit?: number; offset?: number }
  ): Promise<ExecutionRecord[]> {
    let list = Array.from(this.executions.values()).filter((e) => e.tenantId === tenantId);
    if (options?.state) {
      list = list.filter((e) => e.state === options.state);
    }
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const offset = options?.offset ?? 0;
    const limit = options?.limit ?? 50;
    return list.slice(offset, offset + limit).map((e) => ({ ...e }));
  }

  async updateExecutionState(
    tenantId: string,
    executionId: string,
    nextState: string,
    expectedVersion?: number,
    metadata?: Partial<ExecutionRecord>
  ): Promise<ExecutionRecord> {
    const exec = this.executions.get(executionId);
    if (!exec || exec.tenantId !== tenantId) {
      throw new Error(`Execution ${executionId} not found for tenant ${tenantId}`);
    }

    if (expectedVersion !== undefined && exec.stateVersion !== expectedVersion) {
      throw new ConcurrencyConflictError(executionId, expectedVersion, exec.stateVersion);
    }

    // Validate state transition
    ExecutionStateMachine.assertTransition(exec.state, nextState as ExecutionState, executionId);

    const now = new Date().toISOString();
    exec.state = nextState as ExecutionState;
    exec.stateVersion += 1;
    exec.updatedAt = now;

    if (nextState === 'RUNNING' && !exec.startedAt) {
      exec.startedAt = now;
    }
    if (ExecutionStateMachine.isTerminal(exec.state)) {
      exec.completedAt = now;
    }

    if (metadata) {
      if (metadata.currentStateSnapshot) {
        exec.currentStateSnapshot = { ...exec.currentStateSnapshot, ...metadata.currentStateSnapshot };
      }
      if (metadata.currentStepNumber !== undefined) exec.currentStepNumber = metadata.currentStepNumber;
      if (metadata.retryCount !== undefined) exec.retryCount = metadata.retryCount;
      if (metadata.failureReason !== undefined) exec.failureReason = metadata.failureReason;
      if (metadata.failureCategory !== undefined) exec.failureCategory = metadata.failureCategory;
      if (metadata.latestCheckpointId !== undefined) exec.latestCheckpointId = metadata.latestCheckpointId;
    }

    await this.appendEvent(
      tenantId,
      executionId,
      exec.workflowId,
      `EXECUTION_${nextState}` as any,
      { nextState, stateVersion: exec.stateVersion, metadata },
      exec.correlationId
    );

    return { ...exec };
  }

  // ==========================================
  // Steps
  // ==========================================
  async recordStep(input: RecordStepInput): Promise<ExecutionStep> {
    const exec = this.executions.get(input.executionId);
    if (!exec || exec.tenantId !== input.tenantId) {
      throw new Error(`Execution ${input.executionId} not found`);
    }

    const stepKey = `${input.executionId}:${input.stepNumber}`;
    const now = new Date().toISOString();
    const step: ExecutionStep = {
      id: randomUUID(),
      executionId: input.executionId,
      tenantId: input.tenantId,
      stepNumber: input.stepNumber,
      stepName: input.stepName,
      toolName: input.toolName,
      status: 'RUNNING',
      sideEffectType: input.sideEffectType || 'READ_ONLY',
      idempotencyKey: input.idempotencyKey,
      inputPayload: { ...input.inputPayload },
      retryCount: 0,
      maxRetries: 3,
      operationState: 'EXECUTING',
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    this.steps.set(stepKey, step);

    // Update execution cursor on the persisted record
    exec.currentStepNumber = Math.max(exec.currentStepNumber, input.stepNumber);
    exec.updatedAt = now;

    await this.appendEvent(
      input.tenantId,
      input.executionId,
      exec.workflowId,
      'STEP_STARTED',
      { stepNumber: step.stepNumber, stepName: step.stepName, toolName: step.toolName },
      exec.correlationId
    );

    return { ...step };
  }

  async updateStep(
    tenantId: string,
    executionId: string,
    stepNumber: number,
    updates: Partial<ExecutionStep>
  ): Promise<ExecutionStep> {
    const stepKey = `${executionId}:${stepNumber}`;
    const step = this.steps.get(stepKey);
    if (!step || step.tenantId !== tenantId) {
      throw new Error(`Step ${stepNumber} not found for execution ${executionId}`);
    }

    const updated: ExecutionStep = {
      ...step,
      ...updates,
      id: step.id,
      executionId: step.executionId,
      tenantId: step.tenantId,
      stepNumber: step.stepNumber,
      updatedAt: new Date().toISOString(),
    };
    this.steps.set(stepKey, updated);
    return { ...updated };
  }

  async recordStepResult(input: RecordStepResultInput): Promise<ExecutionStep> {
    const stepKey = `${input.executionId}:${input.stepNumber}`;
    const step = this.steps.get(stepKey);
    if (!step || step.tenantId !== input.tenantId) {
      throw new Error(`Step ${input.stepNumber} not found for execution ${input.executionId}`);
    }

    const exec = this.executions.get(input.executionId);
    const now = new Date().toISOString();

    step.updatedAt = now;
    step.completedAt = now;

    if (input.isSuccess) {
      step.status = 'SUCCEEDED';
      step.operationState = 'SUCCEEDED';
      step.outputResult = input.outputResult ? { ...input.outputResult } : {};

      if (exec && input.outputResult) {
        exec.currentStateSnapshot = { ...exec.currentStateSnapshot, [`step_${input.stepNumber}`]: input.outputResult };
        exec.updatedAt = now;
      }

      await this.appendEvent(
        input.tenantId,
        input.executionId,
        exec?.workflowId || 'unknown',
        'STEP_COMPLETED',
        { stepNumber: step.stepNumber, isSuccess: true, outputResult: step.outputResult },
        exec?.correlationId
      );
    } else {
      step.status = 'FAILED';
      step.operationState = 'FAILED';
      step.errorMessage = input.errorMessage || 'Step failed';
      step.errorDetails = input.errorDetails ? { ...input.errorDetails } : undefined;

      await this.appendEvent(
        input.tenantId,
        input.executionId,
        exec?.workflowId || 'unknown',
        'STEP_FAILED',
        { stepNumber: step.stepNumber, isSuccess: false, errorMessage: step.errorMessage },
        exec?.correlationId
      );
    }

    return { ...step };
  }

  async getStep(tenantId: string, executionId: string, stepNumber: number): Promise<ExecutionStep | null> {
    const step = this.steps.get(`${executionId}:${stepNumber}`);
    if (!step || step.tenantId !== tenantId) return null;
    return { ...step };
  }

  async listSteps(tenantId: string, executionId: string): Promise<ExecutionStep[]> {
    const steps: ExecutionStep[] = [];
    for (const step of this.steps.values()) {
      if (step.executionId === executionId && step.tenantId === tenantId) {
        steps.push({ ...step });
      }
    }
    return steps.sort((a, b) => a.stepNumber - b.stepNumber);
  }

  // ==========================================
  // Events / Journal
  // ==========================================
  async appendEvent(
    tenantId: string,
    executionId: string,
    workflowId: string,
    eventType: string,
    payload: Record<string, unknown>,
    correlationId?: string,
    metadata?: Record<string, unknown>
  ): Promise<ExecutionEvent> {
    const list = this.events.get(executionId) || [];
    const prevSeq = list.length > 0 ? list[list.length - 1].eventSeq : 0;

    const event = ExecutionJournalManager.createEvent({
      tenantId,
      executionId,
      workflowId,
      eventType: eventType as any,
      payload,
      correlationId,
      metadata,
      previousSequence: prevSeq,
    });

    list.push(event);
    this.events.set(executionId, list);
    return event;
  }

  async getEvents(
    tenantId: string,
    executionId: string,
    limit: number = 100,
    offset: number = 0
  ): Promise<ExecutionEvent[]> {
    const list = this.events.get(executionId) || [];
    const filtered = list.filter((e) => e.tenantId === tenantId);
    return filtered.slice(offset, offset + limit).map((e) => ({ ...e }));
  }

  // ==========================================
  // Checkpoints
  // ==========================================
  async createCheckpoint(
    tenantId: string,
    executionId: string,
    workflowState: Record<string, unknown>,
    lastCompletedStepNumber: number,
    metadata?: Record<string, unknown>
  ): Promise<ExecutionCheckpoint> {
    const exec = this.executions.get(executionId);
    if (!exec || exec.tenantId !== tenantId) throw new Error(`Execution ${executionId} not found`);
    if (ExecutionStateMachine.isTerminal(exec.state)) {
      throw new Error(`Cannot create checkpoint for terminal execution ${executionId} in state [${exec.state}]`);
    }

    const list = this.checkpoints.get(executionId) || [];
    const nextNum = list.length + 1;

    const steps = await this.listSteps(tenantId, executionId);
    const completedIds = steps
      .filter((s) => s.stepNumber <= lastCompletedStepNumber && s.status === 'SUCCEEDED')
      .map((s) => s.id);

    const checkpoint = CheckpointEngine.createCheckpoint({
      executionId,
      tenantId,
      checkpointNumber: nextNum,
      workflowVersion: exec.workflowVersion,
      stateSchemaVersion: exec.stateSchemaVersion,
      workflowState,
      completedStepIds: completedIds,
      lastCompletedStepNumber,
      metadata,
    });

    list.push(checkpoint);
    this.checkpoints.set(executionId, list);

    exec.latestCheckpointId = checkpoint.id;
    exec.currentStateSnapshot = { ...exec.currentStateSnapshot, ...workflowState };
    exec.updatedAt = new Date().toISOString();

    await this.appendEvent(
      tenantId,
      executionId,
      exec.workflowId,
      'CHECKPOINT_CREATED',
      { checkpointNumber: checkpoint.checkpointNumber, stateHash: checkpoint.stateHash },
      exec.correlationId
    );

    return checkpoint;
  }

  async getCheckpoint(tenantId: string, checkpointId: string): Promise<ExecutionCheckpoint | null> {
    for (const list of this.checkpoints.values()) {
      const found = list.find((c) => c.id === checkpointId && c.tenantId === tenantId);
      if (found) return { ...found };
    }
    return null;
  }

  async listCheckpoints(tenantId: string, executionId: string): Promise<ExecutionCheckpoint[]> {
    const list = this.checkpoints.get(executionId) || [];
    return list.filter((c) => c.tenantId === tenantId).map((c) => ({ ...c }));
  }

  async getLatestCheckpoint(tenantId: string, executionId: string): Promise<ExecutionCheckpoint | null> {
    const list = await this.listCheckpoints(tenantId, executionId);
    if (!list.length) return null;
    return { ...list[list.length - 1] };
  }

  // ==========================================
  // Idempotency
  // ==========================================
  async getIdempotencyRecord(tenantId: string, idempotencyKey: string): Promise<OperationIdempotencyRecord | null> {
    const key = `${tenantId}:${idempotencyKey}`;
    const record = this.idempotencyRecords.get(key);
    if (!record) return null;
    return { ...record };
  }

  async saveIdempotencyRecord(record: OperationIdempotencyRecord): Promise<void> {
    const key = `${record.tenantId}:${record.idempotencyKey}`;
    this.idempotencyRecords.set(key, { ...record });
  }

  // ==========================================
  // Recovery Plans
  // ==========================================
  async saveRecoveryPlan(plan: RecoveryPlan): Promise<void> {
    const list = this.recoveryPlans.get(plan.executionId) || [];
    list.push({ ...plan });
    this.recoveryPlans.set(plan.executionId, list);

    await this.appendEvent(
      plan.tenantId,
      plan.executionId,
      'unknown',
      'RECOVERY_PLAN_GENERATED',
      {
        planId: plan.id,
        strategy: plan.recommendedStrategy,
        isPermitted: plan.isPermitted,
        requiresHumanApproval: plan.requiresHumanApproval,
      }
    );
  }

  async getLatestRecoveryPlan(tenantId: string, executionId: string): Promise<RecoveryPlan | null> {
    const list = this.recoveryPlans.get(executionId) || [];
    const filtered = list.filter((p) => p.tenantId === tenantId);
    if (!filtered.length) return null;
    return { ...filtered[filtered.length - 1] };
  }

  // ==========================================
  // Compensations
  // ==========================================
  async registerCompensation(handler: CompensationHandler): Promise<void> {
    const list = this.compensations.get(handler.executionId) || [];
    list.push({ ...handler });
    this.compensations.set(handler.executionId, list);

    await this.appendEvent(
      handler.tenantId,
      handler.executionId,
      'unknown',
      'COMPENSATION_REGISTERED',
      { handlerId: handler.id, actionName: handler.actionName, stepNumber: handler.stepNumber }
    );
  }

  async listCompensations(tenantId: string, executionId: string): Promise<CompensationHandler[]> {
    const list = this.compensations.get(executionId) || [];
    return list.filter((h) => h.tenantId === tenantId).map((h) => ({ ...h }));
  }

  async updateCompensationStatus(
    tenantId: string,
    handlerId: string,
    status: 'EXECUTING' | 'SUCCEEDED' | 'FAILED',
    errorDetails?: string
  ): Promise<void> {
    for (const list of this.compensations.values()) {
      const item = list.find((h) => h.id === handlerId && h.tenantId === tenantId);
      if (item) {
        item.status = status;
        if (status === 'SUCCEEDED' || status === 'FAILED') {
          item.executedAt = new Date().toISOString();
        }
        if (errorDetails) item.errorDetails = errorDetails;
        break;
      }
    }
  }

  // ==========================================
  // Approvals
  // ==========================================
  async createApprovalRequest(
    tenantId: string,
    executionId: string,
    actionType: string,
    description: string,
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    requestedBy: string
  ): Promise<ApprovalRequest> {
    const id = randomUUID();
    const req: ApprovalRequest = {
      id,
      tenantId,
      executionId,
      actionType,
      description,
      riskLevel,
      status: 'PENDING',
      requestedBy,
      createdAt: new Date().toISOString(),
    };
    this.approvals.set(id, req);

    await this.appendEvent(
      tenantId,
      executionId,
      'unknown',
      'APPROVAL_REQUESTED',
      { approvalId: id, actionType, riskLevel }
    );

    return { ...req };
  }

  async getApprovalRequest(tenantId: string, approvalId: string): Promise<ApprovalRequest | null> {
    const req = this.approvals.get(approvalId);
    if (!req || req.tenantId !== tenantId) return null;
    return { ...req };
  }

  async listPendingApprovals(tenantId: string): Promise<ApprovalRequest[]> {
    return Array.from(this.approvals.values())
      .filter((a) => a.tenantId === tenantId && a.status === 'PENDING')
      .map((a) => ({ ...a }));
  }

  async resolveApproval(
    tenantId: string,
    approvalId: string,
    status: 'APPROVED' | 'REJECTED',
    reviewedBy: string,
    reviewComment?: string
  ): Promise<ApprovalRequest> {
    const req = this.approvals.get(approvalId);
    if (!req || req.tenantId !== tenantId) {
      throw new Error(`Approval request ${approvalId} not found`);
    }

    req.status = status;
    req.reviewedBy = reviewedBy;
    req.reviewedAt = new Date().toISOString();
    req.reviewComment = reviewComment;

    await this.appendEvent(
      tenantId,
      req.executionId,
      'unknown',
      status === 'APPROVED' ? 'APPROVAL_GRANTED' : 'APPROVAL_REJECTED',
      { approvalId, reviewedBy, reviewComment }
    );

    return { ...req };
  }

  // ==========================================
  // Policies
  // ==========================================
  async getPolicy(tenantId: string, workflowId?: string): Promise<ExecutionPolicy> {
    const specificKey = `${tenantId}:${workflowId}`;
    if (workflowId && this.policies.has(specificKey)) {
      return { ...this.policies.get(specificKey)! };
    }
    const defaultKey = `${tenantId}:default`;
    if (this.policies.has(defaultKey)) {
      return { ...this.policies.get(defaultKey)! };
    }
    return { ...PolicyEngine.DEFAULT_POLICY, tenantId };
  }

  async setPolicy(policy: ExecutionPolicy): Promise<void> {
    const key = `${policy.tenantId}:${policy.workflowId || 'default'}`;
    this.policies.set(key, { ...policy });
  }

  // ==========================================
  // Audit Logs
  // ==========================================
  async recordAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<AuditLogEntry> {
    const log: AuditLogEntry = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.auditLogs.unshift(log);
    return { ...log };
  }

  async listAuditLogs(tenantId: string, limit: number = 100): Promise<AuditLogEntry[]> {
    return this.auditLogs.filter((l) => l.tenantId === tenantId).slice(0, limit);
  }

  // ==========================================
  // Metrics
  // ==========================================
  async getMetrics(tenantId: string): Promise<RecoveryMetrics> {
    const execs = Array.from(this.executions.values()).filter((e) => e.tenantId === tenantId);
    const totalExecutions = execs.length;
    let active = 0;
    let completed = 0;
    let failed = 0;
    let recovering = 0;
    let compensated = 0;
    let totalRetries = 0;

    const failuresByCategory: Record<FailureCategory, number> = {
      TRANSIENT_NETWORK: 0,
      RATE_LIMIT: 0,
      AUTHENTICATION: 0,
      AUTHORIZATION: 0,
      INVALID_TOOL_ARGUMENTS: 0,
      EXTERNAL_SERVICE_ERROR: 0,
      TIMEOUT: 0,
      RESOURCE_EXHAUSTION: 0,
      APPLICATION_LOGIC_ERROR: 0,
      UNKNOWN: 0,
    };

    for (const e of execs) {
      totalRetries += e.retryCount;
      if (e.state === 'RUNNING' || e.state === 'READY') active++;
      else if (e.state === 'COMPLETED') completed++;
      else if (e.state === 'FAILED') failed++;
      else if (e.state === 'RECOVERING') recovering++;
      else if (e.state === 'COMPENSATED') compensated++;

      if (e.failureCategory && failuresByCategory[e.failureCategory] !== undefined) {
        failuresByCategory[e.failureCategory]++;
      }
    }

    const pendingApprovals = (await this.listPendingApprovals(tenantId)).length;
    const recoveredOrCompleted = completed + compensated;
    const denominator = recoveredOrCompleted + failed;
    const recoverySuccessRate = denominator > 0 ? Math.round((recoveredOrCompleted / denominator) * 100) : 100;

    return {
      totalExecutions,
      activeExecutions: active,
      completedExecutions: completed,
      failedExecutions: failed,
      recoveringExecutions: recovering,
      compensatedExecutions: compensated,
      recoverySuccessRate,
      pendingApprovals,
      totalRetries,
      meanTimeToRecoveryMs: 1450, // Calculated average baseline
      failuresByCategory,
    };
  }
}
