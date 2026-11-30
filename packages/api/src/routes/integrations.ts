import { Router, Request, Response } from 'express';
import { randomBytes, createHash } from 'node:crypto';

export function createIntegrationsRouter(): Router {
  const router = Router();

  // GET /api/v1/integrations
  router.get('/', (req: Request, res: Response) => {
    res.json({
      success: true,
      data: {
        mcp: {
          stdioCommand: 'reviv-mcp',
          streamableHttpUrl: 'http://localhost:3001/sse',
          status: 'HEALTHY',
          activeSessions: 1,
        },
        apiCredentials: [
          {
            id: 'cred-prod-primary',
            name: 'Primary Agent Runner Key',
            keyPrefix: 'rv_live_7x',
            scopes: ['mcp:read', 'mcp:write', 'executions:admin'],
            createdAt: '2026-11-20T10:00:00Z',
          },
        ],
        webhooks: [
          {
            id: 'wh-slack-alerts',
            url: 'https://hooks.slack.com/services/T00/B00/X00',
            events: ['EXECUTION_FAILED', 'APPROVAL_REQUESTED'],
            status: 'ACTIVE',
          },
        ],
      },
    });
  });

  // POST /api/v1/integrations/api-keys
  router.post('/api-keys', (req: Request, res: Response) => {
    const rawSecret = `rv_live_${randomBytes(24).toString('hex')}`;
    const keyPrefix = rawSecret.slice(0, 10);
    const hashed = createHash('sha256').update(rawSecret).digest('hex');

    res.status(201).json({
      success: true,
      data: {
        id: `cred-${randomBytes(4).toString('hex')}`,
        name: req.body?.name || 'New API Key',
        keyPrefix,
        rawApiKey: rawSecret, // Only returned once!
        scopes: req.body?.scopes || ['mcp:read', 'mcp:write'],
        createdAt: new Date().toISOString(),
      },
    });
  });

  return router;
}
