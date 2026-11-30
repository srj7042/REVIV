import { randomUUID } from 'node:crypto';
import { CompensationHandler } from '../types/index.js';

export interface RegisterCompensationParams {
  tenantId: string;
  executionId: string;
  stepId: string;
  stepNumber: number;
  actionName: string;
  handlerType: 'API_CALL' | 'TOOL_INVOCATION' | 'CUSTOM_SCRIPT' | 'MANUAL';
  targetEndpointOrTool: string;
  compensationPayload: Record<string, unknown>;
}

export class CompensationManager {
  /**
   * Register a compensation handler for a completed step.
   */
  public static registerHandler(params: RegisterCompensationParams): CompensationHandler {
    return {
      id: randomUUID(),
      tenantId: params.tenantId,
      executionId: params.executionId,
      stepId: params.stepId,
      stepNumber: params.stepNumber,
      actionName: params.actionName,
      handlerType: params.handlerType,
      targetEndpointOrTool: params.targetEndpointOrTool,
      compensationPayload: Object.freeze({ ...params.compensationPayload }),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Sort registered handlers into strict Saga rollback order (descending by stepNumber).
   */
  public static orderForCompensation(handlers: CompensationHandler[]): CompensationHandler[] {
    return [...handlers].sort((a, b) => b.stepNumber - a.stepNumber);
  }
}
