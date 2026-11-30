import { Router, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';

export function createMetricsRouter(coordinator: RevivExecutionCoordinator): Router {
  const router = Router();

  // GET /api/v1/metrics
  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const metrics = await coordinator.getRecoveryMetrics(req.tenantId);
      res.json({ success: true, data: metrics });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
