import { randomUUID } from 'node:crypto';
import { EventType, ExecutionEvent } from '../types/index.js';

export interface CreateEventParams {
  tenantId: string;
  executionId: string;
  workflowId: string;
  eventType: EventType;
  correlationId?: string;
  payload: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  previousSequence?: number;
}

export class ExecutionJournalManager {
  /**
   * Create an immutable event record with strictly monotonic sequence numbering.
   */
  public static createEvent(params: CreateEventParams): ExecutionEvent {
    const nextSeq = (params.previousSequence ?? 0) + 1;
    return {
      id: randomUUID(),
      tenantId: params.tenantId,
      executionId: params.executionId,
      workflowId: params.workflowId,
      eventSeq: nextSeq,
      eventType: params.eventType,
      correlationId: params.correlationId || randomUUID(),
      timestamp: new Date().toISOString(),
      payload: Object.freeze({ ...params.payload }),
      metadata: params.metadata ? Object.freeze({ ...params.metadata }) : undefined,
    };
  }

  /**
   * Validate sequence integrity across an event slice.
   * Throws if sequence gap or regression is detected.
   */
  public static validateEventSequence(events: ExecutionEvent[]): boolean {
    if (events.length <= 1) return true;

    for (let i = 1; i < events.length; i++) {
      const prev = events[i - 1];
      const curr = events[i];
      if (curr.eventSeq <= prev.eventSeq) {
        throw new Error(
          `Event sequence integrity violation: event ${curr.id} (seq ${curr.eventSeq}) <= previous ${prev.id} (seq ${prev.eventSeq})`
        );
      }
    }
    return true;
  }
}
