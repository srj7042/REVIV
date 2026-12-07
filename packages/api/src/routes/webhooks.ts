import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';
import { z } from 'zod';

const WebhookPayloadSchema = z.object({
  event: z.string().min(1),
  data: z.record(z.unknown()).optional(),
});

export function createWebhooksRouter(
  coordinator: RevivExecutionCoordinator,
  webhookSecret?: string
): Router {
  const router = Router();

  // POST /api/v1/webhooks/trigger
  router.post('/trigger', async (req: Request, res: Response, next) => {
    try {
      const secret = webhookSecret ?? process.env.REVIV_WEBHOOK_SECRET;
      if (secret) {
        const sigHeader = req.headers['x-reviv-signature'];
        const presented = typeof sigHeader === 'string' ? sigHeader.replace(/^sha256=/, '').trim() : '';
        const expected = createHmac('sha256', secret)
          .update(JSON.stringify(req.body ?? {}))
          .digest('hex');

        const expectedBuf = Buffer.from(expected, 'hex');
        const presentedBuf = Buffer.from(presented, 'hex');

        if (
          !presented ||
          expectedBuf.length !== presentedBuf.length ||
          !timingSafeEqual(expectedBuf, presentedBuf)
        ) {
          res.status(401).json({
            success: false,
            error: { code: 'INVALID_SIGNATURE', message: 'Invalid or missing webhook signature' },
          });
          return;
        }
      }

      const parsed = WebhookPayloadSchema.parse(req.body);

      res.json({
        success: true,
        data: {
          received: true,
          event: parsed.event,
          processedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
