import React from 'react';
import {
  Activity,
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Cpu,
  Layers,
  LineChart,
  Radio,
  Settings,
  Shield,
  Sliders,
  Users,
} from 'lucide-react';

export interface SidebarProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  pendingApprovalsCount: number;
}

export const Sidebar: React.FC<SidebarProps> = ({ currentTab, onSelectTab, pendingApprovalsCount }) => {
  const navItems = [
    { id: 'overview', label: 'Overview', icon: LineChart },
    { id: 'executions', label: 'Executions', icon: Layers },
    { id: 'timeline', label: 'Timeline & Journal', icon: Clock },
    {
      id: 'recovery',
      label: 'Recovery Center',
      icon: AlertTriangle,
      badge: pendingApprovalsCount > 0 ? pendingApprovalsCount : undefined,
    },
    { id: 'checkpoints', label: 'Checkpoint Explorer', icon: BookmarkCheck },
    { id: 'policies', label: 'Policies & Backoff', icon: Sliders },
    { id: 'analytics', label: 'Analytics & MTTR', icon: Activity },
    { id: 'integrations', label: 'MCP & Integrations', icon: Cpu },
    { id: 'team-billing', label: 'Team & Billing', icon: Users },
  ];

  return (
    <aside className="w-64 border-r border-graphite-800 bg-graphite-900 flex flex-col justify-between select-none">
      <div>
        {/* Brand Header */}
        <div className="h-16 flex items-center px-6 border-b border-graphite-800 gap-3">
          <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-electric-deepBlue to-electric-violet flex items-center justify-center shadow-lg shadow-electric-deepBlue/20">
            <Shield className="h-5 w-5 text-white stroke-[2.2]" />
          </div>
          <div>
            <div className="font-bold tracking-tight text-white flex items-center gap-1.5 text-base">
              REVIV
              <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-electric-deepBlue/20 text-electric-blue border border-electric-deepBlue/30">
                MCP
              </span>
            </div>
            <div className="text-[11px] text-graphite-400">Agent Recovery Infra</div>
          </div>
        </div>

        {/* Workspace Scope Badge */}
        <div className="p-4 border-b border-graphite-800/60">
          <div className="bg-graphite-950/80 rounded-md p-2.5 border border-graphite-800 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase font-mono text-graphite-400 tracking-wider">Tenant Scope</div>
              <div className="text-xs font-medium text-white truncate">production-ai-infra</div>
            </div>
            <div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" title="Live Sync Active" />
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-electric-deepBlue/15 text-electric-blue border border-electric-deepBlue/30 shadow-sm'
                    : 'text-graphite-400 hover:text-white hover:bg-graphite-850'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${isActive ? 'text-electric-blue' : 'text-graphite-400'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-semibold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Protocol Daemon Status */}
      <div className="p-4 border-t border-graphite-800 bg-graphite-950/50">
        <div className="flex items-center gap-2 text-xs text-graphite-400 mb-2">
          <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
          <span className="font-mono text-[11px] text-emerald-300">MCP Daemon Online</span>
        </div>
        <div className="text-[11px] font-mono text-graphite-400 truncate">
          stdio: <span className="text-graphite-200">reviv-mcp</span>
        </div>
        <div className="text-[11px] font-mono text-graphite-400 truncate">
          http: <span className="text-graphite-200">:3001/sse</span>
        </div>
      </div>
    </aside>
  );
};
