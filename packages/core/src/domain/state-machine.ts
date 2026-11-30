import { ExecutionState } from '../types/index.js';

export class InvalidStateTransitionError extends Error {
  constructor(
    public readonly currentState: ExecutionState,
    public readonly attemptedState: ExecutionState,
    public readonly executionId?: string,
    public readonly reason?: string
  ) {
    super(
      `Illegal execution state transition from [${currentState}] to [${attemptedState}]${
        executionId ? ` for execution ${executionId}` : ''
      }${reason ? `: ${reason}` : ''}`
    );
    this.name = 'InvalidStateTransitionError';
  }
}

/**
 * Valid execution state transition table.
 * Strictly enforces lifecycle flow and prevents unauthorized or nonsensical state leaps.
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<ExecutionState, ReadonlySet<ExecutionState>>> = {
  CREATED: new Set<ExecutionState>(['READY', 'CANCELLED']),
  READY: new Set<ExecutionState>(['RUNNING', 'CANCELLED']),
  RUNNING: new Set<ExecutionState>([
    'PAUSED',
    'WAITING_APPROVAL',
    'RECOVERING',
    'COMPLETED',
    'FAILED',
    'CANCELLED',
    'NEEDS_RECONCILIATION',
  ]),
  PAUSED: new Set<ExecutionState>(['RUNNING', 'CANCELLED']),
  WAITING_APPROVAL: new Set<ExecutionState>(['RUNNING', 'RECOVERING', 'FAILED', 'CANCELLED']),
  RECOVERING: new Set<ExecutionState>([
    'RUNNING',
    'WAITING_APPROVAL',
    'COMPENSATING',
    'NEEDS_RECONCILIATION',
    'FAILED',
    'CANCELLED',
  ]),
  FAILED: new Set<ExecutionState>(['RECOVERING', 'COMPENSATING', 'CANCELLED']),
  NEEDS_RECONCILIATION: new Set<ExecutionState>([
    'RUNNING',
    'RECOVERING',
    'WAITING_APPROVAL',
    'FAILED',
    'CANCELLED',
  ]),
  COMPENSATING: new Set<ExecutionState>(['COMPENSATED', 'FAILED', 'WAITING_APPROVAL']),
  COMPLETED: new Set<ExecutionState>([]), // Terminal
  CANCELLED: new Set<ExecutionState>([]), // Terminal
  COMPENSATED: new Set<ExecutionState>([]), // Terminal
};

export class ExecutionStateMachine {
  /**
   * Check if transition is valid without throwing.
   */
  public static canTransition(current: ExecutionState, next: ExecutionState): boolean {
    const allowed = ALLOWED_TRANSITIONS[current];
    return allowed ? allowed.has(next) : false;
  }

  /**
   * Assert transition is valid, throwing InvalidStateTransitionError if illegal.
   */
  public static assertTransition(
    current: ExecutionState,
    next: ExecutionState,
    executionId?: string,
    reason?: string
  ): void {
    if (!this.canTransition(current, next)) {
      throw new InvalidStateTransitionError(current, next, executionId, reason);
    }
  }

  /**
   * Check if a state is terminal (execution cannot leave this state).
   */
  public static isTerminal(state: ExecutionState): boolean {
    return state === 'COMPLETED' || state === 'CANCELLED' || state === 'COMPENSATED';
  }

  /**
   * Check if execution can run active work.
   */
  public static isExecutable(state: ExecutionState): boolean {
    return state === 'RUNNING';
  }

  /**
   * Check if execution is in a recovery or failed state that permits recovery planning.
   */
  public static isRecoverable(state: ExecutionState): boolean {
    return state === 'FAILED' || state === 'RECOVERING' || state === 'NEEDS_RECONCILIATION';
  }

  /**
   * Returns all permissible target states from current state.
   */
  public static getAllowedNextStates(current: ExecutionState): ExecutionState[] {
    const allowed = ALLOWED_TRANSITIONS[current];
    return allowed ? Array.from(allowed) : [];
  }
}
