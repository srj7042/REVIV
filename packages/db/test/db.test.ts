import { describe, expect, it } from 'vitest';
import { ConcurrencyConflictError, RevivMemoryStore } from '../src/index.js';

describe('RevivMemoryStore', () => {
  it('enforces multi-tenant isolation', async () => {
    const store = new RevivMemoryStore();

    const execA = await store.createExecution({
      tenantId: 'tenant-alpha',
      workflowId: 'wf-alpha',
    });

    const execB = await store.createExecution({
      tenantId: 'tenant-beta',
      workflowId: 'wf-beta',
    });

    // Tenant Alpha cannot access Tenant Beta's execution
    const lookupFromA = await store.getExecution('tenant-alpha', execB.id);
    expect(lookupFromA).toBeNull();

    // Tenant Beta cannot access Tenant Alpha's execution
    const lookupFromB = await store.getExecution('tenant-beta', execA.id);
    expect(lookupFromB).toBeNull();

    // Tenant list scoping
    const listA = await store.listExecutions('tenant-alpha');
    expect(listA.length).toBe(1);
    expect(listA[0].id).toBe(execA.id);
  });

  it('enforces optimistic concurrency control with state_version', async () => {
    const store = new RevivMemoryStore();
    const exec = await store.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'wf-concurrent',
    });

    expect(exec.stateVersion).toBe(1);

    // Valid transition from CREATED -> READY with expectedVersion 1
    const ready = await store.updateExecutionState('tenant-1', exec.id, 'READY', 1);
    expect(ready.stateVersion).toBe(2);

    // Stale worker trying to transition with expectedVersion 1 should fail
    await expect(
      store.updateExecutionState('tenant-1', exec.id, 'RUNNING', 1)
    ).rejects.toThrow(ConcurrencyConflictError);
  });

  it('records steps and maintains strictly monotonic event journal', async () => {
    const store = new RevivMemoryStore();
    const exec = await store.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'wf-journal',
    });

    await store.updateExecutionState('tenant-1', exec.id, 'READY');
    await store.updateExecutionState('tenant-1', exec.id, 'RUNNING');

    await store.recordStep({
      tenantId: 'tenant-1',
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Step 1: Ingest',
      inputPayload: { src: 's3://bucket/data.csv' },
    });

    await store.recordStepResult({
      tenantId: 'tenant-1',
      executionId: exec.id,
      stepNumber: 1,
      isSuccess: true,
      outputResult: { rowCount: 1500 },
    });

    const events = await store.getEvents('tenant-1', exec.id);
    expect(events.length).toBeGreaterThanOrEqual(4);

    // Verify sequences are strictly increasing: 1, 2, 3, 4...
    for (let i = 1; i < events.length; i++) {
      expect(events[i].eventSeq).toBeGreaterThan(events[i - 1].eventSeq);
    }
  });

  it('creates checkpoints and links completed step IDs', async () => {
    const store = new RevivMemoryStore();
    const exec = await store.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'wf-checkpoint',
    });

    await store.updateExecutionState('tenant-1', exec.id, 'READY');
    await store.updateExecutionState('tenant-1', exec.id, 'RUNNING');

    const step1 = await store.recordStep({
      tenantId: 'tenant-1',
      executionId: exec.id,
      stepNumber: 1,
      stepName: 'Fetch Data',
      inputPayload: {},
    });

    await store.recordStepResult({
      tenantId: 'tenant-1',
      executionId: exec.id,
      stepNumber: 1,
      isSuccess: true,
      outputResult: { records: [1, 2, 3] },
    });

    const checkpoint = await store.createCheckpoint(
      'tenant-1',
      exec.id,
      { batchProcessed: true },
      1
    );

    expect(checkpoint.checkpointNumber).toBe(1);
    expect(checkpoint.completedStepIds).toContain(step1.id);
    expect(checkpoint.stateHash).toBeDefined();

    const latest = await store.getLatestCheckpoint('tenant-1', exec.id);
    expect(latest?.id).toBe(checkpoint.id);
  });

  it('persists currentStepNumber on execution and updates steps via updateStep', async () => {
    const store = new RevivMemoryStore();
    const exec = await store.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'wf-step-cursor',
    });

    await store.updateExecutionState('tenant-1', exec.id, 'READY');
    await store.updateExecutionState('tenant-1', exec.id, 'RUNNING');

    await store.recordStep({
      tenantId: 'tenant-1',
      executionId: exec.id,
      stepNumber: 3,
      stepName: 'Step 3',
      inputPayload: {},
    });

    const persistedExec = await store.getExecution('tenant-1', exec.id);
    expect(persistedExec?.currentStepNumber).toBe(3);

    await store.updateStep('tenant-1', exec.id, 3, {
      status: 'FAILED',
      retryCount: 2,
      failureCategory: 'TIMEOUT',
    });

    const persistedStep = await store.getStep('tenant-1', exec.id, 3);
    expect(persistedStep?.status).toBe('FAILED');
    expect(persistedStep?.retryCount).toBe(2);
    expect(persistedStep?.failureCategory).toBe('TIMEOUT');
  });

  it('rejects checkpoint creation for terminal executions', async () => {
    const store = new RevivMemoryStore();
    const exec = await store.createExecution({
      tenantId: 'tenant-1',
      workflowId: 'wf-terminal',
    });
    await store.updateExecutionState('tenant-1', exec.id, 'CANCELLED');

    await expect(
      store.createCheckpoint('tenant-1', exec.id, { done: true }, 0)
    ).rejects.toThrow(/terminal execution/i);
  });
});
