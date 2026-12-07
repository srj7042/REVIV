import {
  ApprovalRequest,
  CompensationHandler,
  ExecutionCheckpoint,
  ExecutionEvent,
  ExecutionPolicy,
  ExecutionRecord,
  ExecutionStep,
  OperationIdempotencyRecord,
  RecoveryMetrics,
  RecoveryPlan,
} from './index.js';

export interface CreateExecutionInput {
  tenantId: string;
  workflowId: string;
  workflowVersion?: string;
  stateSchemaVersion?: string;
  correlationId?: string;
  initialState?: Record<string, unknown>;
  maxRetries?: number;
}

export interface RecordStepInput {
  tenantId: string;
  executionId: string;
  stepNumber: number;
  stepName: string;
  toolName?: string;
  sideEffectType?: 'READ_ONLY' | 'IDEMPOTENT_WRITE' | 'NON_IDEMPOTENT_WRITE' | 'IRREVERSIBLE';
  idempotencyKey?: string;
  inputPayload: Record<string, unknown>;
}

export interface RecordStepResultInput {
  tenantId: string;
  executionId: string;
  stepNumber: number;
  outputResult?: Record<string, unknown>;
  errorMessage?: string;
  errorDetails?: Record<string, unknown>;
  isSuccess: boolean;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  actorId: string;
  actorType: 'USER' | 'MCP_CLIENT' | 'SYSTEM' | 'WORKER';
  action: string;
  resourceType: string;
  resourceId: string;
  details: Record<string, unknown>;
  ipAddress?: string;
  timestamp: string;
}

export interface IRevivRepository {
  createExecution(input: CreateExecutionInput): Promise<ExecutionRecord>;
  getExecution(tenantId: string, executionId: string): Promise<ExecutionRecord | null>;
  listExecutions(tenantId: string, options?: { state?: string; limit?: number; offset?: number }): Promise<ExecutionRecord[]>;
  updateExecutionState(
    tenantId: string,
    executionId: string,
    nextState: string,
    expectedVersion?: number,
    metadata?: Partial<ExecutionRecord>
  ): Promise<ExecutionRecord>;

  recordStep(input: RecordStepInput): Promise<ExecutionStep>;
  recordStepResult(input: RecordStepResultInput): Promise<ExecutionStep>;
  updateStep(
    tenantId: string,
    executionId: string,
    stepNumber: number,
    updates: Partial<ExecutionStep>
  ): Promise<ExecutionStep>;
  getStep(tenantId: string, executionId: string, stepNumber: number): Promise<ExecutionStep | null>;
  listSteps(tenantId: string, executionId: string): Promise<ExecutionStep[]>;

  appendEvent(
    tenantId: string,
    executionId: string,
    workflowId: string,
    eventType: string,
    payload: Record<string, unknown>,
    correlationId?: string,
    metadata?: Record<string, unknown>
  ): Promise<ExecutionEvent>;
  getEvents(tenantId: string, executionId: string, limit?: number, offset?: number): Promise<ExecutionEvent[]>;

  createCheckpoint(
    tenantId: string,
    executionId: string,
    workflowState: Record<string, unknown>,
    lastCompletedStepNumber: number,
    metadata?: Record<string, unknown>
  ): Promise<ExecutionCheckpoint>;
  getCheckpoint(tenantId: string, checkpointId: string): Promise<ExecutionCheckpoint | null>;
  listCheckpoints(tenantId: string, executionId: string): Promise<ExecutionCheckpoint[]>;
  getLatestCheckpoint(tenantId: string, executionId: string): Promise<ExecutionCheckpoint | null>;

  getIdempotencyRecord(tenantId: string, idempotencyKey: string): Promise<OperationIdempotencyRecord | null>;
  saveIdempotencyRecord(record: OperationIdempotencyRecord): Promise<void>;

  saveRecoveryPlan(plan: RecoveryPlan): Promise<void>;
  getLatestRecoveryPlan(tenantId: string, executionId: string): Promise<RecoveryPlan | null>;

  registerCompensation(handler: CompensationHandler): Promise<void>;
  listCompensations(tenantId: string, executionId: string): Promise<CompensationHandler[]>;
  updateCompensationStatus(
    tenantId: string,
    handlerId: string,
    status: 'EXECUTING' | 'SUCCEEDED' | 'FAILED',
    errorDetails?: string
  ): Promise<void>;

  createApprovalRequest(
    tenantId: string,
    executionId: string,
    actionType: string,
    description: string,
    riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
    requestedBy: string
  ): Promise<ApprovalRequest>;
  getApprovalRequest(tenantId: string, approvalId: string): Promise<ApprovalRequest | null>;
  listPendingApprovals(tenantId: string): Promise<ApprovalRequest[]>;
  resolveApproval(
    tenantId: string,
    approvalId: string,
    status: 'APPROVED' | 'REJECTED',
    reviewedBy: string,
    reviewComment?: string
  ): Promise<ApprovalRequest>;

  getPolicy(tenantId: string, workflowId?: string): Promise<ExecutionPolicy>;
  setPolicy(policy: ExecutionPolicy): Promise<void>;

  recordAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<AuditLogEntry>;
  listAuditLogs(tenantId: string, limit?: number): Promise<AuditLogEntry[]>;

  getMetrics(tenantId: string): Promise<RecoveryMetrics>;
}
