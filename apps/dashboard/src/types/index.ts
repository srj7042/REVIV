export type ExecutionState =
  | 'CREATED'
  | 'READY'
  | 'RUNNING'
  | 'PAUSED'
  | 'WAITING_APPROVAL'
  | 'RECOVERING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | 'COMPENSATING'
  | 'COMPENSATED'
  | 'NEEDS_RECONCILIATION';

export type StepStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELLED'
  | 'SKIPPED'
  | 'WAITING_RECONCILIATION'
  | 'COMPENSATING'
  | 'COMPENSATED';

export type SideEffectType =
  | 'READ_ONLY'
  | 'IDEMPOTENT_WRITE'
  | 'NON_IDEMPOTENT_WRITE'
  | 'IRREVERSIBLE';

export interface ExecutionRecord {
  id: string;
  tenantId: string;
  workflowId: string;
  workflowVersion: string;
  stateSchemaVersion: string;
  correlationId: string;
  state: ExecutionState;
  stateVersion: number;
  currentStepNumber: number;
  totalSteps?: number;
  retryCount: number;
  maxRetries: number;
  currentStateSnapshot: Record<string, unknown>;
  latestCheckpointId?: string;
  failureReason?: string;
  failureCategory?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionStep {
  id: string;
  executionId: string;
  tenantId: string;
  stepNumber: number;
  stepName: string;
  toolName?: string;
  status: StepStatus;
  sideEffectType: SideEffectType;
  idempotencyKey?: string;
  inputPayload: Record<string, unknown>;
  outputResult?: Record<string, unknown>;
  errorMessage?: string;
  failureCategory?: string;
  retryCount: number;
  maxRetries: number;
  operationState: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionEvent {
  id: string;
  tenantId: string;
  executionId: string;
  workflowId: string;
  eventSeq: number;
  eventType: string;
  correlationId: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface ExecutionCheckpoint {
  id: string;
  executionId: string;
  checkpointNumber: number;
  workflowVersion: string;
  stateSchemaVersion: string;
  stateHash: string;
  workflowState: Record<string, unknown>;
  completedStepIds: string[];
  lastCompletedStepNumber: number;
  createdAt: string;
}

export interface RecoveryPlan {
  id: string;
  executionId: string;
  failureCategory: string;
  recommendedStrategy: string;
  confidence: number;
  explanation: string;
  isPermitted: boolean;
  blockingReasons: string[];
  safeRecoveryBoundaryStepId?: string;
  checkpointToResumeId?: string;
  completedSteps: string[];
  failedSteps: string[];
  pendingSteps: string[];
  actions: Array<{
    id: string;
    actionType: string;
    stepName?: string;
    checkpointId?: string;
    reason: string;
    isDangerous: boolean;
    requiresApproval: boolean;
    estimatedRisk: string;
  }>;
  requiresHumanApproval: boolean;
  remainingRetryBudget: number;
}

export interface ApprovalRequest {
  id: string;
  tenantId: string;
  executionId: string;
  actionType: string;
  description: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedBy: string;
  createdAt: string;
}

export interface RecoveryMetrics {
  totalExecutions: number;
  activeExecutions: number;
  completedExecutions: number;
  failedExecutions: number;
  recoveringExecutions: number;
  compensatedExecutions: number;
  recoverySuccessRate: number;
  pendingApprovals: number;
  totalRetries: number;
  meanTimeToRecoveryMs: number;
  failuresByCategory: Record<string, number>;
}
