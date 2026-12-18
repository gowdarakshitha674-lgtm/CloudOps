import { useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, GitCommitHorizontal, Plus, RefreshCw, Search, Trash2, Webhook, X } from 'lucide-react';
import type { Ec2Instance, Project } from '../../shared/types';
import { StatusText } from '../StatusText';

export interface GitHubRepoLookupResult {
  fullName: string;
  defaultBranch: string;
  description: string | null;
  isPrivate: boolean;
  stars: number;
  pushedAt: string;
  htmlUrl: string;
  recentCommits: Array<{
    sha: string;
    message: string;
    author: string;
    date: string;
  }>;
}

interface ProjectsReposViewProps {
  projects: Project[];
  instances: Ec2Instance[];
  onCreateProject: (payload: {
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
  }) => Promise<void>;
  onToggleAutoDeploy: (projectId: string, autoDeploy: boolean) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onOpenPushModal: (projectId: string) => void;
  onFetchGithubRepo: (ownerRepo: string) => Promise<GitHubRepoLookupResult>;
}

export function ProjectsReposView({
  projects,
  instances,
  onCreateProject,
  onToggleAutoDeploy,
  onDeleteProject,
  onOpenPushModal,
  onFetchGithubRepo,
}: ProjectsReposViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'healthy' | 'degraded' | 'building'>('all');
  const [selectedWebhookProject, setSelectedWebhookProject] = useState<Project | null>(
    projects[0] ?? null
  );
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [githubRepo, setGithubRepo] = useState('');
  const [branch, setBranch] = useState('main');
  const [runtime, setRuntime] = useState('Node.js 22 · Express');
  const [targetInstanceId, setTargetInstanceId] = useState(instances[0]?.id ?? '');
  const [containerPort, setContainerPort] = useState('8080');
  const [hostPort, setHostPort] = useState('8090');
  const [buildCommand, setBuildCommand] = useState('npm ci && npm run build');
  const [testCommand, setTestCommand] = useState('npm test -- --ci');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verifyingRepo, setVerifyingRepo] = useState(false);
  const [verifiedRepoInfo, setVerifiedRepoInfo] = useState<GitHubRepoLookupResult | null>(null);

  const handleVerifyRepo = async () => {
    setFormError('');
    setVerifiedRepoInfo(null);
    if (!githubRepo.trim()) {
      setFormError('Enter a repository formatted as owner/repo before verifying.');
      return;
    }
    setVerifyingRepo(true);
    try {
      const info = await onFetchGithubRepo(githubRepo.trim());
      setVerifiedRepoInfo(info);
      setBranch(info.defaultBranch || 'main');
      if (!description.trim() && info.description) {
        setDescription(info.description);
      }
      if (!name.trim()) {
        const repoPart = info.fullName.split('/')[1] || '';
        setName(repoPart.replace(/[-_]+/g, ' '));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to fetch GitHub repository.');
    } finally {
      setVerifyingRepo(false);
    }
  };

  const filtered = projects.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.githubRepo.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = statusFilter === 'all' || p.status === statusFilter;
    return matchesSearch && matchesFilter;
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      await onCreateProject({
        name,
        githubRepo,
        branch,
        runtime,
        targetInstanceId: targetInstanceId || instances[0]?.id || '',
        containerPort: Number(containerPort) || 8080,
        hostPort: Number(hostPort) || 8090,
        buildCommand,
        testCommand,
        description,
      });
      setName('');
      setGithubRepo('');
      setDescription('');
      setShowCreateModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Projects &amp; GitHub Integration
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Connect GitHub repositories, configure webhook auto-deploy triggers, and map target AWS EC2 instances.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Connect Repository</span>
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects or owner/repo..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-2 focus:outline-sky-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
          {(['all', 'healthy', 'building', 'degraded'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab === 'all' ? 'All' : tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Projects Table */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No repositories match your filter
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Clear your search query or connect a new GitHub repository to start automated deployments.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
              }}
              className="mt-4 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-5">Project &amp; Repository</th>
                  <th className="py-3 px-4">Runtime &amp; Ports</th>
                  <th className="py-3 px-4">Target Host</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Auto-Deploy</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.map((proj) => {
                  const inst = instances.find((i) => i.id === proj.targetInstanceId);
                  return (
                    <tr
                      key={proj.id}
                      onClick={() => setSelectedWebhookProject(proj)}
                      className={`cursor-pointer transition-colors ${
                        selectedWebhookProject?.id === proj.id
                          ? 'bg-sky-50/50 dark:bg-sky-950/20'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {proj.name}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                          {proj.githubRepo} · {proj.branch} · {proj.lastCommitSha}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>{proj.runtime}</div>
                        <div className="font-mono text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                          :{proj.hostPort} → :{proj.containerPort}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <div>{inst?.name ?? 'unassigned'}</div>
                        <div className="text-slate-400 dark:text-slate-500">
                          {inst?.region} · {proj.currentImageTag}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText status={proj.status} />
                      </td>
                      <td className="py-3.5 px-4" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onToggleAutoDeploy(proj.id, !proj.autoDeploy)}
                          className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                            proj.autoDeploy
                              ? 'border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 bg-emerald-50/60 dark:bg-emerald-950/30'
                              : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {proj.autoDeploy ? 'Enabled on Push' : 'Manual Only'}
                        </button>
                      </td>
                      <td className="py-3.5 px-5 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenPushModal(proj.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-800 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap"
                          >
                            <GitCommitHorizontal className="h-3.5 w-3.5" />
                            <span>Push</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(proj.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                            aria-label={`Delete ${proj.name}`}
                            title="Delete project"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* GitHub Webhook Payload Inspector */}
      {selectedWebhookProject && (
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Webhook className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                GitHub Webhook Configuration — {selectedWebhookProject.name}
              </h2>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span>ID: {selectedWebhookProject.webhookId}</span>
              <span>Event: push</span>
              <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-300">
                <ExternalLink className="h-3 w-3" />
                {selectedWebhookProject.liveUrl}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Payload Endpoint</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  POST /api/webhooks/github
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Build Command</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {selectedWebhookProject.buildCommand}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Automated Tests</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  {selectedWebhookProject.testCommand}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Health Check Probe</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">
                  GET {selectedWebhookProject.healthCheckPath} (200 OK)
                </span>
              </div>
            </div>

            <pre className="p-4 rounded-md bg-slate-950 text-slate-200 font-mono text-xs overflow-x-auto leading-relaxed">
{`{
  "ref": "refs/heads/${selectedWebhookProject.branch}",
  "repository": "${selectedWebhookProject.githubRepo}",
  "head_commit": {
    "id": "${selectedWebhookProject.lastCommitSha}",
    "message": "${selectedWebhookProject.lastCommitMessage}",
    "author": "${selectedWebhookProject.lastCommitAuthor}"
  }
}`}
            </pre>
          </div>
        </div>
      )}

      {/* Connect New Repository Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50">
          <div className="w-full max-w-xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Connect GitHub Project
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-md bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Project Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Notification Worker"
                    required
                    className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    GitHub Repository (owner/repo)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={githubRepo}
                      onChange={(e) => setGithubRepo(e.target.value)}
                      placeholder="gowdarakshitha674-lgtm/CloudOps"
                      required
                      className="flex-1 min-w-0 px-3 py-2 text-sm font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-sky-600"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyRepo}
                      disabled={verifyingRepo}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${verifyingRepo ? 'animate-spin' : ''}`} />
                      <span>Verify</span>
                    </button>
                  </div>
                </div>
              </div>

              {verifiedRepoInfo && (
                <div className="p-3 rounded-md bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="truncate font-mono">
                      {verifiedRepoInfo.fullName} · branch {verifiedRepoInfo.defaultBranch} ·{' '}
                      {verifiedRepoInfo.recentCommits[0]?.sha ?? 'verified'}
                    </span>
                  </div>
                  <span className="font-mono shrink-0">{verifiedRepoInfo.stars} ★</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Deploy Branch
                  </label>
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Host Port
                  </label>
                  <input
                    type="number"
                    value={hostPort}
                    onChange={(e) => setHostPort(e.target.value)}
                    min={1}
                    max={65535}
                    required
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Container Port
                  </label>
                  <input
                    type="number"
                    value={containerPort}
                    onChange={(e) => setContainerPort(e.target.value)}
                    min={1}
                    max={65535}
                    required
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Runtime Stack
                  </label>
                  <select
                    value={runtime}
                    onChange={(e) => setRuntime(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option>Node.js 22 · Express</option>
                    <option>React 19 · NGINX Alpine</option>
                    <option>Python 3.12 · FastAPI</option>
                    <option>Go 1.23 · Alpine</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Target AWS EC2 Instance
                  </label>
                  <select
                    value={targetInstanceId}
                    onChange={(e) => setTargetInstanceId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {instances.map((inst) => (
                      <option key={inst.id} value={inst.id}>
                        {inst.name} ({inst.region} · {inst.instanceType})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Build Command
                  </label>
                  <input
                    type="text"
                    value={buildCommand}
                    onChange={(e) => setBuildCommand(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Test Command
                  </label>
                  <input
                    type="text"
                    value={testCommand}
                    onChange={(e) => setTestCommand(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Service Description
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short description of what this microservice handles..."
                  className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-md"
                >
                  {submitting ? 'Connecting...' : 'Connect & Trigger Initial Build'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
