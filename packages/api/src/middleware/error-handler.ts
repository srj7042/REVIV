import { NextFunction, Request, Response } from 'express';

export function errorHandlerMiddleware(err: any, req: Request, res: Response, next: NextFunction): void {
  let statusCode = err.statusCode || 500;
  let code = err.name || 'INTERNAL_ERROR';
  let details = err.details;

  if (err.name === 'ZodError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    details = err.issues;
  } else if (err.name === 'InvalidStateTransitionError' || err.name === 'ConcurrencyConflictError') {
    statusCode = 409;
  } else if (typeof err.message === 'string' && /not found/i.test(err.message)) {
    statusCode = 404;
    code = 'NOT_FOUND';
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message: err.message || 'An unexpected error occurred',
      details,
    },
    meta: {
      timestamp: new Date().toISOString(),
      path: req.originalUrl,
      tenantId: req.tenantId,
    },
  });
}
