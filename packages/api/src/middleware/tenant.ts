import { timingSafeEqual } from 'node:crypto';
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
  const configuredApiKey = process.env.REVIV_API_KEY;
  if (configuredApiKey) {
    const authHeader = req.headers.authorization;
    const apiKeyHeader = req.headers['x-api-key'];
    const presented =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : typeof apiKeyHeader === 'string'
        ? apiKeyHeader.trim()
        : '';

    const expectedBuf = Buffer.from(configuredApiKey, 'utf8');
    const presentedBuf = Buffer.from(presented, 'utf8');
    if (
      !presented ||
      expectedBuf.length !== presentedBuf.length ||
      !timingSafeEqual(expectedBuf, presentedBuf)
    ) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Invalid or missing API key' },
      });
      return;
    }
  }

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
