import { z } from 'zod';

// ==========================================
// Execution States & State Machine
// ==========================================
export const ExecutionStateSchema = z.enum([
  'CREATED',
  'READY',
  'RUNNING',
  'PAUSED',
  'WAITING_APPROVAL',
  'RECOVERING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'COMPENSATING',
  'COMPENSATED',
  'NEEDS_RECONCILIATION',
]);
export type ExecutionState = z.infer<typeof ExecutionStateSchema>;

// ==========================================
// Step Status & Side-Effect Safety
// ==========================================
export const StepStatusSchema = z.enum([
  'PENDING',
  'RUNNING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'SKIPPED',
  'WAITING_RECONCILIATION',
  'COMPENSATING',
  'COMPENSATED',
]);
export type StepStatus = z.infer<typeof StepStatusSchema>;

export const SideEffectTypeSchema = z.enum([
  'READ_ONLY',            // Safe to retry unconditionally
  'IDEMPOTENT_WRITE',      // Safe to retry if external idempotency key is preserved
  'NON_IDEMPOTENT_WRITE',  // Requires reconciliation or approval before retry
  'IRREVERSIBLE',          // Requires explicit confirmation and compensation handler
]);
export type SideEffectType = z.infer<typeof SideEffectTypeSchema>;

export const OperationStateSchema = z.enum([
  'PENDING',
  'EXECUTING',
  'SUCCEEDED',
  'FAILED',
  'UNKNOWN', // In crash window: external invocation made, outcome not yet acknowledged
]);
export type OperationState = z.infer<typeof OperationStateSchema>;

// ==========================================
// Failure Classification (10 Categories)
// ==========================================
export const FailureCategorySchema = z.enum([
  'TRANSIENT_NETWORK',
  'RATE_LIMIT',
  'AUTHENTICATION',
  'AUTHORIZATION',
  'INVALID_TOOL_ARGUMENTS',
  'EXTERNAL_SERVICE_ERROR',
  'TIMEOUT',
  'RESOURCE_EXHAUSTION',
  'APPLICATION_LOGIC_ERROR',
  'UNKNOWN',
]);
export type FailureCategory = z.infer<typeof FailureCategorySchema>;

export interface FailureClassification {
  category: FailureCategory;
  confidence: number; // 0.0 to 1.0
  explanation: string;
  isRetryable: boolean;
  suggestedBackoffMs?: number;
  matchedRule?: string;
  extractedMetadata?: Record<string, unknown>;
}

// ==========================================
// Recovery Strategies & Actions
// ==========================================
export const RecoveryStrategySchema = z.enum([
  'RETRY_IMMEDIATE',
  'RETRY_EXPONENTIAL_BACKOFF',
  'RESUME_FROM_CHECKPOINT',
  'WAIT_EXTERNAL_DEPENDENCY',
  'REQUEST_HUMAN_APPROVAL',
  'ABORT_EXECUTION',
  'EXECUTE_COMPENSATION',
  'ESCALATE',
]);
export type RecoveryStrategy = z.infer<typeof RecoveryStrategySchema>;

export interface RecoveryActionItem {
  id: string;
  actionType: 'RETRY_STEP' | 'RESUME_CHECKPOINT' | 'RUN_COMPENSATION' | 'RECONCILE' | 'ABORT' | 'WAIT_APPROVAL';
  stepId?: string;
  stepName?: string;
  checkpointId?: string;
  targetState?: ExecutionState;
  reason: string;
  isDangerous: boolean;
  requiresApproval: boolean;
  estimatedRisk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  parameters?: Record<string, unknown>;
}

export interface RecoveryPlan {
  id: string;
  executionId: string;
  tenantId: string;
  createdAt: string;
  failureCategory: FailureCategory;
  recommendedStrategy: RecoveryStrategy;
  confidence: number;
  explanation: string;
  isPermitted: boolean;
  blockingReasons: string[];
  safeRecoveryBoundaryStepId?: string;
  checkpointToResumeId?: string;
  completedSteps: string[];
  failedSteps: string[];
  pendingSteps: string[];
  actions: RecoveryActionItem[];
  requiresHumanApproval: boolean;
  estimatedRetryCount: number;
  remainingRetryBudget: number;
}

// ==========================================
// Execution Journal & Events
// ==========================================
export const EventTypeSchema = z.enum([
  'EXECUTION_CREATED',
  'EXECUTION_READY',
  'EXECUTION_STARTED',
  'STEP_RECORDED',
  'STEP_STARTED',
  'STEP_COMPLETED',
  'STEP_FAILED',
  'CHECKPOINT_CREATED',
  'FAILURE_CLASSIFIED',
  'RECOVERY_PLAN_GENERATED',
  'RECOVERY_STARTED',
  'STEP_RETRIED',
  'COMPENSATION_REGISTERED',
  'COMPENSATION_STARTED',
  'COMPENSATION_COMPLETED',
  'APPROVAL_REQUESTED',
  'APPROVAL_GRANTED',
  'APPROVAL_REJECTED',
  'RECONCILIATION_REQUIRED',
  'RECONCILIATION_COMPLETED',
  'EXECUTION_PAUSED',
  'EXECUTION_RESUMED',
  'EXECUTION_CANCELLED',
  'EXECUTION_COMPLETED',
]);
export type EventType = z.infer<typeof EventTypeSchema>;

export interface ExecutionEvent {
  id: string;
  tenantId: string;
  executionId: string;
  workflowId: string;
  eventSeq: number;
  eventType: EventType;
  correlationId: string;
  timestamp: string;
  payload: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

// ==========================================
// Execution Models
// ==========================================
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
  externalOperationId?: string;
  inputPayload: Record<string, unknown>;
  outputResult?: Record<string, unknown>;
  errorMessage?: string;
  errorDetails?: Record<string, unknown>;
  failureCategory?: FailureCategory;
  retryCount: number;
  maxRetries: number;
  startedAt?: string;
  completedAt?: string;
  operationState: OperationState;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionCheckpoint {
  id: string;
  executionId: string;
  tenantId: string;
  checkpointNumber: number;
  workflowVersion: string;
  stateSchemaVersion: string;
  stateHash: string; // SHA-256 of snapshot
  workflowState: Record<string, unknown>;
  completedStepIds: string[];
  lastCompletedStepNumber: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ExecutionRecord {
  id: string;
  tenantId: string;
  workflowId: string;
  workflowVersion: string;
  stateSchemaVersion: string;
  correlationId: string;
  state: ExecutionState;
  stateVersion: number; // For optimistic concurrency
  currentStepNumber: number;
  totalSteps?: number;
  retryCount: number;
  maxRetries: number;
  currentStateSnapshot: Record<string, unknown>;
  latestCheckpointId?: string;
  failureReason?: string;
  failureCategory?: FailureCategory;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// Idempotency Record
// ==========================================
export interface OperationIdempotencyRecord {
  id: string;
  tenantId: string;
  idempotencyKey: string;
  executionId: string;
  stepId: string;
  operationName: string;
  operationState: OperationState;
  requestHash: string;
  responsePayload?: Record<string, unknown>;
  lockedAt?: string;
  expiresAt: string;
  reconciliationRequired: boolean;
  reconciliationHandler?: string;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// Compensation Handler
// ==========================================
export interface CompensationHandler {
  id: string;
  tenantId: string;
  executionId: string;
  stepId: string;
  stepNumber: number;
  actionName: string;
  handlerType: 'API_CALL' | 'TOOL_INVOCATION' | 'CUSTOM_SCRIPT' | 'MANUAL';
  targetEndpointOrTool: string;
  compensationPayload: Record<string, unknown>;
  status: 'PENDING' | 'EXECUTING' | 'SUCCEEDED' | 'FAILED';
  executedAt?: string;
  errorDetails?: string;
  createdAt: string;
}

// ==========================================
// Approval Requests
// ==========================================
export interface ApprovalRequest {
  id: string;
  tenantId: string;
  executionId: string;
  recoveryPlanId?: string;
  stepId?: string;
  requestedBy: string;
  actionType: string;
  description: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewComment?: string;
  createdAt: string;
}

// ==========================================
// Policy Definitions
// ==========================================
export interface ExecutionPolicy {
  id: string;
  tenantId: string;
  workflowId?: string; // null means tenant default
  maxRetries: number;
  initialBackoffMs: number;
  maxBackoffMs: number;
  backoffMultiplier: number;
  jitterRatio: number;
  stepTimeoutSeconds: number;
  circuitBreakerThreshold: number; // Consecutive failures to trip
  circuitBreakerResetSeconds: number;
  requireApprovalForNonIdempotentRetry: boolean;
  requireApprovalForIrreversibleActions: boolean;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// Metrics Summary
// ==========================================
export interface RecoveryMetrics {
  totalExecutions: number;
  activeExecutions: number;
  completedExecutions: number;
  failedExecutions: number;
  recoveringExecutions: number;
  compensatedExecutions: number;
  recoverySuccessRate: number; // percentage
  pendingApprovals: number;
  totalRetries: number;
  meanTimeToRecoveryMs: number;
  failuresByCategory: Record<FailureCategory, number>;
}
