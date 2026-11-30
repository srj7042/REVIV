#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createRevivMcpServer } from '../server.js';

async function main() {
  const { server } = createRevivMcpServer();
  const transport = new StdioServerTransport();

  await server.connect(transport);
  process.stderr.write('[REVIV MCP] Server successfully connected over stdio.\n');
}

main().catch((err) => {
  process.stderr.write(`[REVIV MCP Fatal Error] ${err.message}\n${err.stack}\n`);
  process.exit(1);
});
