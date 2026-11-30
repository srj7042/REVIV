import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/index.js';

describe('REVIV REST API Integration', () => {
  const { app } = createApp();

  it('serves health check and openapi spec', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const openapi = await request(app).get('/api/v1/docs/openapi.json');
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe('3.1.0');
  });

  it('creates, starts, checkpoints, and monitors an execution', async () => {
    // 1. Create Execution
    const createRes = await request(app)
      .post('/api/v1/executions')
      .set('x-tenant-id', 'test-tenant-api')
      .send({
        workflowId: 'order-processing',
        initialState: { orderId: 'ord_12345', amount: 99.99 },
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);
    const execId = createRes.body.data.id;
    expect(execId).toBeDefined();

    // 2. Start Execution
    const startRes = await request(app)
      .post(`/api/v1/executions/${execId}/start`)
      .set('x-tenant-id', 'test-tenant-api');

    expect(startRes.status).toBe(200);
    expect(startRes.body.data.state).toBe('RUNNING');

    // 3. Create Checkpoint
    const cpRes = await request(app)
      .post(`/api/v1/executions/${execId}/checkpoints`)
      .set('x-tenant-id', 'test-tenant-api')
      .send({
        workflowState: { orderId: 'ord_12345', validated: true },
        lastCompletedStepNumber: 1,
      });

    expect(cpRes.status).toBe(201);
    expect(cpRes.body.data.stateHash).toBeDefined();

    // 4. Retrieve Execution Details
    const getRes = await request(app)
      .get(`/api/v1/executions/${execId}`)
      .set('x-tenant-id', 'test-tenant-api');

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.id).toBe(execId);
    expect(getRes.body.data.latestCheckpointId).toBe(cpRes.body.data.id);

    // 5. Cross-tenant access isolation
    const crossTenantGet = await request(app)
      .get(`/api/v1/executions/${execId}`)
      .set('x-tenant-id', 'foreign-tenant');

    expect(crossTenantGet.status).toBe(404);

    // 6. Metrics API
    const metricsRes = await request(app)
      .get('/api/v1/metrics')
      .set('x-tenant-id', 'test-tenant-api');

    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.data.totalExecutions).toBeGreaterThanOrEqual(1);
  });
});
