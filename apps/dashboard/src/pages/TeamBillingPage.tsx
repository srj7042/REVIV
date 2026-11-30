import React from 'react';
import { CreditCard, HardDrive, Shield, Users } from 'lucide-react';

export const TeamBillingPage: React.FC = () => {
  const members = [
    { name: 'Suraj Jaiswal', email: 'suraj@reviv.infra', role: 'OWNER', status: 'Active' },
    { name: 'AI Reliability Agent', email: 'agent-daemon@reviv.infra', role: 'MCP_RUNNER', status: 'Active' },
    { name: 'Platform Engineering', email: 'platform-team@company.internal', role: 'ADMIN', status: 'Active' },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Workspace Plan */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
        <div className="flex items-center justify-between pb-4 border-b border-graphite-800">
          <div>
            <div className="text-xs uppercase font-mono text-electric-blue font-semibold">Current Subscription</div>
            <h2 className="text-base font-semibold text-white mt-0.5">Enterprise Recovery Infrastructure</h2>
          </div>
          <span className="px-2.5 py-1 rounded bg-electric-deepBlue/15 text-electric-blue border border-electric-deepBlue/30 text-xs font-mono font-semibold">
            Dedicated Cluster
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-mono">
          <div className="bg-graphite-950 p-3 rounded border border-graphite-800">
            <div className="text-graphite-400 text-[10px] uppercase">Concurrent Executions</div>
            <div className="text-lg font-bold text-white mt-1">24 / 500</div>
          </div>
          <div className="bg-graphite-950 p-3 rounded border border-graphite-800">
            <div className="text-graphite-400 text-[10px] uppercase">Event Retention</div>
            <div className="text-lg font-bold text-white mt-1">90 Days</div>
          </div>
          <div className="bg-graphite-950 p-3 rounded border border-graphite-800">
            <div className="text-graphite-400 text-[10px] uppercase">Idempotency Locks</div>
            <div className="text-lg font-bold text-emerald-400 mt-1">Active</div>
          </div>
        </div>
      </div>

      {/* Team Members */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-white mb-1 flex items-center gap-2">
          <Users className="h-4 w-4 text-electric-blue" />
          <span>Team Members & Roles</span>
        </h2>
        <p className="text-xs text-graphite-400 mb-4">RBAC access controls for recovery operations</p>

        <div className="divide-y divide-graphite-800/60">
          {members.map((m, i) => (
            <div key={i} className="py-3 flex items-center justify-between text-xs">
              <div>
                <div className="font-medium text-white">{m.name}</div>
                <div className="text-graphite-400 text-[11px] font-mono">{m.email}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-graphite-950 border border-graphite-800 text-graphite-300">
                  {m.role}
                </span>
                <span className="text-emerald-400 text-[11px] font-mono">{m.status}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
