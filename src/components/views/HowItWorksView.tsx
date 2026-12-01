import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Box,
  GitBranch,
  GitCommitHorizontal,
  Mail,
  Pause,
  Play,
  RotateCcw,
  Server,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { NavSection } from '../Sidebar';

interface HowItWorksViewProps {
  onNavigate: (section: NavSection) => void;
  onOpenPushModal: () => void;
}

interface WalkthroughStep {
  id: string;
  stepNumber: string;
  title: string;
  moduleName: string;
  targetSection: NavSection;
  summary: string;
  whatHappens: string[];
  visualCaption: string;
  ctaLabel: string;
  icon: typeof GitCommitHorizontal;
}

const STEPS: WalkthroughStep[] = [
  {
    id: 'step-github',
    stepNumber: '01',
    title: 'Developer Pushes Code to GitHub',
    moduleName: 'Projects & Repos',
    targetSection: 'projects',
    summary:
      'Every connected project links a GitHub repository and branch to a CloudOps webhook endpoint.',
    whatHappens: [
      'A developer pushes a commit to the tracked branch (for example, main).',
      'GitHub sends a signed push webhook payload to POST /api/webhooks/github.',
      'If Auto-Deploy is enabled for that repository, CloudOps immediately queues a CI/CD run.',
    ],
    visualCaption: 'git push origin main  ->  Webhook delivery verified  ->  Run #149 queued',
    ctaLabel: 'Open Projects & Repos',
    icon: GitCommitHorizontal,
  },
  {
    id: 'step-ci',
    stepNumber: '02',
    title: 'GitHub Actions Builds & Runs Automated Tests',
    moduleName: 'CI/CD Pipelines',
    targetSection: 'pipelines',
    summary:
      'CloudOps executes the build and test commands on an isolated runner before touching any server.',
    whatHappens: [
      'Dependencies are installed and TypeScript / application bundles are compiled.',
      'Unit and integration tests run automatically as a strict quality gate.',
      'If any test fails, the pipeline halts immediately so broken code never reaches AWS EC2.',
    ],
    visualCaption: 'npm ci && npm run build  ->  42/42 automated tests passed  ->  Gate cleared',
    ctaLabel: 'Watch Live Pipelines',
    icon: GitBranch,
  },
  {
    id: 'step-docker',
    stepNumber: '03',
    title: 'Docker Builds, Scans & Tags the Image',
    moduleName: 'CI/CD Pipelines',
    targetSection: 'pipelines',
    summary:
      'Passing code is packaged into a reproducible Docker container image and scanned for CVEs.',
    whatHappens: [
      'Docker builds a multi-stage image tagged with the version and commit SHA.',
      'Trivy scans the container layers for Critical and High vulnerabilities.',
      'The verified image is pushed to the container registry ready for deployment.',
    ],
    visualCaption: 'docker build -t ghcr.io/cloudops-org/app:v2.14.4  ->  Trivy: 0 Critical',
    ctaLabel: 'Inspect Docker Artifacts',
    icon: Box,
  },
  {
    id: 'step-ec2',
    stepNumber: '04',
    title: 'Zero-Downtime Rollout to AWS EC2',
    moduleName: 'Cloud Hosting',
    targetSection: 'hosting',
    summary:
      'The target AWS EC2 instance pulls the new Docker image, verifies /healthz, and swaps traffic.',
    whatHappens: [
      'The EC2 host pulls the newly tagged container image and binds the service port.',
      'CloudOps probes the health check endpoint (HTTP 200 OK) before routing traffic.',
      'Operators can scale replicas up/down, restart containers, or inject a load spike for testing.',
    ],
    visualCaption: 'EC2 prod-app-node-01  ->  GET /healthz 200 OK  ->  Container active',
    ctaLabel: 'Manage EC2 & Containers',
    icon: Server,
  },
  {
    id: 'step-monitoring',
    stepNumber: '05',
    title: 'Prometheus & Grafana Stream Live Telemetry',
    moduleName: 'Monitoring',
    targetSection: 'monitoring',
    summary:
      'Metrics from every EC2 node and container stream every 3 seconds into the monitoring dashboard.',
    whatHappens: [
      'CPU usage, memory saturation, HTTP requests/sec, and P95 latency update continuously.',
      'You can filter by cluster aggregate or inspect a single AWS EC2 instance.',
      'The PromQL Explorer lets you run live queries against active containers and hosts.',
    ],
    visualCaption: 'node_cpu_seconds_total  |  http_requests_total  |  P95 latency ms',
    ctaLabel: 'Open Monitoring Charts',
    icon: Activity,
  },
  {
    id: 'step-alerts',
    stepNumber: '06',
    title: 'Rollbacks, Alerts & Owner Email Notifications',
    moduleName: 'History, Alerts & Team',
    targetSection: 'alerts',
    summary:
      'Prometheus fires alerts when thresholds are crossed, and Owners receive email notifications.',
    whatHappens: [
      'Every rollout is logged in Deployment History with one-click rollback to prior Docker tags.',
      'If EC2 CPU exceeds 85% or tests fail, an incident appears in History & Alerts.',
      'Enabled Owner email notifications in Team & Access record and dispatch alerts automatically.',
    ],
    visualCaption: 'CPU > 85% or Build Failed  ->  Alert Firing  ->  Email sent to Owner',
    ctaLabel: 'View History & Alerts',
    icon: Bell,
  },
];

export function HowItWorksView({ onNavigate, onOpenPushModal }: HowItWorksViewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % STEPS.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [playing]);

  const current = STEPS[activeIndex];
  const CurrentIcon = current.icon;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            How CloudOps Works
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Interactive step-by-step visual walkthrough of the automated build, Docker deploy, and monitoring flow.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenPushModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <GitCommitHorizontal className="h-4 w-4" />
          <span>Try Live Demo Push</span>
        </button>
      </div>

      {/* Playable Walkthrough Player */}
      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
        {/* Player Controls Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
              Step {current.stepNumber} / 0{STEPS.length}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {current.moduleName}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setActiveIndex((prev) => (prev - 1 + STEPS.length) % STEPS.length);
              }}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Previous step"
              title="Previous step"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setPlaying((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? 'Pause Tour' : 'Play Tour'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setActiveIndex((prev) => (prev + 1) % STEPS.length);
              }}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Next step"
              title="Next step"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveIndex(0);
                setPlaying(true);
              }}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Restart tour"
              title="Restart tour"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Visual Pipeline Stage Strip */}
        <div className="px-5 py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const isActive = idx === activeIndex;
              const isCompleted = idx < activeIndex;

              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setActiveIndex(idx);
                    setPlaying(false);
                  }}
                  className={`text-left p-3 rounded-md border transition-colors ${
                    isActive
                      ? 'border-sky-600 bg-white dark:bg-slate-900 shadow-sm'
                      : isCompleted
                      ? 'border-emerald-200 dark:border-emerald-900/60 bg-white/70 dark:bg-slate-900/60'
                      : 'border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/40 hover:bg-white dark:hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        isActive
                          ? 'text-sky-600 dark:text-sky-400'
                          : isCompleted
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {step.stepNumber}
                    </span>
                    <Icon
                      className={`h-4 w-4 ${
                        isActive
                          ? 'text-sky-600 dark:text-sky-400'
                          : isCompleted
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                  </div>
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100 mt-2 leading-snug">
                    {step.moduleName}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Step Spotlight */}
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center gap-2.5">
              <CurrentIcon className="h-5 w-5 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {current.title}
              </h2>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {current.summary}
            </p>

            <ol className="space-y-2.5 pt-2">
              {current.whatHappens.map((line, idx) => (
                <li
                  key={line}
                  className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300"
                >
                  <span className="font-mono text-xs font-semibold text-slate-400 dark:text-slate-500 mt-0.5 tabular-nums shrink-0">
                    {idx + 1}.
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>

            <div className="pt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate(current.targetSection)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700 rounded-md transition-colors"
              >
                <span>{current.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('team')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Configure Owner Notifications</span>
              </button>
            </div>
          </div>

          {/* Terminal Simulation Preview for Current Step */}
          <div className="lg:col-span-5 rounded-lg bg-slate-950 border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-2.5">
              <span className="font-mono">Stage {current.stepNumber} · Execution Trace</span>
              <span className="font-mono text-sky-400">{current.moduleName}</span>
            </div>
            <div className="font-mono text-xs text-emerald-400 leading-relaxed break-words">
              $ {current.visualCaption}
            </div>
            <div className="pt-2 border-t border-slate-800 space-y-1.5 font-mono text-[11px] text-slate-400">
              <div>- Backend API: Node.js + Express (port 3000)</div>
              <div>- Live Stream: Server-Sent Events (/api/metrics/stream)</div>
              <div>- Persistence: data/cloudops-store.json</div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick 3-Scenario Try-It Guide */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3 Hands-On Scenarios You Can Test Right Now
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Watch an Automated Deployment
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Click Simulate Git Push in the top bar, keep defaults, and click Push &amp; Run Pipeline to watch all 5 GitHub Actions and Docker stages execute live.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPushModal}
              className="self-start text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400"
            >
              Simulate Git Push →
            </button>
          </div>

          <div className="p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                2. Trigger a Real CPU Alert
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Open Cloud Hosting and click Load Spike on any container. Watch CPU cross 85% in Monitoring, trigger an incident in History &amp; Alerts, and log an Owner email.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hosting')}
              className="self-start text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400"
            >
              Open Cloud Hosting →
            </button>
          </div>

          <div className="p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                3. Test Failure Gate &amp; Email Dispatch
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Enable Simulate Automated Test Failure in Simulate Git Push to see how CloudOps stops broken builds and records an Owner notification in Team &amp; Access.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('team')}
              className="self-start text-xs font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400"
            >
              Open Team &amp; Access →
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
