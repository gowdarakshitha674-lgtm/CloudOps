import { useState, type FormEvent } from 'react';
import { BellPlus, Check, RotateCcw, Search, X } from 'lucide-react';
import type { AlertRule, AlertSeverity, CloudAlert, DeploymentRecord } from '../../shared/types';
import { StatusText } from '../StatusText';

interface HistoryAlertsViewProps {
  deployments: DeploymentRecord[];
  alerts: CloudAlert[];
  alertRules: AlertRule[];
  onRollback: (deploymentId: string) => Promise<void>;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onResolveAlert: (alertId: string) => Promise<void>;
  onToggleRule: (ruleId: string, enabled: boolean) => Promise<void>;
  onCreateRule: (payload: {
    name: string;
    promql: string;
    thresholdLabel: string;
    severity: AlertSeverity;
    channel: string;
  }) => Promise<void>;
}

export function HistoryAlertsView({
  deployments,
  alerts,
  alertRules,
  onRollback,
  onAcknowledgeAlert,
  onResolveAlert,
  onToggleRule,
  onCreateRule,
}: HistoryAlertsViewProps) {
  const [search, setSearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'succeeded' | 'failed' | 'rolled_back'>('all');
  const [alertFilter, setAlertFilter] = useState<'all' | 'firing' | 'acknowledged' | 'resolved'>('all');
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [showRuleModal, setShowRuleModal] = useState(false);

  // New rule state
  const [ruleName, setRuleName] = useState('');
  const [promql, setPromql] = useState('avg(node_cpu_seconds_total) > 0.8');
  const [thresholdLabel, setThresholdLabel] = useState('> 80% for 5m');
  const [severity, setSeverity] = useState<AlertSeverity>('warning');
  const [channel, setChannel] = useState('Slack #ops-alerts');

  const filteredDeployments = deployments.filter((d) => {
    const matchesSearch =
      d.projectName.toLowerCase().includes(search.toLowerCase()) ||
      d.versionTag.toLowerCase().includes(search.toLowerCase()) ||
      d.commitSha.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = historyFilter === 'all' || d.status === historyFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredAlerts = alerts.filter(
    (a) => alertFilter === 'all' || a.state === alertFilter
  );

  const handleRollback = async (deploymentId: string) => {
    setRollingBackId(deploymentId);
    try {
      await onRollback(deploymentId);
    } finally {
      setRollingBackId(null);
    }
  };

  const handleAddRule = async (e: FormEvent) => {
    e.preventDefault();
    await onCreateRule({
      name: ruleName,
      promql,
      thresholdLabel,
      severity,
      channel,
    });
    setRuleName('');
    setShowRuleModal(false);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Deployment History &amp; Alerting
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Audit every production rollout with one-click Docker version rollback and manage Prometheus Alertmanager rules.
        </p>
      </div>

      {/* Section 1: Alerts Queue */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Alert Incidents ({filteredAlerts.length})
          </h2>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
            {(['all', 'firing', 'acknowledged', 'resolved'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setAlertFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  alertFilter === tab
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          {filteredAlerts.length === 0 ? (
            <div className="p-6 text-sm text-slate-500 dark:text-slate-400">
              No alerts in this state.
            </div>
          ) : (
            filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-3 flex-wrap">
                    <StatusText status={alert.state} label={`${alert.ruleName} (${alert.state})`} />
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {alert.target}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300">
                    {alert.summary}
                  </p>
                  <div className="text-xs font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                    Value: {alert.currentValue} · Threshold: {alert.threshold} · Triggered{' '}
                    {new Date(alert.triggeredAt).toLocaleTimeString()}
                    {alert.acknowledgedBy ? ` · Ack by ${alert.acknowledgedBy}` : ''}
                  </div>
                </div>

                {alert.state !== 'resolved' && (
                  <div className="flex items-center gap-2 shrink-0">
                    {alert.state === 'firing' && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alert.id)}
                        className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onResolveAlert(alert.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/30 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Resolve</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Section 2: Deployment History & Rollbacks */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Deployment Audit History
          </h2>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search service or version..."
                className="pl-9 pr-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
              {(['all', 'succeeded', 'failed', 'rolled_back'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setHistoryFilter(tab)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    historyFilter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab === 'rolled_back' ? 'Rolled Back' : tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Service &amp; Commit</th>
                  <th className="py-3 px-4">Docker Tag</th>
                  <th className="py-3 px-4">Target EC2</th>
                  <th className="py-3 px-4">Outcome</th>
                  <th className="py-3 px-4 text-right">Duration</th>
                  <th className="py-3 px-5 text-right">Rollback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredDeployments.map((dep) => (
                  <tr
                    key={dep.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {dep.projectName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {dep.commitMessage} · {dep.deployedBy}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {dep.versionTag}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {dep.instanceName}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText status={dep.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {dep.durationSec}s
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      {dep.canRollback ? (
                        <button
                          type="button"
                          disabled={rollingBackId === dep.id}
                          onClick={() => handleRollback(dep.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{rollingBackId === dep.id ? 'Restoring...' : 'Rollback'}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          Unavailable
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 3: Prometheus Alert Rules */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Prometheus Alertmanager Rules
          </h2>
          <button
            type="button"
            onClick={() => setShowRuleModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <BellPlus className="h-3.5 w-3.5" />
            <span>Add Alert Rule</span>
          </button>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
          {alertRules.map((rule) => (
            <div
              key={rule.id}
              className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {rule.name}
                  </span>
                  <StatusText status={rule.severity} />
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                  {rule.promql}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Condition: {rule.thresholdLabel} · Notify: {rule.channel}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleRule(rule.id, !rule.enabled)}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                  rule.enabled
                    ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {rule.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Add Alert Rule Modal */}
      {showRuleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                New Prometheus Alert Rule
              </h2>
              <button
                type="button"
                onClick={() => setShowRuleModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddRule} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Rule Name
                </label>
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="Disk I/O Saturation"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  PromQL Expression
                </label>
                <input
                  type="text"
                  required
                  value={promql}
                  onChange={(e) => setPromql(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Threshold
                  </label>
                  <input
                    type="text"
                    required
                    value={thresholdLabel}
                    onChange={(e) => setThresholdLabel(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Severity
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                    <option value="info">Info</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Notification Channel
                </label>
                <input
                  type="text"
                  required
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRuleModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-md"
                >
                  Create Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
