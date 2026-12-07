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

  const ListQuerySchema = z.object({
    state: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  });

  const CheckpointSchema = z.object({
    workflowState: z.record(z.unknown()).default({}),
    lastCompletedStepNumber: z.number().int().min(0),
    metadata: z.record(z.unknown()).optional(),
  });

  const ResumeSchema = z.object({
    checkpointId: z.string().min(1),
  });

  const RecordStepSchema = z.object({
    stepNumber: z.number().int().min(1),
    stepName: z.string().min(1),
    toolName: z.string().optional(),
    sideEffectType: z
      .enum(['READ_ONLY', 'IDEMPOTENT_WRITE', 'NON_IDEMPOTENT_WRITE', 'IRREVERSIBLE'])
      .optional(),
    idempotencyKey: z.string().optional(),
    inputPayload: z.record(z.unknown()).default({}),
  });

  const RecordStepResultSchema = z.object({
    isSuccess: z.boolean(),
    outputResult: z.record(z.unknown()).optional(),
    errorMessage: z.string().optional(),
    errorDetails: z.record(z.unknown()).optional(),
  });

  const StepNumberParamSchema = z.coerce.number().int().min(1);

  // GET /api/v1/executions - List executions
  router.get('/', async (req: Request, res: Response, next) => {
    try {
      const { state, limit, offset } = ListQuerySchema.parse(req.query);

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
      const parsed = CheckpointSchema.parse(req.body);
      const checkpoint = await coordinator.createCheckpoint(req.tenantId, {
        executionId: req.params.id,
        workflowState: parsed.workflowState,
        lastCompletedStepNumber: parsed.lastCompletedStepNumber,
        metadata: parsed.metadata,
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
      const { checkpointId } = ResumeSchema.parse(req.body);
      const execution = await coordinator.resumeExecution(req.tenantId, req.params.id, checkpointId);
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/steps - Record step
  router.post('/:id/steps', async (req: Request, res: Response, next) => {
    try {
      const parsed = RecordStepSchema.parse(req.body);
      const result = await coordinator.recordStep(req.tenantId, {
        executionId: req.params.id,
        stepNumber: parsed.stepNumber,
        stepName: parsed.stepName,
        toolName: parsed.toolName,
        sideEffectType: parsed.sideEffectType,
        idempotencyKey: parsed.idempotencyKey,
        inputPayload: parsed.inputPayload,
      });
      res.status(201).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/steps/:stepNumber/result - Record step result
  router.post('/:id/steps/:stepNumber/result', async (req: Request, res: Response, next) => {
    try {
      const stepNumber = StepNumberParamSchema.parse(req.params.stepNumber);
      const parsed = RecordStepResultSchema.parse(req.body);
      const result = await coordinator.recordStepResult(req.tenantId, {
        executionId: req.params.id,
        stepNumber,
        isSuccess: parsed.isSuccess,
        outputResult: parsed.outputResult,
        errorMessage: parsed.errorMessage,
        errorDetails: parsed.errorDetails,
      });
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/v1/executions/:id/steps/:stepNumber/retry - Retry step
  router.post('/:id/steps/:stepNumber/retry', async (req: Request, res: Response, next) => {
    try {
      const stepNumber = StepNumberParamSchema.parse(req.params.stepNumber);
      const execution = await coordinator.retryStep(req.tenantId, req.params.id, stepNumber);
      res.json({ success: true, data: execution });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
