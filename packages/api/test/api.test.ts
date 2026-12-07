import { createHmac } from 'node:crypto';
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

  it('returns 400 on validation errors and 404 on missing resources', async () => {
    const badExec = await request(app)
      .post('/api/v1/executions')
      .set('x-tenant-id', 'test-tenant-api')
      .send({ maxRetries: 1 }); // missing workflowId

    expect(badExec.status).toBe(400);
    expect(badExec.body.error.code).toBe('VALIDATION_ERROR');

    const badPolicy = await request(app)
      .put('/api/v1/policies')
      .set('x-tenant-id', 'test-tenant-api')
      .send({ maxRetries: -5 });

    expect(badPolicy.status).toBe(400);

    const badStepParam = await request(app)
      .post('/api/v1/executions/some-id/steps/not-a-number/retry')
      .set('x-tenant-id', 'test-tenant-api');

    expect(badStepParam.status).toBe(400);

    const missingStart = await request(app)
      .post('/api/v1/executions/nonexistent-id/start')
      .set('x-tenant-id', 'test-tenant-api');

    expect(missingStart.status).toBe(404);
  });

  it('enforces HMAC-SHA256 webhook signature when REVIV_WEBHOOK_SECRET is configured', async () => {
    const prevSecret = process.env.REVIV_WEBHOOK_SECRET;
    process.env.REVIV_WEBHOOK_SECRET = 'test-webhook-secret-key';

    try {
      const payload = { event: 'EXECUTION_FAILED', data: { executionId: 'exec-1' } };
      const validSig = createHmac('sha256', 'test-webhook-secret-key')
        .update(JSON.stringify(payload))
        .digest('hex');

      const missingSig = await request(app).post('/api/v1/webhooks/trigger').send(payload);
      expect(missingSig.status).toBe(401);

      const invalidSig = await request(app)
        .post('/api/v1/webhooks/trigger')
        .set('x-reviv-signature', 'deadbeef')
        .send(payload);
      expect(invalidSig.status).toBe(401);

      const validRes = await request(app)
        .post('/api/v1/webhooks/trigger')
        .set('x-reviv-signature', `sha256=${validSig}`)
        .send(payload);
      expect(validRes.status).toBe(200);
      expect(validRes.body.data.received).toBe(true);
    } finally {
      if (prevSecret === undefined) {
        delete process.env.REVIV_WEBHOOK_SECRET;
      } else {
        process.env.REVIV_WEBHOOK_SECRET = prevSecret;
      }
    }
  });
});
