import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Code,
  CornerDownRight,
  Play,
  RotateCcw,
  Shield,
  XCircle,
} from 'lucide-react';
import { ExecutionCheckpoint, ExecutionEvent, ExecutionRecord, ExecutionStep, RecoveryPlan } from '../types/index.js';

export interface TimelinePageProps {
  execution: ExecutionRecord;
  steps: ExecutionStep[];
  events: ExecutionEvent[];
  checkpoints: ExecutionCheckpoint[];
  recoveryPlan?: RecoveryPlan | null;
  onResumeCheckpoint: (checkpointId: string) => void;
  onRetryStep: (stepNumber: number) => void;
  onAnalyzeRecovery: () => void;
  isActionPending?: boolean;
}

export const TimelinePage: React.FC<TimelinePageProps> = ({
  execution,
  steps,
  events,
  checkpoints,
  recoveryPlan,
  onResumeCheckpoint,
  onRetryStep,
  onAnalyzeRecovery,
  isActionPending,
}) => {
  const [activeTab, setActiveTab] = useState<'steps' | 'events' | 'state'>('steps');

  return (
    <div className="space-y-6">
      {/* Execution Summary Header Banner */}
      <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-white font-mono">{execution.workflowId}</h2>
              <span className="text-xs font-mono text-graphite-400">v{execution.workflowVersion}</span>
              <span className="px-2.5 py-0.5 rounded text-[11px] font-mono font-semibold border bg-graphite-950 border-graphite-800 text-electric-blue">
                State: {execution.state}
              </span>
            </div>
            <div className="text-xs text-graphite-400 mt-1 flex flex-wrap gap-4 font-mono">
              <span>ID: {execution.id}</span>
              <span>Correlation: {execution.correlationId}</span>
              <span>Retries: {execution.retryCount}/{execution.maxRetries}</span>
              <span>Checkpoints: {checkpoints.length}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {execution.state === 'FAILED' && (
              <button
                onClick={onAnalyzeRecovery}
                disabled={isActionPending}
                className="px-3.5 py-1.5 bg-electric-violet hover:bg-purple-600 text-white rounded-md text-xs font-medium flex items-center gap-1.5 transition shadow-sm"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Analyze Recovery</span>
              </button>
            )}
            {checkpoints.length > 0 && execution.state !== 'RUNNING' && (
              <button
                onClick={() => onResumeCheckpoint(checkpoints[checkpoints.length - 1].id)}
                disabled={isActionPending}
                className="px-3.5 py-1.5 bg-electric-deepBlue hover:bg-blue-600 text-white rounded-md text-xs font-medium flex items-center gap-1.5 transition shadow-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Resume Latest Checkpoint</span>
              </button>
            )}
          </div>
        </div>

        {/* Failure Diagnostic Alert if failed */}
        {execution.failureReason && (
          <div className="mt-4 p-3 bg-rose-500/10 border border-rose-500/30 rounded-md">
            <div className="flex items-center gap-2 text-rose-400 text-xs font-semibold mb-1">
              <AlertTriangle className="h-4 w-4" />
              <span>Failure Diagnosis: [{execution.failureCategory || 'UNKNOWN'}]</span>
            </div>
            <p className="text-xs font-mono text-rose-300/90">{execution.failureReason}</p>
          </div>
        )}
      </div>

      {/* View Switcher Tabs */}
      <div className="flex border-b border-graphite-800 gap-4 text-xs font-medium">
        <button
          onClick={() => setActiveTab('steps')}
          className={`pb-2.5 transition border-b-2 flex items-center gap-1.5 ${
            activeTab === 'steps'
              ? 'border-electric-blue text-electric-blue'
              : 'border-transparent text-graphite-400 hover:text-white'
          }`}
        >
          <CornerDownRight className="h-4 w-4" />
          <span>Step Execution Graph ({steps.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('events')}
          className={`pb-2.5 transition border-b-2 flex items-center gap-1.5 ${
            activeTab === 'events'
              ? 'border-electric-blue text-electric-blue'
              : 'border-transparent text-graphite-400 hover:text-white'
          }`}
        >
          <Clock className="h-4 w-4" />
          <span>Immutable Event Journal ({events.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('state')}
          className={`pb-2.5 transition border-b-2 flex items-center gap-1.5 ${
            activeTab === 'state'
              ? 'border-electric-blue text-electric-blue'
              : 'border-transparent text-graphite-400 hover:text-white'
          }`}
        >
          <Code className="h-4 w-4" />
          <span>Current State Snapshot</span>
        </button>
      </div>

      {/* Tab 1: Step Graph & Details */}
      {activeTab === 'steps' && (
        <div className="space-y-4">
          {steps.map((step) => {
            const isSuccess = step.status === 'SUCCEEDED';
            const isFailed = step.status === 'FAILED';
            return (
              <div
                key={step.id}
                className="bg-graphite-900 border border-graphite-800 rounded-lg p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="h-6 w-6 rounded bg-graphite-950 border border-graphite-800 flex items-center justify-center font-mono text-xs font-semibold text-graphite-300">
                      #{step.stepNumber}
                    </span>
                    <h3 className="text-sm font-semibold text-white">{step.stepName}</h3>
                    {step.toolName && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-graphite-800 text-graphite-300">
                        {step.toolName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${
                        step.sideEffectType === 'READ_ONLY'
                          ? 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                          : step.sideEffectType === 'IDEMPOTENT_WRITE'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                      }`}
                    >
                      {step.sideEffectType}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold border ${
                        isSuccess
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          : isFailed
                          ? 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                          : 'bg-purple-500/10 text-purple-400 border-purple-500/20'
                      }`}
                    >
                      {step.status}
                    </span>
                  </div>
                </div>

                {/* Input / Output Payloads */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                  <div className="bg-graphite-950 border border-graphite-800 rounded p-2.5 overflow-x-auto">
                    <div className="text-[10px] text-graphite-400 uppercase mb-1">Input Payload</div>
                    <pre className="text-graphite-300">{JSON.stringify(step.inputPayload, null, 2)}</pre>
                  </div>
                  <div className="bg-graphite-950 border border-graphite-800 rounded p-2.5 overflow-x-auto">
                    <div className="text-[10px] text-graphite-400 uppercase mb-1">
                      {isFailed ? 'Error Diagnostic' : 'Output Result'}
                    </div>
                    {isFailed ? (
                      <div className="text-rose-400">{step.errorMessage}</div>
                    ) : (
                      <pre className="text-emerald-400">{JSON.stringify(step.outputResult || {}, null, 2)}</pre>
                    )}
                  </div>
                </div>

                {isFailed && (
                  <div className="flex justify-end pt-2">
                    <button
                      onClick={() => onRetryStep(step.stepNumber)}
                      disabled={isActionPending}
                      className="px-3 py-1 bg-graphite-800 hover:bg-graphite-700 text-white rounded text-xs font-medium flex items-center gap-1.5 transition"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Retry Step #{step.stepNumber}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Event Journal Stream */}
      {activeTab === 'events' && (
        <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
          <div className="space-y-4 relative before:absolute before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-graphite-800">
            {events.map((ev) => (
              <div key={ev.id} className="relative pl-7 text-xs">
                <div className="absolute left-1.5 top-1.5 h-3 w-3 rounded-full bg-graphite-950 border-2 border-electric-blue" />
                <div className="flex items-center justify-between font-mono">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-white">{ev.eventType}</span>
                    <span className="text-[10px] text-graphite-400">Seq #{ev.eventSeq}</span>
                  </div>
                  <span className="text-[10px] text-graphite-400">
                    {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="mt-1 bg-graphite-950 p-2 rounded border border-graphite-800/80 font-mono text-[11px] text-graphite-300 overflow-x-auto">
                  <pre>{JSON.stringify(ev.payload, null, 2)}</pre>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Current State Snapshot */}
      {activeTab === 'state' && (
        <div className="bg-graphite-900 border border-graphite-800 rounded-lg p-5">
          <div className="text-xs font-mono text-graphite-400 mb-2">Live In-Memory / PostgreSQL JSONB State</div>
          <pre className="bg-graphite-950 p-4 rounded-md border border-graphite-800 font-mono text-xs text-electric-blue overflow-x-auto">
            {JSON.stringify(execution.currentStateSnapshot, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
};
