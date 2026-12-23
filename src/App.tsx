import { useEffect, useState } from 'react';
import type {
  AlertSeverity,
  CloudOpsState,
  EmailNotificationPreferences,
  TeamRole,
} from './shared/types';
import { Sidebar, type NavSection } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { SimulatePushModal } from './components/SimulatePushModal';
import { OverviewView } from './components/views/OverviewView';
import { ProjectsReposView, type GitHubRepoLookupResult } from './components/views/ProjectsReposView';
import { PipelinesView } from './components/views/PipelinesView';
import { CloudHostingView } from './components/views/CloudHostingView';
import { MonitoringView } from './components/views/MonitoringView';
import { HistoryAlertsView } from './components/views/HistoryAlertsView';
import { TeamAccessView } from './components/views/TeamAccessView';
import { HowItWorksView } from './components/views/HowItWorksView';

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(`Unexpected response from server (${res.status}).`);
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export default function App() {
  const [state, setState] = useState<CloudOpsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [streamPaused, setStreamPaused] = useState(false);
  const [pushModalOpen, setPushModalOpen] = useState(false);
  const [pushProjectId, setPushProjectId] = useState<string | undefined>(undefined);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;

    const loadInitialState = (attempt: number) => {
      apiJson<CloudOpsState>('/api/state')
        .then((initial) => {
          if (!active) return;
          setState(initial);
          setSelectedRunId(initial.pipelines[0]?.id ?? null);
          setErrorBanner(null);
          setLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          if (attempt < 1) {
            retryTimer = window.setTimeout(() => loadInitialState(attempt + 1), 1500);
            return;
          }
          setErrorBanner(err instanceof Error ? err.message : 'Unable to reach CloudOps API.');
          setLoading(false);
        });
    };

    loadInitialState(0);

    return () => {
      active = false;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
    };
  }, []);

  useEffect(() => {
    if (streamPaused) return;

    let pollTimer: number | null = null;
    const evtSource = new EventSource('/api/metrics/stream');

    evtSource.onmessage = (event) => {
      try {
        const next = JSON.parse(event.data) as CloudOpsState;
        setState(next);
        if (next.integrations?.mongodb?.connected) {
          setErrorBanner((prev) => (prev && prev.includes('MongoDB') ? null : prev));
        }
      } catch {
        // Ignore malformed SSE tick
      }
    };

    evtSource.onerror = () => {
      evtSource.close();
      if (pollTimer === null) {
        pollTimer = window.setInterval(() => {
          apiJson<CloudOpsState>('/api/state')
            .then((next) => {
              setState(next);
              setErrorBanner((prev) => (prev && prev.includes('MongoDB') ? null : prev));
            })
            .catch(() => {
              // Retry on next tick
            });
        }, 3000);
      }
    };

    return () => {
      evtSource.close();
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
    };
  }, [streamPaused]);

  const refreshState = async () => {
    const fresh = await apiJson<CloudOpsState>('/api/state');
    setState(fresh);
  };

  const handleSimulatePush = async (payload: {
    projectId: string;
    branch: string;
    commitMessage: string;
    author: string;
    simulateFailure: boolean;
  }) => {
    setErrorBanner(null);
    try {
      const res = await apiJson<{ pipeline: { id: string } }>('/api/webhooks/github', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await refreshState();
      setSelectedRunId(res.pipeline.id);
      setActiveSection('pipelines');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to trigger webhook.');
    }
  };

  const handleCreateProject = async (payload: {
    name: string;
    githubRepo: string;
    branch: string;
    runtime: string;
    targetInstanceId: string;
    containerPort: number;
    hostPort: number;
    buildCommand: string;
    testCommand: string;
    description: string;
  }) => {
    const res = await apiJson<{ pipeline: { id: string } }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshState();
    setSelectedRunId(res.pipeline.id);
  };

  const handleToggleAutoDeploy = async (projectId: string, autoDeploy: boolean) => {
    await apiJson(`/api/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify({ autoDeploy }),
    });
    await refreshState();
  };

  const handleDeleteProject = async (projectId: string) => {
    await apiJson(`/api/projects/${projectId}`, { method: 'DELETE' });
    await refreshState();
  };

  const handleRetryPipeline = async (runId: string) => {
    const res = await apiJson<{ pipeline: { id: string } }>(`/api/pipelines/${runId}/retry`, {
      method: 'POST',
    });
    await refreshState();
    setSelectedRunId(res.pipeline.id);
  };

  const handleContainerAction = async (
    containerId: string,
    action: 'start' | 'stop' | 'restart' | 'scale_up' | 'scale_down' | 'stress'
  ) => {
    setErrorBanner(null);
    try {
      await apiJson(`/api/containers/${containerId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      await refreshState();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Container action failed.');
    }
  };

  const handleRollback = async (deploymentId: string) => {
    const res = await apiJson<{ pipeline: { id: string } }>('/api/deployments/rollback', {
      method: 'POST',
      body: JSON.stringify({ deploymentId }),
    });
    await refreshState();
    setSelectedRunId(res.pipeline.id);
    setActiveSection('pipelines');
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    await apiJson(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' });
    await refreshState();
  };

  const handleResolveAlert = async (alertId: string) => {
    await apiJson(`/api/alerts/${alertId}/resolve`, { method: 'POST' });
    await refreshState();
  };

  const handleToggleRule = async (ruleId: string, enabled: boolean) => {
    await apiJson(`/api/alert-rules/${ruleId}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
    await refreshState();
  };

  const handleCreateRule = async (payload: {
    name: string;
    promql: string;
    thresholdLabel: string;
    severity: AlertSeverity;
    channel: string;
  }) => {
    await apiJson('/api/alert-rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshState();
  };

  const handleInviteMember = async (payload: {
    name: string;
    email: string;
    role: TeamRole;
    title: string;
    githubHandle: string;
  }) => {
    await apiJson('/api/team', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshState();
  };

  const handleUpdateRole = async (memberId: string, role: TeamRole) => {
    await apiJson(`/api/team/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    await refreshState();
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await apiJson(`/api/team/${memberId}`, { method: 'DELETE' });
      await refreshState();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to remove team member.');
    }
  };

  const handleUpdateNotifications = async (
    patch: Partial<Omit<EmailNotificationPreferences, 'updatedAt'>>
  ) => {
    await apiJson('/api/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await refreshState();
  };

  const handleFetchGithubRepo = async (ownerRepo: string): Promise<GitHubRepoLookupResult> => {
    return apiJson<GitHubRepoLookupResult>(
      `/api/github/repo?repo=${encodeURIComponent(ownerRepo)}`
    );
  };

  const handleRefreshPipelineLogs = async (runId: string) => {
    return apiJson<{
      provider: string;
      jenkinsBuildNumber: number | null;
      jenkinsUrl: string | null;
      liveFromJenkins: boolean;
      logs: string[];
    }>(`/api/pipelines/${runId}/logs`);
  };

  const handleRedeployInstance = async (instanceId: string) => {
    const res = await apiJson<{ pipelines: Array<{ id: string }> }>(
      `/api/instances/${instanceId}/redeploy`,
      { method: 'POST' }
    );
    await refreshState();
    if (res.pipelines[0]?.id) {
      setSelectedRunId(res.pipelines[0].id);
      setActiveSection('pipelines');
    }
  };

  const handleSyncIntegrations = async () => {
    setErrorBanner(null);
    try {
      await apiJson('/api/health/sync', { method: 'POST' });
      await refreshState();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to probe integrations.');
    }
  };

  const handleRunPromqlQuery = async (expr: string) => {
    return apiJson<{
      source: 'prometheus' | 'local-metrics';
      results: Array<{ metric: string; value: string }>;
    }>(`/api/prometheus/query?expr=${encodeURIComponent(expr)}`);
  };

  const firingAlertCount = state?.alerts.filter((a) => a.state === 'firing').length ?? 0;
  const runningPipelineCount = state?.pipelines.filter((p) => p.status === 'running').length ?? 0;
  const currentOwner = state?.team.find((m) => m.role === 'Owner') ?? state?.team[0];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        firingAlertCount={firingAlertCount}
        runningPipelineCount={runningPipelineCount}
        owner={currentOwner}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((prev) => !prev)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenPushModal={() => {
            setPushProjectId(state?.projects[0]?.id);
            setPushModalOpen(true);
          }}
        />

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {errorBanner && (
            <div className="mb-6 px-4 py-3 rounded-md border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading || !state ? (
            <div className="space-y-6">
              <div className="h-8 w-64 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewView
                  state={state}
                  onNavigate={setActiveSection}
                  onSelectPipeline={(runId) => setSelectedRunId(runId)}
                  onOpenPushForProject={(projectId) => {
                    setPushProjectId(projectId);
                    setPushModalOpen(true);
                  }}
                  onAcknowledgeAlert={handleAcknowledgeAlert}
                />
              )}

              {activeSection === 'projects' && (
                <ProjectsReposView
                  projects={state.projects}
                  instances={state.instances}
                  onCreateProject={handleCreateProject}
                  onToggleAutoDeploy={handleToggleAutoDeploy}
                  onDeleteProject={handleDeleteProject}
                  onOpenPushModal={(projectId) => {
                    setPushProjectId(projectId);
                    setPushModalOpen(true);
                  }}
                  onFetchGithubRepo={handleFetchGithubRepo}
                />
              )}

              {activeSection === 'pipelines' && (
                <PipelinesView
                  pipelines={state.pipelines}
                  selectedRunId={selectedRunId}
                  onSelectRun={setSelectedRunId}
                  onRetryPipeline={handleRetryPipeline}
                  onRefreshPipelineLogs={handleRefreshPipelineLogs}
                />
              )}

              {activeSection === 'hosting' && (
                <CloudHostingView
                  instances={state.instances}
                  containers={state.containers}
                  onContainerAction={handleContainerAction}
                  onRedeployInstance={handleRedeployInstance}
                  onSyncIntegrations={handleSyncIntegrations}
                />
              )}

              {activeSection === 'monitoring' && (
                <MonitoringView
                  state={state}
                  streamPaused={streamPaused}
                  onToggleStreamPause={() => setStreamPaused((prev) => !prev)}
                  onRunPromqlQuery={handleRunPromqlQuery}
                />
              )}

              {activeSection === 'alerts' && (
                <HistoryAlertsView
                  deployments={state.deployments}
                  alerts={state.alerts}
                  alertRules={state.alertRules}
                  onRollback={handleRollback}
                  onAcknowledgeAlert={handleAcknowledgeAlert}
                  onResolveAlert={handleResolveAlert}
                  onToggleRule={handleToggleRule}
                  onCreateRule={handleCreateRule}
                />
              )}

              {activeSection === 'team' && (
                <TeamAccessView
                  team={state.team}
                  notificationPreferences={state.notificationPreferences}
                  notificationLogs={state.notificationLogs}
                  integrations={state.integrations}
                  onInviteMember={handleInviteMember}
                  onUpdateRole={handleUpdateRole}
                  onRemoveMember={handleRemoveMember}
                  onUpdateNotifications={handleUpdateNotifications}
                  onSyncIntegrations={handleSyncIntegrations}
                />
              )}

              {activeSection === 'guide' && (
                <HowItWorksView
                  onNavigate={setActiveSection}
                  onOpenPushModal={() => {
                    setPushProjectId(state.projects[0]?.id);
                    setPushModalOpen(true);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {state && (
        <SimulatePushModal
          open={pushModalOpen}
          projects={state.projects}
          defaultProjectId={pushProjectId}
          onClose={() => setPushModalOpen(false)}
          onSubmit={handleSimulatePush}
        />
      )}
    </div>
  );
}
