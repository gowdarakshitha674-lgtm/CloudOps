# CloudOps integrations and deployment

This update keeps the existing React dashboard and adds backend integration endpoints. The integrations are not considered live until their services are installed, reachable, and configured with valid credentials.

## API security

All `/api/integrations/*` endpoints require `Authorization: Bearer <CLOUDOPS_API_TOKEN>` (or `x-api-key`). Configure a long, random `CLOUDOPS_API_TOKEN` in Vercel and your private client. Do not expose this token in browser code. The existing demo UI does not call these privileged endpoints directly. GitHub webhooks use their separate HMAC signature.

## 1. MongoDB Atlas (persistent app state)

Set `MONGODB_URI` and `MONGODB_DB_NAME` in Vercel or the server environment. CloudOps stores its complete state document in the `app_state` collection using `_id: cloudops`. When MongoDB is configured, it is authoritative; requests return HTTP 503 if Atlas cannot be reached rather than silently treating the database as connected. Local JSON remains a development fallback when no URI is configured.

For Vercel, Atlas Network Access must allow the serverless function's outbound traffic. A broad `0.0.0.0/0` rule is convenient for a temporary demo but is not the preferred production configuration. Use strong database credentials and least-privilege database access. Do not commit `.env` files.

## 2. GitHub

Set `GITHUB_TOKEN` with minimum repository permissions needed to read the selected repository. `POST /api/integrations/github/verify` accepts `{ "repository": "owner/repo" }` and checks access through the GitHub API.

Configure a GitHub repository webhook to send `push` events to `https://YOUR_DOMAIN/api/webhooks/github`, with content type `application/json` and the same value as `GITHUB_WEBHOOK_SECRET`. The API verifies `X-Hub-Signature-256` against the raw request body. If `JENKINS_DEFAULT_JOB` is configured, a verified push triggers Jenkins with `REPOSITORY`, `BRANCH`, `COMMIT_SHA`, and `PROJECT_ID` parameters. GitHub webhooks require a publicly reachable HTTPS endpoint.

The existing dashboard's **Simulate Git Push** action remains a demo simulator; it is not the same as a real GitHub webhook.

## 3. Jenkins

Configure `JENKINS_URL`, `JENKINS_USER`, `JENKINS_API_TOKEN`, and `JENKINS_DEFAULT_JOB`. Create a Pipeline job pointing at this repository and use the included `Jenkinsfile`. The job needs permission to check out the repository and (if using the Docker stage) access to a Docker Engine. `POST /api/integrations/jenkins/trigger` triggers the configured job.

## 4. Docker

`GET /api/integrations/docker/containers` lists containers and `POST /api/integrations/docker/:id/{start|stop|restart}` controls a container. Configure `DOCKER_HOST` as a reachable, TLS-protected Docker Engine API endpoint. If the proxy uses bearer authentication, set `DOCKER_API_TOKEN`. `DOCKER_SOCKET_PATH` is retained for documentation/self-hosted setups, but a Vercel function cannot access a Docker socket on your laptop or another host. Never expose an unauthenticated Docker TCP port to the public internet; Docker daemon access is effectively host-level administrative access.

The included Docker Compose file is for self-hosting CloudOps with Prometheus and Grafana. It does not make the Vercel deployment able to access that host automatically.

## 5. AWS EC2

Set `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` for the backend. The IAM principal should have only the EC2 read permissions required by `GET /api/integrations/aws/instances` (for example `ec2:DescribeInstances`, plus narrowly scoped `ssm:SendCommand` for the deployment endpoint). For deployment, `POST /api/integrations/aws/deploy` submits an AWS Systems Manager Run Command that pulls a specified image and replaces a named Docker container. The EC2 instance must be online in Systems Manager, have the SSM Agent and Docker installed, and have an instance role that permits SSM managed-instance communication. The API caller must have `ssm:SendCommand` permissions scoped to the intended instance and `AWS-RunShellScript`. Prefer an IAM role over long-lived access keys when the backend runs on AWS.

## 6. Prometheus and Grafana

Set `PROMETHEUS_URL`, `GRAFANA_URL`, and optionally `GRAFANA_API_KEY`. Use `GET /api/integrations/prometheus/query?query=up` to query Prometheus and `GET /api/integrations/grafana/health` to check Grafana health. The Docker Compose stack provisions Prometheus and a Grafana Prometheus datasource. Configure secure access/reverse proxy and firewall rules before making either service reachable remotely.

The app's existing sample telemetry UI is still demo data; these endpoints provide live service access but the existing charts are not yet wired to replace every sample series.

## 7. Environment variables

Copy `.env.example` to `.env` for local/self-hosted use and fill in actual values. In Vercel, add the same variables under Project Settings → Environment Variables, select the appropriate environments, save, and redeploy. Keep every token/password as a Secret. Never paste secrets into source code, screenshots, GitHub, or chat.

## Local run

```bash
npm install
npm run dev
```

## Self-hosted Docker run

Create `.env` with at least `MONGODB_URI`, `MONGODB_DB_NAME`, and `GRAFANA_ADMIN_PASSWORD`, then run:

```bash
docker compose up -d --build
```

CloudOps: `http://localhost:3000`; Prometheus: `http://localhost:9090`; Grafana: `http://localhost:3001`.

## Verification

```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/api/integrations/status
curl http://localhost:3000/api/integrations/prometheus/query?query=up
```

A `configured: true` status only confirms that environment variables exist; it is not a connectivity guarantee. Call the service-specific endpoint to test reachability.
