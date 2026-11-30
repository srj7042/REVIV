import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, Cpu, Key, Radio, Terminal, Webhook } from 'lucide-react';

export const IntegrationsPage: React.FC = () => {
  const [copiedKey, setCopiedKey] = useState(false);

  const copySnippet = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const claudeCodeConfig = JSON.stringify(
    {
      mcpServers: {
        reviv: {
          command: "node",
          args: ["/path/to/REVIV/packages/mcp-server/dist/bin/cli.js"],
          env: {
            REVIV_TENANT_ID: "default-tenant",
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="space-y-6 max-w-4xl">
      {/* MCP Connection Setup Card */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-graphite-800">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Cpu className="h-4 w-4 text-electric-blue" />
              <span>Model Context Protocol (MCP) Setup</span>
            </h2>
            <p className="text-xs text-graphite-400 mt-0.5">
              Connect Claude Code, Cursor, Codex, or any MCP-compatible agent to REVIV.
            </p>
          </div>
          <span className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-mono">
            <Radio className="h-3 w-3 animate-pulse" />
            <span>MCP SDK Ready</span>
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-graphite-300">Claude Code Config (~/.claude.json):</span>
            <button
              onClick={() => copySnippet(claudeCodeConfig)}
              className="text-xs text-electric-blue flex items-center gap-1 hover:underline"
            >
              {copiedKey ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey ? 'Copied' : 'Copy JSON'}</span>
            </button>
          </div>
          <pre className="bg-graphite-950 border border-graphite-800 rounded p-3 text-xs font-mono text-electric-blue overflow-x-auto">
            {claudeCodeConfig}
          </pre>
        </div>

        <div className="pt-2 text-xs text-graphite-400 flex items-center gap-2">
          <Terminal className="h-3.5 w-3.5 text-graphite-400" />
          <span>Local CLI Stdio binary:</span>
          <code className="text-white bg-graphite-950 px-2 py-0.5 rounded border border-graphite-800">
            pnpm --filter @reviv/mcp-server start
          </code>
        </div>
      </div>

      {/* API Keys Card */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 space-y-4">
        <div className="pb-3 border-b border-graphite-800">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Key className="h-4 w-4 text-electric-violet" />
            <span>API Credentials & Access Keys</span>
          </h2>
          <p className="text-xs text-graphite-400 mt-0.5">
            Scoped keys for remote HTTP MCP access and REST API automation.
          </p>
        </div>

        <div className="p-3 bg-graphite-950 rounded border border-graphite-800 flex items-center justify-between">
          <div>
            <div className="text-xs font-mono text-white font-semibold">Primary Agent Runner Key</div>
            <div className="text-[11px] font-mono text-graphite-400">Prefix: rv_live_7x... • Scopes: [mcp:read, mcp:write]</div>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20">
            Active
          </span>
        </div>
      </div>
    </div>
  );
};
