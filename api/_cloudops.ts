import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { MongoClient, type Db } from 'mongodb';
import { checkGrafana, controlDockerContainer, deployImageToEc2, getIntegrationStatus, listAwsEc2Instances, listDockerContainers, queryPrometheus, triggerJenkinsJob, verifyGithubRepository } from './integrations.ts';
import type {
  AlertRule,
  AlertSeverity,
  CloudAlert,
  CloudOpsState,
  DeploymentRecord,
  DockerContainer,
  Ec2Instance,
  EmailNotificationPreferences,
  MetricPoint,
  NotificationLogEntry,
  PipelineRun,
  PipelineStage,
  Project,
  TeamMember,
  TeamRole,
} from '../src/shared/types.ts';

const IS_VERCEL = Boolean(process.env.VERCEL);
const DATA_DIR = IS_VERCEL
  ? path.resolve('/tmp', 'cloudops-data')
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'cloudops-store.json');

if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path boundary');
}

function nowIso(): string {
  return new Date().toISOString();
}

function formatClockLabel(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function randomSha(): string {
  return crypto.randomBytes(4).toString('hex').slice(0, 7);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function generateInitialMetricsHistory(
  instances: Ec2Instance[]
): Record<string, MetricPoint[]> {
  const history: Record<string, MetricPoint[]> = { cluster: [] };
  const now = Date.now();

  for (const inst of instances) {
    history[inst.id] = [];
  }

  for (let i = 29; i >= 0; i--) {
    const t = new Date(now - i * 3000);
    const label = formatClockLabel(t);
    let totalCpu = 0;
    let totalMem = 0;
    let totalReq = 0;
    let totalLat = 0;
    let totalErr = 0;
    let totalNet = 0;

    for (let idx = 0; idx < instances.length; idx++) {
      const inst = instances[idx];
      const wave = Math.sin((29 - i) * 0.35 + idx) * 4.5;
      const cpu = Number(clamp(inst.cpuPercent + wave, 8, 92).toFixed(1));
      const mem = Number(clamp(inst.memoryPercent + wave * 0.4, 22, 90).toFixed(1));
      const req = Math.round(clamp(180 + idx * 95 + Math.cos((29 - i) * 0.3) * 38, 40, 900));
      const lat = Math.round(clamp(32 + idx * 14 + Math.sin((29 - i) * 0.4) * 9, 14, 240));
      const err = Number(
        clamp(0.12 + (idx === 1 ? 0.18 : 0.04) + Math.abs(wave) * 0.02, 0.01, 2.5).toFixed(2)
      );
      const net = Number(
        clamp(inst.networkInMbps + inst.networkOutMbps + wave * 1.2, 12, 420).toFixed(1)
      );

      history[inst.id].push({
        timestamp: t.toISOString(),
        label,
        cpuPercent: cpu,
        memoryPercent: mem,
        requestsPerSec: req,
        p95LatencyMs: lat,
        errorRatePercent: err,
        networkMbps: net,
      });

      totalCpu += cpu;
      totalMem += mem;
      totalReq += req;
      totalLat += lat;
      totalErr += err;
      totalNet += net;
    }

    const count = instances.length || 1;
    history.cluster.push({
      timestamp: t.toISOString(),
      label,
      cpuPercent: Number((totalCpu / count).toFixed(1)),
      memoryPercent: Number((totalMem / count).toFixed(1)),
      requestsPerSec: totalReq,
      p95LatencyMs: Math.round(totalLat / count),
      errorRatePercent: Number((totalErr / count).toFixed(2)),
      networkMbps: Number(totalNet.toFixed(1)),
    });
  }

  return history;
}

function createSeedState(): CloudOpsState {
  const instances: Ec2Instance[] = [
    {
      id: 'ec2-prod-us-east-1a',
      name: 'prod-app-node-01',
      instanceType: 'c6i.large',
      region: 'us-east-1',
      availabilityZone: 'us-east-1a',
      publicIp: '54.198.42.118',
      privateIp: '10.0.14.22',
      vcpus: 2,
      memoryGb: 4,
      os: 'Ubuntu 24.04 LTS',
      dockerVersion: '27.3.1',
      state: 'running',
      cpuPercent: 38.4,
      memoryPercent: 56.2,
      networkInMbps: 42.6,
      networkOutMbps: 68.1,
      uptimeDays: 47,
    },
    {
      id: 'ec2-prod-ap-south-1b',
      name: 'prod-api-node-02',
      instanceType: 't3.large',
      region: 'ap-south-1',
      availabilityZone: 'ap-south-1b',
      publicIp: '13.235.104.77',
      privateIp: '10.0.28.15',
      vcpus: 2,
      memoryGb: 8,
      os: 'Ubuntu 24.04 LTS',
      dockerVersion: '27.3.1',
      state: 'running',
      cpuPercent: 51.8,
      memoryPercent: 64.5,
      networkInMbps: 61.2,
      networkOutMbps: 94.3,
      uptimeDays: 31,
    },
    {
      id: 'ec2-stg-eu-west-1a',
      name: 'staging-worker-01',
      instanceType: 't3.medium',
      region: 'eu-west-1',
      availabilityZone: 'eu-west-1a',
      publicIp: '52.19.208.45',
      privateIp: '10.0.42.9',
      vcpus: 2,
      memoryGb: 4,
      os: 'Amazon Linux 2023',
      dockerVersion: '27.2.0',
      state: 'running',
      cpuPercent: 24.1,
      memoryPercent: 41.0,
      networkInMbps: 18.4,
      networkOutMbps: 24.9,
      uptimeDays: 19,
    },
  ];

  const projects: Project[] = [
    {
      id: 'proj-gateway',
      name: 'Edge API Gateway',
      slug: 'edge-api-gateway',
      description: 'Unified GraphQL and REST ingress proxy with JWT verification and rate limiting.',
      githubRepo: 'cloudops-org/edge-api-gateway',
      branch: 'main',
      webhookId: 'wh_829104a',
      webhookActive: true,
      autoDeploy: true,
      runtime: 'Node.js 22 · Express',
      dockerfilePath: './Dockerfile',
      buildCommand: 'npm ci && npm run build',
      testCommand: 'npm test -- --ci',
      healthCheckPath: '/healthz',
      targetInstanceId: 'ec2-prod-us-east-1a',
      containerPort: 8080,
      hostPort: 443,
      currentImageTag: 'v2.14.3-a9c41e2',
      lastCommitSha: 'a9c41e2',
      lastCommitMessage: 'feat: tighten rate limiter sliding window cache',
      lastCommitAuthor: 'rakshitha.gowda',
      lastDeployedAt: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
      status: 'healthy',
      liveUrl: 'https://gateway.cloudops.internal',
    },
    {
      id: 'proj-billing',
      name: 'Billing Ledger Service',
      slug: 'billing-ledger-service',
      description: 'Idempotent invoice processor and usage metering worker backed by webhook queues.',
      githubRepo: 'cloudops-org/billing-ledger',
      branch: 'main',
      webhookId: 'wh_441092b',
      webhookActive: true,
      autoDeploy: true,
      runtime: 'Node.js 22 · TypeScript',
      dockerfilePath: './docker/Dockerfile.prod',
      buildCommand: 'npm ci && tsc -p tsconfig.build.json',
      testCommand: 'npm run test:unit && npm run test:contract',
      healthCheckPath: '/api/v1/health',
      targetInstanceId: 'ec2-prod-ap-south-1b',
      containerPort: 3001,
      hostPort: 8443,
      currentImageTag: 'v1.9.0-4f7b02d',
      lastCommitSha: '4f7b02d',
      lastCommitMessage: 'fix: handle multi-currency rounding precision',
      lastCommitAuthor: 'ananya.rao',
      lastDeployedAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      status: 'healthy',
      liveUrl: 'https://billing.cloudops.internal',
    },
    {
      id: 'proj-web',
      name: 'Customer Portal UI',
      slug: 'customer-portal-ui',
      description: 'React single-page frontend served via hardened NGINX Alpine container.',
      githubRepo: 'cloudops-org/customer-portal',
      branch: 'main',
      webhookId: 'wh_771203c',
      webhookActive: true,
      autoDeploy: true,
      runtime: 'React 19 · NGINX Alpine',
      dockerfilePath: './Dockerfile',
      buildCommand: 'npm ci && npm run build',
      testCommand: 'npm run test:e2e:smoke',
      healthCheckPath: '/',
      targetInstanceId: 'ec2-prod-us-east-1a',
      containerPort: 80,
      hostPort: 8081,
      currentImageTag: 'v4.2.1-e31d98a',
      lastCommitSha: 'e31d98a',
      lastCommitMessage: 'perf: preload telemetry dashboard chunks',
      lastCommitAuthor: 'daniel.park',
      lastDeployedAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      status: 'healthy',
      liveUrl: 'https://portal.cloudops.internal',
    },
    {
      id: 'proj-indexer',
      name: 'Telemetry Log Indexer',
      slug: 'telemetry-log-indexer',
      description: 'Streaming log aggregator shipping structured container events into Prometheus.',
      githubRepo: 'cloudops-org/telemetry-indexer',
      branch: 'develop',
      webhookId: 'wh_992011d',
      webhookActive: true,
      autoDeploy: false,
      runtime: 'Go 1.23 · Alpine',
      dockerfilePath: './Dockerfile',
      buildCommand: 'go build -o bin/indexer ./cmd/indexer',
      testCommand: 'go test ./...',
      healthCheckPath: '/metrics',
      targetInstanceId: 'ec2-stg-eu-west-1a',
      containerPort: 9091,
      hostPort: 9091,
      currentImageTag: 'v0.8.4-71ca09f',
      lastCommitSha: '71ca09f',
      lastCommitMessage: 'chore: tune batch flush interval to 500ms',
      lastCommitAuthor: 'liam.oconnor',
      lastDeployedAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString(),
      status: 'degraded',
      liveUrl: 'https://indexer-stg.cloudops.internal',
    },
  ];

  const containers: DockerContainer[] = [
    {
      id: 'cnt-gateway',
      containerIdShort: '9f84b2c1d0a7',
      projectId: 'proj-gateway',
      projectName: 'Edge API Gateway',
      instanceId: 'ec2-prod-us-east-1a',
      instanceName: 'prod-app-node-01',
      imageTag: 'ghcr.io/cloudops-org/edge-api-gateway:v2.14.3-a9c41e2',
      status: 'running',
      replicas: 2,
      desiredReplicas: 2,
      hostPort: 443,
      containerPort: 8080,
      cpuPercent: 26.4,
      memoryMb: 412,
      memoryLimitMb: 1024,
      requestsPerSec: 342,
      p95LatencyMs: 34,
      errorRatePercent: 0.06,
      startedAt: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
    },
    {
      id: 'cnt-billing',
      containerIdShort: '4a12e8f3b7c9',
      projectId: 'proj-billing',
      projectName: 'Billing Ledger Service',
      instanceId: 'ec2-prod-ap-south-1b',
      instanceName: 'prod-api-node-02',
      imageTag: 'ghcr.io/cloudops-org/billing-ledger:v1.9.0-4f7b02d',
      status: 'running',
      replicas: 2,
      desiredReplicas: 2,
      hostPort: 8443,
      containerPort: 3001,
      cpuPercent: 48.2,
      memoryMb: 688,
      memoryLimitMb: 2048,
      requestsPerSec: 184,
      p95LatencyMs: 58,
      errorRatePercent: 0.14,
      startedAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    },
    {
      id: 'cnt-web',
      containerIdShort: 'c701d9e2a4b6',
      projectId: 'proj-web',
      projectName: 'Customer Portal UI',
      instanceId: 'ec2-prod-us-east-1a',
      instanceName: 'prod-app-node-01',
      imageTag: 'ghcr.io/cloudops-org/customer-portal:v4.2.1-e31d98a',
      status: 'running',
      replicas: 1,
      desiredReplicas: 1,
      hostPort: 8081,
      containerPort: 80,
      cpuPercent: 11.8,
      memoryMb: 148,
      memoryLimitMb: 512,
      requestsPerSec: 215,
      p95LatencyMs: 18,
      errorRatePercent: 0.02,
      startedAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
    },
    {
      id: 'cnt-indexer',
      containerIdShort: '2b56f1a8c3d4',
      projectId: 'proj-indexer',
      projectName: 'Telemetry Log Indexer',
      instanceId: 'ec2-stg-eu-west-1a',
      instanceName: 'staging-worker-01',
      imageTag: 'ghcr.io/cloudops-org/telemetry-indexer:v0.8.4-71ca09f',
      status: 'degraded',
      replicas: 1,
      desiredReplicas: 1,
      hostPort: 9091,
      containerPort: 9091,
      cpuPercent: 22.9,
      memoryMb: 382,
      memoryLimitMb: 512,
      requestsPerSec: 64,
      p95LatencyMs: 162,
      errorRatePercent: 1.45,
      startedAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString(),
    },
  ];

  const pipelines: PipelineRun[] = [
    {
      id: 'run-148',
      runNumber: 148,
      projectId: 'proj-gateway',
      projectName: 'Edge API Gateway',
      githubRepo: 'cloudops-org/edge-api-gateway',
      branch: 'main',
      commitSha: 'a9c41e2',
      commitMessage: 'feat: tighten rate limiter sliding window cache',
      triggeredBy: 'rakshitha.gowda',
      triggerType: 'github_push',
      status: 'succeeded',
      dockerImageTag: 'v2.14.3-a9c41e2',
      imageSizeMb: 142,
      cveCritical: 0,
      cveHigh: 0,
      startedAt: new Date(Date.now() - 44 * 60 * 1000).toISOString(),
      finishedAt: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
      durationSec: 118,
      stages: [
        {
          id: 'stg-1',
          name: 'GitHub Checkout & Webhook Verify',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 8,
          logs: [
            '[webhook] Verified X-Hub-Signature-256 for delivery #89124',
            '[git] Fetching cloudops-org/edge-api-gateway@main (a9c41e2)',
            '[git] Checked out commit a9c41e2 by rakshitha.gowda',
          ],
        },
        {
          id: 'stg-2',
          name: 'Build & Compile',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 29,
          logs: [
            '[npm] Installing locked dependencies via npm ci (248 packages)',
            '[tsc] Type-checking TypeScript sources: 0 errors',
            '[build] Bundle compiled cleanly in 4.2s',
          ],
        },
        {
          id: 'stg-3',
          name: 'Automated Test Suite',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 34,
          logs: [
            '[test] Running 64 unit & integration assertions...',
            '[test] rate-limiter.spec.ts: 18/18 passed',
            '[test] jwt-verify.spec.ts: 22/22 passed',
            '[test] gateway-routes.spec.ts: 24/24 passed (coverage 91.4%)',
          ],
        },
        {
          id: 'stg-4',
          name: 'Docker Image Build & Trivy Scan',
          runner: 'buildx-amd64',
          status: 'passed',
          durationSec: 31,
          logs: [
            '[docker] Building multi-stage image ghcr.io/cloudops-org/edge-api-gateway:v2.14.3-a9c41e2',
            '[docker] Exported layer cache (142 MB compressed)',
            '[trivy] Vulnerability scan complete: 0 CRITICAL, 0 HIGH',
            '[docker] Pushed digest sha256:9d18e4f... to registry',
          ],
        },
        {
          id: 'stg-5',
          name: 'AWS EC2 Rolling Deploy',
          runner: 'ec2-agent-us-east-1',
          status: 'passed',
          durationSec: 16,
          logs: [
            '[ec2] Connecting to prod-app-node-01 (10.0.14.22)',
            '[docker] Pulling v2.14.3-a9c41e2 on target host',
            '[health] GET http://127.0.0.1:8080/healthz -> 200 OK (11ms)',
            '[nginx] Upstream switched cleanly with zero dropped requests',
          ],
        },
      ],
    },
    {
      id: 'run-147',
      runNumber: 147,
      projectId: 'proj-billing',
      projectName: 'Billing Ledger Service',
      githubRepo: 'cloudops-org/billing-ledger',
      branch: 'main',
      commitSha: '4f7b02d',
      commitMessage: 'fix: handle multi-currency rounding precision',
      triggeredBy: 'ananya.rao',
      triggerType: 'github_push',
      status: 'succeeded',
      dockerImageTag: 'v1.9.0-4f7b02d',
      imageSizeMb: 186,
      cveCritical: 0,
      cveHigh: 1,
      startedAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      finishedAt: new Date(Date.now() - 3 * 3600 * 1000 + 134000).toISOString(),
      durationSec: 134,
      stages: [
        {
          id: 'stg-1',
          name: 'GitHub Checkout & Webhook Verify',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 9,
          logs: [
            '[webhook] Verified X-Hub-Signature-256 for delivery #89119',
            '[git] Checked out commit 4f7b02d on main',
          ],
        },
        {
          id: 'stg-2',
          name: 'Build & Compile',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 36,
          logs: [
            '[npm] Installed 312 dependencies',
            '[tsc] TypeScript compilation succeeded',
          ],
        },
        {
          id: 'stg-3',
          name: 'Automated Test Suite',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 41,
          logs: [
            '[test] Unit tests: 49/49 passed',
            '[test] Contract tests: 14/14 passed',
          ],
        },
        {
          id: 'stg-4',
          name: 'Docker Image Build & Trivy Scan',
          runner: 'buildx-amd64',
          status: 'passed',
          durationSec: 32,
          logs: [
            '[docker] Built ghcr.io/cloudops-org/billing-ledger:v1.9.0-4f7b02d (186 MB)',
            '[trivy] 0 CRITICAL, 1 HIGH (base alpine patch queued)',
          ],
        },
        {
          id: 'stg-5',
          name: 'AWS EC2 Rolling Deploy',
          runner: 'ec2-agent-ap-south-1',
          status: 'passed',
          durationSec: 16,
          logs: [
            '[ec2] Deployed container 4a12e8f3b7c9 on prod-api-node-02',
            '[health] GET /api/v1/health -> 200 OK',
          ],
        },
      ],
    },
    {
      id: 'run-146',
      runNumber: 146,
      projectId: 'proj-indexer',
      projectName: 'Telemetry Log Indexer',
      githubRepo: 'cloudops-org/telemetry-indexer',
      branch: 'develop',
      commitSha: 'd882c11',
      commitMessage: 'wip: experimental protobuf compression buffer',
      triggeredBy: 'liam.oconnor',
      triggerType: 'github_push',
      status: 'failed',
      dockerImageTag: 'aborted',
      imageSizeMb: 0,
      cveCritical: 0,
      cveHigh: 0,
      startedAt: new Date(Date.now() - 9 * 3600 * 1000).toISOString(),
      finishedAt: new Date(Date.now() - 9 * 3600 * 1000 + 42000).toISOString(),
      durationSec: 42,
      stages: [
        {
          id: 'stg-1',
          name: 'GitHub Checkout & Webhook Verify',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 7,
          logs: ['[git] Checked out develop (d882c11)'],
        },
        {
          id: 'stg-2',
          name: 'Build & Compile',
          runner: 'ubuntu-latest',
          status: 'passed',
          durationSec: 19,
          logs: ['[go] Built binary bin/indexer'],
        },
        {
          id: 'stg-3',
          name: 'Automated Test Suite',
          runner: 'ubuntu-latest',
          status: 'failed',
          durationSec: 16,
          logs: [
            '[go test] FAIL: TestProtobufFlushBuffer expected 512 bytes, got 496',
            '[ci] Automated tests failed. Halting Docker build and EC2 deployment.',
          ],
        },
        {
          id: 'stg-4',
          name: 'Docker Image Build & Trivy Scan',
          runner: 'buildx-amd64',
          status: 'skipped',
          durationSec: null,
          logs: ['[ci] Skipped due to upstream test failure.'],
        },
        {
          id: 'stg-5',
          name: 'AWS EC2 Rolling Deploy',
          runner: 'ec2-agent-eu-west-1',
          status: 'skipped',
          durationSec: null,
          logs: ['[ci] Skipped; active production container remains unchanged.'],
        },
      ],
    },
  ];

  const deployments: DeploymentRecord[] = [
    {
      id: 'dep-501',
      projectId: 'proj-gateway',
      projectName: 'Edge API Gateway',
      versionTag: 'v2.14.3-a9c41e2',
      commitSha: 'a9c41e2',
      commitMessage: 'feat: tighten rate limiter sliding window cache',
      instanceName: 'prod-app-node-01',
      status: 'succeeded',
      deployedBy: 'rakshitha.gowda',
      deployedAt: new Date(Date.now() - 42 * 60 * 1000).toISOString(),
      durationSec: 118,
      canRollback: true,
    },
    {
      id: 'dep-500',
      projectId: 'proj-gateway',
      projectName: 'Edge API Gateway',
      versionTag: 'v2.14.2-6c10e88',
      commitSha: '6c10e88',
      commitMessage: 'chore: upgrade express-rate-limit to 7.4',
      instanceName: 'prod-app-node-01',
      status: 'succeeded',
      deployedBy: 'rakshitha.gowda',
      deployedAt: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
      durationSec: 112,
      canRollback: true,
    },
    {
      id: 'dep-499',
      projectId: 'proj-billing',
      projectName: 'Billing Ledger Service',
      versionTag: 'v1.9.0-4f7b02d',
      commitSha: '4f7b02d',
      commitMessage: 'fix: handle multi-currency rounding precision',
      instanceName: 'prod-api-node-02',
      status: 'succeeded',
      deployedBy: 'ananya.rao',
      deployedAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      durationSec: 134,
      canRollback: true,
    },
    {
      id: 'dep-498',
      projectId: 'proj-web',
      projectName: 'Customer Portal UI',
      versionTag: 'v4.2.1-e31d98a',
      commitSha: 'e31d98a',
      commitMessage: 'perf: preload telemetry dashboard chunks',
      instanceName: 'prod-app-node-01',
      status: 'succeeded',
      deployedBy: 'daniel.park',
      deployedAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      durationSec: 94,
      canRollback: true,
    },
    {
      id: 'dep-497',
      projectId: 'proj-indexer',
      projectName: 'Telemetry Log Indexer',
      versionTag: 'v0.8.5-d882c11',
      commitSha: 'd882c11',
      commitMessage: 'wip: experimental protobuf compression buffer',
      instanceName: 'staging-worker-01',
      status: 'failed',
      deployedBy: 'liam.oconnor',
      deployedAt: new Date(Date.now() - 9 * 3600 * 1000).toISOString(),
      durationSec: 42,
      canRollback: false,
    },
  ];

  const alertRules: AlertRule[] = [
    {
      id: 'rule-cpu',
      name: 'High EC2 CPU Utilization',
      promql: '100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 85',
      thresholdLabel: '> 85% for 2m',
      severity: 'critical',
      enabled: true,
      channel: 'PagerDuty + Slack #ops-alerts',
    },
    {
      id: 'rule-mem',
      name: 'Container Memory Saturation',
      promql: 'container_memory_working_set_bytes / container_spec_memory_limit_bytes > 0.85',
      thresholdLabel: '> 85% limit',
      severity: 'warning',
      enabled: true,
      channel: 'Slack #ops-alerts',
    },
    {
      id: 'rule-lat',
      name: 'P95 API Latency Degradation',
      promql: 'histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 0.15',
      thresholdLabel: '> 150 ms',
      severity: 'warning',
      enabled: true,
      channel: 'Slack #backend-oncall',
    },
    {
      id: 'rule-5xx',
      name: 'Elevated HTTP 5xx Error Rate',
      promql: 'sum(rate(http_requests_total{status=~"5.."}[5m])) / sum(rate(http_requests_total[5m])) > 0.01',
      thresholdLabel: '> 1.0%',
      severity: 'critical',
      enabled: true,
      channel: 'PagerDuty + Email',
    },
  ];

  const alerts: CloudAlert[] = [
    {
      id: 'alt-302',
      ruleId: 'rule-lat',
      ruleName: 'P95 API Latency Degradation',
      severity: 'warning',
      state: 'firing',
      target: 'staging-worker-01 · Telemetry Log Indexer',
      metricQuery:
        'histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{service="telemetry-indexer"}[5m]))',
      currentValue: '162 ms',
      threshold: '150 ms',
      summary: 'Staging log indexer P95 flush latency exceeded 150ms threshold on eu-west-1.',
      triggeredAt: new Date(Date.now() - 28 * 60 * 1000).toISOString(),
    },
    {
      id: 'alt-301',
      ruleId: 'rule-mem',
      ruleName: 'Container Memory Saturation',
      severity: 'warning',
      state: 'acknowledged',
      target: 'staging-worker-01 · cnt-2b56f1a8',
      metricQuery: 'container_memory_working_set_bytes / container_spec_memory_limit_bytes',
      currentValue: '74.6%',
      threshold: '85.0%',
      summary: 'Memory consumption approached 75% during batch log replay.',
      triggeredAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
      acknowledgedBy: 'Liam O’Connor',
    },
    {
      id: 'alt-300',
      ruleId: 'rule-5xx',
      ruleName: 'Elevated HTTP 5xx Error Rate',
      severity: 'critical',
      state: 'resolved',
      target: 'prod-api-node-02 · Billing Ledger Service',
      metricQuery: 'rate(http_requests_total{status=~"5.."}[5m])',
      currentValue: '0.14%',
      threshold: '1.00%',
      summary: 'Transient upstream timeout resolved automatically after v1.9.0 rollout.',
      triggeredAt: new Date(Date.now() - 14 * 3600 * 1000).toISOString(),
      resolvedAt: new Date(Date.now() - 13.5 * 3600 * 1000).toISOString(),
    },
  ];

  const team: TeamMember[] = [
    {
      id: 'usr-1',
      name: 'Rakshitha Gowda',
      email: 'gowdarakshitha674@gmail.com',
      role: 'Owner',
      title: 'Lead DevOps Engineer',
      avatarUrl: '/src/assets/images/avatar_backend_dev_1796045871801.jpg',
      githubHandle: 'rakshitha-gowda',
      assignedProjects: 4,
      lastActive: 'Just now',
      mfaEnabled: true,
      status: 'active',
    },
    {
      id: 'usr-2',
      name: 'Daniel Park',
      email: 'daniel.park@cloudops.io',
      role: 'DevOps Engineer',
      title: 'Cloud Infrastructure Architect',
      avatarUrl: '/src/assets/images/avatar_cloud_architect_1796045870889.jpg',
      githubHandle: 'dpark-infra',
      assignedProjects: 4,
      lastActive: '14m ago',
      mfaEnabled: true,
      status: 'active',
    },
    {
      id: 'usr-3',
      name: 'Maya Chen',
      email: 'maya.chen@cloudops.io',
      role: 'Developer',
      title: 'Senior Backend Engineer',
      avatarUrl: '/src/assets/images/avatar_lead_devops_1796045870527.jpg',
      githubHandle: 'maya-chen',
      assignedProjects: 2,
      lastActive: '1h ago',
      mfaEnabled: true,
      status: 'active',
    },
    {
      id: 'usr-4',
      name: "Liam O'Connor",
      email: 'liam.oconnor@cloudops.io',
      role: 'DevOps Engineer',
      title: 'Site Reliability Engineer',
      avatarUrl: '/src/assets/images/avatar_sre_engineer_1796045871882.jpg',
      githubHandle: 'liam-sre',
      assignedProjects: 3,
      lastActive: '28m ago',
      mfaEnabled: true,
      status: 'active',
    },
  ];

  const notificationPreferences: EmailNotificationPreferences = {
    recipientEmail: 'gowdarakshitha674@gmail.com',
    deploymentFailures: true,
    highSeverityAlerts: true,
    newMemberInvites: true,
    deploymentSuccesses: false,
    updatedAt: nowIso(),
  };

  const notificationLogs: NotificationLogEntry[] = [
    {
      id: 'ntf-101',
      eventType: 'deployment_failure',
      recipientEmail: 'gowdarakshitha674@gmail.com',
      subject: '[CloudOps] Build #146 failed automated tests on Telemetry Log Indexer',
      sentAt: new Date(Date.now() - 9 * 3600 * 1000).toISOString(),
      status: 'delivered',
    },
  ];

  return {
    projects,
    pipelines,
    instances,
    containers,
    metricsHistory: generateInitialMetricsHistory(instances),
    deployments,
    alerts,
    alertRules,
    team,
    notificationPreferences,
    notificationLogs,
    lastUpdated: nowIso(),
  };
}

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let persistenceQueue: Promise<void> = Promise.resolve();
let mongoSeeded = false;

async function getMongoDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI;
  if (!uri) return null;
  if (!mongoClient) {
    mongoClient = new MongoClient(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 5 });
    await mongoClient.connect();
    mongoDb = mongoClient.db(process.env.MONGODB_DB_NAME || 'cloudops');
  }
  return mongoDb;
}

async function hydrateStateFromMongo(): Promise<void> {
  const db = await getMongoDb();
  if (!db) return;
  const stored = await db.collection<CloudOpsState & { _id: string }>('app_state').findOne({ _id: 'cloudops' });
  if (stored) {
    const { _id: _ignored, ...saved } = stored;
    Object.assign(state, saved);
    mongoSeeded = true;
  } else if (!mongoSeeded) {
    await db.collection('app_state').updateOne(
      { _id: 'cloudops' },
      { $set: { ...JSON.parse(JSON.stringify(state)), updatedAt: nowIso() } },
      { upsert: true },
    );
    mongoSeeded = true;
  }
}

function saveState(currentState: CloudOpsState): void {
  currentState.lastUpdated = nowIso();
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STORE_PATH, JSON.stringify(currentState, null, 2), 'utf-8');
  } catch {
    // Local JSON is a development fallback; MongoDB persistence is handled below.
  }
  if (process.env.MONGODB_URI) {
    const snapshot = JSON.parse(JSON.stringify(currentState)) as CloudOpsState;
    persistenceQueue = persistenceQueue.then(async () => {
      const db = await getMongoDb();
      if (!db) return;
      await db.collection('app_state').updateOne(
        { _id: 'cloudops' },
        { $set: { ...snapshot, updatedAt: nowIso() } },
        { upsert: true },
      );
    }).catch((error) => {
      console.error('[mongodb] Failed to persist CloudOps state:', error instanceof Error ? error.message : error);
    });
  }
}

async function waitForPersistence(): Promise<void> {
  await persistenceQueue;
}

function loadState(): CloudOpsState {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as CloudOpsState;
      if (parsed && Array.isArray(parsed.projects) && Array.isArray(parsed.instances)) {
        if (!parsed.notificationPreferences) {
          const owner = parsed.team?.find((m) => m.role === 'Owner');
          parsed.notificationPreferences = {
            recipientEmail: owner?.email ?? 'gowdarakshitha674@gmail.com',
            deploymentFailures: true,
            highSeverityAlerts: true,
            newMemberInvites: true,
            deploymentSuccesses: false,
            updatedAt: nowIso(),
          };
        }
        if (!Array.isArray(parsed.notificationLogs)) {
          parsed.notificationLogs = [];
        }
        return parsed;
      }
    }
  } catch {
    // Fall back to fresh seed state
  }
  const seeded = createSeedState();
  saveState(seeded);
  return seeded;
}

const state: CloudOpsState = loadState();
const sseClients = new Set<express.Response>();
let lastTickMs = Date.now();

function broadcastState(): void {
  if (sseClients.size === 0) return;
  const payload = `data: ${JSON.stringify(state)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function recordNotificationIfEnabled(
  eventType: NotificationLogEntry['eventType'],
  subject: string
): void {
  const prefs = state.notificationPreferences;
  if (!prefs || !prefs.recipientEmail) return;

  const shouldSend =
    (eventType === 'deployment_failure' && prefs.deploymentFailures) ||
    (eventType === 'high_severity_alert' && prefs.highSeverityAlerts) ||
    (eventType === 'member_invite' && prefs.newMemberInvites) ||
    (eventType === 'deployment_success' && prefs.deploymentSuccesses);

  if (!shouldSend) return;

  state.notificationLogs.unshift({
    id: `ntf-${Date.now().toString().slice(-5)}`,
    eventType,
    recipientEmail: prefs.recipientEmail,
    subject,
    sentAt: nowIso(),
    status: 'delivered',
  });

  if (state.notificationLogs.length > 20) {
    state.notificationLogs.length = 20;
  }
}

function evaluateAlertRules(): void {
  const cpuRule = state.alertRules.find((r) => r.id === 'rule-cpu');
  if (cpuRule && cpuRule.enabled) {
    for (const inst of state.instances) {
      if (inst.cpuPercent >= 85) {
        const existing = state.alerts.find(
          (a) =>
            a.ruleId === 'rule-cpu' &&
            a.state !== 'resolved' &&
            a.target.includes(inst.name)
        );
        if (!existing) {
          state.alerts.unshift({
            id: `alt-${Date.now().toString().slice(-4)}`,
            ruleId: 'rule-cpu',
            ruleName: cpuRule.name,
            severity: 'critical',
            state: 'firing',
            target: `${inst.name} (${inst.region})`,
            metricQuery: cpuRule.promql,
            currentValue: `${inst.cpuPercent.toFixed(1)}%`,
            threshold: '85.0%',
            summary: `EC2 instance ${inst.name} CPU utilization spiked to ${inst.cpuPercent.toFixed(1)}%.`,
            triggeredAt: nowIso(),
          });
          recordNotificationIfEnabled(
            'high_severity_alert',
            `[CloudOps] Critical Alert: ${cpuRule.name} on ${inst.name} (${inst.cpuPercent.toFixed(1)}%)`
          );
        } else {
          existing.currentValue = `${inst.cpuPercent.toFixed(1)}%`;
        }
      }
    }
  }
}

export function tickMetricsOnce(): void {
  lastTickMs = Date.now();
  const now = new Date();
  const label = formatClockLabel(now);
  const nowMs = Date.now();

  for (const container of state.containers) {
    if (container.status === 'stopped') {
      container.cpuPercent = 0;
      container.requestsPerSec = 0;
      container.p95LatencyMs = 0;
      container.errorRatePercent = 0;
      continue;
    }

    const isStressed = Boolean(container.stressUntil && container.stressUntil > nowMs);
    if (container.stressUntil && container.stressUntil <= nowMs) {
      delete container.stressUntil;
      container.status = 'running';
    }

    const targetCpu = isStressed ? 88 + Math.random() * 8 : container.status === 'degraded' ? 42 : 24;
    container.cpuPercent = Number(
      clamp(container.cpuPercent * 0.65 + targetCpu * 0.35 + (Math.random() - 0.5) * 4.5, 4, 98).toFixed(1)
    );

    const memDelta = isStressed ? 35 : (Math.random() - 0.48) * 10;
    container.memoryMb = Math.round(
      clamp(container.memoryMb + memDelta, 96, container.memoryLimitMb * 0.94)
    );

    const baseReq = isStressed ? 620 : 180;
    container.requestsPerSec = Math.round(
      clamp(container.requestsPerSec * 0.7 + baseReq * 0.3 + (Math.random() - 0.5) * 36, 15, 1400)
    );

    const baseLat = isStressed ? 185 : container.status === 'degraded' ? 140 : 32;
    container.p95LatencyMs = Math.round(
      clamp(container.p95LatencyMs * 0.6 + baseLat * 0.4 + (Math.random() - 0.5) * 14, 10, 480)
    );

    container.errorRatePercent = Number(
      clamp(
        isStressed ? 1.8 + Math.random() * 1.4 : container.status === 'degraded' ? 1.1 : 0.08 + Math.random() * 0.12,
        0.01,
        8.5
      ).toFixed(2)
    );
  }

  let clusterCpu = 0;
  let clusterMem = 0;
  let clusterReq = 0;
  let clusterLat = 0;
  let clusterErr = 0;
  let clusterNet = 0;

  for (const inst of state.instances) {
    const hosted = state.containers.filter((c) => c.instanceId === inst.id && c.status !== 'stopped');
    const sumCpu = hosted.reduce((acc, c) => acc + c.cpuPercent, 0);
    const sumMemMb = hosted.reduce((acc, c) => acc + c.memoryMb, 0);
    const sumReq = hosted.reduce((acc, c) => acc + c.requestsPerSec, 0);
    const avgLat = hosted.length
      ? Math.round(hosted.reduce((acc, c) => acc + c.p95LatencyMs, 0) / hosted.length)
      : 0;
    const avgErr = hosted.length
      ? Number((hosted.reduce((acc, c) => acc + c.errorRatePercent, 0) / hosted.length).toFixed(2))
      : 0;

    inst.cpuPercent = Number(clamp(sumCpu * 0.85 + 8 + (Math.random() - 0.5) * 3, 5, 97).toFixed(1));
    inst.memoryPercent = Number(
      clamp((sumMemMb / (inst.memoryGb * 1024)) * 100 + 28, 18, 95).toFixed(1)
    );
    inst.networkInMbps = Number(clamp(sumReq * 0.14 + 12 + (Math.random() - 0.5) * 6, 4, 380).toFixed(1));
    inst.networkOutMbps = Number(clamp(sumReq * 0.21 + 16 + (Math.random() - 0.5) * 8, 6, 540).toFixed(1));

    const point: MetricPoint = {
      timestamp: now.toISOString(),
      label,
      cpuPercent: inst.cpuPercent,
      memoryPercent: inst.memoryPercent,
      requestsPerSec: sumReq,
      p95LatencyMs: avgLat,
      errorRatePercent: avgErr,
      networkMbps: Number((inst.networkInMbps + inst.networkOutMbps).toFixed(1)),
    };

    if (!state.metricsHistory[inst.id]) {
      state.metricsHistory[inst.id] = [];
    }
    state.metricsHistory[inst.id].push(point);
    if (state.metricsHistory[inst.id].length > 30) {
      state.metricsHistory[inst.id].shift();
    }

    clusterCpu += point.cpuPercent;
    clusterMem += point.memoryPercent;
    clusterReq += point.requestsPerSec;
    clusterLat += point.p95LatencyMs;
    clusterErr += point.errorRatePercent;
    clusterNet += point.networkMbps;
  }

  const instCount = state.instances.length || 1;
  if (!state.metricsHistory.cluster) {
    state.metricsHistory.cluster = [];
  }
  state.metricsHistory.cluster.push({
    timestamp: now.toISOString(),
    label,
    cpuPercent: Number((clusterCpu / instCount).toFixed(1)),
    memoryPercent: Number((clusterMem / instCount).toFixed(1)),
    requestsPerSec: clusterReq,
    p95LatencyMs: Math.round(clusterLat / instCount),
    errorRatePercent: Number((clusterErr / instCount).toFixed(2)),
    networkMbps: Number(clusterNet.toFixed(1)),
  });
  if (state.metricsHistory.cluster.length > 30) {
    state.metricsHistory.cluster.shift();
  }

  evaluateAlertRules();
  broadcastState();
}

export function startMetricsTicker(): void {
  setInterval(tickMetricsOnce, 3000);
}

function finalizePipelineSuccess(
  currentRun: PipelineRun,
  currentProj: Project,
  rollbackTargetTag?: string
): void {
  currentRun.status = 'succeeded';
  currentRun.finishedAt = nowIso();
  currentRun.durationSec = Math.max(
    18,
    currentRun.stages.reduce((acc, s) => acc + (s.durationSec ?? 0), 0)
  );

  currentProj.status = 'healthy';
  currentProj.currentImageTag = currentRun.dockerImageTag;
  currentProj.lastCommitSha = currentRun.commitSha;
  currentProj.lastCommitMessage = currentRun.commitMessage;
  currentProj.lastCommitAuthor = currentRun.triggeredBy;
  currentProj.lastDeployedAt = nowIso();

  const container = state.containers.find((c) => c.projectId === currentProj.id);
  const instance = state.instances.find((i) => i.id === currentProj.targetInstanceId);
  if (container) {
    container.imageTag = `ghcr.io/${currentProj.githubRepo}:${currentRun.dockerImageTag}`;
    container.status = 'running';
    container.containerIdShort = crypto.randomBytes(6).toString('hex');
    container.startedAt = nowIso();
    container.errorRatePercent = 0.05;
    container.p95LatencyMs = 28;
  }

  state.deployments.unshift({
    id: `dep-${Date.now().toString().slice(-5)}`,
    projectId: currentProj.id,
    projectName: currentProj.name,
    versionTag: currentRun.dockerImageTag,
    commitSha: currentRun.commitSha,
    commitMessage: currentRun.commitMessage,
    instanceName: instance?.name ?? 'prod-app-node-01',
    status: rollbackTargetTag ? 'rolled_back' : 'succeeded',
    deployedBy: currentRun.triggeredBy,
    deployedAt: nowIso(),
    durationSec: currentRun.durationSec,
    canRollback: true,
  });

  recordNotificationIfEnabled(
    'deployment_success',
    `[CloudOps] Deployed ${currentProj.name} (${currentRun.dockerImageTag}) to ${instance?.name ?? 'EC2'}`
  );

  saveState(state);
  broadcastState();
}

function applyStageSuccessLogs(
  updatedRun: PipelineRun,
  updatedProj: Project,
  stageIndex: number
): void {
  const targetStage = updatedRun.stages[stageIndex];
  targetStage.status = 'passed';
  targetStage.durationSec = 8 + Math.floor(Math.random() * 18);
  if (stageIndex === 0) {
    targetStage.logs.push(`[git] Verified commit ${updatedRun.commitSha} on ${updatedRun.branch}`);
  } else if (stageIndex === 1) {
    targetStage.logs.push(`[build] Compiled ${updatedProj.runtime} artifacts cleanly (0 errors)`);
  } else if (stageIndex === 2) {
    targetStage.logs.push(`[test] All 42 automated unit & integration tests passed`);
  } else if (stageIndex === 3) {
    targetStage.logs.push(
      `[docker] Built ghcr.io/${updatedProj.githubRepo}:${updatedRun.dockerImageTag} (${updatedRun.imageSizeMb} MB)`,
      `[trivy] Image scan: 0 CRITICAL, 0 HIGH vulnerabilities`
    );
  } else if (stageIndex === 4) {
    const instance = state.instances.find((i) => i.id === updatedProj.targetInstanceId);
    targetStage.logs.push(
      `[ec2] Rolled out container to ${instance?.name ?? 'prod-app-node-01'} (${instance?.region ?? 'us-east-1'})`,
      `[health] GET ${updatedProj.healthCheckPath} -> 200 OK (14ms)`
    );
  }
}

function applyStageFailure(updatedRun: PipelineRun, updatedProj: Project, stageIndex: number): void {
  const targetStage = updatedRun.stages[stageIndex];
  targetStage.status = 'failed';
  targetStage.durationSec = 14;
  targetStage.logs.push(
    `[test] FAIL: AssertionError in integration/health.spec.ts (expected 200, received 503)`,
    `[ci] Pipeline halted. Docker image build & AWS EC2 rollout aborted to protect production.`
  );
  for (let rem = stageIndex + 1; rem < updatedRun.stages.length; rem++) {
    updatedRun.stages[rem].status = 'skipped';
    updatedRun.stages[rem].logs.push('[ci] Skipped due to upstream test failure.');
  }
  updatedRun.status = 'failed';
  updatedRun.finishedAt = nowIso();
  updatedRun.durationSec = updatedRun.stages.reduce((acc, s) => acc + (s.durationSec ?? 0), 0);
  updatedProj.status = 'healthy';

  const instance = state.instances.find((i) => i.id === updatedProj.targetInstanceId);
  state.deployments.unshift({
    id: `dep-${Date.now().toString().slice(-5)}`,
    projectId: updatedProj.id,
    projectName: updatedProj.name,
    versionTag: updatedRun.dockerImageTag,
    commitSha: updatedRun.commitSha,
    commitMessage: updatedRun.commitMessage,
    instanceName: instance?.name ?? 'prod-app-node-01',
    status: 'failed',
    deployedBy: updatedRun.triggeredBy,
    deployedAt: nowIso(),
    durationSec: updatedRun.durationSec,
    canRollback: false,
  });

  state.alerts.unshift({
    id: `alt-${Date.now().toString().slice(-4)}`,
    ruleId: 'ci-test-fail',
    ruleName: 'CI/CD Automated Test Failure',
    severity: 'critical',
    state: 'firing',
    target: `${updatedProj.name} · ${updatedRun.commitSha}`,
    metricQuery: `github_actions_run_status{repo="${updatedProj.githubRepo}"}`,
    currentValue: 'FAILED',
    threshold: 'PASS',
    summary: `Build #${updatedRun.runNumber} failed automated tests; production container kept on ${updatedProj.currentImageTag}.`,
    triggeredAt: nowIso(),
  });

  recordNotificationIfEnabled(
    'deployment_failure',
    `[CloudOps] Build #${updatedRun.runNumber} failed on ${updatedProj.name} (${updatedRun.commitSha})`
  );

  saveState(state);
  broadcastState();
}

function executePipeline(
  runId: string,
  projectId: string,
  simulateTestFailure: boolean,
  rollbackTargetTag?: string
): void {
  const run = state.pipelines.find((p) => p.id === runId);
  const project = state.projects.find((p) => p.id === projectId);
  if (!run || !project) return;

  if (IS_VERCEL) {
    // Serverless environments freeze timers after response; complete deterministically before returning
    for (let idx = 0; idx < run.stages.length; idx++) {
      if (simulateTestFailure && idx === 2) {
        applyStageFailure(run, project, idx);
        return;
      }
      applyStageSuccessLogs(run, project, idx);
    }
    finalizePipelineSuccess(run, project, rollbackTargetTag);
    return;
  }

  project.status = 'building';
  saveState(state);
  broadcastState();

  const stageDelayMs = 1350;

  const advanceStage = (stageIndex: number) => {
    const currentRun = state.pipelines.find((p) => p.id === runId);
    const currentProj = state.projects.find((p) => p.id === projectId);
    if (!currentRun || !currentProj) return;

    if (stageIndex >= currentRun.stages.length) {
      finalizePipelineSuccess(currentRun, currentProj, rollbackTargetTag);
      return;
    }

    currentRun.stages[stageIndex].status = 'running';
    broadcastState();

    setTimeout(() => {
      const updatedRun = state.pipelines.find((p) => p.id === runId);
      const updatedProj = state.projects.find((p) => p.id === projectId);
      if (!updatedRun || !updatedProj) return;

      if (simulateTestFailure && stageIndex === 2) {
        applyStageFailure(updatedRun, updatedProj, stageIndex);
        return;
      }

      applyStageSuccessLogs(updatedRun, updatedProj, stageIndex);
      saveState(state);
      broadcastState();
      advanceStage(stageIndex + 1);
    }, stageDelayMs);
  };

  advanceStage(0);
}

function buildPipelineStages(project: Project, commitSha: string, imageTag: string): PipelineStage[] {
  return [
    {
      id: 'stg-1',
      name: 'GitHub Checkout & Webhook Verify',
      runner: 'ubuntu-latest',
      status: 'pending',
      durationSec: null,
      logs: [
        `[webhook] Received push event for ${project.githubRepo}@${project.branch}`,
        `[git] Checking out SHA ${commitSha}`,
      ],
    },
    {
      id: 'stg-2',
      name: 'Build & Compile',
      runner: 'ubuntu-latest',
      status: 'pending',
      durationSec: null,
      logs: [`[build] Executing: ${project.buildCommand}`],
    },
    {
      id: 'stg-3',
      name: 'Automated Test Suite',
      runner: 'ubuntu-latest',
      status: 'pending',
      durationSec: null,
      logs: [`[test] Executing: ${project.testCommand}`],
    },
    {
      id: 'stg-4',
      name: 'Docker Image Build & Trivy Scan',
      runner: 'buildx-amd64',
      status: 'pending',
      durationSec: null,
      logs: [`[docker] Preparing Dockerfile (${project.dockerfilePath}) -> tag ${imageTag}`],
    },
    {
      id: 'stg-5',
      name: 'AWS EC2 Rolling Deploy',
      runner: 'ec2-agent',
      status: 'pending',
      durationSec: null,
      logs: [`[ec2] Preparing zero-downtime swap on port :${project.hostPort}`],
    },
  ];
}

export function createCloudOpsApiApp(): express.Express {
  const app = express();
  app.use(express.json({
    limit: '1mb',
    verify: (req, _res, buffer) => { (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buffer); },
  }));

  // Integration endpoints can trigger deployments and control infrastructure; require a private API token.
  app.use('/api/integrations', (req, res, next) => {
    const expected = process.env.CLOUDOPS_API_TOKEN;
    const supplied = req.header('authorization')?.replace(/^Bearer\s+/i, '') || req.header('x-api-key') || '';
    if (!expected) return res.status(503).json({ error: 'Configure CLOUDOPS_API_TOKEN before enabling integration endpoints.' });
    const a = Buffer.from(supplied);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorized integration request.' });
    next();
  });

  app.use('/api', async (req, res, next) => {
    if (!process.env.MONGODB_URI || req.path === '/metrics/stream') return next();
    try {
      await hydrateStateFromMongo();
      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        void waitForPersistence().then(() => originalJson(body)).catch((error) => {
          console.error('[mongodb] Response persistence failed:', error);
          if (!res.headersSent) res.status(503).end('Database persistence failed');
        });
        return res;
      }) as typeof res.json;
      next();
    } catch (error) {
      console.error('[mongodb] Connection failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ error: 'MongoDB is configured but unavailable. Check MONGODB_URI, credentials, and Atlas Network Access.' });
    }
  });

  app.get('/metrics', (_req, res) => {
    const memory = process.memoryUsage();
    res.type('text/plain').send([
      '# HELP cloudops_process_uptime_seconds CloudOps process uptime in seconds',
      '# TYPE cloudops_process_uptime_seconds gauge',
      `cloudops_process_uptime_seconds ${process.uptime()}`,
      '# HELP cloudops_projects_total Number of projects in CloudOps state',
      '# TYPE cloudops_projects_total gauge',
      `cloudops_projects_total ${state.projects.length}`,
      '# HELP cloudops_pipeline_runs_total Number of recorded pipeline runs',
      '# TYPE cloudops_pipeline_runs_total gauge',
      `cloudops_pipeline_runs_total ${state.pipelines.length}`,
      '# HELP cloudops_process_resident_memory_bytes Resident memory in bytes',
      '# TYPE cloudops_process_resident_memory_bytes gauge',
      `cloudops_process_resident_memory_bytes ${memory.rss}`,
      '',
    ].join('\n'));
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: nowIso(), database: process.env.MONGODB_URI ? 'configured' : 'local-json-fallback' });
  });

  app.get('/api/integrations/status', async (_req, res) => {
    res.json(await getIntegrationStatus());
  });

  app.post('/api/integrations/github/verify', async (req, res) => {
    try {
      const repository = typeof req.body?.repository === 'string' ? req.body.repository.trim() : '';
      res.json({ ok: true, repository: await verifyGithubRepository(repository) });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'GitHub verification failed.' });
    }
  });

  app.post('/api/integrations/aws/deploy', async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await deployImageToEc2({
        instanceId: typeof body.instanceId === 'string' ? body.instanceId : undefined,
        image: String(body.image || ''),
        containerName: String(body.containerName || 'cloudops-app'),
        hostPort: Number(body.hostPort || 8080),
        containerPort: Number(body.containerPort || 3000),
      });
      res.status(202).json(result);
    } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'AWS deployment request failed.' }); }
  });

  app.get('/api/integrations/aws/instances', async (_req, res) => {
    try { res.json({ ok: true, instances: await listAwsEc2Instances() }); }
    catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'AWS EC2 request failed.' }); }
  });

  app.get('/api/integrations/docker/containers', async (_req, res) => {
    try { res.json({ ok: true, containers: await listDockerContainers() }); }
    catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Docker request failed.' }); }
  });

  app.post('/api/integrations/docker/:id/:action', async (req, res) => {
    try {
      const action = req.params.action;
      if (!['start', 'stop', 'restart'].includes(action)) return res.status(400).json({ error: 'Action must be start, stop, or restart.' });
      res.json(await controlDockerContainer(req.params.id, action as 'start' | 'stop' | 'restart'));
    } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Docker action failed.' }); }
  });

  app.get('/api/integrations/prometheus/query', async (req, res) => {
    try {
      const query = typeof req.query.query === 'string' ? req.query.query : 'up';
      if (query.length > 500) return res.status(400).json({ error: 'Prometheus query is too long.' });
      res.json(await queryPrometheus(query));
    } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Prometheus request failed.' }); }
  });

  app.get('/api/integrations/grafana/health', async (_req, res) => {
    try { res.json(await checkGrafana()); }
    catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Grafana request failed.' }); }
  });

  app.post('/api/integrations/jenkins/trigger', async (req, res) => {
    try {
      const job = typeof req.body?.job === 'string' ? req.body.job : process.env.JENKINS_DEFAULT_JOB;
      if (!job) return res.status(400).json({ error: 'Provide a Jenkins job name or configure JENKINS_DEFAULT_JOB.' });
      const result = await triggerJenkinsJob(job, req.body?.parameters ?? {});
      return res.status(202).json({ ok: true, ...result });
    } catch (error) {
      return res.status(502).json({ error: error instanceof Error ? error.message : 'Jenkins request failed.' });
    }
  });

  app.get('/api/state', (_req, res) => {
    if (IS_VERCEL && Date.now() - lastTickMs >= 2500) {
      tickMetricsOnce();
    }
    res.json(state);
  });

  app.get('/api/metrics/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`data: ${JSON.stringify(state)}\n\n`);
    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  app.post('/api/projects', (req, res) => {
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const githubRepo = typeof body.githubRepo === 'string' ? body.githubRepo.trim() : '';
    const branch = typeof body.branch === 'string' && body.branch.trim() ? body.branch.trim() : 'main';
    const runtime =
      typeof body.runtime === 'string' && body.runtime.trim() ? body.runtime.trim() : 'Node.js 22 · Express';
    const targetInstanceId =
      typeof body.targetInstanceId === 'string' ? body.targetInstanceId : state.instances[0]?.id;
    const containerPort = Number(body.containerPort) || 8080;
    const hostPort = Number(body.hostPort) || 8085;
    const buildCommand =
      typeof body.buildCommand === 'string' && body.buildCommand.trim()
        ? body.buildCommand.trim()
        : 'npm ci && npm run build';
    const testCommand =
      typeof body.testCommand === 'string' && body.testCommand.trim()
        ? body.testCommand.trim()
        : 'npm test -- --ci';

    if (!name || name.length > 64) {
      res.status(400).json({ error: 'Project name is required (max 64 characters).' });
      return;
    }
    if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(githubRepo)) {
      res.status(400).json({ error: 'GitHub repository must be formatted as owner/repo.' });
      return;
    }
    if (containerPort < 1 || containerPort > 65535 || hostPort < 1 || hostPort > 65535) {
      res.status(400).json({ error: 'Ports must be valid integers between 1 and 65535.' });
      return;
    }

    const instance = state.instances.find((i) => i.id === targetInstanceId) ?? state.instances[0];
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const sha = randomSha();
    const initialTag = `v1.0.0-${sha}`;
    const projectId = `proj-${Date.now().toString(36)}`;

    const project: Project = {
      id: projectId,
      name,
      slug,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 180)
          : `Automated Docker microservice connected to ${githubRepo}.`,
      githubRepo,
      branch,
      webhookId: `wh_${crypto.randomBytes(4).toString('hex')}`,
      webhookActive: true,
      autoDeploy: body.autoDeploy !== false,
      runtime,
      dockerfilePath: './Dockerfile',
      buildCommand,
      testCommand,
      healthCheckPath: '/healthz',
      targetInstanceId: instance.id,
      containerPort,
      hostPort,
      currentImageTag: initialTag,
      lastCommitSha: sha,
      lastCommitMessage: 'chore: initial CloudOps pipeline configuration',
      lastCommitAuthor: 'rakshitha.gowda',
      lastDeployedAt: nowIso(),
      status: 'building',
      liveUrl: `https://${slug}.cloudops.internal`,
    };

    const newContainer: DockerContainer = {
      id: `cnt-${Date.now().toString(36)}`,
      containerIdShort: crypto.randomBytes(6).toString('hex'),
      projectId: project.id,
      projectName: project.name,
      instanceId: instance.id,
      instanceName: instance.name,
      imageTag: `ghcr.io/${githubRepo}:${initialTag}`,
      status: 'running',
      replicas: 1,
      desiredReplicas: 1,
      hostPort,
      containerPort,
      cpuPercent: 14.2,
      memoryMb: 196,
      memoryLimitMb: 1024,
      requestsPerSec: 42,
      p95LatencyMs: 24,
      errorRatePercent: 0.02,
      startedAt: nowIso(),
    };

    state.projects.unshift(project);
    state.containers.unshift(newContainer);

    const nextNum = (state.pipelines[0]?.runNumber ?? 148) + 1;
    const runId = `run-${nextNum}`;
    const run: PipelineRun = {
      id: runId,
      runNumber: nextNum,
      projectId: project.id,
      projectName: project.name,
      githubRepo: project.githubRepo,
      branch: project.branch,
      commitSha: sha,
      commitMessage: project.lastCommitMessage,
      triggeredBy: 'rakshitha.gowda',
      triggerType: 'github_push',
      status: 'running',
      dockerImageTag: initialTag,
      imageSizeMb: 138,
      cveCritical: 0,
      cveHigh: 0,
      startedAt: nowIso(),
      finishedAt: null,
      durationSec: null,
      stages: buildPipelineStages(project, sha, initialTag),
    };

    state.pipelines.unshift(run);
    saveState(state);
    broadcastState();
    executePipeline(runId, project.id, false);

    res.status(201).json({ project, pipeline: run });
  });

  app.patch('/api/projects/:id', (req, res) => {
    const project = state.projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const body = req.body ?? {};
    if (typeof body.autoDeploy === 'boolean') project.autoDeploy = body.autoDeploy;
    if (typeof body.webhookActive === 'boolean') project.webhookActive = body.webhookActive;
    if (typeof body.branch === 'string' && body.branch.trim()) project.branch = body.branch.trim();
    saveState(state);
    broadcastState();
    res.json({ project });
  });

  app.delete('/api/projects/:id', (req, res) => {
    const idx = state.projects.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    const [removed] = state.projects.splice(idx, 1);
    state.containers = state.containers.filter((c) => c.projectId !== removed.id);
    saveState(state);
    broadcastState();
    res.json({ ok: true });
  });

  app.post('/api/webhooks/github', async (req, res) => {
    const body = req.body ?? {};
    const signature = req.header('x-hub-signature-256');
    if (signature) {
      const secret = process.env.GITHUB_WEBHOOK_SECRET;
      const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
      if (!secret || !rawBody) return res.status(401).json({ error: 'GitHub webhook secret or raw request body is unavailable.' });
      const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
      const a = Buffer.from(signature);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Invalid GitHub webhook signature.' });
      if (req.header('x-github-event') !== 'push') return res.status(202).json({ ok: true, ignored: true, reason: 'Only push events trigger deployments.' });
      const repoFullName = body.repository?.full_name;
      const matchingProject = state.projects.find((item) => item.githubRepo.toLowerCase() === String(repoFullName || '').toLowerCase());
      if (!matchingProject) return res.status(404).json({ error: 'No CloudOps project is configured for this GitHub repository.' });
      const job = process.env.JENKINS_DEFAULT_JOB;
      if (!job) return res.status(202).json({ ok: true, verified: true, message: 'Webhook verified. Configure JENKINS_DEFAULT_JOB to trigger Jenkins.' });
      try {
        const triggered = await triggerJenkinsJob(job, {
          REPOSITORY: repoFullName,
          BRANCH: String(body.ref || '').replace('refs/heads/', ''),
          COMMIT_SHA: String(body.after || ''),
          PROJECT_ID: matchingProject.id,
        });
        return res.status(202).json({ ok: true, triggered: 'jenkins', ...triggered });
      } catch (error) {
        return res.status(502).json({ error: error instanceof Error ? error.message : 'Unable to trigger Jenkins.' });
      }
    }
    const projectId = typeof body.projectId === 'string' ? body.projectId : '';
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) {
      res.status(404).json({ error: 'Target project not found.' });
      return;
    }

    const commitMessage =
      typeof body.commitMessage === 'string' && body.commitMessage.trim()
        ? body.commitMessage.trim().slice(0, 140)
        : 'feat: update service middleware and health telemetry';
    const author =
      typeof body.author === 'string' && body.author.trim()
        ? body.author.trim().slice(0, 40)
        : 'rakshitha.gowda';
    const branch =
      typeof body.branch === 'string' && body.branch.trim()
        ? body.branch.trim().slice(0, 40)
        : project.branch;
    const simulateFailure = Boolean(body.simulateFailure);

    const sha = randomSha();
    const versionParts = project.currentImageTag.split('-')[0].replace(/^v/, '').split('.');
    const patch = (Number(versionParts[2]) || 0) + 1;
    const nextTag = `v${versionParts[0] || '1'}.${versionParts[1] || '0'}.${patch}-${sha}`;
    const nextNum = (state.pipelines[0]?.runNumber ?? 148) + 1;
    const runId = `run-${nextNum}`;

    const run: PipelineRun = {
      id: runId,
      runNumber: nextNum,
      projectId: project.id,
      projectName: project.name,
      githubRepo: project.githubRepo,
      branch,
      commitSha: sha,
      commitMessage,
      triggeredBy: author,
      triggerType: 'github_push',
      status: 'running',
      dockerImageTag: nextTag,
      imageSizeMb: 120 + Math.floor(Math.random() * 75),
      cveCritical: 0,
      cveHigh: 0,
      startedAt: nowIso(),
      finishedAt: null,
      durationSec: null,
      stages: buildPipelineStages(project, sha, nextTag),
    };

    state.pipelines.unshift(run);
    saveState(state);
    broadcastState();
    executePipeline(runId, project.id, simulateFailure);

    res.status(202).json({ pipeline: run });
  });

  app.post('/api/pipelines/:id/retry', (req, res) => {
    const prev = state.pipelines.find((p) => p.id === req.params.id);
    if (!prev) {
      res.status(404).json({ error: 'Pipeline run not found.' });
      return;
    }
    const project = state.projects.find((p) => p.id === prev.projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const nextNum = (state.pipelines[0]?.runNumber ?? 148) + 1;
    const runId = `run-${nextNum}`;
    const sha = prev.commitSha;
    const nextTag = `v1.0.${nextNum}-${sha}`;

    const run: PipelineRun = {
      id: runId,
      runNumber: nextNum,
      projectId: project.id,
      projectName: project.name,
      githubRepo: project.githubRepo,
      branch: prev.branch,
      commitSha: sha,
      commitMessage: prev.commitMessage,
      triggeredBy: 'rakshitha.gowda',
      triggerType: 'manual_rerun',
      status: 'running',
      dockerImageTag: nextTag,
      imageSizeMb: 146,
      cveCritical: 0,
      cveHigh: 0,
      startedAt: nowIso(),
      finishedAt: null,
      durationSec: null,
      stages: buildPipelineStages(project, sha, nextTag),
    };

    state.pipelines.unshift(run);
    saveState(state);
    broadcastState();
    executePipeline(runId, project.id, false);

    res.status(202).json({ pipeline: run });
  });

  app.post('/api/deployments/rollback', (req, res) => {
    const body = req.body ?? {};
    const deploymentId = typeof body.deploymentId === 'string' ? body.deploymentId : '';
    const target = state.deployments.find((d) => d.id === deploymentId);
    if (!target) {
      res.status(404).json({ error: 'Deployment record not found.' });
      return;
    }
    const project = state.projects.find((p) => p.id === target.projectId);
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const nextNum = (state.pipelines[0]?.runNumber ?? 148) + 1;
    const runId = `run-${nextNum}`;
    const run: PipelineRun = {
      id: runId,
      runNumber: nextNum,
      projectId: project.id,
      projectName: project.name,
      githubRepo: project.githubRepo,
      branch: project.branch,
      commitSha: target.commitSha,
      commitMessage: `rollback: restore ${target.versionTag}`,
      triggeredBy: 'rakshitha.gowda',
      triggerType: 'rollback',
      status: 'running',
      dockerImageTag: target.versionTag,
      imageSizeMb: 142,
      cveCritical: 0,
      cveHigh: 0,
      startedAt: nowIso(),
      finishedAt: null,
      durationSec: null,
      stages: buildPipelineStages(project, target.commitSha, target.versionTag),
    };

    state.pipelines.unshift(run);
    saveState(state);
    broadcastState();
    executePipeline(runId, project.id, false, target.versionTag);

    res.status(202).json({ pipeline: run });
  });

  app.post('/api/containers/:id/action', async (req, res) => {
    const container = state.containers.find((c) => c.id === req.params.id);
    if (!container) {
      res.status(404).json({ error: 'Container not found.' });
      return;
    }
    const action = req.body?.action;
    const project = state.projects.find((p) => p.id === container.projectId);
    if (process.env.DOCKER_HOST && ['start', 'stop', 'restart'].includes(action)) {
      try {
        await controlDockerContainer(container.containerIdShort, action as 'start' | 'stop' | 'restart');
      } catch (error) {
        res.status(502).json({ error: error instanceof Error ? error.message : 'Docker Engine action failed.' });
        return;
      }
    }

    if (action === 'stop') {
      container.status = 'stopped';
      container.cpuPercent = 0;
      container.requestsPerSec = 0;
      delete container.stressUntil;
      if (project) project.status = 'stopped';
    } else if (action === 'start') {
      container.status = 'running';
      container.startedAt = nowIso();
      container.cpuPercent = 18.4;
      container.requestsPerSec = 110;
      if (project) project.status = 'healthy';
    } else if (action === 'restart') {
      if (!process.env.DOCKER_HOST) container.containerIdShort = crypto.randomBytes(6).toString('hex');
      if (IS_VERCEL) {
        container.status = 'running';
        container.startedAt = nowIso();
        container.errorRatePercent = 0.04;
        container.p95LatencyMs = 26;
        if (project) project.status = 'healthy';
      } else {
        container.status = 'restarting';
        setTimeout(() => {
          const c = state.containers.find((item) => item.id === container.id);
          if (c) {
            c.status = 'running';
            c.startedAt = nowIso();
            c.errorRatePercent = 0.04;
            c.p95LatencyMs = 26;
            if (project) project.status = 'healthy';
            saveState(state);
            broadcastState();
          }
        }, 1500);
      }
    } else if (action === 'scale_up') {
      container.desiredReplicas = Math.min(6, container.desiredReplicas + 1);
      container.replicas = container.desiredReplicas;
    } else if (action === 'scale_down') {
      container.desiredReplicas = Math.max(1, container.desiredReplicas - 1);
      container.replicas = container.desiredReplicas;
    } else if (action === 'stress') {
      container.status = 'degraded';
      container.stressUntil = Date.now() + 20000;
      container.cpuPercent = 91.5;
      container.p95LatencyMs = 240;
      const inst = state.instances.find((i) => i.id === container.instanceId);
      if (inst) {
        inst.cpuPercent = 92.4;
      }
      if (project) project.status = 'degraded';
      evaluateAlertRules();
    } else {
      res.status(400).json({ error: 'Unsupported container action.' });
      return;
    }

    saveState(state);
    broadcastState();
    res.json({ container });
  });

  app.post('/api/alerts/:id/acknowledge', (req, res) => {
    const alert = state.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    alert.state = 'acknowledged';
    const owner = state.team.find((m) => m.role === 'Owner');
    alert.acknowledgedBy = owner?.name ?? 'Rakshitha Gowda';
    saveState(state);
    broadcastState();
    res.json({ alert });
  });

  app.post('/api/alerts/:id/resolve', (req, res) => {
    const alert = state.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    alert.state = 'resolved';
    alert.resolvedAt = nowIso();
    saveState(state);
    broadcastState();
    res.json({ alert });
  });

  app.post('/api/alert-rules', (req, res) => {
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const promql = typeof body.promql === 'string' ? body.promql.trim() : '';
    const thresholdLabel =
      typeof body.thresholdLabel === 'string' ? body.thresholdLabel.trim() : '';
    const severity: AlertSeverity =
      body.severity === 'critical' || body.severity === 'warning' || body.severity === 'info'
        ? body.severity
        : 'warning';
    const channel =
      typeof body.channel === 'string' && body.channel.trim()
        ? body.channel.trim()
        : 'Slack #ops-alerts';

    if (!name || !promql || !thresholdLabel) {
      res.status(400).json({ error: 'Rule name, PromQL expression, and threshold are required.' });
      return;
    }

    const rule: AlertRule = {
      id: `rule-${Date.now().toString(36)}`,
      name,
      promql,
      thresholdLabel,
      severity,
      enabled: true,
      channel,
    };

    state.alertRules.unshift(rule);
    saveState(state);
    broadcastState();
    res.status(201).json({ rule });
  });

  app.patch('/api/alert-rules/:id', (req, res) => {
    const rule = state.alertRules.find((r) => r.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Alert rule not found.' });
      return;
    }
    if (typeof req.body?.enabled === 'boolean') {
      rule.enabled = req.body.enabled;
    }
    saveState(state);
    broadcastState();
    res.json({ rule });
  });

  const ALLOWED_ROLES = new Set<TeamRole>(['Owner', 'DevOps Engineer', 'Developer', 'Viewer']);

  app.post('/api/team', (req, res) => {
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role: TeamRole = ALLOWED_ROLES.has(body.role) ? body.role : 'Developer';
    const title =
      typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Software Engineer';
    const githubHandle =
      typeof body.githubHandle === 'string' && body.githubHandle.trim()
        ? body.githubHandle.trim().replace(/^@/, '')
        : email.split('@')[0] || 'engineer';

    if (!name || !email.includes('@')) {
      res.status(400).json({ error: 'Valid name and email address are required.' });
      return;
    }

    const member: TeamMember = {
      id: `usr-${Date.now().toString(36)}`,
      name,
      email,
      role,
      title,
      avatarUrl: '',
      githubHandle,
      assignedProjects: Number(body.assignedProjects) || 1,
      lastActive: 'Invited',
      mfaEnabled: Boolean(body.mfaEnabled ?? true),
      status: 'invited',
    };

    state.team.push(member);
    recordNotificationIfEnabled(
      'member_invite',
      `[CloudOps] Invited ${member.name} (${member.email}) as ${member.role}`
    );
    saveState(state);
    broadcastState();
    res.status(201).json({ member });
  });

  app.patch('/api/team/:id', (req, res) => {
    const member = state.team.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    if (ALLOWED_ROLES.has(req.body?.role)) {
      member.role = req.body.role;
    }
    if (typeof req.body?.mfaEnabled === 'boolean') {
      member.mfaEnabled = req.body.mfaEnabled;
    }
    saveState(state);
    broadcastState();
    res.json({ member });
  });

  app.delete('/api/team/:id', (req, res) => {
    const idx = state.team.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    if (state.team[idx].role === 'Owner' && state.team.filter((m) => m.role === 'Owner').length <= 1) {
      res.status(400).json({ error: 'Cannot remove the last workspace Owner.' });
      return;
    }
    state.team.splice(idx, 1);
    saveState(state);
    broadcastState();
    res.json({ ok: true });
  });

  app.patch('/api/notifications/preferences', (req, res) => {
    const owner = state.team.find((m) => m.role === 'Owner');
    if (!owner) {
      res.status(403).json({ error: 'Only a workspace Owner can update email notification preferences.' });
      return;
    }

    const body = req.body ?? {};
    const prefs = state.notificationPreferences;

    if (typeof body.recipientEmail === 'string') {
      const cleaned = body.recipientEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
        res.status(400).json({ error: 'Please provide a valid recipient email address.' });
        return;
      }
      prefs.recipientEmail = cleaned;
    }

    if (typeof body.deploymentFailures === 'boolean') {
      prefs.deploymentFailures = body.deploymentFailures;
    }
    if (typeof body.highSeverityAlerts === 'boolean') {
      prefs.highSeverityAlerts = body.highSeverityAlerts;
    }
    if (typeof body.newMemberInvites === 'boolean') {
      prefs.newMemberInvites = body.newMemberInvites;
    }
    if (typeof body.deploymentSuccesses === 'boolean') {
      prefs.deploymentSuccesses = body.deploymentSuccesses;
    }
    prefs.updatedAt = nowIso();

    saveState(state);
    broadcastState();
    res.json({ notificationPreferences: prefs });
  });

  return app;
}
