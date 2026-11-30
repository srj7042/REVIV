import { createHash, randomUUID } from 'node:crypto';
import { OperationIdempotencyRecord, OperationState, SideEffectType } from '../types/index.js';

export interface RegisterOperationParams {
  tenantId: string;
  executionId: string;
  stepId: string;
  operationName: string;
  sideEffectType: SideEffectType;
  providedIdempotencyKey?: string;
  requestPayload: Record<string, unknown>;
  ttlSeconds?: number;
}

export class IdempotencyManager {
  /**
   * Derive a stable deterministic idempotency key if not explicitly supplied.
   */
  public static generateKey(
    tenantId: string,
    workflowId: string,
    executionId: string,
    stepNumber: number,
    payload: Record<string, unknown>
  ): string {
    const payloadHash = createHash('sha256')
      .update(JSON.stringify(payload))
      .digest('hex')
      .slice(0, 16);
    return `reviv_idem_${tenantId.slice(0, 8)}_${workflowId.slice(0, 8)}_${stepNumber}_${payloadHash}`;
  }

  /**
   * Create an initial OperationIdempotencyRecord in EXECUTING state with a lease lock.
   */
  public static createExecutingRecord(params: RegisterOperationParams): OperationIdempotencyRecord {
    const requestHash = createHash('sha256')
      .update(JSON.stringify(params.requestPayload))
      .digest('hex');

    const ttl = params.ttlSeconds ?? 3600; // Default 1 hour TTL
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttl * 1000).toISOString();

    const idempotencyKey =
      params.providedIdempotencyKey ||
      `idem_${params.tenantId.slice(0, 8)}_${params.stepId.slice(0, 8)}_${requestHash.slice(0, 12)}`;

    return {
      id: randomUUID(),
      tenantId: params.tenantId,
      idempotencyKey,
      executionId: params.executionId,
      stepId: params.stepId,
      operationName: params.operationName,
      operationState: 'EXECUTING',
      requestHash,
      lockedAt: now.toISOString(),
      expiresAt,
      reconciliationRequired: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
  }

  /**
   * Check if it is safe to execute or retry based on current idempotency record state.
   */
  public static evaluateExecutionSafety(
    record: OperationIdempotencyRecord | null,
    sideEffectType: SideEffectType,
    requestPayload: Record<string, unknown>
  ): {
    canExecute: boolean;
    cachedResponse?: Record<string, unknown>;
    requiresReconciliation: boolean;
    reason: string;
  } {
    if (!record) {
      // First time operation, safe to proceed
      return {
        canExecute: true,
        requiresReconciliation: false,
        reason: 'No previous record found. Safe to proceed.',
      };
    }

    const currentHash = createHash('sha256').update(JSON.stringify(requestPayload)).digest('hex');
    if (record.requestHash !== currentHash) {
      return {
        canExecute: false,
        requiresReconciliation: false,
        reason: 'Idempotency key reused with different request payload (hash mismatch). Rejecting to prevent corruption.',
      };
    }

    // If already succeeded, return cached response
    if (record.operationState === 'SUCCEEDED' && record.responsePayload) {
      return {
        canExecute: false,
        cachedResponse: record.responsePayload,
        requiresReconciliation: false,
        reason: 'Operation already completed successfully. Returning cached response without duplicate side effects.',
      };
    }

    // If failed, check if side effect is retryable
    if (record.operationState === 'FAILED') {
      if (sideEffectType === 'READ_ONLY' || sideEffectType === 'IDEMPOTENT_WRITE') {
        return {
          canExecute: true,
          requiresReconciliation: false,
          reason: `Operation previously failed. ${sideEffectType} is safe to retry.`,
        };
      }
      return {
        canExecute: false,
        requiresReconciliation: true,
        reason: `Operation previously failed with ${sideEffectType}. Requires reconciliation or human approval before retry.`,
      };
    }

    // In Crash Window: Record is EXECUTING or UNKNOWN
    if (record.operationState === 'EXECUTING' || record.operationState === 'UNKNOWN') {
      if (sideEffectType === 'READ_ONLY') {
        return {
          canExecute: true,
          requiresReconciliation: false,
          reason: 'Previous attempt was interrupted in crash window. READ_ONLY operation is safe to re-execute.',
        };
      }

      // Non-idempotent or unknown write in crash window
      return {
        canExecute: false,
        requiresReconciliation: true,
        reason: `CRASH WINDOW DETECTED: Operation outcome is ${record.operationState} for ${sideEffectType}. Re-running may duplicate irreversible real-world side effects. Reconciliation required.`,
      };
    }

    return {
      canExecute: false,
      requiresReconciliation: true,
      reason: `Unhandled operation state: ${record.operationState}`,
    };
  }
}
