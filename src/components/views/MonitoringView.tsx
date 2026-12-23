import { useEffect, useState } from 'react';
import { ExternalLink, Pause, Play, Terminal } from 'lucide-react';
import type { CloudOpsState } from '../../shared/types';
import { TelemetryChart } from '../TelemetryCharts';

interface MonitoringViewProps {
  state: CloudOpsState;
  streamPaused: boolean;
  onToggleStreamPause: () => void;
  onRunPromqlQuery: (
    expr: string
  ) => Promise<{ source: 'prometheus' | 'local-metrics'; results: Array<{ metric: string; value: string }> }>;
}

const PRESET_QUERIES = [
  {
    label: 'EC2 CPU Utilization (%)',
    expr: '100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)',
  },
  {
    label: 'Disk Utilization (%)',
    expr: '100 - ((node_filesystem_avail_bytes / node_filesystem_size_bytes) * 100)',
  },
  {
    label: 'HTTP Request Rate (req/s)',
    expr: 'sum by(service) (rate(http_requests_total[1m]))',
  },
  {
    label: 'P95 Request Latency (ms)',
    expr: 'histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) * 1000',
  },
  {
    label: 'Container Memory (MB)',
    expr: 'container_memory_working_set_bytes{namespace="cloudops"} / 1048576',
  },
];

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days > 0) return `${days}d ${hours}h`;
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${mins}m`;
}

export function MonitoringView({
  state,
  streamPaused,
  onToggleStreamPause,
  onRunPromqlQuery,
}: MonitoringViewProps) {
  const [selectedTarget, setSelectedTarget] = useState<string>('cluster');
  const [promqlInput, setPromqlInput] = useState<string>(PRESET_QUERIES[0].expr);
  const [querySource, setQuerySource] = useState<'prometheus' | 'local-metrics'>('local-metrics');
  const [queryRows, setQueryRows] = useState<Array<{ metric: string; value: string }>>([]);
  const [querying, setQuerying] = useState(false);

  const series = state.metricsHistory[selectedTarget] ?? state.metricsHistory.cluster ?? [];
  const latest = series[series.length - 1];

  const executePromql = async (expr: string) => {
    setQuerying(true);
    try {
      const resp = await onRunPromqlQuery(expr);
      setQuerySource(resp.source);
      setQueryRows(resp.results);
    } finally {
      setQuerying(false);
    }
  };

  useEffect(() => {
    void executePromql(PRESET_QUERIES[0].expr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const promEndpoint = state.integrations?.prometheus.endpoint || '/metrics';
  const grafanaStatus = state.integrations?.grafana;
  const grafanaUrl = grafanaStatus?.endpoint || '';
  const hasValidGrafanaUrl = /^https?:\/\//i.test(grafanaUrl);
  const grafanaConnected = Boolean(grafanaStatus?.connected && hasValidGrafanaUrl);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Prometheus, Node Exporter &amp; Grafana Telemetry
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time CPU, RAM, Disk utilization, Network I/O, server uptime, and PromQL metrics scraped from /metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setSelectedTarget('cluster')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedTarget === 'cluster'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Cluster Aggregate
            </button>
            {state.instances.map((inst) => (
              <button
                key={inst.id}
                type="button"
                onClick={() => setSelectedTarget(inst.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedTarget === inst.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {inst.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleStreamPause}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            {streamPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{streamPaused ? 'Resume Stream' : 'Pause Stream'}</span>
          </button>
        </div>
      </div>

      {/* Prometheus / Grafana Endpoint Strip */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-slate-600 dark:text-slate-300">
          <span>
            Metrics Scrape: <a href="/api/metrics" target="_blank" rel="noreferrer" className="text-sky-600 dark:text-sky-400 hover:underline">/api/metrics</a>
          </span>
          <span>· Prometheus: {state.integrations?.prometheus.connected ? 'Connected' : 'Local prom-client'} ({promEndpoint})</span>
        </div>
        {grafanaConnected ? (
          <a
            href={grafanaUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
          >
            <span>Open Grafana Dashboard</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : (
          <span
            className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
            title="Start the monitoring stack with: docker compose up -d --build"
          >
            Grafana offline ({hasValidGrafanaUrl ? grafanaUrl : 'not configured'}) · run <code className="font-mono text-slate-700 dark:text-slate-300">docker compose up</code>
          </span>
        )}
      </div>

      {/* Live Numeric Readout Bar */}
      {latest && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">CPU Usage</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {latest.cpuPercent}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Memory Usage</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {latest.memoryPercent}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Disk Utilization</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {latest.diskPercent}%
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">HTTP Throughput</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {latest.requestsPerSec} req/s
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Network I/O</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {latest.networkMbps} MB/s
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Server Uptime</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {formatUptime(latest.uptimeSeconds)}
            </div>
          </div>
        </div>
      )}

      {/* Synchronized Grafana-style Time-Series Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TelemetryChart
          title="CPU Utilization"
          promql={`100 - avg(rate(node_cpu_seconds_total{target="${selectedTarget}",mode="idle"}[1m]))`}
          unit="%"
          data={series}
          accessor={(p) => p.cpuPercent}
          color="#0284C7"
          maxVal={100}
          threshold={85}
          thresholdLabel="Alert Threshold 85%"
        />

        <TelemetryChart
          title="Memory Saturation"
          promql={`(node_memory_MemTotal - node_memory_MemAvailable){target="${selectedTarget}"}`}
          unit="%"
          data={series}
          accessor={(p) => p.memoryPercent}
          color="#0D9488"
          maxVal={100}
          threshold={85}
          thresholdLabel="Alert 85%"
        />

        <TelemetryChart
          title="Disk Utilization"
          promql={`100 - ((node_filesystem_avail_bytes{target="${selectedTarget}"} / node_filesystem_size_bytes) * 100)`}
          unit="%"
          data={series}
          accessor={(p) => p.diskPercent}
          color="#6366F1"
          maxVal={100}
          threshold={85}
          thresholdLabel="Alert 85%"
        />

        <TelemetryChart
          title="Network Traffic (In + Out)"
          promql={`rate(node_network_receive_bytes_total{target="${selectedTarget}"}[1m]) + rate(node_network_transmit_bytes_total[1m])`}
          unit="MB/s"
          data={series}
          accessor={(p) => p.networkMbps}
          color="#16A34A"
        />

        <TelemetryChart
          title="HTTP Request Throughput"
          promql={`sum(rate(http_requests_total{target="${selectedTarget}"}[1m]))`}
          unit="req/s"
          data={series}
          accessor={(p) => p.requestsPerSec}
          color="#0EA5E9"
        />

        <TelemetryChart
          title="P95 Response Latency"
          promql={`histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{target="${selectedTarget}"}[5m]))`}
          unit="ms"
          data={series}
          accessor={(p) => p.p95LatencyMs}
          color="#D97706"
          threshold={150}
          thresholdLabel="SLA 150ms"
        />
      </div>

      {/* PromQL Explorer */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              PromQL Query Explorer ({querySource === 'prometheus' ? 'Live Prometheus Server' : 'prom-client Host Metrics'})
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {PRESET_QUERIES.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setPromqlInput(preset.expr);
                  void executePromql(preset.expr);
                }}
                className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={promqlInput}
            onChange={(e) => setPromqlInput(e.target.value)}
            className="flex-1 px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
          />
          <button
            type="button"
            disabled={querying}
            onClick={() => void executePromql(promqlInput)}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700 disabled:opacity-50 rounded-md whitespace-nowrap shrink-0"
          >
            {querying ? 'Executing...' : 'Execute Query'}
          </button>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 font-medium">Prometheus Time-Series Element</th>
                <th className="py-2.5 px-4 font-medium text-right">Instant Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {queryRows.map((row) => (
                <tr key={row.metric}>
                  <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{row.metric}</td>
                  <td className="py-2.5 px-4 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {row.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
