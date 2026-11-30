import { NextFunction, Request, Response } from 'express';

declare global {
  namespace Express {
    interface Request {
      tenantId: string;
      actorId: string;
      actorRole: string;
    }
  }
}

export function tenantMiddleware(req: Request, res: Response, next: NextFunction): void {
  // Extract tenant ID from header or query or auth context
  const headerTenant = req.headers['x-tenant-id'];
  const queryTenant = req.query.tenantId;

  if (typeof headerTenant === 'string' && headerTenant.trim()) {
    req.tenantId = headerTenant.trim();
  } else if (typeof queryTenant === 'string' && queryTenant.trim()) {
    req.tenantId = queryTenant.trim();
  } else {
    // Default workspace tenant
    req.tenantId = 'default-tenant';
  }

  req.actorId = (req.headers['x-actor-id'] as string) || 'system-user';
  req.actorRole = (req.headers['x-actor-role'] as string) || 'OPERATOR';

  next();
}
