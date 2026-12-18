# CloudOps Integrations and Deployment

This guide explains how CloudOps distinguishes real external DevOps integrations from local fallback/demo behavior, and how to configure each integration securely.

## API Security

All `/api/integrations/*` endpoints require `Authorization: Bearer <CLOUDOPS_API_TOKEN>` (or `x-api-key`) when `CLOUDOPS_API_TOKEN` is configured, and privileged routes fail closed when `CLOUDOPS_API_TOKEN` is not set. The browser dashboard uses `POST /api/health/sync` to probe server-side connector health without exposing private tokens to client JavaScript. GitHub webhooks authenticate via `X-Hub-Signature-256` HMAC signatures.

## 1. MongoDB Atlas (Persistent App State)

Set `MONGODB_URI` and `MONGODB_DB_NAME` in `.env` or Vercel Environment Variables. CloudOps stores its typed state document (`CloudOpsStateDocument`) in the `app_state` collection using `_id: "cloudops"`. When `MONGODB_URI` is configured, MongoDB is authoritative and read/write failures return errors rather than reporting false connectivity. When unconfigured, CloudOps persists locally to `data/cloudops-store.json`.

## 2. GitHub API & Webhooks

Set `GITHUB_TOKEN` and `GITHUB_WEBHOOK_SECRET`.
- `POST /api/integrations/github/verify` verifies repository access via the GitHub REST API.
- `POST /api/webhooks/github` validates `X-Hub-Signature-256` against the raw request body when `GITHUB_WEBHOOK_SECRET` is configured, creates a pipeline record, and triggers `JENKINS_DEFAULT_JOB` when Jenkins is configured.
- The **Simulate Git Push** button in the UI triggers a controlled workflow simulation and does not replace a real GitHub webhook.

## 3. Local Windows Jenkins (`http://localhost:8080`, Job `CloudOps-CI-CD`)

Configure `JENKINS_URL`, `JENKINS_USER`, `JENKINS_API_TOKEN`, and `JENKINS_DEFAULT_JOB=CloudOps-CI-CD`.
- Because `http://localhost:8080` is only reachable locally on the Windows host, public GitHub webhooks and Vercel functions cannot connect to `localhost:8080` directly.
- Expose Jenkins safely via an authenticated HTTPS tunnel (e.g. Cloudflare Tunnel) and set `JENKINS_URL` to the tunnel URL when triggering from Vercel, or configure Jenkins **Poll SCM** (`H/2 * * * *`) to pick up pushes automatically.
- `Jenkinsfile` executes 8 Windows `bat` stages: `Checkout`, `Install Dependencies`, `TypeScript Validation`, `Application Build`, `Automated Tests`, `Docker Image Build`, `Docker Image Verification`, and `Deployment Preparation`.

## 4. Docker Engine

Configure `DOCKER_HOST` (HTTPS/TLS-protected Docker API proxy + `DOCKER_API_TOKEN`) or run CloudOps on the Docker host with `/var/run/docker.sock` (`DOCKER_SOCKET_PATH`). Serverless environments such as Vercel cannot reach a local laptop socket. Never expose an unauthenticated Docker TCP socket on the public internet.

## 5. AWS EC2 & SSM Deployment

Configure `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (or an IAM Instance Role when running on EC2).
- `GET /api/integrations/aws/instances` lists real EC2 instances using `ec2:DescribeInstances`.
- `POST /api/integrations/aws/deploy` deploys a Docker image via AWS Systems Manager (`ssm:SendCommand`) with automated health checking and rollback to the previous container if `/api/health` fails.
- For direct host deployments on EC2, use `infra/aws/ec2-bootstrap.sh` and `infra/aws/deploy-ec2.sh`.

## 6. Prometheus, Node Exporter & Grafana

- CloudOps exports real `prom-client` metrics at `GET /metrics` and `GET /api/metrics`: HTTP request counts, 5xx error rate, latency histograms, active requests, Node.js runtime metrics, process uptime, and host CPU/RAM/disk utilization.
- `docker compose up -d --build` launches CloudOps (`:3000`), Prometheus (`:9090`), Node Exporter (`:9100`), and Grafana (`:3001`) with auto-provisioned datasource (`uid: prometheus`), **CloudOps Production Overview** dashboard, and alerting rules.

## 7. Integration Status Semantics

CloudOps reports explicit per-connector status values without fake green badges:
- **Connected**: Reachable and verified with valid live response.
- **Configured**: Credentials/URL exist in environment, awaiting verification or probe.
- **Disconnected**: Configured endpoint is unreachable or timed out.
- **Error**: Authentication, permission, or protocol failure returned by connector.
- **Not configured**: Required environment variables are unset or still template placeholders.

## Verification Commands

```bash
npm run lint
npm run build
npm test
curl http://localhost:3000/api/health
curl http://localhost:3000/metrics
```
