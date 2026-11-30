import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  Prompt,
} from '@modelcontextprotocol/sdk/types.js';
import { RevivExecutionCoordinator } from '@reviv/core';

export function registerPrompts(server: Server, coordinator: RevivExecutionCoordinator): void {
  const prompts: Prompt[] = [
    {
      name: 'analyze_failure_recovery',
      description: 'Guides the AI agent or engineer through rigorous failure classification, side-effect analysis, and safe recovery formulation.',
      arguments: [
        {
          name: 'executionId',
          description: 'The execution ID to evaluate for recovery',
          required: true,
        },
      ],
    },
    {
      name: 'review_compensation_plan',
      description: 'Structured prompt for reviewing registered Saga compensations and confirming rollback safety before execution.',
      arguments: [
        {
          name: 'executionId',
          description: 'The execution ID whose compensations should be audited',
          required: true,
        },
      ],
    },
  ];

  server.setRequestHandler(ListPromptsRequestSchema, async () => {
    return { prompts };
  });

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const executionId = args?.executionId as string;
    const tenantId = 'default-tenant';

    if (name === 'analyze_failure_recovery') {
      const timeline = await coordinator.getExecutionTimeline(tenantId, executionId);
      const plan = await coordinator.analyzeRecovery(tenantId, executionId);

      return {
        description: `Recovery Analysis Protocol for Execution ${executionId}`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `# REVIV Recovery Assessment Protocol`,
                `Execution ID: ${executionId}`,
                `Workflow: ${timeline.execution.workflowId} (v${timeline.execution.workflowVersion})`,
                `State: ${timeline.execution.state}`,
                `Failure Category: ${plan.failureCategory}`,
                `Recommended Strategy: ${plan.recommendedStrategy}`,
                `Is Permitted: ${plan.isPermitted}`,
                `Requires Human Approval: ${plan.requiresHumanApproval}`,
                `\n### Blocking Reasons:\n${plan.blockingReasons.length ? plan.blockingReasons.join('\n- ') : 'None'}`,
                `\n### Proposed Actions:\n${JSON.stringify(plan.actions, null, 2)}`,
                `\nEvaluate whether resuming from checkpoint #${plan.checkpointToResumeId || 'none'} or executing compensations is safe given the external side-effect constraints.`,
              ].join('\n'),
            },
          },
        ],
      };
    }

    if (name === 'review_compensation_plan') {
      const timeline = await coordinator.getExecutionTimeline(tenantId, executionId);
      return {
        description: `Saga Compensation Review for Execution ${executionId}`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `# REVIV Saga Compensation Review`,
                `Execution ID: ${executionId}`,
                `Current State: ${timeline.execution.state}`,
                `Total Completed Steps: ${timeline.steps.filter((s) => s.status === 'SUCCEEDED').length}`,
                `Review all registered forward and compensating handlers before initiating execute_compensation. Confirm whether any external APIs lack compensating capabilities.`,
              ].join('\n'),
            },
          },
        ],
      };
    }

    throw new Error(`Unknown prompt: ${name}`);
  });
}
