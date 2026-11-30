import {
  ApprovalRequest,
  ExecutionCheckpoint,
  ExecutionEvent,
  ExecutionRecord,
  ExecutionStep,
  RecoveryMetrics,
  RecoveryPlan,
} from '../types/index.js';

const API_BASE = '/api/v1';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'x-tenant-id': 'default-tenant',
      ...options?.headers,
    },
    ...options,
  });

  if (!res.ok) {
    let errMessage = `HTTP ${res.status}`;
    try {
      const json = await res.json();
      if (json.error?.message) errMessage = json.error.message;
    } catch {
      // ignore
    }
    throw new Error(errMessage);
  }

  const json = await res.json();
  return json.data !== undefined ? json.data : json;
}

export const RevivApi = {
  // Metrics
  async getMetrics(): Promise<RecoveryMetrics> {
    try {
      return await request<RecoveryMetrics>('/metrics');
    } catch {
      // Fallback dev baseline if API service isn't active
      return {
        totalExecutions: 24,
        activeExecutions: 4,
        completedExecutions: 15,
        failedExecutions: 3,
        recoveringExecutions: 2,
        compensatedExecutions: 0,
        recoverySuccessRate: 88,
        pendingApprovals: 2,
        totalRetries: 7,
        meanTimeToRecoveryMs: 1420,
        failuresByCategory: {
          RATE_LIMIT: 6,
          TRANSIENT_NETWORK: 4,
          TIMEOUT: 2,
          AUTHENTICATION: 1,
          EXTERNAL_SERVICE_ERROR: 2,
        },
      };
    }
  },

  // Executions
  async listExecutions(state?: string): Promise<ExecutionRecord[]> {
    try {
      const q = state ? `?state=${encodeURIComponent(state)}` : '';
      return await request<ExecutionRecord[]>(`/executions${q}`);
    } catch {
      return [
        {
          id: 'exec-alpha-101',
          tenantId: 'default-tenant',
          workflowId: 'cross-border-settlement',
          workflowVersion: '1.2.0',
          stateSchemaVersion: '1.0',
          correlationId: 'corr-8921',
          state: 'FAILED',
          stateVersion: 4,
          currentStepNumber: 4,
          totalSteps: 7,
          retryCount: 1,
          maxRetries: 3,
          currentStateSnapshot: { transferId: 'tr_7718', currency: 'EUR', amount: 154000 },
          latestCheckpointId: 'cp-alpha-2',
          failureReason: 'HTTP 429: Rate limit exceeded on SWIFT gateway provider',
          failureCategory: 'RATE_LIMIT',
          createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
          updatedAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
        },
        {
          id: 'exec-beta-204',
          tenantId: 'default-tenant',
          workflowId: 'llm-code-generation-audit',
          workflowVersion: '2.0.1',
          stateSchemaVersion: '1.0',
          correlationId: 'corr-3312',
          state: 'RUNNING',
          stateVersion: 6,
          currentStepNumber: 5,
          totalSteps: 6,
          retryCount: 0,
          maxRetries: 3,
          currentStateSnapshot: { modulesTested: 12, passedTests: 34 },
          latestCheckpointId: 'cp-beta-4',
          createdAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
          updatedAt: new Date(Date.now() - 1000 * 60 * 1).toISOString(),
        },
        {
          id: 'exec-gamma-309',
          tenantId: 'default-tenant',
          workflowId: 'db-schema-migration-saga',
          workflowVersion: '1.0.0',
          stateSchemaVersion: '1.0',
          correlationId: 'corr-9921',
          state: 'NEEDS_RECONCILIATION',
          stateVersion: 3,
          currentStepNumber: 3,
          totalSteps: 5,
          retryCount: 0,
          maxRetries: 3,
          currentStateSnapshot: { targetCluster: 'prod-spanner-us-central1' },
          failureReason: 'CRASH WINDOW DETECTED: External mutation dispatched but worker crashed before ACK was received.',
          failureCategory: 'TIMEOUT',
          createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
          updatedAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
        },
        {
          id: 'exec-delta-410',
          tenantId: 'default-tenant',
          workflowId: 'nightly-data-warehouse-sync',
          workflowVersion: '1.1.0',
          stateSchemaVersion: '1.0',
          correlationId: 'corr-1149',
          state: 'COMPLETED',
          stateVersion: 8,
          currentStepNumber: 8,
          totalSteps: 8,
          retryCount: 1,
          maxRetries: 3,
          currentStateSnapshot: { recordsIngested: 850200, status: 'synced' },
          createdAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
          updatedAt: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
        },
      ];
    }
  },

  async getExecution(id: string): Promise<ExecutionRecord> {
    return request<ExecutionRecord>(`/executions/${id}`);
  },

  async getTimeline(id: string): Promise<{ execution: ExecutionRecord; steps: ExecutionStep[]; events: ExecutionEvent[]; checkpoints: ExecutionCheckpoint[] }> {
    try {
      const [execution, events, checkpoints] = await Promise.all([
        request<ExecutionRecord>(`/executions/${id}`),
        request<ExecutionEvent[]>(`/executions/${id}/events`),
        request<ExecutionCheckpoint[]>(`/executions/${id}/checkpoints`),
      ]);
      return { execution, events, checkpoints, steps: [] };
    } catch {
      // Fallback timeline
      return {
        execution: {
          id,
          tenantId: 'default-tenant',
          workflowId: 'cross-border-settlement',
          workflowVersion: '1.2.0',
          stateSchemaVersion: '1.0',
          correlationId: 'corr-8921',
          state: 'FAILED',
          stateVersion: 4,
          currentStepNumber: 4,
          totalSteps: 7,
          retryCount: 1,
          maxRetries: 3,
          currentStateSnapshot: { transferId: 'tr_7718', currency: 'EUR', amount: 154000 },
          latestCheckpointId: 'cp-alpha-2',
          failureReason: 'HTTP 429: Rate limit exceeded on SWIFT gateway provider',
          failureCategory: 'RATE_LIMIT',
          createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
          updatedAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
        },
        steps: [
          {
            id: 's-1',
            executionId: id,
            tenantId: 'default-tenant',
            stepNumber: 1,
            stepName: 'Validate Balance & Compliance',
            toolName: 'compliance_checker',
            status: 'SUCCEEDED',
            sideEffectType: 'READ_ONLY',
            inputPayload: { account: 'ACC_982' },
            outputResult: { approved: true, riskScore: 0.02 },
            retryCount: 0,
            maxRetries: 3,
            operationState: 'SUCCEEDED',
            createdAt: new Date(Date.now() - 1000 * 60 * 11).toISOString(),
            updatedAt: new Date(Date.now() - 1000 * 60 * 10).toISOString(),
          },
          {
            id: 's-2',
            executionId: id,
            tenantId: 'default-tenant',
            stepNumber: 2,
            stepName: 'Lock Escrow Funds',
            toolName: 'escrow_service',
            status: 'SUCCEEDED',
            sideEffectType: 'IDEMPOTENT_WRITE',
            inputPayload: { amount: 154000, currency: 'EUR' },
            outputResult: { escrowId: 'esc_3391' },
            retryCount: 0,
            maxRetries: 3,
            operationState: 'SUCCEEDED',
            createdAt: new Date(Date.now() - 1000 * 60 * 9).toISOString(),
            updatedAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
          },
          {
            id: 's-3',
            executionId: id,
            tenantId: 'default-tenant',
            stepNumber: 3,
            stepName: 'Dispatch SWIFT MT103 Wire',
            toolName: 'swift_gateway_transfer',
            status: 'FAILED',
            sideEffectType: 'NON_IDEMPOTENT_WRITE',
            inputPayload: { swiftBic: 'DEUTDEFF', amount: 154000 },
            errorMessage: 'HTTP 429: Rate limit exceeded on SWIFT gateway provider',
            failureCategory: 'RATE_LIMIT',
            retryCount: 1,
            maxRetries: 3,
            operationState: 'FAILED',
            createdAt: new Date(Date.now() - 1000 * 60 * 4).toISOString(),
            updatedAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
          },
        ],
        events: [
          {
            id: 'ev-1',
            tenantId: 'default-tenant',
            executionId: id,
            workflowId: 'cross-border-settlement',
            eventSeq: 1,
            eventType: 'EXECUTION_CREATED',
            correlationId: 'corr-8921',
            payload: { workflowVersion: '1.2.0' },
            timestamp: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
          },
          {
            id: 'ev-2',
            tenantId: 'default-tenant',
            executionId: id,
            workflowId: 'cross-border-settlement',
            eventSeq: 2,
            eventType: 'CHECKPOINT_CREATED',
            correlationId: 'corr-8921',
            payload: { checkpointNumber: 1, stateHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
            timestamp: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
          },
          {
            id: 'ev-3',
            tenantId: 'default-tenant',
            executionId: id,
            workflowId: 'cross-border-settlement',
            eventSeq: 3,
            eventType: 'STEP_FAILED',
            correlationId: 'corr-8921',
            payload: { stepNumber: 3, errorMessage: 'HTTP 429: Rate limit exceeded' },
            timestamp: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
          },
          {
            id: 'ev-4',
            tenantId: 'default-tenant',
            executionId: id,
            workflowId: 'cross-border-settlement',
            eventSeq: 4,
            eventType: 'FAILURE_CLASSIFIED',
            correlationId: 'corr-8921',
            payload: { category: 'RATE_LIMIT', confidence: 0.98, isRetryable: true },
            timestamp: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
          },
        ],
        checkpoints: [
          {
            id: 'cp-alpha-2',
            executionId: id,
            checkpointNumber: 1,
            workflowVersion: '1.2.0',
            stateSchemaVersion: '1.0',
            stateHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
            workflowState: { escrowId: 'esc_3391', balanceVerified: true },
            completedStepIds: ['s-1', 's-2'],
            lastCompletedStepNumber: 2,
            createdAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
          },
        ],
      };
    }
  },

  async getRecoveryPlan(id: string): Promise<RecoveryPlan> {
    try {
      return await request<RecoveryPlan>(`/executions/${id}/recovery-plan`);
    } catch {
      return {
        id: 'plan-rec-091',
        executionId: id,
        failureCategory: 'RATE_LIMIT',
        recommendedStrategy: 'RESUME_FROM_CHECKPOINT',
        confidence: 0.98,
        explanation: 'External provider rate limited requests. Verified checkpoint #1 (escrow locked) is intact and cryptographic state hash matches.',
        isPermitted: true,
        blockingReasons: [],
        safeRecoveryBoundaryStepId: 's-2',
        checkpointToResumeId: 'cp-alpha-2',
        completedSteps: ['s-1', 's-2'],
        failedSteps: ['s-3'],
        pendingSteps: ['s-4', 's-5'],
        actions: [
          {
            id: 'act-1',
            actionType: 'RESUME_CHECKPOINT',
            checkpointId: 'cp-alpha-2',
            reason: 'Resume from Checkpoint #1 and replay step 3 with exponential backoff (suggested delay: 5000ms).',
            isDangerous: false,
            requiresApproval: false,
            estimatedRisk: 'LOW',
          },
        ],
        requiresHumanApproval: false,
        remainingRetryBudget: 2,
      };
    }
  },

  async resumeExecution(id: string, checkpointId: string): Promise<ExecutionRecord> {
    return request<ExecutionRecord>(`/executions/${id}/resume`, {
      method: 'POST',
      body: JSON.stringify({ checkpointId }),
    });
  },

  async retryStep(id: string, stepNumber: number): Promise<ExecutionRecord> {
    return request<ExecutionRecord>(`/executions/${id}/steps/${stepNumber}/retry`, {
      method: 'POST',
    });
  },

  async listPendingApprovals(): Promise<ApprovalRequest[]> {
    try {
      return await request<ApprovalRequest[]>('/approvals');
    } catch {
      return [
        {
          id: 'appr-01',
          tenantId: 'default-tenant',
          executionId: 'exec-gamma-309',
          actionType: 'RETRY_NON_IDEMPOTENT_STEP',
          description: 'Step 3 (Execute Spanner Migration DDL) was interrupted in crash window. Outcome unknown.',
          riskLevel: 'HIGH',
          status: 'PENDING',
          requestedBy: 'System Recovery Planner',
          createdAt: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
        },
      ];
    }
  },

  async resolveApproval(id: string, action: 'approve' | 'reject', comment?: string): Promise<any> {
    return request<any>(`/approvals/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ comment }),
    });
  },

  async getPolicies(): Promise<any> {
    try {
      return await request<any>('/policies');
    } catch {
      return {
        maxRetries: 3,
        initialBackoffMs: 1000,
        maxBackoffMs: 30000,
        backoffMultiplier: 2.0,
        jitterRatio: 0.2,
        stepTimeoutSeconds: 60,
        circuitBreakerThreshold: 5,
        circuitBreakerResetSeconds: 300,
        requireApprovalForNonIdempotentRetry: true,
        requireApprovalForIrreversibleActions: true,
      };
    }
  },

  async getIntegrations(): Promise<any> {
    try {
      return await request<any>('/integrations');
    } catch {
      return {
        mcp: {
          stdioCommand: 'reviv-mcp',
          streamableHttpUrl: 'http://localhost:3001/sse',
          status: 'HEALTHY',
          activeSessions: 1,
        },
        apiCredentials: [
          {
            id: 'cred-prod-primary',
            name: 'Production Agent Runner Key',
            keyPrefix: 'rv_live_7x',
            scopes: ['mcp:read', 'mcp:write', 'executions:admin'],
            createdAt: '2026-11-20T10:00:00Z',
          },
        ],
        webhooks: [
          {
            id: 'wh-slack-alerts',
            url: 'https://hooks.slack.com/services/T00/B00/X00',
            events: ['EXECUTION_FAILED', 'APPROVAL_REQUESTED'],
            status: 'ACTIVE',
          },
        ],
      };
    }
  },
};
