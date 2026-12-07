import { describe, expect, it } from 'vitest';
import {
  CheckpointEngine,
  CompensationManager,
  ExecutionJournalManager,
  ExecutionStateMachine,
  FailureClassifier,
  IdempotencyManager,
  InvalidStateTransitionError,
  PolicyEngine,
  RecoveryPlanner,
} from '../src/index.js';

describe('ExecutionStateMachine', () => {
  it('allows valid state transitions', () => {
    expect(ExecutionStateMachine.canTransition('CREATED', 'READY')).toBe(true);
    expect(ExecutionStateMachine.canTransition('READY', 'RUNNING')).toBe(true);
    expect(ExecutionStateMachine.canTransition('RUNNING', 'FAILED')).toBe(true);
    expect(ExecutionStateMachine.canTransition('FAILED', 'RECOVERING')).toBe(true);
    expect(ExecutionStateMachine.canTransition('RECOVERING', 'RUNNING')).toBe(true);
    expect(ExecutionStateMachine.canTransition('RUNNING', 'COMPLETED')).toBe(true);
  });

  it('rejects illegal state transitions and throws typed errors', () => {
    expect(ExecutionStateMachine.canTransition('CREATED', 'RUNNING')).toBe(false);
    expect(ExecutionStateMachine.canTransition('COMPLETED', 'RUNNING')).toBe(false);
    expect(ExecutionStateMachine.canTransition('CANCELLED', 'RECOVERING')).toBe(false);

    expect(() => {
      ExecutionStateMachine.assertTransition('CREATED', 'COMPLETED', 'exec-123', 'Cannot skip to completed');
    }).toThrow(InvalidStateTransitionError);
  });

  it('identifies terminal states correctly', () => {
    expect(ExecutionStateMachine.isTerminal('COMPLETED')).toBe(true);
    expect(ExecutionStateMachine.isTerminal('CANCELLED')).toBe(true);
    expect(ExecutionStateMachine.isTerminal('COMPENSATED')).toBe(true);
    expect(ExecutionStateMachine.isTerminal('RUNNING')).toBe(false);
  });
});

describe('CheckpointEngine', () => {
  it('generates consistent SHA-256 hash regardless of object key order and omits undefined keys', () => {
    const stateA = { b: 2, a: 1, unused: undefined, c: { y: 'hello', x: 'world' } };
    const stateB = { a: 1, c: { x: 'world', y: 'hello' }, b: 2 };

    const hashA = CheckpointEngine.computeStateHash(stateA);
    const hashB = CheckpointEngine.computeStateHash(stateB);
    expect(hashA).toBe(hashB);
    expect(() => JSON.parse(CheckpointEngine.canonicalJson(stateA))).not.toThrow();
  });

  it('validates checkpoint cryptographic integrity', () => {
    const checkpoint = CheckpointEngine.createCheckpoint({
      executionId: 'exec-1',
      tenantId: 'tenant-1',
      checkpointNumber: 1,
      workflowVersion: '1.0.0',
      stateSchemaVersion: '1.0',
      workflowState: { processedCount: 42, lastCustomer: 'cust_abc' },
      completedStepIds: ['step-1', 'step-2'],
      lastCompletedStepNumber: 2,
    });

    const check = CheckpointEngine.validateIntegrity(checkpoint);
    expect(check.valid).toBe(true);

    // Tampered checkpoint
    const tampered = { ...checkpoint, workflowState: { ...checkpoint.workflowState, processedCount: 999 } };
    const tamperedCheck = CheckpointEngine.validateIntegrity(tampered);
    expect(tamperedCheck.valid).toBe(false);
  });

  it('evaluates schema and workflow version compatibility', () => {
    const cp = CheckpointEngine.createCheckpoint({
      executionId: 'exec-1',
      tenantId: 'tenant-1',
      checkpointNumber: 1,
      workflowVersion: '1.2.0',
      stateSchemaVersion: '2.0',
      workflowState: { foo: 'bar' },
      completedStepIds: [],
      lastCompletedStepNumber: 0,
    });

    expect(CheckpointEngine.validateCompatibility(cp, '1.3.0', '2.0').compatible).toBe(true);
    expect(CheckpointEngine.validateCompatibility(cp, '1.3.0', '3.0').compatible).toBe(false);
    expect(CheckpointEngine.validateCompatibility(cp, '2.0.0', '2.0').compatible).toBe(false);
  });
});

describe('FailureClassifier', () => {
  it('classifies rate limit errors and extracts retry-after', () => {
    const res = FailureClassifier.classify('API returned HTTP 429: Rate limit exceeded, slow down', {
      statusCode: 429,
      responseBody: { retry_after: 10 },
    });
    expect(res.category).toBe('RATE_LIMIT');
    expect(res.isRetryable).toBe(true);
    expect(res.suggestedBackoffMs).toBe(10000);
  });

  it('classifies transient network errors', () => {
    const res = FailureClassifier.classify(new Error('connect ECONNRESET 10.0.0.1:443'));
    expect(res.category).toBe('TRANSIENT_NETWORK');
    expect(res.isRetryable).toBe(true);
  });

  it('classifies authentication errors as non-retryable', () => {
    const res = FailureClassifier.classify('Unauthorized: Invalid bearer token or JWT expired', {
      statusCode: 401,
    });
    expect(res.category).toBe('AUTHENTICATION');
    expect(res.isRetryable).toBe(false);
  });

  it('NEVER marks unknown failures as automatically retryable', () => {
    const res = FailureClassifier.classify('Something completely bizarre happened in quantum storage');
    expect(res.category).toBe('UNKNOWN');
    expect(res.isRetryable).toBe(false);
  });
});

describe('IdempotencyManager', () => {
  it('prevents duplicate executions and returns cached response for succeeded operations', () => {
    const record = IdempotencyManager.createExecutingRecord({
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      stepId: 'step-1',
      operationName: 'charge_card',
      sideEffectType: 'NON_IDEMPOTENT_WRITE',
      requestPayload: { amount: 5000, currency: 'USD' },
    });

    // Mark succeeded with response
    record.operationState = 'SUCCEEDED';
    record.responsePayload = { chargeId: 'ch_12345', status: 'paid' };

    const evaluation = IdempotencyManager.evaluateExecutionSafety(
      record,
      'NON_IDEMPOTENT_WRITE',
      { amount: 5000, currency: 'USD' }
    );

    expect(evaluation.canExecute).toBe(false);
    expect(evaluation.cachedResponse).toEqual({ chargeId: 'ch_12345', status: 'paid' });
    expect(evaluation.requiresReconciliation).toBe(false);
  });

  it('detects crash window and blocks blind re-execution of non-idempotent operations', () => {
    const record = IdempotencyManager.createExecutingRecord({
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      stepId: 'step-1',
      operationName: 'send_wire_transfer',
      sideEffectType: 'NON_IDEMPOTENT_WRITE',
      requestPayload: { recipient: 'ACME', amount: 100000 },
    });

    // State is EXECUTING or UNKNOWN due to crash
    const evaluation = IdempotencyManager.evaluateExecutionSafety(
      record,
      'NON_IDEMPOTENT_WRITE',
      { recipient: 'ACME', amount: 100000 }
    );

    expect(evaluation.canExecute).toBe(false);
    expect(evaluation.requiresReconciliation).toBe(true);
    expect(evaluation.reason).toContain('CRASH WINDOW DETECTED');
  });

  it('permits retry for READ_ONLY operations even in crash window', () => {
    const record = IdempotencyManager.createExecutingRecord({
      tenantId: 'tenant-1',
      executionId: 'exec-1',
      stepId: 'step-1',
      operationName: 'query_account_balance',
      sideEffectType: 'READ_ONLY',
      requestPayload: { accountId: 'acc_99' },
    });

    const evaluation = IdempotencyManager.evaluateExecutionSafety(
      record,
      'READ_ONLY',
      { accountId: 'acc_99' }
    );

    expect(evaluation.canExecute).toBe(true);
    expect(evaluation.requiresReconciliation).toBe(false);
  });

  it('uses canonical hashing for key-order invariance and scopes keys per executionId', () => {
    const k1 = IdempotencyManager.generateKey('tenant-1', 'wf-1', 'exec-1111', 1, { a: 1, b: 2 });
    const k2 = IdempotencyManager.generateKey('tenant-1', 'wf-1', 'exec-1111', 1, { b: 2, a: 1 });
    const kOtherExec = IdempotencyManager.generateKey('tenant-1', 'wf-1', 'exec-2222', 1, { a: 1, b: 2 });

    expect(k1).toBe(k2);
    expect(k1).not.toBe(kOtherExec);

    const record = IdempotencyManager.createExecutingRecord({
      tenantId: 'tenant-1',
      executionId: 'exec-1111',
      stepId: 'step-1',
      operationName: 'charge_card',
      sideEffectType: 'IDEMPOTENT_WRITE',
      requestPayload: { amount: 100, currency: 'USD' },
    });
    record.operationState = 'SUCCEEDED';
    record.responsePayload = { ok: true };

    const safety = IdempotencyManager.evaluateExecutionSafety(record, 'IDEMPOTENT_WRITE', {
      currency: 'USD',
      amount: 100,
    });
    expect(safety.cachedResponse).toEqual({ ok: true });
  });
});

describe('RecoveryPlanner', () => {
  it('generates a recovery plan resuming from verified checkpoint', () => {
    const cp = CheckpointEngine.createCheckpoint({
      executionId: 'exec-1',
      tenantId: 'tenant-1',
      checkpointNumber: 2,
      workflowVersion: '1.0.0',
      stateSchemaVersion: '1.0',
      workflowState: { processedRecords: 100 },
      completedStepIds: ['step-1', 'step-2'],
      lastCompletedStepNumber: 2,
    });

    const plan = RecoveryPlanner.generatePlan({
      execution: {
        id: 'exec-1',
        tenantId: 'tenant-1',
        workflowId: 'wf-etl',
        workflowVersion: '1.0.0',
        stateSchemaVersion: '1.0',
        correlationId: 'corr-1',
        state: 'FAILED',
        stateVersion: 3,
        currentStepNumber: 3,
        retryCount: 1,
        maxRetries: 3,
        currentStateSnapshot: { processedRecords: 100 },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      steps: [
        {
          id: 'step-1',
          executionId: 'exec-1',
          tenantId: 'tenant-1',
          stepNumber: 1,
          stepName: 'Extract',
          status: 'SUCCEEDED',
          sideEffectType: 'READ_ONLY',
          inputPayload: {},
          retryCount: 0,
          maxRetries: 3,
          operationState: 'SUCCEEDED',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'step-2',
          executionId: 'exec-1',
          tenantId: 'tenant-1',
          stepNumber: 2,
          stepName: 'Transform',
          status: 'SUCCEEDED',
          sideEffectType: 'READ_ONLY',
          inputPayload: {},
          retryCount: 0,
          maxRetries: 3,
          operationState: 'SUCCEEDED',
          createdAt: '',
          updatedAt: '',
        },
        {
          id: 'step-3',
          executionId: 'exec-1',
          tenantId: 'tenant-1',
          stepNumber: 3,
          stepName: 'Load',
          status: 'FAILED',
          sideEffectType: 'IDEMPOTENT_WRITE',
          inputPayload: {},
          retryCount: 1,
          maxRetries: 3,
          operationState: 'FAILED',
          createdAt: '',
          updatedAt: '',
        },
      ],
      latestCheckpoint: cp,
      policy: PolicyEngine.DEFAULT_POLICY,
      failureClassification: {
        category: 'TRANSIENT_NETWORK',
        confidence: 0.9,
        explanation: 'Network socket reset',
        isRetryable: true,
      },
    });

    expect(plan.isPermitted).toBe(true);
    expect(plan.recommendedStrategy).toBe('RESUME_FROM_CHECKPOINT');
    expect(plan.checkpointToResumeId).toBe(cp.id);
    expect(plan.actions.length).toBeGreaterThan(0);
    expect(plan.actions[0].actionType).toBe('RESUME_CHECKPOINT');
  });
});

describe('CompensationManager', () => {
  it('orders compensation handlers in reverse Saga sequence (LIFO)', () => {
    const h1 = CompensationManager.registerHandler({
      tenantId: 't-1',
      executionId: 'e-1',
      stepId: 's-1',
      stepNumber: 1,
      actionName: 'reserve_seat',
      handlerType: 'API_CALL',
      targetEndpointOrTool: '/seats/release',
      compensationPayload: { seatId: '14A' },
    });

    const h2 = CompensationManager.registerHandler({
      tenantId: 't-1',
      executionId: 'e-1',
      stepId: 's-2',
      stepNumber: 2,
      actionName: 'charge_card',
      handlerType: 'API_CALL',
      targetEndpointOrTool: '/payments/refund',
      compensationPayload: { chargeId: 'ch_999' },
    });

    const ordered = CompensationManager.orderForCompensation([h1, h2]);
    expect(ordered[0].stepNumber).toBe(2);
    expect(ordered[1].stepNumber).toBe(1);
    expect(ordered[0].actionName).toBe('charge_card');
  });
});

describe('ExecutionJournalManager', () => {
  it('enforces monotonic sequence numbering', () => {
    const e1 = ExecutionJournalManager.createEvent({
      tenantId: 't-1',
      executionId: 'e-1',
      workflowId: 'wf-1',
      eventType: 'EXECUTION_CREATED',
      payload: {},
    });
    expect(e1.eventSeq).toBe(1);

    const e2 = ExecutionJournalManager.createEvent({
      tenantId: 't-1',
      executionId: 'e-1',
      workflowId: 'wf-1',
      eventType: 'EXECUTION_STARTED',
      payload: {},
      previousSequence: e1.eventSeq,
    });
    expect(e2.eventSeq).toBe(2);

    expect(ExecutionJournalManager.validateEventSequence([e1, e2])).toBe(true);
  });
});
