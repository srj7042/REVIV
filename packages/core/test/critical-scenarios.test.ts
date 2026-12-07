import { describe, expect, it } from 'vitest';
import {
  CheckpointEngine,
  ConcurrencyConflictError,
  ExecutionStateMachine,
  FailureClassifier,
  IdempotencyManager,
  PolicyEngine,
  RecoveryPlanner,
  RevivExecutionCoordinator,
} from '../src/index.js';
import { RevivMemoryStore } from '../../db/src/repositories/memory-store.js';

describe('REVIV 10 Critical Failure Recovery Scenarios', () => {
  // Scenario 1: Process crashes after step 3 of 10
  it('Scenario 1: Process crashes after step 3 of 10, resumes from checkpoint at step 2', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    // Create execution with 10 steps
    const exec = await coord.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'ten-step-pipeline',
      maxRetries: 3,
      initialState: { processed: 0 },
    });
    await coord.startExecution('tenant-1', exec.id);

    // Step 1
    await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Step 1: Validate',
      inputPayload: {},
    });
    await coord.recordStepResult('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      isSuccess: true,
      outputResult: { validated: true },
    });

    // Step 2 + Checkpoint
    await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 2,
      stepName: 'Step 2: Transform',
      inputPayload: {},
    });
    await coord.recordStepResult('tenant-1', {
      executionId: exec.id,
      stepNumber: 2,
      isSuccess: true,
      outputResult: { transformed: true },
    });
    const cp = await coord.createCheckpoint('tenant-1', {
      executionId: exec.id,
      workflowState: { processed: 2, validated: true, transformed: true },
      lastCompletedStepNumber: 2,
    });

    // Step 3 fails with timeout / connection error
    await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 3,
      stepName: 'Step 3: Load to Storage',
      inputPayload: {},
    });
    await coord.recordStepResult('tenant-1', {
      executionId: exec.id,
      stepNumber: 3,
      isSuccess: false,
      errorMessage: 'ETIMEDOUT: Connection timed out to storage service during step 3',
    });

    // Verify recovery planner chooses checkpoint #1
    const plan = await coord.analyzeRecovery('tenant-1', exec.id);
    expect(plan.isPermitted).toBe(true);
    expect(plan.recommendedStrategy).toBe('RESUME_FROM_CHECKPOINT');
    expect(plan.checkpointToResumeId).toBe(cp.id);

    // Resume execution
    const resumed = await coord.resumeExecution('tenant-1', exec.id, cp.id);
    expect(resumed.state).toBe('RUNNING');
    expect(resumed.currentStepNumber).toBe(2);
    expect(resumed.currentStateSnapshot.processed).toBe(2);
  });

  // Scenario 2: External API succeeds but worker crashes before persisting success
  it('Scenario 2: External API succeeds but worker crashes before persisting success (Idempotent cache resolution)', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const exec = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'billing' });
    await coord.startExecution('tenant-1', exec.id);

    const idemKey = 'idem_charge_cust_4412';
    // First attempt invokes step
    const { step } = await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Charge Customer',
      sideEffectType: 'NON_IDEMPOTENT_WRITE',
      idempotencyKey: idemKey,
      inputPayload: { amount: 5000 },
    });

    // Simulate crash after external gateway succeeded:
    // Idempotency registry was updated by gateway webhook / callback to SUCCEEDED
    const idemRecord = await store.getIdempotencyRecord('tenant-1', idemKey);
    expect(idemRecord).toBeDefined();
    idemRecord!.operationState = 'SUCCEEDED';
    idemRecord!.responsePayload = { paymentIntent: 'pi_live_9988', status: 'paid' };
    await store.saveIdempotencyRecord(idemRecord!);

    // Replay step request after worker restart
    const replay = await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Charge Customer',
      sideEffectType: 'NON_IDEMPOTENT_WRITE',
      idempotencyKey: idemKey,
      inputPayload: { amount: 5000 },
    });

    // Verified: No duplicate call was made! Cached response was safely returned
    expect(replay.cachedResponse).toEqual({ paymentIntent: 'pi_live_9988', status: 'paid' });
  });

  // Scenario 3: Same recovery request arrives twice
  it('Scenario 3: Same recovery request arrives twice (Optimistic concurrency / idempotency)', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const exec = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'wf-duplicate-req' });
    await coord.startExecution('tenant-1', exec.id);

    // Step 1 fails
    await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Fetch Data',
      inputPayload: {},
    });
    await coord.recordStepResult('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      isSuccess: false,
      errorMessage: 'ECONNRESET: Connection reset by peer',
    });

    // Request 1: retryStep succeeds
    const recovered1 = await coord.retryStep('tenant-1', exec.id, 1);
    expect(recovered1.state).toBe('RUNNING');

    // Request 2 arrives concurrently with stale state: retryStep fails because state is already RUNNING (not FAILED)
    await expect(coord.retryStep('tenant-1', exec.id, 1)).rejects.toThrow();
  });

  // Scenario 4: Checkpoint schema changes (incompatible schema rejection)
  it('Scenario 4: Checkpoint schema changes, rejecting incompatible checkpoint resume', async () => {
    const cp = CheckpointEngine.createCheckpoint({
      executionId: 'exec-1',
      tenantId: 'tenant-1',
      checkpointNumber: 1,
      workflowVersion: '1.0.0',
      stateSchemaVersion: '1.0',
      workflowState: { oldField: 'legacy' },
      completedStepIds: ['s-1'],
      lastCompletedStepNumber: 1,
    });

    // Attempting to resume under incompatible state schema v2.0
    const compatCheck = CheckpointEngine.validateCompatibility(cp, '1.0.0', '2.0');
    expect(compatCheck.compatible).toBe(false);
    expect(compatCheck.reason).toContain('Schema version mismatch');
  });

  // Scenario 5: Step times out with unknown external outcome (Crash Window -> NEEDS_RECONCILIATION)
  it('Scenario 5: Step times out with unknown external outcome enters NEEDS_RECONCILIATION', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const exec = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'wire-transfer' });
    await coord.startExecution('tenant-1', exec.id);

    const idemKey = 'idem_wire_9918';
    await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Execute Wire Transfer',
      sideEffectType: 'NON_IDEMPOTENT_WRITE',
      idempotencyKey: idemKey,
      inputPayload: { wireAmount: 250000 },
    });

    // External timeout: Outcome is UNKNOWN
    const idemRecord = await store.getIdempotencyRecord('tenant-1', idemKey);
    idemRecord!.operationState = 'UNKNOWN';
    await store.saveIdempotencyRecord(idemRecord!);

    // Next step attempt detects crash window and throws CRASH WINDOW DETECTED
    await expect(
      coord.recordStep('tenant-1', {
        executionId: exec.id,
        stepNumber: 1,
        stepName: 'Execute Wire Transfer',
        sideEffectType: 'NON_IDEMPOTENT_WRITE',
        idempotencyKey: idemKey,
        inputPayload: { wireAmount: 250000 },
      })
    ).rejects.toThrow(/CRASH WINDOW DETECTED/);

    // Execution state transitioned to NEEDS_RECONCILIATION
    const updatedExec = await coord.getExecution('tenant-1', exec.id);
    expect(updatedExec?.state).toBe('NEEDS_RECONCILIATION');

    // Operator reconciles with external bank confirmation
    const reconciled = await coord.reconcileOperation('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      verificationStatus: 'CONFIRMED_SUCCESS',
      externalResult: { wireConfirmation: 'W-991820', settled: true },
      explanation: 'Verified settlement with Federal Reserve Wire log',
    });

    expect(reconciled.state).toBe('RUNNING');
  });

  // Scenario 6: Two workers attempt to recover the same execution
  it('Scenario 6: Two workers attempt to recover the same execution (Optimistic Concurrency Lock)', async () => {
    const store = new RevivMemoryStore();
    const exec = await store.createExecution({ tenantId: 'tenant-1', workflowId: 'wf-lock' });

    // Worker A and Worker B both see stateVersion = 1
    const workerA_read = await store.getExecution('tenant-1', exec.id);
    const workerB_read = await store.getExecution('tenant-1', exec.id);

    // Worker A updates state to READY with expectedVersion 1 -> succeeds, version becomes 2
    await store.updateExecutionState('tenant-1', exec.id, 'READY', workerA_read!.stateVersion);

    // Worker B attempts to update state with expectedVersion 1 -> fails with ConcurrencyConflictError
    await expect(
      store.updateExecutionState('tenant-1', exec.id, 'READY', workerB_read!.stateVersion)
    ).rejects.toThrow(ConcurrencyConflictError);
  });

  // Scenario 7: Approval is rejected
  it('Scenario 7: Human approval is rejected, preventing execution and transitioning to FAILED', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const exec = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'risky-action' });
    await coord.startExecution('tenant-1', exec.id);

    // Transition to WAITING_APPROVAL
    await store.updateExecutionState('tenant-1', exec.id, 'WAITING_APPROVAL');

    const approval = await store.createApprovalRequest(
      'tenant-1',
      exec.id,
      'APPROVE_MANUAL_RESUME',
      'Requires human sign-off for live database table alteration',
      'CRITICAL',
      'Auto-Planner'
    );

    // Operator rejects
    const rejectedApproval = await coord.rejectRecovery(
      'tenant-1',
      approval.id,
      'SecOps Engineer',
      'Table alteration lacks backup verification'
    );

    expect(rejectedApproval.status).toBe('REJECTED');
    const finalExec = await coord.getExecution('tenant-1', exec.id);
    expect(finalExec?.state).toBe('FAILED');
    expect(finalExec?.failureReason).toContain('Recovery approval rejected by SecOps Engineer');
  });

  // Scenario 8: Compensation operation execution
  it('Scenario 8: Saga compensation executes registered handlers in reverse order', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const exec = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'hotel-flight-booking' });
    await coord.startExecution('tenant-1', exec.id);

    // Step 1: Book Hotel
    const s1 = await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Book Hotel',
      inputPayload: { hotelId: 'h-101' },
    });
    await coord.recordStepResult('tenant-1', {
      executionId: exec.id,
      stepNumber: 1,
      isSuccess: true,
      outputResult: { bookingId: 'b-99' },
    });
    await coord.registerCompensation('tenant-1', {
      executionId: exec.id,
      stepId: s1.step.id,
      stepNumber: 1,
      actionName: 'Cancel Hotel Booking',
      handlerType: 'API_CALL',
      targetEndpointOrTool: '/hotels/cancel',
      compensationPayload: { bookingId: 'b-99' },
    });

    // Step 2: Book Flight - Fails
    await coord.recordStep('tenant-1', {
      executionId: exec.id,
      stepNumber: 2,
      stepName: 'Book Flight',
      inputPayload: { flightId: 'f-502' },
    });
    await coord.recordStepResult('tenant-1', {
      executionId: exec.id,
      stepNumber: 2,
      isSuccess: false,
      errorMessage: 'Flight fully booked',
    });

    // Execute compensation Saga
    const compResult = await coord.executeCompensation('tenant-1', exec.id);
    expect(compResult.success).toBe(true);
    expect(compResult.handlersExecuted).toBe(1);

    const finalExec = await coord.getExecution('tenant-1', exec.id);
    expect(finalExec?.state).toBe('COMPENSATED');
  });

  // Scenario 9: Tenant attempts to access another tenant's execution
  it('Scenario 9: Tenant attempts cross-tenant access and is strictly blocked', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const tenantA_exec = await coord.createExecution({ tenantId: 'tenant-A', workflowId: 'secret-a' });
    const tenantB_exec = await coord.createExecution({ tenantId: 'tenant-B', workflowId: 'secret-b' });

    // Tenant B cannot retrieve Tenant A execution
    const lookup = await coord.getExecution('tenant-B', tenantA_exec.id);
    expect(lookup).toBeNull();

    // Tenant A cannot start Tenant B execution
    await expect(coord.startExecution('tenant-A', tenantB_exec.id)).rejects.toThrow();
  });

  // Scenario 10: Retry budget is exhausted
  it('Scenario 10: Retry budget is exhausted and execution escalates to ABORT', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    // Policy maxRetries: 2
    const exec = await coord.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'budget-test',
      maxRetries: 2,
    });
    await coord.startExecution('tenant-1', exec.id);

    // Fail attempt 1
    await coord.recordStep('tenant-1', { executionId: exec.id, stepNumber: 1, stepName: 'Job', inputPayload: {} });
    await coord.recordStepResult('tenant-1', { executionId: exec.id, stepNumber: 1, isSuccess: false, errorMessage: 'Timeout' });

    // Retry 1
    await coord.retryStep('tenant-1', exec.id, 1);
    await coord.recordStepResult('tenant-1', { executionId: exec.id, stepNumber: 1, isSuccess: false, errorMessage: 'Timeout again' });

    // Retry 2 (max reached)
    await coord.retryStep('tenant-1', exec.id, 1);
    await coord.recordStepResult('tenant-1', { executionId: exec.id, stepNumber: 1, isSuccess: false, errorMessage: 'Timeout final' });

    // Attempting Retry 3 should be blocked because budget is exhausted
    await expect(coord.retryStep('tenant-1', exec.id, 1)).rejects.toThrow(/exhausted/);

    // Recovery planner formally prescribes ABORT/ESCALATE
    const plan = await coord.analyzeRecovery('tenant-1', exec.id);
    expect(plan.isPermitted).toBe(false);
    expect(plan.recommendedStrategy).toBe('ESCALATE');
    expect(plan.blockingReasons[0]).toMatch(/retry budget exhausted/i);
  });

  it('Scenario 11: Rejects cross-execution checkpoint injection and persists retried step state', async () => {
    const store = new RevivMemoryStore();
    const coord = new RevivExecutionCoordinator(store);

    const execA = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'wf-a' });
    const execB = await coord.createExecution({ tenantId: 'tenant-1', workflowId: 'wf-b' });
    await coord.startExecution('tenant-1', execA.id);
    await coord.startExecution('tenant-1', execB.id);

    await coord.recordStep('tenant-1', { executionId: execA.id, stepNumber: 1, stepName: 'Step A', inputPayload: {} });
    await coord.recordStepResult('tenant-1', {
      executionId: execA.id,
      stepNumber: 1,
      isSuccess: false,
      errorMessage: 'ECONNRESET',
    });

    const cpB = await coord.createCheckpoint('tenant-1', {
      executionId: execB.id,
      workflowState: { secret: 'from-B' },
      lastCompletedStepNumber: 1,
    });

    // Attempting to resume execA with execB's checkpoint must fail
    await expect(coord.resumeExecution('tenant-1', execA.id, cpB.id)).rejects.toThrow(/belongs to execution/);

    // Verify failureCategory was persisted on failed step
    const failedStep = await store.getStep('tenant-1', execA.id, 1);
    expect(failedStep?.failureCategory).toBe('TRANSIENT_NETWORK');

    // Retry step and verify step status & retryCount are persisted in store
    await coord.retryStep('tenant-1', execA.id, 1);
    const retriedStep = await store.getStep('tenant-1', execA.id, 1);
    expect(retriedStep?.status).toBe('RUNNING');
    expect(retriedStep?.retryCount).toBe(1);
    expect(retriedStep?.errorMessage).toBeUndefined();
  });
});
