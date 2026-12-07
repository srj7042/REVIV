import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { RevivExecutionCoordinator } from '@reviv/core';
import { z } from 'zod';

const SideEffectSchema = z.enum(['READ_ONLY', 'IDEMPOTENT_WRITE', 'NON_IDEMPOTENT_WRITE', 'IRREVERSIBLE']);

const TOOL_SCHEMAS = {
  create_execution: z.object({
    tenantId: z.string().min(1).optional(),
    workflowId: z.string().min(1),
    workflowVersion: z.string().min(1).optional(),
    stateSchemaVersion: z.string().min(1).optional(),
    initialState: z.record(z.unknown()).optional(),
    maxRetries: z.number().int().min(0).max(20).optional(),
  }),
  start_execution: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
  }),
  record_step: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    stepNumber: z.number().int().min(1),
    stepName: z.string().min(1),
    toolName: z.string().optional(),
    sideEffectType: SideEffectSchema.optional(),
    idempotencyKey: z.string().optional(),
    inputPayload: z.record(z.unknown()).default({}),
  }),
  record_step_result: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    stepNumber: z.number().int().min(1),
    isSuccess: z.boolean(),
    outputResult: z.record(z.unknown()).optional(),
    errorMessage: z.string().optional(),
    errorDetails: z.record(z.unknown()).optional(),
  }),
  create_checkpoint: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    workflowState: z.record(z.unknown()).default({}),
    lastCompletedStepNumber: z.number().int().min(0),
    metadata: z.record(z.unknown()).optional(),
  }),
  get_execution: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
  }),
  get_execution_timeline: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
  }),
  classify_failure: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    errorMessage: z.string().min(1),
    statusCode: z.number().int().optional(),
    stack: z.string().optional(),
  }),
  analyze_recovery: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
  }),
  retry_step: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    stepNumber: z.number().int().min(1),
  }),
  resume_execution: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    checkpointId: z.string().min(1),
  }),
  approve_recovery: z.object({
    tenantId: z.string().min(1).optional(),
    approvalId: z.string().min(1),
    reviewedBy: z.string().min(1),
    reviewComment: z.string().optional(),
  }),
  reject_recovery: z.object({
    tenantId: z.string().min(1).optional(),
    approvalId: z.string().min(1),
    reviewedBy: z.string().min(1),
    reviewComment: z.string().optional(),
  }),
  cancel_execution: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    reason: z.string().optional(),
  }),
  register_compensation: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    stepId: z.string().min(1),
    stepNumber: z.number().int().min(1),
    actionName: z.string().min(1),
    handlerType: z.enum(['API_CALL', 'TOOL_INVOCATION', 'CUSTOM_SCRIPT', 'MANUAL']).default('API_CALL'),
    targetEndpointOrTool: z.string().min(1),
    compensationPayload: z.record(z.unknown()).default({}),
  }),
  execute_compensation: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
  }),
  reconcile_operation: z.object({
    tenantId: z.string().min(1).optional(),
    executionId: z.string().min(1),
    stepNumber: z.number().int().min(1),
    verificationStatus: z.enum(['CONFIRMED_SUCCESS', 'CONFIRMED_FAILED', 'RECONCILIATION_ABORT']),
    externalResult: z.record(z.unknown()).optional(),
    explanation: z.string().min(1),
  }),
  get_recovery_metrics: z.object({
    tenantId: z.string().min(1).optional(),
  }),
} as const;

export function registerTools(server: Server, coordinator: RevivExecutionCoordinator): void {
  const tools: Tool[] = [
    {
      name: 'create_execution',
      description: 'Create a new execution instance with a workflow definition and initial state.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          workflowId: { type: 'string', description: 'Unique workflow identifier' },
          workflowVersion: { type: 'string', description: 'Semantic version of workflow', default: '1.0.0' },
          stateSchemaVersion: { type: 'string', description: 'State JSON schema version', default: '1.0' },
          initialState: { type: 'object', description: 'Initial state variables' },
          maxRetries: { type: 'number', description: 'Max retry attempts permitted', default: 3 },
        },
        required: ['workflowId'],
      },
    },
    {
      name: 'start_execution',
      description: 'Transition an eligible execution into the RUNNING state.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID to start' },
        },
        required: ['executionId'],
      },
    },
    {
      name: 'record_step',
      description: 'Record a tool invocation or workflow step, checking idempotency registry and crash windows.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          stepNumber: { type: 'number', description: 'Monotonic step number (1-based)' },
          stepName: { type: 'string', description: 'Descriptive step name' },
          toolName: { type: 'string', description: 'Underlying tool or API invoked' },
          sideEffectType: {
            type: 'string',
            enum: ['READ_ONLY', 'IDEMPOTENT_WRITE', 'NON_IDEMPOTENT_WRITE', 'IRREVERSIBLE'],
            default: 'READ_ONLY',
            description: 'Side effect safety categorization',
          },
          idempotencyKey: { type: 'string', description: 'Optional explicit idempotency key' },
          inputPayload: { type: 'object', description: 'Tool or step input arguments' },
        },
        required: ['executionId', 'stepNumber', 'stepName', 'inputPayload'],
      },
    },
    {
      name: 'record_step_result',
      description: 'Record the result or failure of a step. Automatically classifies failures if failed.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          stepNumber: { type: 'number', description: 'Step number' },
          isSuccess: { type: 'boolean', description: 'Whether the step completed successfully' },
          outputResult: { type: 'object', description: 'Output result on success' },
          errorMessage: { type: 'string', description: 'Error message on failure' },
          errorDetails: { type: 'object', description: 'Structured error metadata' },
        },
        required: ['executionId', 'stepNumber', 'isSuccess'],
      },
    },
    {
      name: 'create_checkpoint',
      description: 'Persist a durable cryptographic checkpoint of execution state with SHA-256 integrity hash.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          workflowState: { type: 'object', description: 'Current full workflow state snapshot' },
          lastCompletedStepNumber: { type: 'number', description: 'Last successfully verified step number' },
          metadata: { type: 'object', description: 'Optional checkpoint metadata' },
        },
        required: ['executionId', 'workflowState', 'lastCompletedStepNumber'],
      },
    },
    {
      name: 'get_execution',
      description: 'Retrieve execution state, metadata, snapshots, and current status.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
        },
        required: ['executionId'],
      },
    },
    {
      name: 'get_execution_timeline',
      description: 'Retrieve chronological execution events, step history, and checkpoints.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
        },
        required: ['executionId'],
      },
    },
    {
      name: 'classify_failure',
      description: 'Classify an error into 10 structured failure categories with confidence and explanation.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          errorMessage: { type: 'string', description: 'Error message or exception string' },
          statusCode: { type: 'number', description: 'Optional HTTP status code' },
          stack: { type: 'string', description: 'Optional stack trace' },
        },
        required: ['executionId', 'errorMessage'],
      },
    },
    {
      name: 'analyze_recovery',
      description: 'Synthesize an intelligent RecoveryPlan evaluating checkpoint compatibility, retry budget, and side effects.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
        },
        required: ['executionId'],
      },
    },
    {
      name: 'retry_step',
      description: 'Retry a failed step only if allowed by retry budget, side-effect safety, and policy.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          stepNumber: { type: 'number', description: 'Step number to retry' },
        },
        required: ['executionId', 'stepNumber'],
      },
    },
    {
      name: 'resume_execution',
      description: 'Resume execution from a cryptographically verified and compatible checkpoint.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          checkpointId: { type: 'string', description: 'Checkpoint ID to restore from' },
        },
        required: ['executionId', 'checkpointId'],
      },
    },
    {
      name: 'approve_recovery',
      description: 'Approve a proposed recovery plan or dangerous action awaiting human confirmation.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          approvalId: { type: 'string', description: 'Approval request ID' },
          reviewedBy: { type: 'string', description: 'Reviewer name or identifier' },
          reviewComment: { type: 'string', description: 'Optional review comment' },
        },
        required: ['approvalId', 'reviewedBy'],
      },
    },
    {
      name: 'reject_recovery',
      description: 'Reject a proposed recovery plan or dangerous action.',
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          approvalId: { type: 'string', description: 'Approval request ID' },
          reviewedBy: { type: 'string', description: 'Reviewer identifier' },
          reviewComment: { type: 'string', description: 'Rejection reason' },
        },
        required: ['approvalId', 'reviewedBy'],
      },
    },
    {
      name: 'cancel_execution',
      description: 'Abort an active or paused execution.',
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          reason: { type: 'string', description: 'Reason for cancellation' },
        },
        required: ['executionId'],
      },
    },
    {
      name: 'register_compensation',
      description: 'Register a compensating action handler for step rollback.',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          stepId: { type: 'string', description: 'Step ID' },
          stepNumber: { type: 'number', description: 'Step number' },
          actionName: { type: 'string', description: 'Compensation action name' },
          handlerType: {
            type: 'string',
            enum: ['API_CALL', 'TOOL_INVOCATION', 'CUSTOM_SCRIPT', 'MANUAL'],
            default: 'API_CALL',
          },
          targetEndpointOrTool: { type: 'string', description: 'Rollback target endpoint or tool' },
          compensationPayload: { type: 'object', description: 'Payload arguments for compensation' },
        },
        required: ['executionId', 'stepId', 'stepNumber', 'actionName', 'targetEndpointOrTool', 'compensationPayload'],
      },
    },
    {
      name: 'execute_compensation',
      description: 'Execute registered compensations in reverse Saga order (LIFO) to revert side effects.',
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID to compensate' },
        },
        required: ['executionId'],
      },
    },
    {
      name: 'reconcile_operation',
      description: 'Verify status of an operation with an external system to resolve crash windows (NEEDS_RECONCILIATION).',
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
          executionId: { type: 'string', description: 'Execution ID' },
          stepNumber: { type: 'number', description: 'Step number' },
          verificationStatus: {
            type: 'string',
            enum: ['CONFIRMED_SUCCESS', 'CONFIRMED_FAILED', 'RECONCILIATION_ABORT'],
            description: 'External reconciliation outcome',
          },
          externalResult: { type: 'object', description: 'Observed external result' },
          explanation: { type: 'string', description: 'Reconciliation justification' },
        },
        required: ['executionId', 'stepNumber', 'verificationStatus', 'explanation'],
      },
    },
    {
      name: 'get_recovery_metrics',
      description: 'Retrieve aggregated recovery statistics, failure classifications, and MTTR.',
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      inputSchema: {
        type: 'object',
        properties: {
          tenantId: { type: 'string', description: 'Tenant identifier', default: 'default-tenant' },
        },
      },
    },
  ];

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const defaultTenant = process.env.REVIV_TENANT_ID || 'default-tenant';

    const schema = TOOL_SCHEMAS[name as keyof typeof TOOL_SCHEMAS];
    if (!schema) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown tool: ${name}` }],
      };
    }

    const parsed = schema.safeParse(args ?? {});
    if (!parsed.success) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                error: 'VALIDATION_ERROR',
                tool: name,
                issues: parsed.error.issues,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    const a = parsed.data as Record<string, any>;
    const tenantId = (a.tenantId as string) || defaultTenant;

    try {
      switch (name) {
        case 'create_execution': {
          const result = await coordinator.createExecution({
            tenantId,
            workflowId: a.workflowId,
            workflowVersion: a.workflowVersion,
            stateSchemaVersion: a.stateSchemaVersion,
            initialState: a.initialState,
            maxRetries: a.maxRetries,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'start_execution': {
          const result = await coordinator.startExecution(tenantId, a.executionId);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'record_step': {
          const result = await coordinator.recordStep(tenantId, {
            executionId: a.executionId,
            stepNumber: a.stepNumber,
            stepName: a.stepName,
            toolName: a.toolName,
            sideEffectType: a.sideEffectType,
            idempotencyKey: a.idempotencyKey,
            inputPayload: a.inputPayload,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'record_step_result': {
          const result = await coordinator.recordStepResult(tenantId, {
            executionId: a.executionId,
            stepNumber: a.stepNumber,
            isSuccess: a.isSuccess,
            outputResult: a.outputResult,
            errorMessage: a.errorMessage,
            errorDetails: a.errorDetails,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'create_checkpoint': {
          const result = await coordinator.createCheckpoint(tenantId, {
            executionId: a.executionId,
            workflowState: a.workflowState,
            lastCompletedStepNumber: a.lastCompletedStepNumber,
            metadata: a.metadata,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'get_execution': {
          const result = await coordinator.getExecution(tenantId, a.executionId);
          if (!result) {
            return {
              isError: true,
              content: [{ type: 'text', text: `Execution ${a.executionId} not found` }],
            };
          }
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'get_execution_timeline': {
          const result = await coordinator.getExecutionTimeline(tenantId, a.executionId);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'classify_failure': {
          const result = await coordinator.classifyFailure(tenantId, a.executionId, {
            message: a.errorMessage,
            statusCode: a.statusCode,
            stack: a.stack,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'analyze_recovery': {
          const result = await coordinator.analyzeRecovery(tenantId, a.executionId);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'retry_step': {
          const result = await coordinator.retryStep(tenantId, a.executionId, a.stepNumber);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'resume_execution': {
          const result = await coordinator.resumeExecution(tenantId, a.executionId, a.checkpointId);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'approve_recovery': {
          const result = await coordinator.approveRecovery(tenantId, a.approvalId, a.reviewedBy, a.reviewComment);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'reject_recovery': {
          const result = await coordinator.rejectRecovery(tenantId, a.approvalId, a.reviewedBy, a.reviewComment);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'cancel_execution': {
          const result = await coordinator.cancelExecution(tenantId, a.executionId, a.reason);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'register_compensation': {
          const result = await coordinator.registerCompensation(tenantId, {
            executionId: a.executionId,
            stepId: a.stepId,
            stepNumber: a.stepNumber,
            actionName: a.actionName,
            handlerType: a.handlerType,
            targetEndpointOrTool: a.targetEndpointOrTool,
            compensationPayload: a.compensationPayload,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'execute_compensation': {
          const result = await coordinator.executeCompensation(tenantId, a.executionId);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'reconcile_operation': {
          const result = await coordinator.reconcileOperation(tenantId, {
            executionId: a.executionId,
            stepNumber: a.stepNumber,
            verificationStatus: a.verificationStatus,
            externalResult: a.externalResult,
            explanation: a.explanation,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'get_recovery_metrics': {
          const result = await coordinator.getRecoveryMetrics(tenantId);
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        default: {
          return {
            isError: true,
            content: [{ type: 'text', text: `Unknown tool: ${name}` }],
          };
        }
      }
    } catch (err: any) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Error executing ${name}: ${err.message}` }],
      };
    }
  });
}
