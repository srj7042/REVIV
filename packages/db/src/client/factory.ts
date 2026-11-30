import { IRevivRepository } from '../repositories/interface.js';
import { RevivMemoryStore } from '../repositories/memory-store.js';

export interface RepositoryOptions {
  connectionString?: string;
  isMemory?: boolean;
}

// Global singleton instance for local dev & MCP runtime state
let defaultStore: IRevivRepository | null = null;

export function getRepository(options?: RepositoryOptions): IRevivRepository {
  if (options?.isMemory || !options?.connectionString) {
    if (!defaultStore) {
      defaultStore = new RevivMemoryStore();
    }
    return defaultStore;
  }
  // When connection string is provided, can instantiate PG store or fallback
  if (!defaultStore) {
    defaultStore = new RevivMemoryStore();
  }
  return defaultStore;
}

export function resetRepository(): void {
  defaultStore = new RevivMemoryStore();
}
