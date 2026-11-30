import { randomUUID } from 'node:crypto';
import {
  ExecutionCheckpoint,
  ExecutionPolicy,
  ExecutionRecord,
  ExecutionStep,
  FailureClassification,
  RecoveryActionItem,
  RecoveryPlan,
  RecoveryStrategy,
} from '../types/index.js';
import { CheckpointEngine } from './checkpoint.js';

export interface PlanGenerationInput {
  execution: ExecutionRecord;
  steps: ExecutionStep[];
  latestCheckpoint?: ExecutionCheckpoint;
  policy: ExecutionPolicy;
  failureClassification: FailureClassification;
}

export class RecoveryPlanner {
  /**
   * Synthesize a formal RecoveryPlan from execution history, step status, checkpoint, and failure classification.
   */
  public static generatePlan(input: PlanGenerationInput): RecoveryPlan {
    const { execution, steps, latestCheckpoint, policy, failureClassification } = input;

    const completedSteps: string[] = [];
    const failedSteps: string[] = [];
    const pendingSteps: string[] = [];

    let latestFailedStep: ExecutionStep | undefined;

    for (const step of steps) {
      if (step.status === 'SUCCEEDED') {
        completedSteps.push(step.id);
      } else if (step.status === 'FAILED' || step.status === 'WAITING_RECONCILIATION') {
        failedSteps.push(step.id);
        if (!latestFailedStep || step.stepNumber > latestFailedStep.stepNumber) {
          latestFailedStep = step;
        }
      } else {
        pendingSteps.push(step.id);
      }
    }

    const blockingReasons: string[] = [];
    const actions: RecoveryActionItem[] = [];
    let recommendedStrategy: RecoveryStrategy = 'ABORT_EXECUTION';
    let requiresApproval = false;
    let isPermitted = true;

    const retryBudget = Math.max(0, policy.maxRetries - execution.retryCount);

    // Rule 1: Non-retryable failure classes
    if (!failureClassification.isRetryable) {
      isPermitted = false;
      blockingReasons.push(
        `Failure category [${failureClassification.category}] is marked non-retryable: ${failureClassification.explanation}`
      );
      recommendedStrategy = 'ABORT_EXECUTION';

      actions.push({
        id: randomUUID(),
        actionType: 'ABORT',
        reason: failureClassification.explanation,
        isDangerous: false,
        requiresApproval: false,
        estimatedRisk: 'LOW',
      });
    }
    // Rule 2: Exhausted Retry Budget
    else if (retryBudget <= 0) {
      isPermitted = false;
      blockingReasons.push(
        `Execution retry budget exhausted: attempted ${execution.retryCount} of ${policy.maxRetries} max retries.`
      );
      recommendedStrategy = 'ESCALATE';

      actions.push({
        id: randomUUID(),
        actionType: 'ABORT',
        reason: 'Retry budget exhausted',
        isDangerous: false,
        requiresApproval: false,
        estimatedRisk: 'MEDIUM',
      });
    }
    // Rule 3: Checkpoint Resume eligibility
    else if (latestCheckpoint) {
      const integrity = CheckpointEngine.validateIntegrity(latestCheckpoint);
      if (!integrity.valid) {
        blockingReasons.push('Latest checkpoint failed SHA-256 integrity check. Cannot resume from corrupted state.');
        isPermitted = false;
        recommendedStrategy = 'ABORT_EXECUTION';
      } else {
        const compat = CheckpointEngine.validateCompatibility(
          latestCheckpoint,
          execution.workflowVersion,
          execution.stateSchemaVersion
        );
        if (!compat.compatible) {
          blockingReasons.push(`Latest checkpoint incompatible: ${compat.reason}`);
          isPermitted = false;
          recommendedStrategy = 'ABORT_EXECUTION';
        } else {
          // Check side effect safety of resuming
          const needsReconciliation = steps.some(
            (s) =>
              s.stepNumber > latestCheckpoint.lastCompletedStepNumber &&
              (s.operationState === 'EXECUTING' || s.operationState === 'UNKNOWN') &&
              (s.sideEffectType === 'NON_IDEMPOTENT_WRITE' || s.sideEffectType === 'IRREVERSIBLE')
          );

          if (needsReconciliation) {
            requiresApproval = true;
            blockingReasons.push(
              'Crash window detected in subsequent non-idempotent step. External side effect must be reconciled or approved before resuming.'
            );
            recommendedStrategy = 'REQUEST_HUMAN_APPROVAL';

            actions.push({
              id: randomUUID(),
              actionType: 'WAIT_APPROVAL',
              checkpointId: latestCheckpoint.id,
              reason: 'Reconciliation or human confirmation required before replaying steps past checkpoint.',
              isDangerous: true,
              requiresApproval: true,
              estimatedRisk: 'HIGH',
            });
          } else {
            recommendedStrategy = 'RESUME_FROM_CHECKPOINT';
            actions.push({
              id: randomUUID(),
              actionType: 'RESUME_CHECKPOINT',
              checkpointId: latestCheckpoint.id,
              targetState: 'RUNNING',
              reason: `Resume execution from verified checkpoint #${latestCheckpoint.checkpointNumber} (step cursor ${latestCheckpoint.lastCompletedStepNumber}).`,
              isDangerous: false,
              requiresApproval: false,
              estimatedRisk: 'LOW',
            });
          }
        }
      }
    }
    // Rule 4: Step-Level Retry with Backoff
    else if (latestFailedStep) {
      const isDangerousSideEffect =
        latestFailedStep.sideEffectType === 'NON_IDEMPOTENT_WRITE' ||
        latestFailedStep.sideEffectType === 'IRREVERSIBLE';

      if (isDangerousSideEffect && policy.requireApprovalForNonIdempotentRetry) {
        requiresApproval = true;
        recommendedStrategy = 'REQUEST_HUMAN_APPROVAL';
        actions.push({
          id: randomUUID(),
          actionType: 'WAIT_APPROVAL',
          stepId: latestFailedStep.id,
          stepName: latestFailedStep.stepName,
          reason: `Step '${latestFailedStep.stepName}' has side effect type '${latestFailedStep.sideEffectType}'. Policy requires explicit approval.`,
          isDangerous: true,
          requiresApproval: true,
          estimatedRisk: 'HIGH',
        });
      } else {
        recommendedStrategy = 'RETRY_EXPONENTIAL_BACKOFF';
        actions.push({
          id: randomUUID(),
          actionType: 'RETRY_STEP',
          stepId: latestFailedStep.id,
          stepName: latestFailedStep.stepName,
          targetState: 'RUNNING',
          reason: `Retry step '${latestFailedStep.stepName}' with backoff (attempt ${latestFailedStep.retryCount + 1}).`,
          isDangerous: isDangerousSideEffect,
          requiresApproval: false,
          estimatedRisk: isDangerousSideEffect ? 'MEDIUM' : 'LOW',
          parameters: {
            backoffMs: failureClassification.suggestedBackoffMs || policy.initialBackoffMs,
          },
        });
      }
    }

    return {
      id: randomUUID(),
      executionId: execution.id,
      tenantId: execution.tenantId,
      createdAt: new Date().toISOString(),
      failureCategory: failureClassification.category,
      recommendedStrategy,
      confidence: failureClassification.confidence,
      explanation: failureClassification.explanation,
      isPermitted: isPermitted && (!requiresApproval || !blockingReasons.length),
      blockingReasons,
      safeRecoveryBoundaryStepId: latestCheckpoint?.completedStepIds.slice(-1)[0],
      checkpointToResumeId: latestCheckpoint?.id,
      completedSteps,
      failedSteps,
      pendingSteps,
      actions,
      requiresHumanApproval: requiresApproval,
      estimatedRetryCount: execution.retryCount + 1,
      remainingRetryBudget: retryBudget,
    };
  }
}
