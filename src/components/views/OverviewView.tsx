import { ArrowRight, GitBranch, Server, ShieldAlert } from 'lucide-react';
import type { CloudOpsState } from '../../shared/types';
import type { NavSection } from '../Sidebar';
import { StatusText } from '../StatusText';
import { TelemetryChart } from '../TelemetryCharts';

interface OverviewViewProps {
  state: CloudOpsState;
  onNavigate: (section: NavSection) => void;
  onSelectPipeline: (runId: string) => void;
  onOpenPushForProject: (projectId: string) => void;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
}

export function OverviewView({
  state,
  onNavigate,
  onSelectPipeline,
  onOpenPushForProject,
  onAcknowledgeAlert,
}: OverviewViewProps) {
  const runningContainers = state.containers.filter((c) => c.status === 'running' || c.status === 'degraded');
  const totalReqPerSec = state.containers.reduce((acc, c) => acc + c.requestsPerSec, 0);
  const avgLatency = runningContainers.length
    ? Math.round(
        runningContainers.reduce((acc, c) => acc + c.p95LatencyMs, 0) / runningContainers.length
      )
    : 0;
  const succeededRuns = state.pipelines.filter((p) => p.status === 'succeeded').length;
  const finishedRuns = state.pipelines.filter(
    (p) => p.status === 'succeeded' || p.status === 'failed'
  ).length;
  const successRate = finishedRuns > 0 ? Math.round((succeededRuns / finishedRuns) * 100) : 100;
  const firingAlerts = state.alerts.filter((a) => a.state === 'firing');
  const clusterSeries = state.metricsHistory.cluster ?? [];
  const latestCluster = clusterSeries[clusterSeries.length - 1];
  const primaryNode = state.instances[0];
  const diskPct = latestCluster?.diskPercent ?? primaryNode?.diskPercent ?? 41.2;
  const uptimeHours = Math.floor((latestCluster?.uptimeSeconds ?? primaryNode?.uptimeSeconds ?? 3600) / 3600);
  const integrations = state.integrations;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Platform Control Plane
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Automated GitHub + Jenkins builds, Docker hosting on AWS EC2, MongoDB persistence, and live Prometheus telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('monitoring')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300 whitespace-nowrap shrink-0"
        >
          <span>Open Grafana &amp; Prometheus</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Connected Projects
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {state.projects.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {state.projects.filter((p) => p.autoDeploy).length} auto-deploy · {integrations?.mongodb.connected ? 'MongoDB Atlas' : 'Local Store'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Containers (EC2)
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {runningContainers.length}
              <span className="text-sm font-normal text-slate-400 dark:text-slate-500">
                /{state.containers.length}
              </span>
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {state.instances.length} EC2 nodes · {diskPct.toFixed(1)}% disk
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            CI/CD Pass Rate
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {successRate}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {state.pipelines.length} runs · {integrations?.jenkins.connected ? 'Jenkins' : 'GitHub + CI'}
            </span>
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Cluster Throughput &amp; Uptime
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {totalReqPerSec}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
                req/s
              </span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {avgLatency}ms P95 · {uptimeHours}h up
            </span>
          </div>
        </div>
      </div>

      {/* End-to-End DevOps Lifecycle Summary Strip */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Automated Delivery Lifecycle
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            GitHub → Jenkins / Actions → Docker → AWS EC2 → Prometheus &amp; Grafana
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
          {[
            {
              step: '01. GitHub Source',
              detail: `${state.projects.filter((p) => p.webhookActive).length} webhooks · ${integrations?.github.mode ?? 'api'}`,
              action: () => onNavigate('projects'),
            },
            {
              step: '02. Jenkins / CI Tests',
              detail: `${state.pipelines.filter((p) => p.status === 'running').length} running · ${integrations?.jenkins.connected ? 'Jenkins linked' : 'CI runner'}`,
              action: () => onNavigate('pipelines'),
            },
            {
              step: '03. Docker Engine',
              detail: `${state.containers.length} containers · ${integrations?.docker.connected ? 'Socket live' : 'Managed'}`,
              action: () => onNavigate('hosting'),
            },
            {
              step: '04. AWS EC2 Hosting',
              detail: `${state.instances.length} nodes · ${integrations?.awsEc2.connected ? 'AWS SDK' : 'Fleet ready'}`,
              action: () => onNavigate('hosting'),
            },
            {
              step: '05. Prometheus & Alerts',
              detail: `${firingAlerts.length} firing · /metrics live`,
              action: () => onNavigate('monitoring'),
            },
          ].map((stage) => (
            <button
              key={stage.step}
              type="button"
              onClick={stage.action}
              className="text-left py-3 md:py-0 md:px-4 first:pl-0 last:pr-0 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {stage.step}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {stage.detail}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Live Cluster Telemetry + EC2 Nodes */}
        <div className="xl:col-span-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <TelemetryChart
              title="Cluster CPU Utilization"
              promql="avg(node_cpu_utilization_percent)"
              unit="%"
              data={clusterSeries}
              accessor={(p) => p.cpuPercent}
              color="#0284C7"
              maxVal={100}
              threshold={85}
              thresholdLabel="Alert 85%"
              height={170}
            />
            <TelemetryChart
              title="Ingress Request Rate"
              promql="sum(rate(http_requests_total[1m]))"
              unit="req/s"
              data={clusterSeries}
              accessor={(p) => p.requestsPerSec}
              color="#16A34A"
              height={170}
            />
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Hosted Services &amp; EC2 Targets
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('hosting')}
                className="text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 whitespace-nowrap"
              >
                Manage Hosting
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-5">Service</th>
                    <th className="py-3 px-4">EC2 Node</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Image Tag</th>
                    <th className="py-3 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                  {state.projects.map((proj) => {
                    const inst = state.instances.find((i) => i.id === proj.targetInstanceId);
                    return (
                      <tr
                        key={proj.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {proj.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {proj.githubRepo} · {proj.branch}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono whitespace-nowrap">
                          {inst?.name ?? 'unassigned'}
                          <span className="text-slate-400 dark:text-slate-500 ml-1.5">
                            {inst?.region}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <StatusText status={proj.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {proj.currentImageTag}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenPushForProject(proj.id)}
                            className="text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 whitespace-nowrap"
                          >
                            Deploy
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right 5 cols: Recent Pipelines & Active Alerts */}
        <div className="xl:col-span-5 space-y-6">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Recent CI/CD Runs
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('pipelines')}
                className="text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 whitespace-nowrap"
              >
                View All
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {state.pipelines.slice(0, 4).map((run) => (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => {
                    onSelectPipeline(run.id);
                    onNavigate('pipelines');
                  }}
                  className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      #{run.runNumber} · {run.projectName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {run.commitMessage}
                    </div>
                    <div className="text-xs font-mono text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                      {run.branch} · {run.commitSha} · {run.triggeredBy}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusText
                      status={run.status}
                      label={run.status === 'running' ? 'Running Build' : undefined}
                    />
                    <div className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-1">
                      {run.durationSec !== null ? `${run.durationSec}s` : 'In progress'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Active Alerts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 whitespace-nowrap"
              >
                Alert Rules
              </button>
            </div>
            {firingAlerts.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
                All Prometheus alert rules are nominal. No active incidents.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {firingAlerts.slice(0, 3).map((alert) => (
                  <div key={alert.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <StatusText status={alert.severity} label={alert.ruleName} />
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {alert.summary}
                      </p>
                      <div className="text-xs font-mono text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                        {alert.target} · {alert.currentValue} (threshold {alert.threshold})
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0"
                    >
                      Acknowledge
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
