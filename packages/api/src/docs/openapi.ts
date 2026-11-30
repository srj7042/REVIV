export const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'REVIV Agent Recovery Infrastructure API',
    version: '1.0.0',
    description: 'Enterprise API for AI Agent recovery, durable checkpoints, failure classification, and idempotency protection.',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/executions': {
      post: {
        summary: 'Create a new execution',
        operationId: 'createExecution',
        responses: { '201': { description: 'Execution created successfully' } },
      },
      get: {
        summary: 'List executions',
        operationId: 'listExecutions',
        responses: { '200': { description: 'List of executions' } },
      },
    },
    '/executions/{id}': {
      get: {
        summary: 'Get execution details',
        operationId: 'getExecution',
        responses: { '200': { description: 'Execution details' }, '404': { description: 'Not found' } },
      },
    },
    '/executions/{id}/events': {
      get: {
        summary: 'Get execution timeline events',
        operationId: 'getExecutionTimeline',
        responses: { '200': { description: 'Chronological events journal' } },
      },
    },
    '/executions/{id}/recovery-plan': {
      get: {
        summary: 'Synthesize recovery plan',
        operationId: 'getRecoveryPlan',
        responses: { '200': { description: 'Generated recovery plan' } },
      },
    },
    '/metrics': {
      get: {
        summary: 'Get aggregated recovery statistics',
        operationId: 'getMetrics',
        responses: { '200': { description: 'Recovery metrics' } },
      },
    },
  },
};
