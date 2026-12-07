import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { describe, expect, it } from 'vitest';
import { createRevivMcpServer } from '../src/index.js';

describe('REVIV MCP Server Integration', () => {
  it('registers all 18 recovery tools, resources, and prompts', async () => {
    const { server } = createRevivMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const client = new Client({ name: 'test-client', version: '1.0.0' }, { capabilities: {} });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    // Verify 18 tools
    const toolsResponse = await client.listTools();
    expect(toolsResponse.tools.length).toBe(18);

    const toolNames = toolsResponse.tools.map((t) => t.name);
    expect(toolNames).toContain('create_execution');
    expect(toolNames).toContain('start_execution');
    expect(toolNames).toContain('record_step');
    expect(toolNames).toContain('record_step_result');
    expect(toolNames).toContain('create_checkpoint');
    expect(toolNames).toContain('get_execution');
    expect(toolNames).toContain('get_execution_timeline');
    expect(toolNames).toContain('classify_failure');
    expect(toolNames).toContain('analyze_recovery');
    expect(toolNames).toContain('retry_step');
    expect(toolNames).toContain('resume_execution');
    expect(toolNames).toContain('approve_recovery');
    expect(toolNames).toContain('reject_recovery');
    expect(toolNames).toContain('cancel_execution');
    expect(toolNames).toContain('register_compensation');
    expect(toolNames).toContain('execute_compensation');
    expect(toolNames).toContain('reconcile_operation');
    expect(toolNames).toContain('get_recovery_metrics');

    // Verify resources
    const resourcesResponse = await client.listResources();
    expect(resourcesResponse.resources.length).toBe(3);

    // Verify prompts
    const promptsResponse = await client.listPrompts();
    expect(promptsResponse.prompts.length).toBe(2);
  });

  it('executes full end-to-end recovery slice over MCP protocol', async () => {
    const { server } = createRevivMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-agent', version: '1.0.0' }, { capabilities: {} });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    // 1. create_execution
    const createRes = await client.callTool({
      name: 'create_execution',
      arguments: {
        tenantId: 'tenant-test',
        workflowId: 'financial-pipeline',
        initialState: { accountBalance: 50000 },
      },
    });
    const execObj = JSON.parse((createRes.content[0] as any).text);
    const executionId = execObj.id;
    expect(executionId).toBeDefined();
    expect(execObj.state).toBe('CREATED');

    // 2. start_execution
    const startRes = await client.callTool({
      name: 'start_execution',
      arguments: { tenantId: 'tenant-test', executionId },
    });
    const startedObj = JSON.parse((startRes.content[0] as any).text);
    expect(startedObj.state).toBe('RUNNING');

    // 3. record_step #1 (Fetch ledger)
    const step1Res = await client.callTool({
      name: 'record_step',
      arguments: {
        tenantId: 'tenant-test',
        executionId,
        stepNumber: 1,
        stepName: 'Fetch Ledger',
        toolName: 'database_query',
        sideEffectType: 'READ_ONLY',
        inputPayload: { query: 'SELECT * FROM ledger' },
      },
    });
    expect((step1Res.content[0] as any).text).toContain('Fetch Ledger');

    // record_step_result #1 success
    await client.callTool({
      name: 'record_step_result',
      arguments: {
        tenantId: 'tenant-test',
        executionId,
        stepNumber: 1,
        isSuccess: true,
        outputResult: { rowsFetched: 200 },
      },
    });

    // 4. create_checkpoint after step 1
    const cpRes = await client.callTool({
      name: 'create_checkpoint',
      arguments: {
        tenantId: 'tenant-test',
        executionId,
        workflowState: { accountBalance: 50000, ledgerLoaded: true },
        lastCompletedStepNumber: 1,
      },
    });
    const cpObj = JSON.parse((cpRes.content[0] as any).text);
    const checkpointId = cpObj.id;
    expect(checkpointId).toBeDefined();
    expect(cpObj.stateHash).toBeDefined();

    // 5. record_step #2 (Transfer funds) - Fails with Rate Limit 429
    await client.callTool({
      name: 'record_step',
      arguments: {
        tenantId: 'tenant-test',
        executionId,
        stepNumber: 2,
        stepName: 'Transfer Funds',
        toolName: 'stripe_transfer',
        sideEffectType: 'IDEMPOTENT_WRITE',
        inputPayload: { amount: 1000 },
      },
    });

    await client.callTool({
      name: 'record_step_result',
      arguments: {
        tenantId: 'tenant-test',
        executionId,
        stepNumber: 2,
        isSuccess: false,
        errorMessage: 'HTTP 429: Rate limit exceeded, please retry later',
      },
    });

    // 6. get_execution - state is now FAILED
    const getFailedRes = await client.callTool({
      name: 'get_execution',
      arguments: { tenantId: 'tenant-test', executionId },
    });
    const failedExec = JSON.parse((getFailedRes.content[0] as any).text);
    expect(failedExec.state).toBe('FAILED');
    expect(failedExec.failureCategory).toBe('RATE_LIMIT');

    // 7. analyze_recovery
    const planRes = await client.callTool({
      name: 'analyze_recovery',
      arguments: { tenantId: 'tenant-test', executionId },
    });
    const plan = JSON.parse((planRes.content[0] as any).text);
    expect(plan.isPermitted).toBe(true);
    expect(plan.checkpointToResumeId).toBe(checkpointId);

    // 8. resume_execution from verified checkpoint
    const resumeRes = await client.callTool({
      name: 'resume_execution',
      arguments: { tenantId: 'tenant-test', executionId, checkpointId },
    });
    const resumedExec = JSON.parse((resumeRes.content[0] as any).text);
    expect(resumedExec.state).toBe('RUNNING');
    expect(resumedExec.currentStepNumber).toBe(1);
    expect(resumedExec.currentStateSnapshot.ledgerLoaded).toBe(true);
  });

  it('validates tool inputs with Zod and exposes MCP safety annotations', async () => {
    const { server } = createRevivMcpServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test-validator', version: '1.0.0' }, { capabilities: {} });

    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const toolsResponse = await client.listTools();
    for (const tool of toolsResponse.tools) {
      expect(tool.annotations).toBeDefined();
    }
    const getExecTool = toolsResponse.tools.find((t) => t.name === 'get_execution');
    expect(getExecTool?.annotations?.readOnlyHint).toBe(true);
    const cancelTool = toolsResponse.tools.find((t) => t.name === 'cancel_execution');
    expect(cancelTool?.annotations?.destructiveHint).toBe(true);

    // Invalid create_execution missing required workflowId
    const badRes = await client.callTool({
      name: 'create_execution',
      arguments: { tenantId: 'tenant-test' },
    });
    expect(badRes.isError).toBe(true);
    expect((badRes.content[0] as any).text).toContain('VALIDATION_ERROR');
  });
});
