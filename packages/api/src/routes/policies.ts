import { Router, Request, Response } from 'express';
import { IRevivRepository } from '@reviv/db';
import { PolicyEngine } from '@reviv/core';

export function createPoliciesRouter(repo: IRevivRepository): Router {
  const router = Router();

  // GET /api/v1/policies
  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const workflowId = req.query.workflowId as string | undefined;
      const policy = await repo.getPolicy(req.tenantId, workflowId);
      res.json({ success: true, data: policy });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/v1/policies
  router.put('/', async (req: Request, res: Response, next) => {
    try {
      const existing = await repo.getPolicy(req.tenantId, req.body.workflowId);
      const updated = {
        ...existing,
        ...req.body,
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
