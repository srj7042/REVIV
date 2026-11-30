import React, { useState } from 'react';
import { Filter, Play, Plus, RefreshCw, Search } from 'lucide-react';
import { ExecutionRecord, ExecutionState } from '../types/index.js';

export interface ExecutionsPageProps {
  executions: ExecutionRecord[];
  onSelectExecution: (id: string) => void;
  onRefresh: () => void;
  onCreateDemoExecution?: () => void;
}

export const ExecutionsPage: React.FC<ExecutionsPageProps> = ({
  executions,
  onSelectExecution,
  onRefresh,
  onCreateDemoExecution,
}) => {
  const [search, setSearch] = useState('');
  const [selectedState, setSelectedState] = useState<string>('ALL');

  const filtered = executions.filter((e) => {
    const matchesSearch =
      e.id.toLowerCase().includes(search.toLowerCase()) ||
      e.workflowId.toLowerCase().includes(search.toLowerCase()) ||
      e.correlationId.toLowerCase().includes(search.toLowerCase());

    const matchesState = selectedState === 'ALL' || e.state === selectedState;
    return matchesSearch && matchesState;
  });

  const stateColors: Record<string, string> = {
    RUNNING: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    COMPLETED: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    FAILED: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    NEEDS_RECONCILIATION: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    RECOVERING: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
    WAITING_APPROVAL: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
    CANCELLED: 'bg-graphite-800 text-graphite-400 border-graphite-700',
  };

  return (
    <div className="space-y-4">
      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-graphite-900 border border-graphite-800 p-3 rounded-lg">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-graphite-400" />
            <input
              type="text"
              placeholder="Search by execution ID or workflow..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-graphite-950 border border-graphite-800 rounded-md pl-9 pr-3 py-1.5 text-xs text-white placeholder-graphite-400 focus:outline-none focus:border-electric-blue"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-graphite-400 ml-2" />
            <select
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              className="bg-graphite-950 border border-graphite-800 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-electric-blue"
            >
              <option value="ALL">All States</option>
              <option value="RUNNING">RUNNING</option>
              <option value="FAILED">FAILED</option>
              <option value="NEEDS_RECONCILIATION">NEEDS_RECONCILIATION</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="RECOVERING">RECOVERING</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          {onCreateDemoExecution && (
            <button
              onClick={onCreateDemoExecution}
              className="px-3 py-1.5 bg-electric-deepBlue hover:bg-blue-600 text-white rounded-md text-xs font-medium flex items-center gap-1.5 transition shadow-sm"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Execution</span>
            </button>
          )}
          <button
            onClick={onRefresh}
            className="p-1.5 rounded-md border border-graphite-800 bg-graphite-950 text-graphite-400 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Executions Table */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-graphite-800 bg-graphite-950/60 text-[11px] font-mono text-graphite-400 uppercase">
              <th className="py-3 px-4">Execution ID</th>
              <th className="py-3 px-4">Workflow</th>
              <th className="py-3 px-4">State</th>
              <th className="py-3 px-4">Step Progress</th>
              <th className="py-3 px-4">Retries</th>
              <th className="py-3 px-4">Last Updated</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-graphite-800/60 text-xs">
            {filtered.map((e) => (
              <tr
                key={e.id}
                onClick={() => onSelectExecution(e.id)}
                className="hover:bg-graphite-850/50 cursor-pointer transition"
              >
                <td className="py-3 px-4 font-mono font-medium text-electric-blue">
                  {e.id.slice(0, 16)}...
                </td>
                <td className="py-3 px-4">
                  <div className="font-medium text-white">{e.workflowId}</div>
                  <div className="text-[10px] font-mono text-graphite-400">v{e.workflowVersion}</div>
                </td>
                <td className="py-3 px-4">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                      stateColors[e.state] || 'bg-graphite-800 text-graphite-300'
                    }`}
                  >
                    {e.state}
                  </span>
                </td>
                <td className="py-3 px-4 font-mono text-graphite-300">
                  Step {e.currentStepNumber} {e.totalSteps ? `/ ${e.totalSteps}` : ''}
                </td>
                <td className="py-3 px-4 font-mono text-graphite-300">
                  {e.retryCount} / {e.maxRetries}
                </td>
                <td className="py-3 px-4 text-graphite-400 font-mono">
                  {new Date(e.updatedAt).toLocaleString()}
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-graphite-400">
                  No executions found matching filter criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
