import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  RotateCcw,
  Shield,
  ShieldAlert,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { ApprovalRequest, ExecutionRecord, RecoveryPlan } from '../types/index.js';

export interface RecoveryCenterPageProps {
  failedExecutions: ExecutionRecord[];
  pendingApprovals: ApprovalRequest[];
  onSelectExecution: (id: string) => void;
  onResolveApproval: (id: string, action: 'approve' | 'reject') => void;
  onTriggerReconciliation?: (executionId: string) => void;
}

export const RecoveryCenterPage: React.FC<RecoveryCenterPageProps> = ({
  failedExecutions,
  pendingApprovals,
  onSelectExecution,
  onResolveApproval,
  onTriggerReconciliation,
}) => {
  return (
    <div className="space-y-6">
      {/* Human Approval Requests Section */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
        <div className="flex items-center justify-between pb-4 border-b border-graphite-800">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <span>Human-in-the-Loop Approval Requests ({pendingApprovals.length})</span>
            </h2>
            <p className="text-xs text-graphite-400">
              High-risk actions, irreversible operations, and crash-window exceptions requiring operator authorization.
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {pendingApprovals.map((req) => (
            <div
              key={req.id}
              className="p-4 bg-graphite-950 border border-amber-500/30 rounded-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40">
                    {req.riskLevel} RISK
                  </span>
                  <span className="text-xs font-semibold text-white font-mono">{req.actionType}</span>
                </div>
                <p className="text-xs text-graphite-300">{req.description}</p>
                <div className="text-[11px] text-graphite-400 font-mono">
                  Execution: <span className="text-electric-blue">{req.executionId}</span> • Requested by: {req.requestedBy}
                </div>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto justify-end">
                <button
                  onClick={() => onResolveApproval(req.id, 'reject')}
                  className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-md text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  <span>Reject</span>
                </button>
                <button
                  onClick={() => onResolveApproval(req.id, 'approve')}
                  className="px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 rounded-md text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  <span>Authorize Recovery</span>
                </button>
              </div>
            </div>
          ))}

          {pendingApprovals.length === 0 && (
            <div className="py-6 text-center text-xs text-graphite-400">
              No pending approval requests. All recovery operations are operating within policy safety margins.
            </div>
          )}
        </div>
      </div>

      {/* Failed & Interrupted Workflows Queue */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
        <div className="pb-4 border-b border-graphite-800">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-rose-400" />
            <span>Failed & Unresolved Workflows ({failedExecutions.length})</span>
          </h2>
          <p className="text-xs text-graphite-400">
            Workflows flagged with classified failures, timeouts, rate limits, or crash windows.
          </p>
        </div>

        <div className="mt-4 divide-y divide-graphite-800/60">
          {failedExecutions.map((exec) => (
            <div
              key={exec.id}
              className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-graphite-850/40 px-3 rounded-lg transition"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white font-mono">{exec.workflowId}</span>
                  <span className="text-[10px] font-mono text-graphite-400">v{exec.workflowVersion}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                    {exec.failureCategory || 'UNKNOWN'}
                  </span>
                </div>
                <p className="text-xs text-rose-300/80 font-mono truncate max-w-2xl">{exec.failureReason}</p>
                <div className="text-[11px] text-graphite-400 flex items-center gap-4 font-mono">
                  <span>ID: {exec.id}</span>
                  <span>Step: {exec.currentStepNumber}</span>
                  <span>Retries: {exec.retryCount}/{exec.maxRetries}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto justify-end">
                <button
                  onClick={() => onSelectExecution(exec.id)}
                  className="px-3 py-1.5 bg-graphite-800 hover:bg-graphite-700 text-white rounded-md text-xs font-medium flex items-center gap-1.5 transition"
                >
                  <span>Inspect Timeline</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}

          {failedExecutions.length === 0 && (
            <div className="py-8 text-center text-xs text-graphite-400">
              Zero active failures in queue. All workflows executing cleanly.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
