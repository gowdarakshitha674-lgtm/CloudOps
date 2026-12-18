# CloudOps Installation & DevOps Setup Guide

## 1. Prerequisites
- Node.js 22+ and npm
- Docker & Docker Compose (for containerized deployment + Prometheus + Node Exporter + Grafana)
- MongoDB Atlas cluster URI (optional in local preview; required for cloud persistence)
- Jenkins server (optional; `Jenkinsfile` included in repository root)
- AWS EC2 Ubuntu 24.04 instance with IAM credentials (optional for live EC2 discovery)

---

## 2. Environment Configuration
Copy `.env.example` to `.env` and populate server-side secrets:

```bash
cp .env.example .env
```

Key environment variables:
- `MONGODB_URI`, `MONGODB_DB_NAME=cloudops` — MongoDB Atlas connection string.
- `GITHUB_TOKEN`, `GITHUB_WEBHOOK_SECRET` — GitHub REST API token and HMAC-SHA256 webhook verification secret.
- `JENKINS_URL`, `JENKINS_USER`, `JENKINS_API_TOKEN`, `JENKINS_DEFAULT_JOB` — Jenkins CI/CD server connection.
- `DOCKER_SOCKET_PATH=/var/run/docker.sock` (or `DOCKER_HOST=http://host:2375`) — Docker Engine API socket.
- `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` — AWS EC2 SDK discovery credentials.
- `PROMETHEUS_URL=http://localhost:9090`, `GRAFANA_URL=http://localhost:3001` — Monitoring stack endpoints.

---

## 3. Local Development & Automated Tests

```bash
npm install
npm run lint        # TypeScript static type check
npm test            # Jest + Supertest unit and API integration tests
npm run dev         # Starts Express + Vite on http://localhost:3000
```

Verify Prometheus metrics endpoint:
```bash
curl http://localhost:3000/metrics
```

---

## 4. Docker + Prometheus + Node Exporter + Grafana Stack
Start the complete CloudOps monitoring and container stack:

```bash
docker compose up -d --build
```

Exposed services:
- **CloudOps Web + API**: `http://localhost:3000` (Prometheus scrape target `/metrics`)
- **Prometheus**: `http://localhost:9090` (configured via `infra/prometheus/prometheus.yml` & `alert_rules.yml`)
- **Node Exporter**: `http://localhost:9100`
- **Grafana**: `http://localhost:3001` (auto-provisioned Prometheus datasource in `infra/grafana/provisioning/datasources/prometheus.yml`)

---

## 5. GitHub Webhook & Jenkins Setup
1. In your GitHub repository: **Settings → Webhooks → Add webhook**.
   - Payload URL: `https://<your-cloudops-domain>/api/webhooks/github`
   - Content type: `application/json`
   - Secret: matches `GITHUB_WEBHOOK_SECRET` in `.env`
   - Event: `Just the push event`
2. In Jenkins:
   - Create a **Pipeline** job pointing to your GitHub repository (`Jenkinsfile` at repo root).
   - Enable **GitHub hook trigger for GITScm polling** and set `CLOUDOPS_WEBHOOK_URL=https://<your-cloudops-domain>/api/webhooks/jenkins`.
   - Stages executed automatically: Checkout → Install & Type-check → `npm test` (Jest + Supertest) → Docker Build → EC2 SSH Deploy → CloudOps status callback.

---

## 6. AWS EC2 Deployment Setup
1. Launch an Ubuntu 24.04 EC2 instance (`t3.medium` or `c6i.large`).
2. Configure **EC2 Security Group** inbound rules:
   - TCP `22` (SSH from trusted admin/Jenkins IP)
   - TCP `80` / `443` (HTTP/HTTPS public ingress)
   - TCP `3000` (CloudOps Express app)
   - TCP `9090` (Prometheus, restricted to VPC/admin IP)
   - TCP `9100` (Node Exporter, restricted to Prometheus security group)
3. Run the bootstrap script on the EC2 host:
   ```bash
   sudo bash infra/aws/ec2-bootstrap.sh
   ```
4. Deploy with `docker compose up -d --build` and verify health via `GET /api/health`.
