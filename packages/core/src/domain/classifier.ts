import { FailureCategory, FailureClassification } from '../types/index.js';

export interface ErrorContext {
  message?: string;
  name?: string;
  code?: string | number;
  statusCode?: number;
  stack?: string;
  responseBody?: unknown;
  toolName?: string;
}

export class FailureClassifier {
  /**
   * Classify any caught error or failure message into one of 10 structured failure categories.
   * Emits confidence, explanation, and safe retryability.
   * CRITICAL PRINCIPLE: Never treat an unknown failure as automatically retryable.
   */
  public static classify(err: unknown, context?: ErrorContext): FailureClassification {
    const errorString = this.extractErrorString(err, context);
    const statusCode = context?.statusCode || this.extractStatusCode(err);

    // 1. Rate Limit
    if (
      statusCode === 429 ||
      /rate[_\s-]?limit/i.test(errorString) ||
      /too\s+many\s+requests/i.test(errorString) ||
      /quota[_\s-]?exceeded/i.test(errorString) ||
      /throttled/i.test(errorString)
    ) {
      const retryAfterSeconds = this.extractRetryAfter(err, context);
      return {
        category: 'RATE_LIMIT',
        confidence: 0.98,
        explanation: 'The request was throttled by the external API or provider due to rate limits or quota constraints.',
        isRetryable: true,
        suggestedBackoffMs: retryAfterSeconds ? retryAfterSeconds * 1000 : 5000,
        matchedRule: 'HTTP_429_OR_RATE_LIMIT_PATTERN',
        extractedMetadata: { statusCode: 429, retryAfterSeconds },
      };
    }

    // 2. Authentication
    if (
      statusCode === 401 ||
      /unauthorized/i.test(errorString) ||
      /invalid[_\s-]?token/i.test(errorString) ||
      /expired[_\s-]?token/i.test(errorString) ||
      /jwt\s+expired/i.test(errorString) ||
      /bad[_\s-]?credentials/i.test(errorString) ||
      /invalid[_\s-]?api[_\s-]?key/i.test(errorString)
    ) {
      return {
        category: 'AUTHENTICATION',
        confidence: 0.95,
        explanation: 'Authentication failed. Credentials, API keys, or tokens are expired or invalid. Automatic retry is unsafe without refreshed credentials.',
        isRetryable: false,
        matchedRule: 'HTTP_401_OR_AUTH_PATTERN',
        extractedMetadata: { statusCode: 401 },
      };
    }

    // 3. Authorization
    if (
      statusCode === 403 ||
      /forbidden/i.test(errorString) ||
      /permission[_\s-]?denied/i.test(errorString) ||
      /access[_\s-]?denied/i.test(errorString) ||
      /insufficient[_\s-]?scope/i.test(errorString)
    ) {
      return {
        category: 'AUTHORIZATION',
        confidence: 0.95,
        explanation: 'Authorization rejected. Caller lacks necessary permissions or scope for this action. Retrying will not succeed.',
        isRetryable: false,
        matchedRule: 'HTTP_403_OR_PERMISSION_DENIED',
        extractedMetadata: { statusCode: 403 },
      };
    }

    // 4. Timeouts
    if (
      statusCode === 408 ||
      statusCode === 504 ||
      /etimedout/i.test(errorString) ||
      /timeout/i.test(errorString) ||
      /timed[_\s-]?out/i.test(errorString) ||
      /deadline[_\s-]?exceeded/i.test(errorString)
    ) {
      return {
        category: 'TIMEOUT',
        confidence: 0.92,
        explanation: 'Operation execution deadline or network socket timeout was exceeded before completing.',
        isRetryable: true,
        suggestedBackoffMs: 3000,
        matchedRule: 'TIMEOUT_SIGNATURE',
        extractedMetadata: { statusCode },
      };
    }

    // 5. Transient Network Failures
    if (
      /econnreset/i.test(errorString) ||
      /econnrefused/i.test(errorString) ||
      /enotfound/i.test(errorString) ||
      /eai_again/i.test(errorString) ||
      /socket\s+hang\s+up/i.test(errorString) ||
      /network\s+error/i.test(errorString) ||
      statusCode === 502 ||
      statusCode === 503
    ) {
      return {
        category: 'TRANSIENT_NETWORK',
        confidence: 0.90,
        explanation: 'Transient network failure or temporary gateway unreachable. Safe to retry with exponential backoff.',
        isRetryable: true,
        suggestedBackoffMs: 2000,
        matchedRule: 'NETWORK_SOCKET_OR_GATEWAY_ERROR',
        extractedMetadata: { statusCode },
      };
    }

    // 6. Invalid Tool Arguments
    if (
      statusCode === 400 ||
      statusCode === 422 ||
      /invalid[_\s-]?argument/i.test(errorString) ||
      /validation[_\s-]?error/i.test(errorString) ||
      /zoderror/i.test(errorString) ||
      /malformed[_\s-]?json/i.test(errorString) ||
      /missing\s+required\s+parameter/i.test(errorString)
    ) {
      return {
        category: 'INVALID_TOOL_ARGUMENTS',
        confidence: 0.94,
        explanation: 'Tool or API arguments are invalid or violate schema validation rules. Immediate retry with identical inputs will fail.',
        isRetryable: false,
        matchedRule: 'VALIDATION_OR_MALFORMED_INPUT',
        extractedMetadata: { statusCode },
      };
    }

    // 7. Resource Exhaustion
    if (
      /out\s+of\s+memory/i.test(errorString) ||
      /heap\s+out\s+of\s+memory/i.test(errorString) ||
      /token[_\s-]?limit\s+exceeded/i.test(errorString) ||
      /disk\s+full/i.test(errorString) ||
      /enospc/i.test(errorString)
    ) {
      return {
        category: 'RESOURCE_EXHAUSTION',
        confidence: 0.93,
        explanation: 'System or model context resource exhaustion (OOM, disk full, or token limit exceeded).',
        isRetryable: false,
        matchedRule: 'RESOURCE_EXHAUSTION_PATTERN',
      };
    }

    // 8. External Service Errors (500 Internal Server Error)
    if (statusCode === 500 || /internal\s+server\s+error/i.test(errorString) || /upstream\s+failure/i.test(errorString)) {
      return {
        category: 'EXTERNAL_SERVICE_ERROR',
        confidence: 0.85,
        explanation: 'External service returned an internal 500 error. May be transient if external service recovers.',
        isRetryable: true,
        suggestedBackoffMs: 4000,
        matchedRule: 'EXTERNAL_500_ERROR',
        extractedMetadata: { statusCode: 500 },
      };
    }

    // 9. Application Logic Errors
    if (
      /typeerror/i.test(errorString) ||
      /referenceerror/i.test(errorString) ||
      /nullpointer/i.test(errorString) ||
      /cannot\s+read\s+properties\s+of\s+undefined/i.test(errorString) ||
      /invariant\s+violation/i.test(errorString)
    ) {
      return {
        category: 'APPLICATION_LOGIC_ERROR',
        confidence: 0.91,
        explanation: 'Internal software bug or unhandled exception in application logic. Retrying without code fix is not advised.',
        isRetryable: false,
        matchedRule: 'RUNTIME_CODE_EXCEPTION',
      };
    }

    // 10. Unknown Failures (Safe fallback)
    return {
      category: 'UNKNOWN',
      confidence: 0.50,
      explanation: 'Failure signature did not match known operational categories. REVIV policy requires manual review or deliberate escalation.',
      isRetryable: false, // NEVER assume unknown failure is safely retryable!
      suggestedBackoffMs: undefined,
      matchedRule: 'DEFAULT_UNKNOWN_FALLBACK',
      extractedMetadata: { rawMessage: errorString.slice(0, 300) },
    };
  }

  private static extractErrorString(err: unknown, context?: ErrorContext): string {
    let str = '';
    if (typeof err === 'string') {
      str = err;
    } else if (err instanceof Error) {
      str = `${err.name}: ${err.message}`;
    } else if (typeof err === 'object' && err !== null) {
      str = JSON.stringify(err);
    }
    if (context?.message) str += ` | ContextMsg: ${context.message}`;
    if (context?.name) str += ` | ContextName: ${context.name}`;
    return str;
  }

  private static extractStatusCode(err: unknown): number | undefined {
    if (typeof err === 'object' && err !== null) {
      const e = err as Record<string, unknown>;
      if (typeof e.statusCode === 'number') return e.statusCode;
      if (typeof e.status === 'number') return e.status;
      if (typeof e.code === 'number') return e.code;
    }
    return undefined;
  }

  private static extractRetryAfter(err: unknown, context?: ErrorContext): number | undefined {
    if (context?.responseBody && typeof context.responseBody === 'object') {
      const body = context.responseBody as Record<string, unknown>;
      if (typeof body.retry_after === 'number') return body.retry_after;
      if (typeof body.retryAfter === 'number') return body.retryAfter;
    }
    return undefined;
  }
}
