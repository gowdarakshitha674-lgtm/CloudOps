import crypto from 'crypto';
import { afterEach, describe, expect, test } from '@jest/globals';
import {
  collectRealHostStats,
  fetchGitHubRepoMetadata,
  queryPrometheusInstant,
  verifyGitHubSignature,
} from '../api/_integrations.ts';
import type { CloudOpsState } from '../src/shared/types.ts';

describe('CloudOps Unit Tests — Telemetry, Security & Integrations', () => {
  const originalSecret = process.env.GITHUB_WEBHOOK_SECRET;

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.GITHUB_WEBHOOK_SECRET;
    } else {
      process.env.GITHUB_WEBHOOK_SECRET = originalSecret;
    }
  });

  test('collectRealHostStats returns valid host CPU, memory, disk, and uptime telemetry', () => {
    const stats = collectRealHostStats();
    expect(stats.cpuPercent).toBeGreaterThanOrEqual(0);
    expect(stats.cpuPercent).toBeLessThanOrEqual(100);
    expect(stats.memoryPercent).toBeGreaterThan(0);
    expect(stats.memoryPercent).toBeLessThanOrEqual(100);
    expect(stats.diskPercent).toBeGreaterThan(0);
    expect(stats.diskPercent).toBeLessThanOrEqual(100);
    expect(stats.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(stats.vcpus).toBeGreaterThanOrEqual(1);
    expect(stats.memoryGb).toBeGreaterThan(0);
  });

  test('verifyGitHubSignature validates HMAC-SHA256 payloads accurately', () => {
    process.env.GITHUB_WEBHOOK_SECRET = 'test-webhook-secret-123';
    const payload = JSON.stringify({ ref: 'refs/heads/main', repository: { full_name: 'org/app' } });
    const validSig = `sha256=${crypto
      .createHmac('sha256', 'test-webhook-secret-123')
      .update(payload)
      .digest('hex')}`;

    expect(verifyGitHubSignature(payload, validSig)).toBe(true);
    expect(verifyGitHubSignature(payload, 'sha256=0000deadbeef')).toBe(false);
    expect(verifyGitHubSignature(`${payload} `, validSig)).toBe(false);
    expect(verifyGitHubSignature(payload, undefined)).toBe(false);
  });

  test('fetchGitHubRepoMetadata rejects malformed repository identifiers', async () => {
    await expect(fetchGitHubRepoMetadata('invalid-repo-name')).rejects.toThrow(
      /Expected owner\/repo/i
    );
    await expect(fetchGitHubRepoMetadata('owner/repo/extra')).rejects.toThrow(
      /Expected owner\/repo/i
    );
  });

  test('queryPrometheusInstant evaluates disk, memory, and CPU fallback metrics', async () => {
    const mockState = {
      instances: [
        {
          id: 'ec2-1',
          name: 'prod-node-01',
          instanceType: 'c6i.large',
          region: 'us-east-1',
          availabilityZone: 'us-east-1a',
          publicIp: '1.2.3.4',
          privateIp: '10.0.0.1',
          vcpus: 2,
          memoryGb: 4,
          os: 'Ubuntu 24.04',
          dockerVersion: '27.3.1',
          state: 'running',
          cpuPercent: 44.2,
          memoryPercent: 61.8,
          diskPercent: 39.5,
          networkInMbps: 12,
          networkOutMbps: 24,
          uptimeDays: 5,
          uptimeSeconds: 432000,
          securityGroups: ['default'],
          openPorts: [80, 443],
          source: 'managed',
        },
      ],
      containers: [
        {
          id: 'cnt-1',
          containerIdShort: 'abc123def456',
          projectId: 'p1',
          projectName: 'Gateway',
          instanceId: 'ec2-1',
          instanceName: 'prod-node-01',
          imageTag: 'gateway:v1',
          status: 'running',
          replicas: 1,
          desiredReplicas: 1,
          hostPort: 8080,
          containerPort: 8080,
          cpuPercent: 20,
          memoryMb: 256,
          memoryLimitMb: 1024,
          requestsPerSec: 150,
          p95LatencyMs: 28,
          errorRatePercent: 0.01,
          startedAt: new Date().toISOString(),
          source: 'managed',
        },
      ],
    } as unknown as CloudOpsState;

    const diskRes = await queryPrometheusInstant('node_filesystem_avail_bytes', mockState);
    expect(diskRes.source).toBe('local-metrics');
    expect(diskRes.results[0].value).toBe('39.5%');

    const memRes = await queryPrometheusInstant('node_memory_MemTotal', mockState);
    expect(memRes.results[0].value).toBe('61.8%');

    const reqRes = await queryPrometheusInstant('rate(http_requests_total[1m])', mockState);
    expect(reqRes.results[0].value).toBe('150 req/s');
  });
});
