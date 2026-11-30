import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { RevivExecutionCoordinator } from '@reviv/core';
import { getRepository, RepositoryOptions } from '@reviv/db';
import { registerPrompts } from './prompts/index.js';
import { registerResources } from './resources/index.js';
import { registerTools } from './tools/index.js';

export interface ServerOptions {
  name?: string;
  version?: string;
  repoOptions?: RepositoryOptions;
  coordinator?: RevivExecutionCoordinator;
}

export function createRevivMcpServer(options: ServerOptions = {}): {
  server: Server;
  coordinator: RevivExecutionCoordinator;
} {
  const repo = getRepository(options.repoOptions);
  const coordinator = options.coordinator || new RevivExecutionCoordinator(repo);

  const server = new Server(
    {
      name: options.name || 'reviv-recovery-mcp',
      version: options.version || '1.0.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
    }
  );

  registerTools(server, coordinator);
  registerResources(server, coordinator);
  registerPrompts(server, coordinator);

  return { server, coordinator };
}
