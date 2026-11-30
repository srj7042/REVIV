import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { RevivExecutionCoordinator } from '@reviv/core';
import { z } from 'zod';

export function registerTools(server: Server, coordinator: RevivExecutionCoordinator): void {
  const tools: Tool[] = [
    {
      name: 'create_execution',
      description: 'Create a new execution instance with a workflow definition and initial state.',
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
    const a = (args || {}) as Record<string, any>;
    const tenantId = (a.tenantId as string) || 'default-tenant';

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
            inputPayload: a.inputPayload || {},
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'record_step_result': {
          const result = await coordinator.recordStepResult(tenantId, {
            executionId: a.executionId,
            stepNumber: a.stepNumber,
            isSuccess: Boolean(a.isSuccess),
            outputResult: a.outputResult,
            errorMessage: a.errorMessage,
            errorDetails: a.errorDetails,
          });
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        case 'create_checkpoint': {
          const result = await coordinator.createCheckpoint(tenantId, {
            executionId: a.executionId,
            workflowState: a.workflowState || {},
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
            compensationPayload: a.compensationPayload || {},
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
        default:
          return {
            isError: true,
            content: [{ type: 'text', text: `Unknown tool: ${name}` }],
          };
      }
    } catch (err: any) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Error executing ${name}: ${err.message}` }],
      };
    }
  });
}
