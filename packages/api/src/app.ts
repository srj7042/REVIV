import cors from 'cors';
import express, { Express, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';
import { getRepository, IRevivRepository } from '@reviv/db';
import { errorHandlerMiddleware } from './middleware/error-handler.js';
import { tenantMiddleware } from './middleware/tenant.js';
import { createApprovalsRouter } from './routes/approvals.js';
import { createExecutionsRouter } from './routes/executions.js';
import { createIntegrationsRouter } from './routes/integrations.js';
import { createMetricsRouter } from './routes/metrics.js';
import { createPoliciesRouter } from './routes/policies.js';
import { createRecoveryActionsRouter } from './routes/recovery-actions.js';
import { createWebhooksRouter } from './routes/webhooks.js';
import { OPENAPI_SPEC } from './docs/openapi.js';

export interface AppOptions {
  repo?: IRevivRepository;
  coordinator?: RevivExecutionCoordinator;
}

export function createApp(options: AppOptions = {}): {
  app: Express;
  coordinator: RevivExecutionCoordinator;
  repo: IRevivRepository;
} {
  const repo = options.repo || getRepository();
  const coordinator = options.coordinator || new RevivExecutionCoordinator(repo);

  const app = express();
  app.use(cors());
  app.use(express.json());

  // Health and OpenAPI docs (exempt from tenant middleware)
  app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'reviv-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/v1/docs/openapi.json', (req: Request, res: Response) => {
    res.json(OPENAPI_SPEC);
  });

  // Tenant scoping middleware for all API routes
  app.use('/api/v1', tenantMiddleware);

  // Mount API Routers
  app.use('/api/v1/executions', createExecutionsRouter(coordinator, repo));
  app.use('/api/v1/recovery-actions', createRecoveryActionsRouter(coordinator));
  app.use('/api/v1/approvals', createApprovalsRouter(coordinator, repo));
  app.use('/api/v1/policies', createPoliciesRouter(repo));
  app.use('/api/v1/metrics', createMetricsRouter(coordinator));
  app.use('/api/v1/integrations', createIntegrationsRouter());
  app.use('/api/v1/webhooks', createWebhooksRouter(coordinator));

  // Global Error Handler
  app.use(errorHandlerMiddleware);

  return { app, coordinator, repo };
}
