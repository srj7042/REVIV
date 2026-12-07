import { createHash, randomUUID } from 'node:crypto';
import { ExecutionCheckpoint } from '../types/index.js';

export interface CreateCheckpointParams {
  executionId: string;
  tenantId: string;
  checkpointNumber: number;
  workflowVersion: string;
  stateSchemaVersion: string;
  workflowState: Record<string, unknown>;
  completedStepIds: string[];
  lastCompletedStepNumber: number;
  metadata?: Record<string, unknown>;
}

export class CheckpointEngine {
  /**
   * Deterministically serialize an object to JSON with sorted keys.
   */
  public static canonicalJson(obj: unknown): string {
    if (obj === null || typeof obj !== 'object') {
      return JSON.stringify(obj) ?? 'null';
    }
    if (typeof (obj as { toJSON?: () => unknown }).toJSON === 'function') {
      return this.canonicalJson((obj as { toJSON: () => unknown }).toJSON());
    }
    if (Array.isArray(obj)) {
      return '[' + obj.map((item) => (item === undefined ? 'null' : this.canonicalJson(item))).join(',') + ']';
    }
    const record = obj as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    const pairs = keys.map((key) => {
      return JSON.stringify(key) + ':' + this.canonicalJson(record[key]);
    });
    return '{' + pairs.join(',') + '}';
  }

  /**
   * Calculate SHA-256 hash of workflow state payload.
   */
  public static computeStateHash(state: Record<string, unknown>): string {
    const canonical = this.canonicalJson(state);
    return createHash('sha256').update(canonical).digest('hex');
  }

  /**
   * Create a validated, hashed checkpoint.
   */
  public static createCheckpoint(params: CreateCheckpointParams): ExecutionCheckpoint {
    const stateHash = this.computeStateHash(params.workflowState);
    return {
      id: randomUUID(),
      executionId: params.executionId,
      tenantId: params.tenantId,
      checkpointNumber: params.checkpointNumber,
      workflowVersion: params.workflowVersion,
      stateSchemaVersion: params.stateSchemaVersion,
      stateHash,
      workflowState: Object.freeze({ ...params.workflowState }),
      completedStepIds: [...params.completedStepIds],
      lastCompletedStepNumber: params.lastCompletedStepNumber,
      metadata: params.metadata ? Object.freeze({ ...params.metadata }) : undefined,
      createdAt: new Date().toISOString(),
    };
  }

  /**
   * Validate checkpoint cryptographic integrity.
   */
  public static validateIntegrity(checkpoint: ExecutionCheckpoint): { valid: boolean; calculatedHash: string } {
    const calculatedHash = this.computeStateHash(checkpoint.workflowState);
    return {
      valid: calculatedHash === checkpoint.stateHash,
      calculatedHash,
    };
  }

  /**
   * Validate compatibility between checkpoint and target workflow version / schema version.
   */
  public static validateCompatibility(
    checkpoint: ExecutionCheckpoint,
    targetWorkflowVersion: string,
    targetSchemaVersion: string
  ): { compatible: boolean; reason?: string } {
    // Exact schema version match required
    if (checkpoint.stateSchemaVersion !== targetSchemaVersion) {
      return {
        compatible: false,
        reason: `Schema version mismatch: Checkpoint has version '${checkpoint.stateSchemaVersion}', target requires '${targetSchemaVersion}'`,
      };
    }

    // Workflow major version check (semantic versioning assumption)
    const checkpointMajor = checkpoint.workflowVersion.split('.')[0];
    const targetMajor = targetWorkflowVersion.split('.')[0];

    if (checkpointMajor !== targetMajor) {
      return {
        compatible: false,
        reason: `Breaking workflow major version change: Checkpoint v${checkpoint.workflowVersion} vs Target v${targetWorkflowVersion}`,
      };
    }

    return { compatible: true };
  }
}
