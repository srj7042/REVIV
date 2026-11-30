import React from 'react';
import { Bell, Command, ExternalLink, RefreshCw, ShieldAlert } from 'lucide-react';

export interface HeaderProps {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export const Header: React.FC<HeaderProps> = ({ title, subtitle, onRefresh, isRefreshing }) => {
  return (
    <header className="h-16 border-b border-graphite-800 bg-graphite-900/60 backdrop-blur-md px-8 flex items-center justify-between sticky top-0 z-20">
      <div>
        <h1 className="text-base font-semibold text-white tracking-tight flex items-center gap-2">
          {title}
        </h1>
        {subtitle && <p className="text-xs text-graphite-400 mt-0.5">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-3">
        {/* Quick status pill */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-graphite-950 border border-graphite-800 text-[11px] font-mono text-graphite-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>Zero-Drop State Journal</span>
        </div>

        {/* Refresh button */}
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-2 rounded-md border border-graphite-800 bg-graphite-950 text-graphite-400 hover:text-white hover:border-graphite-700 transition"
            title="Refresh Data"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-electric-blue' : ''}`} />
          </button>
        )}

        {/* MCP client badge */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-electric-deepBlue/10 border border-electric-deepBlue/20 text-electric-blue text-xs font-mono">
          <span>MCP 2024-11-05</span>
        </div>
      </div>
    </header>
  );
};
