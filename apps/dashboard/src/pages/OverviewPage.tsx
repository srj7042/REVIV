import React from 'react';
import {
  Activity,
  AlertOctagon,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Layers,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { ExecutionRecord, RecoveryMetrics } from '../types/index.js';

export interface OverviewPageProps {
  metrics: RecoveryMetrics;
  executions: ExecutionRecord[];
  onSelectExecution: (id: string) => void;
  onNavigateTab: (tab: string) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  metrics,
  executions,
  onSelectExecution,
  onNavigateTab,
}) => {
  const statCards = [
    {
      title: 'Active Executions',
      value: metrics.activeExecutions,
      subtext: 'Executing workflows',
      icon: Activity,
      color: 'text-emerald-400',
      badgeBg: 'bg-emerald-500/10 border-emerald-500/20',
    },
    {
      title: 'Recovery Success Rate',
      value: `${metrics.recoverySuccessRate}%`,
      subtext: 'Preserved without restart',
      icon: ShieldCheck,
      color: 'text-electric-blue',
      badgeBg: 'bg-electric-deepBlue/10 border-electric-deepBlue/20',
    },
    {
      title: 'Failed Executions',
      value: metrics.failedExecutions,
      subtext: 'Awaiting recovery evaluation',
      icon: AlertOctagon,
      color: 'text-rose-400',
      badgeBg: 'bg-rose-500/10 border-rose-500/20',
    },
    {
      title: 'Pending Approvals',
      value: metrics.pendingApprovals,
      subtext: 'Human-in-the-loop gates',
      icon: RotateCcw,
      color: 'text-amber-400',
      badgeBg: 'bg-amber-500/10 border-amber-500/20',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <div
              key={idx}
              className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 shadow-sm hover:border-graphite-700 transition"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-graphite-400 uppercase tracking-wider">{stat.title}</span>
                <div className={`p-2 rounded-md ${stat.badgeBg}`}>
                  <Icon className={`h-4 w-4 ${stat.color}`} />
                </div>
              </div>
              <div className="mt-3 text-2xl font-bold font-mono text-white tracking-tight">{stat.value}</div>
              <div className="mt-1 text-[11px] text-graphite-400 flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-emerald-400" />
                <span>{stat.subtext}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Secondary Telemetry: MTTR and Failure Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-graphite-900 border border-graphite-800 rounded-lg p-5">
          <div className="flex items-center justify-between pb-4 border-b border-graphite-800">
            <div>
              <h2 className="text-sm font-semibold text-white">Recent Execution Stream</h2>
              <p className="text-xs text-graphite-400">Live agent workflows monitored by REVIV</p>
            </div>
            <button
              onClick={() => onNavigateTab('executions')}
              className="text-xs text-electric-blue hover:underline flex items-center gap-1"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-graphite-800/60">
            {executions.slice(0, 5).map((exec) => {
              const stateColors: Record<string, string> = {
                RUNNING: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
                COMPLETED: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
                FAILED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
                NEEDS_RECONCILIATION: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                RECOVERING: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
              };

              return (
                <div
                  key={exec.id}
                  onClick={() => onSelectExecution(exec.id)}
                  className="py-3 flex items-center justify-between hover:bg-graphite-850/50 px-2 rounded-md cursor-pointer transition"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-white font-mono">{exec.workflowId}</span>
                      <span className="text-[10px] font-mono text-graphite-400">v{exec.workflowVersion}</span>
                    </div>
                    <div className="text-[11px] text-graphite-400 flex items-center gap-3">
                      <span>ID: {exec.id.slice(0, 14)}...</span>
                      <span>Step {exec.currentStepNumber} of {exec.totalSteps || '?'}</span>
                      <span>Retries: {exec.retryCount}/{exec.maxRetries}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                        stateColors[exec.state] || 'bg-graphite-800 text-graphite-300'
                      }`}
                    >
                      {exec.state}
                    </span>
                    <span className="text-[11px] text-graphite-400 font-mono">
                      {new Date(exec.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Failure Categories & Recovery Stats */}
        <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white pb-1">Failure Classification</h2>
            <p className="text-xs text-graphite-400 mb-4">Structured category distribution</p>

            <div className="space-y-3">
              {Object.entries(metrics.failuresByCategory).map(([cat, count]) => {
                const total = Object.values(metrics.failuresByCategory).reduce((a, b) => a + b, 0) || 1;
                const pct = Math.round((count / total) * 100);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-graphite-300">{cat}</span>
                      <span className="text-graphite-400">{count} ({pct}%)</span>
                    </div>
                    <div className="h-1.5 w-full bg-graphite-950 rounded-full overflow-hidden border border-graphite-800">
                      <div
                        className="h-full bg-gradient-to-r from-electric-deepBlue to-electric-violet"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 mt-6 border-t border-graphite-800">
            <div className="flex items-center justify-between text-xs">
              <span className="text-graphite-400">Mean Time to Recovery (MTTR)</span>
              <span className="font-mono text-emerald-400 font-semibold">{metrics.meanTimeToRecoveryMs}ms</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
