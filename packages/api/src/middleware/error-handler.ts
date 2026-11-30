import { NextFunction, Request, Response } from 'express';

export function errorHandlerMiddleware(err: any, req: Request, res: Response, next: NextFunction): void {
  const statusCode = err.statusCode || (err.name === 'InvalidStateTransitionError' ? 409 : 500);

  res.status(statusCode).json({
    success: false,
    error: {
      code: err.name || 'INTERNAL_ERROR',
      message: err.message || 'An unexpected error occurred',
      details: err.details || undefined,
    },
    meta: {
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
      tenantId: req.tenantId,
    },
  });
}
