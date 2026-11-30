import { ExecutionPolicy } from '../types/index.js';

export class PolicyEngine {
  public static readonly DEFAULT_POLICY: ExecutionPolicy = {
    id: 'default-policy',
    tenantId: 'system',
    maxRetries: 3,
    initialBackoffMs: 1000,
    maxBackoffMs: 30000,
    backoffMultiplier: 2.0,
    jitterRatio: 0.2, // 20% jitter
    stepTimeoutSeconds: 60,
    circuitBreakerThreshold: 5,
    circuitBreakerResetSeconds: 300,
    requireApprovalForNonIdempotentRetry: true,
    requireApprovalForIrreversibleActions: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  /**
   * Calculate bounded exponential backoff with randomized jitter.
   */
  public static calculateBackoff(attempt: number, policy: ExecutionPolicy = this.DEFAULT_POLICY): number {
    const rawBackoff = Math.min(
      policy.maxBackoffMs,
      policy.initialBackoffMs * Math.pow(policy.backoffMultiplier, Math.max(0, attempt - 1))
    );

    // Apply jitter: +/- (jitterRatio * rawBackoff)
    const jitterMagnitude = rawBackoff * policy.jitterRatio;
    const randomizedJitter = (Math.random() * 2 - 1) * jitterMagnitude;
    const finalBackoff = Math.round(Math.max(policy.initialBackoffMs, rawBackoff + randomizedJitter));

    return Math.min(finalBackoff, policy.maxBackoffMs);
  }

  /**
   * Check whether circuit breaker has tripped based on recent consecutive failures.
   */
  public static isCircuitBreakerTripped(
    consecutiveFailures: number,
    policy: ExecutionPolicy = this.DEFAULT_POLICY
  ): boolean {
    return consecutiveFailures >= policy.circuitBreakerThreshold;
  }
}
