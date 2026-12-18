import crypto from 'crypto';
import { afterAll, afterEach, describe, expect, test } from '@jest/globals';
import request from 'supertest';
import { createCloudOpsApiApp } from '../api/_cloudops.ts';
import { closeMongo } from '../api/_db.ts';

describe('CloudOps Backend API, CI/CD, Docker, EC2 & Monitoring Integration Tests', () => {
  const app = createCloudOpsApiApp({ skipExternalSync: true });
  const originalWebhookSecret = process.env.GITHUB_WEBHOOK_SECRET;

  afterEach(() => {
    if (originalWebhookSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = originalWebhookSecret;
    }
  });

  afterAll(async () => {
    await closeMongo();
  });

  test('GET /api/health returns service readiness and host uptime', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.uptimeSeconds).toBe('number');
    expect(typeof res.body.mongodb).toBe('string');
  });

  test('GET /metrics exposes real Prometheus exposition metrics', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('cloudops_host_cpu_percent');
    expect(res.text).toContain('cloudops_host_memory_percent');
    expect(res.text).toContain('cloudops_host_disk_percent');
    expect(res.text).toContain('cloudops_deployments_total');
  });

  test('GET /api/state & /api/integrations/status return complete DevOps state', async () => {
    const stateRes = await request(app).get('/api/state');
    expect(stateRes.status).toBe(200);
    expect(Array.isArray(stateRes.body.projects)).toBe(true);
    expect(Array.isArray(stateRes.body.instances)).toBe(true);
    expect(Array.isArray(stateRes.body.containers)).toBe(true);
    expect(stateRes.body.integrations).toBeDefined();

    const intRes = await request(app).get('/api/integrations/status');
    expect(intRes.status).toBe(200);
    expect(intRes.body.integrations.mongodb).toBeDefined();
    expect(intRes.body.integrations.jenkins).toBeDefined();
    expect(intRes.body.integrations.docker).toBeDefined();
    expect(intRes.body.integrations.awsEc2).toBeDefined();
    expect(intRes.body.integrations.prometheus).toBeDefined();
  });

  test('GET /api/prometheus/query validates inputs and executes PromQL queries', async () => {
    const badRes = await request(app).get('/api/prometheus/query');
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .get('/api/prometheus/query')
      .query({ expr: '100 - (avg by(instance) (rate(node_cpu_seconds_total[5m])) * 100)' });
    expect(okRes.status).toBe(200);
    expect(Array.isArray(okRes.body.results)).toBe(true);
    expect(okRes.body.results.length).toBeGreaterThan(0);
  });

  test('POST /api/projects validates payload and creates + deletes a connected repo', async () => {
    const invalidRes = await request(app).post('/api/projects').send({
      name: 'Invalid Repo Project',
      githubRepo: 'not-owner-repo',
    });
    expect(invalidRes.status).toBe(400);

    const createRes = await request(app).post('/api/projects').send({
      name: 'Jest Smoke Service',
      githubRepo: 'gowdarakshitha674-lgtm/CloudOps',
      branch: 'main',
      containerPort: 3000,
      hostPort: 3010,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.project.githubRepo).toBe('gowdarakshitha674-lgtm/CloudOps');
    expect(createRes.body.pipeline.status).toBe('succeeded');

    const delRes = await request(app).delete(`/api/projects/${createRes.body.project.id}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.ok).toBe(true);
  });

  test('POST /api/webhooks/github verifies HMAC signatures, triggers pipeline & handles test failures', async () => {
    process.env.GITHUB_WEBHOOK_SECRET = 'super-secret-ci-key';
    const payload = {
      projectId: 'proj-gateway',
      commitMessage: 'test: verify webhook HMAC enforcement',
      author: 'rakshitha.gowda',
    };
    const raw = JSON.stringify(payload);

    // Invalid signature rejected with 401
    const badSigRes = await request(app)
      .post('/api/webhooks/github')
      .set('X-GitHub-Event', 'push')
      .set('X-Hub-Signature-256', 'sha256=deadbeef')
      .send(payload);
    expect(badSigRes.status).toBe(401);

    // Valid signature triggers pipeline
    const validSig = `sha256=${crypto
      .createHmac('sha256', 'super-secret-ci-key')
      .update(raw)
      .digest('hex')}`;
    const okRes = await request(app)
      .post('/api/webhooks/github')
      .set('X-GitHub-Event', 'push')
      .set('X-Hub-Signature-256', validSig)
      .send(payload);
    expect(okRes.status).toBe(202);
    expect(okRes.body.pipeline.status).toBe('succeeded');

    // Simulated automated test failure halts deployment and raises alert
    const failRes = await request(app).post('/api/webhooks/github').send({
      projectId: 'proj-gateway',
      commitMessage: 'test: simulate failing unit test gate',
      simulateFailure: true,
    });
    expect(failRes.status).toBe(202);
    expect(failRes.body.pipeline.status).toBe('failed');
  });

  test('POST /api/webhooks/jenkins & GET /api/pipelines/:id/logs record Jenkins builds', async () => {
    const jenkinsRes = await request(app).post('/api/webhooks/jenkins').send({
      projectId: 'proj-gateway',
      buildNumber: 901,
      status: 'succeeded',
      commitSha: 'c0ffee1',
      commitMessage: 'ci: Jenkins multi-stage pipeline build',
      logs: ['[Jenkinsfile] Stage Automated Tests passed (18/18)'],
    });
    expect(jenkinsRes.status).toBe(202);
    expect(jenkinsRes.body.pipeline.provider).toBe('jenkins');
    expect(jenkinsRes.body.pipeline.jenkinsBuildNumber).toBe(901);

    const logsRes = await request(app).get(`/api/pipelines/${jenkinsRes.body.pipeline.id}/logs`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.body.provider).toBe('jenkins');
    expect(logsRes.body.logs.some((l: string) => l.includes('Jenkinsfile'))).toBe(true);
  });

  test('Docker container actions & EC2 redeploy endpoints work with error handling', async () => {
    const stopRes = await request(app)
      .post('/api/containers/cnt-gateway/action')
      .send({ action: 'stop' });
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.container.status).toBe('stopped');

    const startRes = await request(app)
      .post('/api/containers/cnt-gateway/action')
      .send({ action: 'start' });
    expect(startRes.status).toBe(200);
    expect(startRes.body.container.status).toBe('running');

    const badAction = await request(app)
      .post('/api/containers/cnt-gateway/action')
      .send({ action: 'destroy_everything' });
    expect(badAction.status).toBe(400);

    const missingInst = await request(app).post('/api/instances/ec2-missing/redeploy');
    expect(missingInst.status).toBe(404);

    const redeployRes = await request(app).post('/api/instances/ec2-prod-us-east-1a/redeploy');
    expect(redeployRes.status).toBe(202);
    expect(redeployRes.body.pipelines.length).toBeGreaterThan(0);
  });

  test('PATCH /api/notifications/preferences validates email and updates owner settings', async () => {
    const badEmail = await request(app)
      .patch('/api/notifications/preferences')
      .send({ recipientEmail: 'not-an-email' });
    expect(badEmail.status).toBe(400);

    const okPref = await request(app)
      .patch('/api/notifications/preferences')
      .send({ deploymentFailures: true, highSeverityAlerts: true });
    expect(okPref.status).toBe(200);
    expect(okPref.body.notificationPreferences.deploymentFailures).toBe(true);
  });
});
