import React, { useState } from 'react';
import { CheckCircle2, Save, Shield, Sliders } from 'lucide-react';

export const PoliciesPage: React.FC = () => {
  const [maxRetries, setMaxRetries] = useState(3);
  const [initialBackoffMs, setInitialBackoffMs] = useState(1000);
  const [maxBackoffMs, setMaxBackoffMs] = useState(30000);
  const [backoffMultiplier, setBackoffMultiplier] = useState(2.0);
  const [circuitBreakerThreshold, setCircuitBreakerThreshold] = useState(5);
  const [requireApprovalForNonIdempotent, setRequireApprovalForNonIdempotent] = useState(true);
  const [requireApprovalForIrreversible, setRequireApprovalForIrreversible] = useState(true);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5 space-y-6">
        <div className="flex items-center justify-between pb-4 border-b border-graphite-800">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Sliders className="h-4 w-4 text-electric-blue" />
              <span>Recovery Policies & Backoff Margins</span>
            </h2>
            <p className="text-xs text-graphite-400 mt-1">
              Configure strict bounds for retries, exponential backoffs, circuit breakers, and human-in-the-loop approvals.
            </p>
          </div>
          <button
            onClick={handleSave}
            className="px-4 py-1.5 bg-electric-deepBlue hover:bg-blue-600 text-white rounded-md text-xs font-medium flex items-center gap-1.5 transition"
          >
            {saved ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Save className="h-3.5 w-3.5" />}
            <span>{saved ? 'Saved Successfully' : 'Save Policies'}</span>
          </button>
        </div>

        {/* Retry & Backoff Configuration */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-graphite-300">Max Retry Attempts</label>
            <input
              type="number"
              value={maxRetries}
              onChange={(e) => setMaxRetries(Number(e.target.value))}
              className="w-full bg-graphite-950 border border-graphite-800 rounded px-3 py-2 text-xs text-white font-mono focus:border-electric-blue outline-none"
            />
            <p className="text-[11px] text-graphite-400">Upper limit of automated recovery retries per execution.</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-graphite-300">Initial Backoff (ms)</label>
            <input
              type="number"
              value={initialBackoffMs}
              onChange={(e) => setInitialBackoffMs(Number(e.target.value))}
              className="w-full bg-graphite-950 border border-graphite-800 rounded px-3 py-2 text-xs text-white font-mono focus:border-electric-blue outline-none"
            />
            <p className="text-[11px] text-graphite-400">Delay before the first retry attempt.</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-graphite-300">Max Backoff Ceiling (ms)</label>
            <input
              type="number"
              value={maxBackoffMs}
              onChange={(e) => setMaxBackoffMs(Number(e.target.value))}
              className="w-full bg-graphite-950 border border-graphite-800 rounded px-3 py-2 text-xs text-white font-mono focus:border-electric-blue outline-none"
            />
            <p className="text-[11px] text-graphite-400">Upper clamp on exponential retry delay.</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-graphite-300">Backoff Multiplier</label>
            <input
              type="number"
              step="0.1"
              value={backoffMultiplier}
              onChange={(e) => setBackoffMultiplier(Number(e.target.value))}
              className="w-full bg-graphite-950 border border-graphite-800 rounded px-3 py-2 text-xs text-white font-mono focus:border-electric-blue outline-none"
            />
            <p className="text-[11px] text-graphite-400">Exponential scale factor applied per retry attempt.</p>
          </div>
        </div>

        {/* Circuit Breaker & Safety Guards */}
        <div className="pt-4 border-t border-graphite-800 space-y-4">
          <h3 className="text-xs font-semibold text-white uppercase tracking-wider">Circuit Breaker & Safety Gates</h3>

          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 bg-graphite-950 rounded border border-graphite-800">
              <div>
                <div className="text-xs font-medium text-white">Require Approval for Non-Idempotent Retries</div>
                <div className="text-[11px] text-graphite-400">
                  Block blind re-execution of operations with state unknown or write side effects.
                </div>
              </div>
              <input
                type="checkbox"
                checked={requireApprovalForNonIdempotent}
                onChange={(e) => setRequireApprovalForNonIdempotent(e.target.checked)}
                className="h-4 w-4 accent-electric-blue"
              />
            </div>

            <div className="flex items-center justify-between p-3 bg-graphite-950 rounded border border-graphite-800">
              <div>
                <div className="text-xs font-medium text-white">Require Approval for Irreversible Operations</div>
                <div className="text-[11px] text-graphite-400">
                  Mandate human sign-off before executing irreversible actions or destructive calls.
                </div>
              </div>
              <input
                type="checkbox"
                checked={requireApprovalForIrreversible}
                onChange={(e) => setRequireApprovalForIrreversible(e.target.checked)}
                className="h-4 w-4 accent-electric-blue"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
