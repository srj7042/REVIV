import { Router, Request, Response } from 'express';
import { IRevivRepository } from '@reviv/db';
import { z } from 'zod';

const UpdatePolicySchema = z.object({
  workflowId: z.string().min(1).optional(),
  maxRetries: z.number().int().min(0).max(50).optional(),
  initialBackoffMs: z.number().int().min(50).max(600000).optional(),
  maxBackoffMs: z.number().int().min(100).max(3600000).optional(),
  backoffMultiplier: z.number().min(1).max(10).optional(),
  jitterRatio: z.number().min(0).max(1).optional(),
  stepTimeoutSeconds: z.number().int().min(1).max(86400).optional(),
  circuitBreakerThreshold: z.number().int().min(1).max(100).optional(),
  circuitBreakerResetSeconds: z.number().int().min(1).max(86400).optional(),
  requireApprovalForNonIdempotentRetry: z.boolean().optional(),
  requireApprovalForIrreversibleActions: z.boolean().optional(),
});

export function createPoliciesRouter(repo: IRevivRepository): Router {
  const router = Router();

  // GET /api/v1/policies
  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const workflowId = typeof req.query.workflowId === 'string' ? req.query.workflowId : undefined;
      const policy = await repo.getPolicy(req.tenantId, workflowId);
      res.json({ success: true, data: policy });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/v1/policies
  router.put('/', async (req: Request, res: Response, next) => {
    try {
      const parsed = UpdatePolicySchema.parse(req.body);
      const existing = await repo.getPolicy(req.tenantId, parsed.workflowId);
      const updated = {
        ...existing,
        ...parsed,
        id: existing.id,
        tenantId: req.tenantId,
        updatedAt: new Date().toISOString(),
      };
      await repo.setPolicy(updated);
      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
