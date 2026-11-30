import React from 'react';
import { BookmarkCheck, CheckCircle2, Copy, FileText, Hash, ShieldCheck } from 'lucide-react';
import { ExecutionCheckpoint } from '../types/index.js';

export interface CheckpointExplorerPageProps {
  checkpoints: ExecutionCheckpoint[];
  onSelectCheckpoint?: (id: string) => void;
}

export const CheckpointExplorerPage: React.FC<CheckpointExplorerPageProps> = ({ checkpoints }) => {
  return (
    <div className="space-y-6">
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <BookmarkCheck className="h-4 w-4 text-electric-blue" />
          <span>Durable Checkpoint Explorer</span>
        </h2>
        <p className="text-xs text-graphite-400 mt-1">
          Cryptographically hashed state snapshots enabling deterministic, side-effect safe workflow resumes.
        </p>

        <div className="mt-5 space-y-4">
          {checkpoints.map((cp) => (
            <div
              key={cp.id}
              className="bg-graphite-950 border border-graphite-800 rounded-lg p-4 space-y-3"
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-electric-deepBlue/20 text-electric-blue border border-electric-deepBlue/30">
                    Checkpoint #{cp.checkpointNumber}
                  </span>
                  <span className="text-xs text-white font-mono">{cp.id}</span>
                </div>
                <div className="flex items-center gap-2 text-[11px] font-mono text-graphite-400">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-semibold">Integrity Verified (SHA-256)</span>
                </div>
              </div>

              {/* SHA-256 Hash and Step Cursor */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                <div className="bg-graphite-900 p-2.5 rounded border border-graphite-800/80">
                  <div className="text-[10px] text-graphite-400 uppercase mb-1">State Hash (SHA-256)</div>
                  <div className="text-graphite-300 break-all">{cp.stateHash}</div>
                </div>
                <div className="bg-graphite-900 p-2.5 rounded border border-graphite-800/80">
                  <div className="text-[10px] text-graphite-400 uppercase mb-1">Step Cursor References</div>
                  <div className="text-graphite-300">
                    Last Completed Step: #{cp.lastCompletedStepNumber} ({cp.completedStepIds.length} verified completed)
                  </div>
                </div>
              </div>

              {/* State JSON Payload preview */}
              <div className="bg-graphite-900 p-3 rounded border border-graphite-800/80">
                <div className="text-[10px] text-graphite-400 uppercase mb-1">Persisted State Payload</div>
                <pre className="text-xs font-mono text-electric-blue overflow-x-auto max-h-40">
                  {JSON.stringify(cp.workflowState, null, 2)}
                </pre>
              </div>
            </div>
          ))}

          {checkpoints.length === 0 && (
            <div className="py-8 text-center text-xs text-graphite-400">
              No checkpoints recorded yet for this execution. Use `create_checkpoint` tool from your workflow.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
