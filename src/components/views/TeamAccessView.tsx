import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Mail, PlugZap, RefreshCw, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import type {
  EmailNotificationPreferences,
  IntegrationSummary,
  NotificationLogEntry,
  TeamMember,
  TeamRole,
} from '../../shared/types';
import { StatusText } from '../StatusText';

interface TeamAccessViewProps {
  team: TeamMember[];
  notificationPreferences: EmailNotificationPreferences;
  notificationLogs: NotificationLogEntry[];
  integrations: IntegrationSummary;
  onInviteMember: (payload: {
    name: string;
    email: string;
    role: TeamRole;
    title: string;
    githubHandle: string;
  }) => Promise<void>;
  onUpdateRole: (memberId: string, role: TeamRole) => Promise<void>;
  onRemoveMember: (memberId: string) => Promise<void>;
  onUpdateNotifications: (
    patch: Partial<Omit<EmailNotificationPreferences, 'updatedAt'>>
  ) => Promise<void>;
  onSyncIntegrations: () => Promise<void>;
}

const ROLES: TeamRole[] = ['Owner', 'DevOps Engineer', 'Developer', 'Viewer'];

const NOTIFICATION_EVENTS: Array<{
  key: 'deploymentFailures' | 'highSeverityAlerts' | 'newMemberInvites' | 'deploymentSuccesses';
  title: string;
  description: string;
}> = [
  {
    key: 'deploymentFailures',
    title: 'Deployment Failures',
    description:
      'Send an immediate email when GitHub Actions build or automated test gates fail and halt a rollout.',
  },
  {
    key: 'highSeverityAlerts',
    title: 'High-Severity Infrastructure Alerts',
    description:
      'Notify when Prometheus fires a critical alert (EC2 CPU utilization above 85% or elevated 5xx error rate).',
  },
  {
    key: 'newMemberInvites',
    title: 'New Member Invites',
    description:
      'Send an audit confirmation email whenever a new engineer is invited or provisioned in Team & Access.',
  },
  {
    key: 'deploymentSuccesses',
    title: 'Successful Production Deployments',
    description:
      'Receive a summary email each time a Docker image passes EC2 health checks and completes rollout.',
  },
];

function MemberAvatar({ member }: { member: TeamMember }) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = member.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (!member.avatarUrl || imgFailed) {
    return (
      <div className="h-10 w-10 rounded-full bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0">
        {initials}
      </div>
    );
  }

  return (
    <img
      src={member.avatarUrl}
      alt={member.name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className="h-10 w-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
    />
  );
}

export function TeamAccessView({
  team,
  notificationPreferences,
  notificationLogs,
  integrations,
  onInviteMember,
  onUpdateRole,
  onRemoveMember,
  onUpdateNotifications,
  onSyncIntegrations,
}: TeamAccessViewProps) {
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<TeamRole>('Developer');
  const [title, setTitle] = useState('Software Engineer');
  const [githubHandle, setGithubHandle] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Notification settings state
  const [recipientEmail, setRecipientEmail] = useState(notificationPreferences.recipientEmail);
  const [savingEmail, setSavingEmail] = useState(false);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [busyToggleKey, setBusyToggleKey] = useState<string | null>(null);
  const [syncingIntegrations, setSyncingIntegrations] = useState(false);

  useEffect(() => {
    setRecipientEmail(notificationPreferences.recipientEmail);
  }, [notificationPreferences.recipientEmail]);

  const owner = team.find((m) => m.role === 'Owner');

  const handleInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onInviteMember({ name, email, role, title, githubHandle });
      setName('');
      setEmail('');
      setGithubHandle('');
      setShowInviteModal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite team member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRecipientEmail = async (e: FormEvent) => {
    e.preventDefault();
    setNotifError(null);
    setNotifFeedback(null);
    setSavingEmail(true);
    try {
      await onUpdateNotifications({ recipientEmail });
      setNotifFeedback('Notification recipient saved');
      setTimeout(() => setNotifFeedback(null), 2500);
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Unable to update email address.');
    } finally {
      setSavingEmail(false);
    }
  };

  const handleToggleEvent = async (
    key: 'deploymentFailures' | 'highSeverityAlerts' | 'newMemberInvites' | 'deploymentSuccesses',
    nextValue: boolean
  ) => {
    setNotifError(null);
    setNotifFeedback(null);
    setBusyToggleKey(key);
    try {
      await onUpdateNotifications({ [key]: nextValue });
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : 'Unable to update preference.');
    } finally {
      setBusyToggleKey(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Team, Access &amp; Owner Notifications
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Control role-based access and configure Owner email notifications for deployment failures, alerts, and invites.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowInviteModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>Invite Member</span>
        </button>
      </div>

      {/* Role Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        {ROLES.map((r) => (
          <div key={r} className="p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">{r}</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {team.filter((m) => m.role === r).length}
            </div>
          </div>
        ))}
      </div>

      {/* Team Members Table */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Engineer</th>
                <th className="py-3 px-4">GitHub Handle</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">MFA &amp; Status</th>
                <th className="py-3 px-4 text-right">Last Active</th>
                <th className="py-3 px-5 text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {team.map((member) => (
                <tr
                  key={member.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="py-3.5 px-5">
                    <div className="flex items-center gap-3">
                      <MemberAvatar member={member} />
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {member.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {member.title} · {member.email}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    @{member.githubHandle}
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <select
                      value={member.role}
                      onChange={(e) => onUpdateRole(member.id, e.target.value as TeamRole)}
                      aria-label={`Role for ${member.name}`}
                      className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-3">
                      <StatusText status={member.status} />
                      {member.mfaEnabled && (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>MFA</span>
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {member.lastActive}
                  </td>
                  <td className="py-3.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => onRemoveMember(member.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                      aria-label={`Remove ${member.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Owner Email Notification Settings */}
      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Owner Email Notification Preferences
            </h2>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Owner: {owner ? `${owner.name} (${owner.email})` : 'Unassigned'}
          </div>
        </div>

        {/* Recipient Email Form */}
        <form
          onSubmit={handleSaveRecipientEmail}
          className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
        >
          <div className="flex-1 max-w-md">
            <label
              htmlFor="owner-notif-email"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Delivery Email Address
            </label>
            <input
              id="owner-notif-email"
              type="email"
              required
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
            />
          </div>

          <div className="flex items-center gap-3">
            {notifFeedback && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{notifFeedback}</span>
              </span>
            )}
            {notifError && (
              <span className="text-xs text-rose-600 dark:text-rose-400">{notifError}</span>
            )}
            <button
              type="submit"
              disabled={savingEmail}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {savingEmail ? 'Saving...' : 'Save Address'}
            </button>
          </div>
        </form>

        {/* Event Toggles */}
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {NOTIFICATION_EVENTS.map((item) => {
            const enabled = notificationPreferences[item.key];
            const isBusy = busyToggleKey === item.key;

            return (
              <div
                key={item.key}
                className="px-5 py-4 flex items-center justify-between gap-6"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.description}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400 w-14 text-right">
                    {enabled ? 'Enabled' : 'Muted'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={`Toggle email notifications for ${item.title}`}
                    disabled={isBusy}
                    onClick={() => handleToggleEvent(item.key, !enabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-50 ${
                      enabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-150 ${
                        enabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Recent Email Dispatch Log */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-5 py-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Recent Email Dispatches ({notificationLogs.length})
            </h3>
            <span className="text-xs font-mono text-slate-400 dark:text-slate-500">
              Last updated {new Date(notificationPreferences.updatedAt).toLocaleTimeString()}
            </span>
          </div>

          {notificationLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No notification emails dispatched yet. Trigger a deployment failure, load spike alert, or invite to verify delivery.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {notificationLogs.slice(0, 5).map((entry) => (
                <div
                  key={entry.id}
                  className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {entry.subject}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 ml-2 font-mono">
                      → {entry.recipientEmail}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-slate-400 dark:text-slate-500">
                    <StatusText status="active" label="Delivered" />
                    <span>{new Date(entry.sentAt).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* DevOps Integrations & Persistence Status */}
      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PlugZap className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                DevOps Integrations &amp; Persistence Health
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Server-configured connectors via environment secrets (.env / Vercel / EC2 host). Last checked {new Date(integrations.checkedAt).toLocaleTimeString()}.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={syncingIntegrations}
            onClick={async () => {
              setSyncingIntegrations(true);
              try {
                await onSyncIntegrations();
              } finally {
                setSyncingIntegrations(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingIntegrations ? 'animate-spin' : ''}`} />
            <span>{syncingIntegrations ? 'Probing...' : 'Test & Sync Connectors'}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {[
            { label: 'MongoDB Atlas', item: integrations.mongodb },
            { label: 'GitHub API & Webhooks', item: integrations.github },
            { label: 'Jenkins CI/CD Server', item: integrations.jenkins },
            { label: 'Docker Engine', item: integrations.docker },
            { label: 'AWS EC2 Compute', item: integrations.awsEc2 },
            { label: 'Prometheus Metrics', item: integrations.prometheus },
            { label: 'Grafana Dashboards', item: integrations.grafana },
          ].map(({ label, item }) => {
            const resolvedStatus =
              item.status ??
              (item.connected ? 'connected' : item.configured ? 'configured' : 'not_configured');
            const badgeProps: { status: string; label: string } =
              resolvedStatus === 'connected'
                ? { status: 'active', label: 'Connected' }
                : resolvedStatus === 'configured'
                  ? { status: 'warning', label: 'Configured' }
                  : resolvedStatus === 'disconnected'
                    ? { status: 'warning', label: 'Disconnected' }
                    : resolvedStatus === 'error'
                      ? { status: 'failed', label: 'Error' }
                      : { status: 'stopped', label: 'Not configured' };

            return (
              <div
                key={label}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {label}
                    </span>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {item.mode}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {item.endpoint} · {item.detail}
                    {item.error ? ` (${item.error})` : ''}
                  </div>
                </div>
                <div className="shrink-0">
                  <StatusText status={badgeProps.status} label={badgeProps.label} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Invite Member Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Invite Team Member
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleInvite} className="p-6 space-y-4">
              {error && (
                <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ananya Rao"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ananya@cloudops.io"
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as TeamRole)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    GitHub Username
                  </label>
                  <input
                    type="text"
                    value={githubHandle}
                    onChange={(e) => setGithubHandle(e.target.value)}
                    placeholder="ananya-dev"
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Job Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInviteModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-md"
                >
                  {submitting ? 'Inviting...' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
