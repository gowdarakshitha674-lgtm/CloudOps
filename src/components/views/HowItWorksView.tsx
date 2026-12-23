import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Box,
  Download,
  Film,
  GitBranch,
  GitCommitHorizontal,
  Mail,
  Pause,
  Play,
  RotateCcw,
  Server,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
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
      'Every connected project links a GitHub repository and branch to a signed CloudOps webhook endpoint.',
    whatHappens: [
      'A developer pushes a commit to the tracked branch (for example, main).',
      'GitHub sends a push webhook to POST /api/webhooks/github signed with X-Hub-Signature-256.',
      'CloudOps verifies the HMAC-SHA256 signature using timingSafeEqual and queues a CI/CD run in MongoDB Atlas.',
    ],
    visualCaption: 'git push origin main  ->  HMAC-SHA256 VALID  ->  Run #149 queued',
    ctaLabel: 'Open Projects & Repos',
    icon: GitCommitHorizontal,
  },
  {
    id: 'step-ci',
    stepNumber: '02',
    title: 'Jenkins Builds, Lints & Runs Automated Tests',
    moduleName: 'CI/CD Pipelines',
    targetSection: 'pipelines',
    summary:
      'The Windows-compatible Jenkinsfile (CloudOps-CI-CD) runs strict static validation and automated test gates before packaging.',
    whatHappens: [
      'Checks out source, installs dependencies, runs TypeScript check (npm run lint), and compiles the Vite bundle.',
      'Executes Jest + Supertest unit and API integration tests (npm test — 13/13 tests).',
      'If any test fails, the pipeline halts immediately so broken code never reaches AWS EC2.',
    ],
    visualCaption: 'npm ci && npm run lint && npm run build && npm test  ->  13/13 passed',
    ctaLabel: 'Watch Live Pipelines',
    icon: GitBranch,
  },
  {
    id: 'step-docker',
    stepNumber: '03',
    title: 'Multi-Stage Docker Build & Health Verification',
    moduleName: 'CI/CD Pipelines',
    targetSection: 'pipelines',
    summary:
      'Passing code is packaged into a minimal, non-root node:22-alpine Docker image and verified before deployment.',
    whatHappens: [
      'Stage 1 builds dist/; Stage 2 installs production-only dependencies and excludes .env/tests via .dockerignore.',
      'Jenkins launches the built image on an isolated verification port (13000) to probe /api/health and /metrics.',
      'The temporary verification container is always removed in the Jenkinsfile post block.',
    ],
    visualCaption: 'docker build -t cloudops:latest .  ->  GET /api/health 200 OK',
    ctaLabel: 'Inspect Docker Artifacts',
    icon: Box,
  },
  {
    id: 'step-ec2',
    stepNumber: '04',
    title: 'AWS EC2 Deployment with Auto-Rollback',
    moduleName: 'Cloud Hosting',
    targetSection: 'hosting',
    summary:
      'The target AWS EC2 instance pulls the new Docker image, verifies /api/health, and automatically rolls back on failure.',
    whatHappens: [
      'infra/aws/deploy-ec2.sh (or AWS SSM deploy) backs up the running container before starting the new version.',
      'CloudOps polls /api/health; if startup fails, it automatically restores and restarts the previous container.',
      'Operators can inspect Security Groups, open ports, scale replicas, restart containers, or trigger a Load Spike.',
    ],
    visualCaption: 'deploy-ec2.sh  ->  GET /api/health 200 OK  ->  Container active',
    ctaLabel: 'Manage EC2 & Containers',
    icon: Server,
  },
  {
    id: 'step-monitoring',
    stepNumber: '05',
    title: 'Prometheus, Node Exporter & Grafana Telemetry',
    moduleName: 'Monitoring',
    targetSection: 'monitoring',
    summary:
      'Express exports real prom-client metrics at /metrics and streams live cluster updates every 3 seconds over SSE.',
    whatHappens: [
      'Real HTTP request counts, 5xx error rate, P95 latency, uptime, CPU, RAM, and disk metrics update continuously.',
      'Prometheus scrapes cloudops:3000 and node-exporter:9100 every 15 seconds using alert_rules.yml.',
      'Grafana auto-provisions the CloudOps Production Overview dashboard and unified alerting rules.',
    ],
    visualCaption: 'cloudops_http_requests_total  |  cloudops_host_cpu_percent  |  /metrics',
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
      'Prometheus fires alerts when thresholds are crossed, and Owners manage notifications and live connector health.',
    whatHappens: [
      'Every deployment is recorded in Deployment History with one-click rollback to prior Docker image tags.',
      'High CPU (> 85%), elevated 5xx rates, or failed tests trigger incidents in History & Alerts.',
      'Team & Access tracks MongoDB Atlas, GitHub, Jenkins, Docker, EC2, Prometheus, and Grafana status honestly.',
    ],
    visualCaption: 'CPU > 85% or Build Failed  ->  Alert Firing  ->  Owner notified',
    ctaLabel: 'View History & Alerts',
    icon: Bell,
  },
];

export function HowItWorksView({ onNavigate, onOpenPushModal }: HowItWorksViewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % STEPS.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    const step = STEPS[activeIndex];
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      `Step ${Number(step.stepNumber)}. ${step.title}. ${step.summary} ${step.whatHappens.join(' ')}`
    );
    utterance.rate = 0.98;
    window.speechSynthesis.speak(utterance);

    return () => {
      window.speechSynthesis.cancel();
    };
  }, [activeIndex, voiceEnabled]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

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
            Watch the 42-second demo video or step through the narrated interactive walkthrough of every DevOps stage.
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

      {/* Embedded Real Demo Video (MP4) */}
      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Film className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                CloudOps Step-by-Step Demo Video (720p MP4 · 42s)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Covers Overview, GitHub Webhooks, Jenkins CI/CD, Multi-Stage Docker, AWS EC2 Rollback, Prometheus/Grafana &amp; Alerts.
              </p>
            </div>
          </div>

          <a
            href="/assets/cloudops-demo.mp4"
            download="CloudOps-Demo-Video.mp4"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download MP4</span>
          </a>
        </div>

        <div className="bg-slate-950 flex items-center justify-center">
          <video
            src="/assets/cloudops-demo.mp4"
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[540px] aspect-video bg-slate-950"
          >
            Your browser does not support embedded MP4 video playback. Use the Download MP4 button above.
          </video>
        </div>
      </section>

      {/* Playable Interactive Walkthrough Player */}
      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg overflow-hidden">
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

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setVoiceEnabled((prev) => {
                  const next = !prev;
                  if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border whitespace-nowrap ${
                voiceEnabled
                  ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Toggle spoken narration for each step"
            >
              {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              <span>{voiceEnabled ? 'Voice On' : 'Voice Off'}</span>
            </button>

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
              <div>- Persistence: MongoDB Atlas (app_state collection)</div>
              <div>- Metrics: prom-client exporter (/metrics)</div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick 3-Scenario Try-It Guide */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          3 Hands-On Scenarios You Can Demo to Faculty
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-lg divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
          <div className="p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Watch an Automated Deployment
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                Click Simulate Git Push in the top bar, keep defaults, and click Push &amp; Run Pipeline to watch all 5 build, test, Docker, and EC2 stages execute live.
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
                Open Cloud Hosting and click Load Spike on any container. Watch CPU cross 85% in Monitoring, trigger an incident in History &amp; Alerts, and record an Owner email.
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
                Enable Simulate Automated Test Failure in Simulate Git Push to show how CloudOps halts broken builds and records an Owner notification in Team &amp; Access.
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
