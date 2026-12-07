import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import cors from 'cors';
import express, { Express, Request, Response } from 'express';
import { Server as HttpServer } from 'node:http';
import { createRevivMcpServer } from '../server.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { RevivExecutionCoordinator } from '@reviv/core';

export interface HttpMcpServerInstance {
  app: Express;
  httpServer: HttpServer;
  coordinator: RevivExecutionCoordinator;
  server: Server;
  transports: Map<string, SSEServerTransport>;
}

export function startHttpMcpServer(port: number = 3001): HttpMcpServerInstance {
  const app = express();
  app.use(cors());

  const { server, coordinator } = createRevivMcpServer();
  const transports = new Map<string, SSEServerTransport>();

  // SSE stream endpoint (per-session transport + cleanup)
  app.get('/sse', async (req: Request, res: Response) => {
    const sseTransport = new SSEServerTransport('/messages', res);
    const { server: sessionServer } = createRevivMcpServer({ coordinator });
    transports.set(sseTransport.sessionId, sseTransport);

    res.on('close', () => {
      transports.delete(sseTransport.sessionId);
    });

    await sessionServer.connect(sseTransport);
  });

  // Client message POST endpoint
  app.post('/messages', async (req: Request, res: Response) => {
    const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId : '';
    const sseTransport = transports.get(sessionId);
    if (sseTransport) {
      await sseTransport.handlePostMessage(req, res);
    } else {
      res.status(404).json({ error: 'No active SSE session found for sessionId' });
    }
  });

  // Health endpoint
  app.get('/health', (req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'reviv-mcp-http',
      activeSessions: transports.size,
      timestamp: new Date().toISOString(),
    });
  });

  const httpServer = app.listen(port, () => {
    process.stderr.write(`[REVIV MCP] Remote HTTP/SSE server listening on port ${port}\n`);
  });

  return { app, httpServer, coordinator, server, transports };
}
