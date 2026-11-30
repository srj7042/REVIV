import { Router, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';

export function createWebhooksRouter(coordinator: RevivExecutionCoordinator): Router {
  const router = Router();

  // POST /api/v1/webhooks/trigger
  router.post('/trigger', async (req: Request, res: Response, next) => {
    try {
      const signature = req.headers['x-reviv-signature'];
      const event = req.body?.event;

      // In production, verify HMAC SHA-256 signature
      res.json({
        success: true,
        data: {
          received: true,
          event,
          processedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
