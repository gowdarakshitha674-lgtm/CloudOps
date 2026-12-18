export type ProjectStatus = 'healthy' | 'degraded' | 'building' | 'stopped';
export type PipelineStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type StageStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
export type ContainerStatus = 'running' | 'restarting' | 'stopped' | 'degraded';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertState = 'firing' | 'acknowledged' | 'resolved';
export type TeamRole = 'Owner' | 'DevOps Engineer' | 'Developer' | 'Viewer';

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  githubRepo: string;
  branch: string;
  webhookId: string;
  webhookActive: boolean;
  autoDeploy: boolean;
  runtime: string;
  dockerfilePath: string;
  buildCommand: string;
  testCommand: string;
  healthCheckPath: string;
  targetInstanceId: string;
  containerPort: number;
  hostPort: number;
  currentImageTag: string;
  lastCommitSha: string;
  lastCommitMessage: string;
  lastCommitAuthor: string;
  lastDeployedAt: string;
  status: ProjectStatus;
  liveUrl: string;
  jenkinsJobName?: string;
}

export interface PipelineStage {
  id: string;
  name: string;
  runner: string;
  status: StageStatus;
  durationSec: number | null;
  logs: string[];
}

export interface PipelineRun {
  id: string;
  runNumber: number;
  projectId: string;
  projectName: string;
  githubRepo: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  triggeredBy: string;
  triggerType: 'github_push' | 'manual_rerun' | 'rollback' | 'jenkins_webhook';
  provider: 'jenkins' | 'github-actions' | 'local';
  jenkinsBuildNumber?: number;
  jenkinsUrl?: string;
  status: PipelineStatus;
  dockerImageTag: string;
  imageSizeMb: number;
  cveCritical: number;
  cveHigh: number;
  startedAt: string;
  finishedAt: string | null;
  durationSec: number | null;
  stages: PipelineStage[];
}

export interface Ec2Instance {
  id: string;
  name: string;
  instanceType: string;
  region: string;
  availabilityZone: string;
  publicIp: string;
  privateIp: string;
  vcpus: number;
  memoryGb: number;
  os: string;
  dockerVersion: string;
  state: 'running' | 'stopped';
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
  networkInMbps: number;
  networkOutMbps: number;
  uptimeDays: number;
  uptimeSeconds: number;
  securityGroups: string[];
  openPorts: number[];
  source: 'aws-sdk' | 'managed';
}

export interface DockerContainer {
  id: string;
  containerIdShort: string;
  projectId: string;
  projectName: string;
  instanceId: string;
  instanceName: string;
  imageTag: string;
  status: ContainerStatus;
  replicas: number;
  desiredReplicas: number;
  hostPort: number;
  containerPort: number;
  cpuPercent: number;
  memoryMb: number;
  memoryLimitMb: number;
  requestsPerSec: number;
  p95LatencyMs: number;
  errorRatePercent: number;
  startedAt: string;
  source: 'docker-engine' | 'managed';
  stressUntil?: number;
}

export interface MetricPoint {
  timestamp: string;
  label: string;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
  requestsPerSec: number;
  p95LatencyMs: number;
  errorRatePercent: number;
  networkMbps: number;
  uptimeSeconds: number;
}

export interface DeploymentRecord {
  id: string;
  projectId: string;
  projectName: string;
  versionTag: string;
  commitSha: string;
  commitMessage: string;
  instanceName: string;
  status: 'succeeded' | 'failed' | 'rolled_back';
  deployedBy: string;
  deployedAt: string;
  durationSec: number;
  canRollback: boolean;
}

export interface CloudAlert {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: AlertSeverity;
  state: AlertState;
  target: string;
  metricQuery: string;
  currentValue: string;
  threshold: string;
  summary: string;
  triggeredAt: string;
  acknowledgedBy?: string;
  resolvedAt?: string;
}

export interface AlertRule {
  id: string;
  name: string;
  promql: string;
  thresholdLabel: string;
  severity: AlertSeverity;
  enabled: boolean;
  channel: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  title: string;
  avatarUrl: string;
  githubHandle: string;
  assignedProjects: number;
  lastActive: string;
  mfaEnabled: boolean;
  status: 'active' | 'invited';
}

export interface EmailNotificationPreferences {
  recipientEmail: string;
  deploymentFailures: boolean;
  highSeverityAlerts: boolean;
  newMemberInvites: boolean;
  deploymentSuccesses: boolean;
  updatedAt: string;
}

export interface NotificationLogEntry {
  id: string;
  eventType: 'deployment_failure' | 'high_severity_alert' | 'member_invite' | 'deployment_success';
  recipientEmail: string;
  subject: string;
  sentAt: string;
  status: 'queued' | 'delivered';
}

export type IntegrationStatus =
  | 'connected'
  | 'configured'
  | 'disconnected'
  | 'error'
  | 'not_configured';

export interface IntegrationDetail {
  configured: boolean;
  connected: boolean;
  status?: IntegrationStatus;
  mode: string;
  endpoint: string;
  detail: string;
  error?: string;
}

export interface IntegrationSummary {
  mongodb: IntegrationDetail;
  github: IntegrationDetail;
  jenkins: IntegrationDetail;
  docker: IntegrationDetail;
  awsEc2: IntegrationDetail;
  prometheus: IntegrationDetail;
  grafana: IntegrationDetail;
  checkedAt: string;
}

export interface CloudOpsState {
  projects: Project[];
  pipelines: PipelineRun[];
  instances: Ec2Instance[];
  containers: DockerContainer[];
  metricsHistory: Record<string, MetricPoint[]>;
  deployments: DeploymentRecord[];
  alerts: CloudAlert[];
  alertRules: AlertRule[];
  team: TeamMember[];
  notificationPreferences: EmailNotificationPreferences;
  notificationLogs: NotificationLogEntry[];
  integrations: IntegrationSummary;
  lastUpdated: string;
}

export interface CloudOpsStateDocument extends CloudOpsState {
  _id: string;
  updatedAt?: string;
}
