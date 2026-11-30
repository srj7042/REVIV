import React, { useEffect, useState } from 'react';
import { Header } from './components/Header.js';
import { Sidebar } from './components/Sidebar.js';
import { AnalyticsPage } from './pages/AnalyticsPage.js';
import { CheckpointExplorerPage } from './pages/CheckpointExplorerPage.js';
import { ExecutionsPage } from './pages/ExecutionsPage.js';
import { IntegrationsPage } from './pages/IntegrationsPage.js';
import { OverviewPage } from './pages/OverviewPage.js';
import { PoliciesPage } from './pages/PoliciesPage.js';
import { RecoveryCenterPage } from './pages/RecoveryCenterPage.js';
import { TeamBillingPage } from './pages/TeamBillingPage.js';
import { TimelinePage } from './pages/TimelinePage.js';
import { RevivApi } from './services/api.js';
import {
  ApprovalRequest,
  ExecutionCheckpoint,
  ExecutionEvent,
  ExecutionRecord,
  ExecutionStep,
  RecoveryMetrics,
  RecoveryPlan,
} from './types/index.js';

export const App: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<string>('overview');
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null);

  const [metrics, setMetrics] = useState<RecoveryMetrics>({
    totalExecutions: 0,
    activeExecutions: 0,
    completedExecutions: 0,
    failedExecutions: 0,
    recoveringExecutions: 0,
    compensatedExecutions: 0,
    recoverySuccessRate: 100,
    pendingApprovals: 0,
    totalRetries: 0,
    meanTimeToRecoveryMs: 1400,
    failuresByCategory: {
      TRANSIENT_NETWORK: 0,
      RATE_LIMIT: 0,
      AUTHENTICATION: 0,
      AUTHORIZATION: 0,
      INVALID_TOOL_ARGUMENTS: 0,
      EXTERNAL_SERVICE_ERROR: 0,
      TIMEOUT: 0,
      RESOURCE_EXHAUSTION: 0,
      APPLICATION_LOGIC_ERROR: 0,
      UNKNOWN: 0,
    },
  });

  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<ApprovalRequest[]>([]);
  const [timelineData, setTimelineData] = useState<{
    execution: ExecutionRecord | null;
    steps: ExecutionStep[];
    events: ExecutionEvent[];
    checkpoints: ExecutionCheckpoint[];
  }>({
    execution: null,
    steps: [],
    events: [],
    checkpoints: [],
  });
  const [recoveryPlan, setRecoveryPlan] = useState<RecoveryPlan | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isActionPending, setIsActionPending] = useState(false);

  // Load initial data
  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const [m, execs, apps] = await Promise.all([
        RevivApi.getMetrics(),
        RevivApi.listExecutions(),
        RevivApi.listPendingApprovals(),
      ]);
      setMetrics(m);
      setExecutions(execs);
      setPendingApprovals(apps);

      if (!selectedExecutionId && execs.length > 0) {
        setSelectedExecutionId(execs[0].id);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // When selected execution changes, load its timeline
  useEffect(() => {
    if (!selectedExecutionId) return;
    const fetchTimeline = async () => {
      try {
        const data = await RevivApi.getTimeline(selectedExecutionId);
        setTimelineData(data);
      } catch (err) {
        console.error('Failed to fetch timeline:', err);
      }
    };
    fetchTimeline();
  }, [selectedExecutionId]);

  const handleSelectExecution = (id: string) => {
    setSelectedExecutionId(id);
    setCurrentTab('timeline');
  };

  const handleResumeCheckpoint = async (checkpointId: string) => {
    if (!selectedExecutionId) return;
    setIsActionPending(true);
    try {
      const updated = await RevivApi.resumeExecution(selectedExecutionId, checkpointId);
      if (timelineData.execution) {
        setTimelineData({ ...timelineData, execution: { ...timelineData.execution, state: 'RUNNING' } });
      }
      await loadData();
    } catch (err: any) {
      alert(`Resume failed: ${err.message}`);
    } finally {
      setIsActionPending(false);
    }
  };

  const handleRetryStep = async (stepNumber: number) => {
    if (!selectedExecutionId) return;
    setIsActionPending(true);
    try {
      await RevivApi.retryStep(selectedExecutionId, stepNumber);
      await loadData();
    } catch (err: any) {
      alert(`Retry failed: ${err.message}`);
    } finally {
      setIsActionPending(false);
    }
  };

  const handleAnalyzeRecovery = async () => {
    if (!selectedExecutionId) return;
    setIsActionPending(true);
    try {
      const plan = await RevivApi.getRecoveryPlan(selectedExecutionId);
      setRecoveryPlan(plan);
    } catch (err: any) {
      alert(`Recovery analysis failed: ${err.message}`);
    } finally {
      setIsActionPending(false);
    }
  };

  const handleResolveApproval = async (id: string, action: 'approve' | 'reject') => {
    try {
      await RevivApi.resolveApproval(id, action);
      setPendingApprovals((prev) => prev.filter((a) => a.id !== id));
      await loadData();
    } catch (err: any) {
      alert(`Approval resolution failed: ${err.message}`);
    }
  };

  return (
    <div className="flex h-screen bg-graphite-950 text-graphite-200 overflow-hidden">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        pendingApprovalsCount={pendingApprovals.length}
      />

      <div className="flex-1 flex flex-col h-full overflow-hidden">
        <Header
          title={
            currentTab === 'overview'
              ? 'Operational Reliability Overview'
              : currentTab === 'executions'
              ? 'Agent Workflow Executions'
              : currentTab === 'timeline'
              ? 'Execution Timeline & Event Journal'
              : currentTab === 'recovery'
              ? 'Recovery Center & Approval Gates'
              : currentTab === 'checkpoints'
              ? 'Cryptographic Checkpoint Explorer'
              : currentTab === 'policies'
              ? 'Recovery Policies & Safety Margins'
              : currentTab === 'analytics'
              ? 'Recovery Analytics & Failure Taxonomy'
              : currentTab === 'integrations'
              ? 'Model Context Protocol (MCP) & Integrations'
              : 'Team Workspace & Quotas'
          }
          subtitle="REVIV AI Agent Recovery Layer"
          onRefresh={loadData}
          isRefreshing={isRefreshing}
        />

        <main className="flex-1 overflow-y-auto p-8">
          {currentTab === 'overview' && (
            <OverviewPage
              metrics={metrics}
              executions={executions}
              onSelectExecution={handleSelectExecution}
              onNavigateTab={setCurrentTab}
            />
          )}

          {currentTab === 'executions' && (
            <ExecutionsPage
              executions={executions}
              onSelectExecution={handleSelectExecution}
              onRefresh={loadData}
            />
          )}

          {currentTab === 'timeline' && timelineData.execution && (
            <TimelinePage
              execution={timelineData.execution}
              steps={timelineData.steps}
              events={timelineData.events}
              checkpoints={timelineData.checkpoints}
              recoveryPlan={recoveryPlan}
              onResumeCheckpoint={handleResumeCheckpoint}
              onRetryStep={handleRetryStep}
              onAnalyzeRecovery={handleAnalyzeRecovery}
              isActionPending={isActionPending}
            />
          )}

          {currentTab === 'recovery' && (
            <RecoveryCenterPage
              failedExecutions={executions.filter(
                (e) => e.state === 'FAILED' || e.state === 'NEEDS_RECONCILIATION'
              )}
              pendingApprovals={pendingApprovals}
              onSelectExecution={handleSelectExecution}
              onResolveApproval={handleResolveApproval}
            />
          )}

          {currentTab === 'checkpoints' && (
            <CheckpointExplorerPage checkpoints={timelineData.checkpoints} />
          )}

          {currentTab === 'policies' && <PoliciesPage />}

          {currentTab === 'analytics' && <AnalyticsPage metrics={metrics} />}

          {currentTab === 'integrations' && <IntegrationsPage />}

          {currentTab === 'team-billing' && <TeamBillingPage />}
        </main>
      </div>
    </div>
  );
};
