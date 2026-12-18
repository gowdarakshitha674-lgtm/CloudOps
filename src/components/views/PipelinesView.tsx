import { useEffect, useState } from 'react';
import { Box, CheckCircle2, ExternalLink, Loader2, MinusCircle, RefreshCw, RotateCw, Terminal, XCircle } from 'lucide-react';
import type { PipelineRun, StageStatus } from '../../shared/types';
import { StatusText } from '../StatusText';

interface PipelinesViewProps {
  pipelines: PipelineRun[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  onRetryPipeline: (runId: string) => Promise<void>;
  onRefreshPipelineLogs: (runId: string) => Promise<{
    provider: string;
    jenkinsBuildNumber: number | null;
    jenkinsUrl: string | null;
    liveFromJenkins: boolean;
    logs: string[];
  }>;
}

function StageIcon({ status }: { status: StageStatus }) {
  if (status === 'passed') {
    return <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
  }
  if (status === 'running') {
    return <Loader2 className="h-4 w-4 text-sky-600 dark:text-sky-400 animate-spin shrink-0" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />;
  }
  return <MinusCircle className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />;
}

export function PipelinesView({
  pipelines,
  selectedRunId,
  onSelectRun,
  onRetryPipeline,
  onRefreshPipelineLogs,
}: PipelinesViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'running' | 'succeeded' | 'failed'>('all');
  const [selectedStageIdx, setSelectedStageIdx] = useState<number | 'all'>('all');
  const [retrying, setRetrying] = useState(false);
  const [refreshingLogs, setRefreshingLogs] = useState(false);
  const [externalLogs, setExternalLogs] = useState<string[] | null>(null);
  const [liveJenkinsMode, setLiveJenkinsMode] = useState(false);

  const filtered = pipelines.filter(
    (p) => statusFilter === 'all' || p.status === statusFilter
  );

  const activeRun =
    pipelines.find((p) => p.id === selectedRunId) ?? filtered[0] ?? pipelines[0] ?? null;

  useEffect(() => {
    setSelectedStageIdx('all');
    setExternalLogs(null);
    setLiveJenkinsMode(false);
  }, [activeRun?.id]);

  const handleRetry = async () => {
    if (!activeRun) return;
    setRetrying(true);
    try {
      await onRetryPipeline(activeRun.id);
    } finally {
      setRetrying(false);
    }
  };

  const handleRefreshLogs = async () => {
    if (!activeRun) return;
    setRefreshingLogs(true);
    try {
      const resp = await onRefreshPipelineLogs(activeRun.id);
      setExternalLogs(resp.logs);
      setLiveJenkinsMode(resp.liveFromJenkins);
    } finally {
      setRefreshingLogs(false);
    }
  };

  const visibleLogs =
    activeRun?.stages.flatMap((stage, idx) => {
      if (selectedStageIdx !== 'all' && selectedStageIdx !== idx) return [];
      return stage.logs.map((line) => ({
        stageName: stage.name,
        line,
      }));
    }) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            CI/CD Pipelines &amp; Docker Builds
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            GitHub Actions workflow execution, automated test gates, Trivy container scanning, and EC2 rollout logs.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg self-start">
          {(['all', 'running', 'succeeded', 'failed'] as const).map((tab) => (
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
              {tab === 'all' ? 'All Runs' : tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Pipeline Run List */}
        <div className="xl:col-span-4 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
            Workflow Runs ({filtered.length})
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[640px] overflow-y-auto">
            {filtered.map((run) => {
              const isSelected = activeRun?.id === run.id;
              return (
                <button
                  key={run.id}
                  type="button"
                  onClick={() => onSelectRun(run.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${
                    isSelected
                      ? 'bg-sky-50/70 dark:bg-sky-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      #{run.runNumber} · {run.projectName}
                    </span>
                    <StatusText
                      status={run.status}
                      label={run.status === 'running' ? 'Running Build' : undefined}
                    />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-1">
                    {run.commitMessage}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between text-xs font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                    <span>
                      {run.branch} · {run.commitSha}
                    </span>
                    <span>{run.durationSec !== null ? `${run.durationSec}s` : 'Running...'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Selected Pipeline Stage Inspector & Terminal Logs */}
        <div className="xl:col-span-8 space-y-6">
          {activeRun ? (
            <>
              <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                        Run #{activeRun.runNumber} — {activeRun.projectName}
                      </h2>
                      <StatusText
                        status={activeRun.status}
                        label={activeRun.status === 'running' ? 'Running Build' : undefined}
                      />
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      {activeRun.commitMessage}
                    </p>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-2 tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>
                        {activeRun.provider === 'jenkins' ? 'Jenkins CI' : 'GitHub Actions'}
                        {activeRun.jenkinsBuildNumber ? ` #${activeRun.jenkinsBuildNumber}` : ''}
                      </span>
                      <span>· {activeRun.githubRepo} · {activeRun.branch} · {activeRun.commitSha} · {activeRun.triggeredBy}</span>
                      {activeRun.jenkinsUrl && (
                        <a
                          href={activeRun.jenkinsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline"
                        >
                          <span>Jenkins Build</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRefreshLogs}
                      disabled={refreshingLogs}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${refreshingLogs ? 'animate-spin' : ''}`} />
                      <span>Refresh Logs</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRetry}
                      disabled={retrying || activeRun.status === 'running'}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-200 whitespace-nowrap"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>{retrying ? 'Re-running...' : 'Re-run Pipeline'}</span>
                    </button>
                  </div>
                </div>

                {/* 5-Stage Stepper */}
                <div className="mt-5 grid grid-cols-1 md:grid-cols-5 gap-3">
                  {activeRun.stages.map((stage, idx) => {
                    const active = selectedStageIdx === idx;
                    return (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() =>
                          setSelectedStageIdx(active ? 'all' : idx)
                        }
                        className={`text-left p-3 rounded-md border transition-colors ${
                          active
                            ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                            0{idx + 1}
                          </span>
                          <StageIcon status={stage.status} />
                        </div>
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 mt-2 leading-snug">
                          {stage.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
                          {stage.runner} · {stage.durationSec !== null ? `${stage.durationSec}s` : stage.status}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Docker Artifact Summary */}
              <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Box className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Docker Image Artifact &amp; Security Scan
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Image Tag</div>
                    <div className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-1 truncate">
                      {activeRun.dockerImageTag}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Compressed Size</div>
                    <div className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeRun.imageSizeMb > 0 ? `${activeRun.imageSizeMb} MB` : 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Trivy CVE Scan</div>
                    <div className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                      {activeRun.cveCritical} Critical · {activeRun.cveHigh} High
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Registry</div>
                    <div className="font-mono font-medium text-slate-900 dark:text-slate-100 mt-1">
                      ghcr.io/cloudops-org
                    </div>
                  </div>
                </div>
              </div>

              {/* Build & Test Terminal Output */}
              <div className="border border-slate-200 dark:border-slate-800 bg-slate-950 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                    <Terminal className="h-4 w-4 text-slate-400" />
                    <span>
                      {externalLogs && selectedStageIdx === 'all'
                        ? liveJenkinsMode
                          ? 'Live Jenkins Console Output'
                          : 'Synced Pipeline Console Output'
                        : selectedStageIdx === 'all'
                        ? 'Full Workflow Log Output'
                        : `Stage: ${activeRun.stages[selectedStageIdx]?.name}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {externalLogs && (
                      <button
                        type="button"
                        onClick={() => setExternalLogs(null)}
                        className="text-xs text-slate-400 hover:text-slate-200"
                      >
                        Stage View
                      </button>
                    )}
                    {selectedStageIdx !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedStageIdx('all')}
                        className="text-xs text-sky-400 hover:text-sky-300"
                      >
                        Show All Stages
                      </button>
                    )}
                  </div>
                </div>
                <div className="p-4 font-mono text-xs text-slate-200 space-y-1.5 max-h-80 overflow-y-auto">
                  {(externalLogs && selectedStageIdx === 'all'
                    ? externalLogs.map((line) => ({ stageName: 'console', line }))
                    : visibleLogs
                  ).map((entry, idx) => (
                    <div key={idx} className="flex gap-3 leading-relaxed">
                      <span className="text-slate-600 select-none w-7 text-right shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <span
                        className={
                          entry.line.includes('FAIL') || entry.line.includes('aborted')
                            ? 'text-rose-400'
                            : entry.line.includes('200 OK') || entry.line.includes('passed') || entry.line.includes('succeeded')
                            ? 'text-emerald-400'
                            : 'text-slate-200'
                        }
                      >
                        {entry.line}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg p-8 text-sm text-slate-500">
              No pipeline runs available.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
