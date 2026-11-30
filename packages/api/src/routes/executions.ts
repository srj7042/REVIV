import { Router, Request, Response } from 'express';
import { RevivExecutionCoordinator } from '@reviv/core';
import { IRevivRepository } from '@reviv/db';
import { z } from 'zod';

export function createExecutionsRouter(coordinator: RevivExecutionCoordinator, repo: IRevivRepository): Router {
  const router = Router();

  const CreateExecutionSchema = z.object({
    workflowId: z.string().min(1),
    workflowVersion: z.string().optional(),
    stateSchemaVersion: z.string().optional(),
    initialState: z.record(z.unknown()).optional(),
    maxRetries: z.number().int().min(0).max(20).optional(),
  });

  // POST /api/v1/executions - Create execution
  router.post('/', async (req: Request, res: Response, next) => {
    try {
      const parsed = CreateExecutionSchema.parse(req.body);
      const execution = await coordinator.createExecution({
        tenantId: req.tenantId,
        workflowId: parsed.workflowId,
        workflowVersion: parsed.workflowVersion,
        stateSchemaVersion: parsed.stateSchemaVersion,
        initialState: parsed.initialState,
        maxRetries: parsed.maxRetries,
      });

      res.status(201).json({
        success: true,
        data: execution,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/executions - List executions
  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const state = req.query.state as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 50;
      const offset = req.query.offset ? parseInt(req.query.offset as string, 10) : 0;

      const executions = await repo.listExecutions(req.tenantId, { state, limit, offset });
      res.json({
        success: true,
        data: executions,
        meta: { limit, offset, count: executions.length },
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/executions/:id - Get execution details
  router.get('/:id', async (req: Request, res: Response, next) => {
    try {
      const execution = await coordinator.getExecution(req.tenantId, req.params.id);
      if (!execution) {
        res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: `Execution ${req.params.id} not found` },
        });
        return;
      }
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/start - Start execution
  router.post('/:id/start', async (req: Request, res: Response, next) => {
    try {
      const execution = await coordinator.startExecution(req.tenantId, req.params.id);
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/cancel - Cancel execution
  router.post('/:id/cancel', async (req: Request, res: Response, next) => {
    try {
      const reason = req.body?.reason || 'Cancelled via API';
      const execution = await coordinator.cancelExecution(req.tenantId, req.params.id, reason);
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/executions/:id/events - Timeline events
  router.get('/:id/events', async (req: Request, res: Response, next) => {
    try {
      const timeline = await coordinator.getExecutionTimeline(req.tenantId, req.params.id);
      res.json({ success: true, data: timeline.events });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/executions/:id/checkpoints - List checkpoints
  router.get('/:id/checkpoints', async (req: Request, res: Response, next) => {
    try {
      const checkpoints = await repo.listCheckpoints(req.tenantId, req.params.id);
      res.json({ success: true, data: checkpoints });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/checkpoints - Create checkpoint
  router.post('/:id/checkpoints', async (req: Request, res: Response, next) => {
    try {
      const checkpoint = await coordinator.createCheckpoint(req.tenantId, {
        executionId: req.params.id,
        workflowState: req.body.workflowState || {},
        lastCompletedStepNumber: req.body.lastCompletedStepNumber,
        metadata: req.body.metadata,
      });
      res.status(201).json({ success: true, data: checkpoint });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/v1/executions/:id/recovery-plan - Synthesize or get recovery plan
  router.get('/:id/recovery-plan', async (req: Request, res: Response, next) => {
    try {
      const plan = await coordinator.analyzeRecovery(req.tenantId, req.params.id);
      res.json({ success: true, data: plan });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/resume - Resume from checkpoint
  router.post('/:id/resume', async (req: Request, res: Response, next) => {
    try {
      const checkpointId = req.body.checkpointId;
      if (!checkpointId) {
        res.status(400).json({ success: false, error: { code: 'BAD_REQUEST', message: 'checkpointId is required' } });
        return;
      }
      const execution = await coordinator.resumeExecution(req.tenantId, req.params.id, checkpointId);
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/steps - Record step
  router.post('/:id/steps', async (req: Request, res: Response, next) => {
    try {
      const result = await coordinator.recordStep(req.tenantId, {
        executionId: req.params.id,
        stepNumber: req.body.stepNumber,
        stepName: req.body.stepName,
        toolName: req.body.toolName,
        sideEffectType: req.body.sideEffectType,
        idempotencyKey: req.body.idempotencyKey,
        inputPayload: req.body.inputPayload || {},
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/steps/:stepNumber/result - Record step result
  router.post('/:id/steps/:stepNumber/result', async (req: Request, res: Response, next) => {
    try {
      const stepNumber = parseInt(req.params.stepNumber, 10);
      const result = await coordinator.recordStepResult(req.tenantId, {
        executionId: req.params.id,
        stepNumber,
        isSuccess: Boolean(req.body.isSuccess),
        outputResult: req.body.outputResult,
        errorMessage: req.body.errorMessage,
        errorDetails: req.body.errorDetails,
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/steps/:stepNumber/retry - Retry step
  router.post('/:id/steps/:stepNumber/retry', async (req: Request, res: Response, next) => {
    try {
      const stepNumber = parseInt(req.params.stepNumber, 10);
      const execution = await coordinator.retryStep(req.tenantId, req.params.id, stepNumber);
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
