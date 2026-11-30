import { Router, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';
import { IRevivRepository } from '@reviv/db';

export function createApprovalsRouter(coordinator: RevivExecutionCoordinator, repo: IRevivRepository): Router {
  const router = Router();

  // GET /api/v1/approvals - List pending approvals
  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const approvals = await repo.listPendingApprovals(req.tenantId);
      res.json({ success: true, data: approvals });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/approvals/:id/approve - Approve recovery action
  router.post('/:id/approve', async (req: Request, res: Response, next) => {
    try {
      const reviewedBy = req.body?.reviewedBy || req.actorId || 'operator';
      const comment = req.body?.comment;
      const approval = await coordinator.approveRecovery(req.tenantId, req.params.id, reviewedBy, comment);
      res.json({ success: true, data: approval });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/approvals/:id/reject - Reject recovery action
  router.post('/:id/reject', async (req: Request, res: Response, next) => {
    try {
      const reviewedBy = req.body?.reviewedBy || req.actorId || 'operator';
      const comment = req.body?.comment;
      const approval = await coordinator.rejectRecovery(req.tenantId, req.params.id, reviewedBy, comment);
      res.json({ success: true, data: approval });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
