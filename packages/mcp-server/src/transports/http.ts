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
}

export function startHttpMcpServer(port: number = 3001): HttpMcpServerInstance {
  const app = express();
  app.use(cors());

  const { server, coordinator } = createRevivMcpServer();
  let transport: SSEServerTransport | null = null;

  // SSE stream endpoint
  app.get('/sse', async (req: Request, res: Response) => {
    transport = new SSEServerTransport('/messages', res);
    await server.connect(transport);
  });

  // Client message POST endpoint
  app.post('/messages', async (req: Request, res: Response) => {
    if (transport) {
      await transport.handlePostMessage(req, res);
    } else {
      res.status(400).json({ error: 'No active SSE connection found' });
    }
  });

  // Health endpoint
  app.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'reviv-mcp-http', timestamp: new Date().toISOString() });
  });

  const httpServer = app.listen(port, () => {
    process.stderr.write(`[REVIV MCP] Remote HTTP/SSE server listening on port ${port}\n`);
  });

  return { app, httpServer, coordinator, server };
}
