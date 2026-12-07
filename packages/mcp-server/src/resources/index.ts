import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  Resource,
} from '@modelcontextprotocol/sdk/types.js';
import { RevivExecutionCoordinator } from '@reviv/core';

export function registerResources(server: Server, coordinator: RevivExecutionCoordinator): void {
  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    const resources: Resource[] = [
      {
        uri: 'reviv://executions/{id}',
        name: 'Execution Live State',
        description: 'Retrieves live execution state, snapshot, and step status by execution ID.',
        mimeType: 'application/json',
      },
      {
        uri: 'reviv://checkpoints/{id}',
        name: 'Checkpoint State & Cryptographic Hash',
        description: 'Retrieves checkpoint payload and SHA-256 verification status.',
        mimeType: 'application/json',
      },
      {
        uri: 'reviv://audit/{id}',
        name: 'Execution Event Journal & Audit Trail',
        description: 'Retrieves complete immutable chronological event log for an execution.',
        mimeType: 'application/json',
      },
    ];
    return { resources };
  });

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const { uri } = request.params;
    const tenantId = process.env.REVIV_TENANT_ID || 'default-tenant';

    try {
      if (uri.startsWith('reviv://executions/')) {
        const executionId = uri.replace('reviv://executions/', '');
        const exec = await coordinator.getExecution(tenantId, executionId);
        if (!exec) throw new Error(`Execution ${executionId} not found`);

        return {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(exec, null, 2),
            },
          ],
        };
      }

      if (uri.startsWith('reviv://checkpoints/')) {
        const executionId = uri.replace('reviv://checkpoints/', '');
        const timeline = await coordinator.getExecutionTimeline(tenantId, executionId);
        return {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(timeline.checkpoints, null, 2),
            },
          ],
        };
      }

      if (uri.startsWith('reviv://audit/')) {
        const executionId = uri.replace('reviv://audit/', '');
        const timeline = await coordinator.getExecutionTimeline(tenantId, executionId);
        return {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(timeline.events, null, 2),
            },
          ],
        };
      }

      throw new Error(`Unsupported resource URI: ${uri}`);
    } catch (err: any) {
      throw new Error(`Failed to read resource [${uri}]: ${err.message}`);
    }
  });
}
