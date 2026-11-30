import { Router, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';

export function createRecoveryActionsRouter(coordinator: RevivExecutionCoordinator): Router {
  const router = Router();

  // POST /api/v1/recovery-actions/reconcile
  router.post('/reconcile', async (req: Request, res: Response, next) => {
    try {
      const { executionId, stepNumber, verificationStatus, externalResult, explanation } = req.body;
      const execution = await coordinator.reconcileOperation(req.tenantId, {
        executionId,
        stepNumber: Number(stepNumber),
        verificationStatus,
        externalResult,
        explanation: explanation || 'Reconciled via API',
      });
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/recovery-actions/compensate
  router.post('/compensate', async (req: Request, res: Response, next) => {
    try {
      const { executionId } = req.body;
      const result = await coordinator.executeCompensation(req.tenantId, executionId);
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
