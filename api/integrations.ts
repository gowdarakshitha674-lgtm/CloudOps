import { EC2Client, DescribeInstancesCommand } from '@aws-sdk/client-ec2';
import { SSMClient, SendCommandCommand } from '@aws-sdk/client-ssm';
function configured(value: string | undefined): boolean {
  return Boolean(value && value.trim() && !value.includes('YOUR_') && !value.includes('placeholder'));
}

export async function getIntegrationStatus() {
  return {
    ok: true,
    checks: {
      mongodb: { configured: configured(process.env.MONGODB_URI), mode: configured(process.env.MONGODB_URI) ? 'MongoDB Atlas configured' : 'Local JSON fallback' },
      github: { configured: configured(process.env.GITHUB_TOKEN), webhookConfigured: configured(process.env.GITHUB_WEBHOOK_SECRET) },
      jenkins: { configured: configured(process.env.JENKINS_URL) && configured(process.env.JENKINS_USER) && configured(process.env.JENKINS_API_TOKEN), url: process.env.JENKINS_URL || null, job: process.env.JENKINS_DEFAULT_JOB || null },
      docker: { configured: configured(process.env.DOCKER_HOST) || configured(process.env.DOCKER_SOCKET_PATH), host: process.env.DOCKER_HOST || null },
      aws: { configured: configured(process.env.AWS_REGION) && configured(process.env.AWS_ACCESS_KEY_ID) && configured(process.env.AWS_SECRET_ACCESS_KEY), region: process.env.AWS_REGION || null },
      prometheus: { configured: configured(process.env.PROMETHEUS_URL), url: process.env.PROMETHEUS_URL || null },
      grafana: { configured: configured(process.env.GRAFANA_URL), url: process.env.GRAFANA_URL || null, apiKeyConfigured: configured(process.env.GRAFANA_API_KEY) },
    },
    note: 'Configured means environment variables exist; it does not guarantee that the remote service is reachable.',
  };
}

export async function triggerJenkinsJob(job: string, parameters: Record<string, unknown> = {}) {
  const baseUrl = process.env.JENKINS_URL?.replace(/\/$/, '');
  const username = process.env.JENKINS_USER;
  const token = process.env.JENKINS_API_TOKEN;
  if (!baseUrl || !username || !token) throw new Error('Configure JENKINS_URL, JENKINS_USER, and JENKINS_API_TOKEN first.');
  if (!/^[a-zA-Z0-9 _./-]{1,120}$/.test(job)) throw new Error('Invalid Jenkins job name.');
  const auth = `Basic ${Buffer.from(`${username}:${token}`).toString('base64')}`;
  const crumbResponse = await fetch(`${baseUrl}/crumbIssuer/api/json`, { headers: { Authorization: auth } });
  const crumbHeaders: Record<string, string> = {};
  if (crumbResponse.ok) {
    const crumb = await crumbResponse.json() as { crumbRequestField?: string; crumb?: string };
    if (crumb.crumbRequestField && crumb.crumb) crumbHeaders[crumb.crumbRequestField] = crumb.crumb;
  }
  const hasParams = Object.keys(parameters).length > 0;
  const path = job.split('/').map((part) => `job/${encodeURIComponent(part)}`).join('/');
  const endpoint = `${baseUrl}/${path}/${hasParams ? 'buildWithParameters' : 'build'}`;
  const body = hasParams ? new URLSearchParams(Object.entries(parameters).map(([key, value]) => [key, String(value)])) : undefined;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: auth, ...crumbHeaders, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body,
  });
  if (![200, 201, 202].includes(response.status)) throw new Error(`Jenkins returned HTTP ${response.status}. Check the job name, permissions, and API token.`);
  return { job, queued: true, queueUrl: response.headers.get('location') };
}

export async function verifyGithubRepository(repository: string) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('Configure GITHUB_TOKEN first.');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Repository must use owner/repo format.');
  const response = await fetch(`https://api.github.com/repos/${repository}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}. Check the token and repository access.`);
  const repo = await response.json() as { full_name: string; default_branch: string; private: boolean; html_url: string };
  return { fullName: repo.full_name, defaultBranch: repo.default_branch, private: repo.private, url: repo.html_url };
}

function dockerBaseUrl(): string {
  const host = process.env.DOCKER_HOST?.trim();
  if (!host) throw new Error('Configure DOCKER_HOST with a reachable Docker Engine HTTP(S) endpoint. A local socket path cannot be accessed by Vercel serverless functions.');
  if (host.startsWith('npipe://')) {
    throw new Error('Windows named pipe (npipe://) is only reachable locally on Windows. Configure an HTTPS DOCKER_HOST proxy for remote Docker control.');
  }
  if (!/^https?:\/\//i.test(host)) {
    throw new Error('DOCKER_HOST must use http:// or https:// for remote Docker Engine API requests.');
  }
  return host.replace(/\/$/, '');
}

export async function listDockerContainers() {
  const headers: Record<string, string> = {};
  if (process.env.DOCKER_API_TOKEN) headers.Authorization = `Bearer ${process.env.DOCKER_API_TOKEN}`;
  const response = await fetch(`${dockerBaseUrl()}/containers/json?all=1`, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Docker Engine returned HTTP ${response.status}.`);
  return response.json();
}

export async function controlDockerContainer(id: string, action: 'start' | 'stop' | 'restart') {
  if (!/^[a-f0-9]{12,64}$/i.test(id)) throw new Error('Invalid Docker container ID.');
  const headers: Record<string, string> = {};
  if (process.env.DOCKER_API_TOKEN) headers.Authorization = `Bearer ${process.env.DOCKER_API_TOKEN}`;
  const response = await fetch(`${dockerBaseUrl()}/containers/${encodeURIComponent(id)}/${action}`, {
    method: 'POST', headers, signal: AbortSignal.timeout(12000),
  });
  if (![204, 304].includes(response.status)) throw new Error(`Docker ${action} returned HTTP ${response.status}.`);
  return { ok: true, containerId: id, action };
}

export async function queryPrometheus(query: string) {
  const base = process.env.PROMETHEUS_URL?.replace(/\/$/, '');
  if (!base) throw new Error('Configure PROMETHEUS_URL first.');
  const url = new URL(`${base}/api/v1/query`);
  url.searchParams.set('query', query);
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Prometheus returned HTTP ${response.status}.`);
  return response.json();
}

export async function checkGrafana() {
  const base = process.env.GRAFANA_URL?.replace(/\/$/, '');
  if (!base) throw new Error('Configure GRAFANA_URL first.');
  const headers: Record<string, string> = {};
  if (process.env.GRAFANA_API_KEY) headers.Authorization = `Bearer ${process.env.GRAFANA_API_KEY}`;
  const response = await fetch(`${base}/api/health`, { headers, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Grafana returned HTTP ${response.status}.`);
  return response.json();
}

export async function listAwsEc2Instances() {
  const region = process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  if (!region || !accessKeyId || !secretAccessKey) throw new Error('Configure AWS_REGION, AWS_ACCESS_KEY_ID, and AWS_SECRET_ACCESS_KEY, or use an EC2 instance role on a self-hosted backend.');
  const client = new EC2Client({ region, credentials: { accessKeyId, secretAccessKey } });
  const response = await client.send(new DescribeInstancesCommand({}));
  return (response.Reservations || []).flatMap((reservation) => (reservation.Instances || []).map((instance) => ({
    instanceId: instance.InstanceId,
    state: instance.State?.Name,
    instanceType: instance.InstanceType,
    publicIp: instance.PublicIpAddress || null,
    privateIp: instance.PrivateIpAddress || null,
    launchTime: instance.LaunchTime?.toISOString() || null,
    name: instance.Tags?.find((tag) => tag.Key === 'Name')?.Value || null,
  })));
}

export async function deployImageToEc2(input: { instanceId?: string; image: string; containerName: string; hostPort: number; containerPort: number }) {
  const region = process.env.AWS_REGION;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const instanceId = input.instanceId || process.env.AWS_EC2_INSTANCE_ID;
  if (!region || !accessKeyId || !secretAccessKey || !instanceId) throw new Error('Configure AWS credentials, AWS_REGION, and AWS_EC2_INSTANCE_ID (or pass instanceId).');
  if (!/^i-[a-f0-9]{8,17}$/i.test(instanceId)) throw new Error('Invalid EC2 instance ID.');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{2,250}$/.test(input.image)) throw new Error('Invalid container image reference.');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,50}$/.test(input.containerName)) throw new Error('Invalid container name.');
  for (const port of [input.hostPort, input.containerPort]) if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Ports must be integers between 1 and 65535.');
  const client = new SSMClient({ region, credentials: { accessKeyId, secretAccessKey } });
  const command = [
    'set -euo pipefail',
    `PREV_IMAGE="$(docker inspect --format='{{.Config.Image}}' '${input.containerName}' 2>/dev/null || true)"`,
    `docker pull '${input.image}'`,
    `docker rm -f '${input.containerName}' >/dev/null 2>&1 || true`,
    `docker run -d --restart unless-stopped --name '${input.containerName}' -p '${input.hostPort}:${input.containerPort}' '${input.image}'`,
    'HEALTH_OK=0',
    'for i in 1 2 3 4 5 6; do',
    `  if curl -fsS --max-time 3 "http://127.0.0.1:${input.hostPort}/api/health" >/dev/null 2>&1 || curl -fsS --max-time 3 "http://127.0.0.1:${input.hostPort}/" >/dev/null 2>&1; then`,
    '    HEALTH_OK=1',
    '    break',
    '  fi',
    '  sleep 3',
    'done',
    'if [ "$HEALTH_OK" -ne 1 ]; then',
    `  docker rm -f '${input.containerName}' >/dev/null 2>&1 || true`,
    '  if [ -n "$PREV_IMAGE" ]; then',
    `    docker run -d --restart unless-stopped --name '${input.containerName}' -p '${input.hostPort}:${input.containerPort}' "$PREV_IMAGE"`,
    '  fi',
    '  echo "Post-deploy health check failed; rolled back container" >&2',
    '  exit 1',
    'fi',
  ].join('\n');
  const result = await client.send(new SendCommandCommand({
    InstanceIds: [instanceId],
    DocumentName: 'AWS-RunShellScript',
    Parameters: { commands: [command] },
    Comment: `CloudOps deployment of ${input.image}`.slice(0, 100),
    TimeoutSeconds: 600,
  }));
  const commandId = result.Command?.CommandId;
  if (!commandId) throw new Error('AWS Systems Manager did not return a command ID.');
  return { ok: true, instanceId, commandId, status: 'submitted', note: 'Check Systems Manager Run Command for execution status.' };
}
