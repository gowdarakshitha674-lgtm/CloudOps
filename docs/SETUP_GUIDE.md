# CloudOps Installation & DevOps Setup Guide

## 1. Prerequisites
- Node.js 22+ and npm 10+
- Docker Desktop (Windows) or Docker Engine + Docker Compose plugin (Linux/EC2)
- MongoDB Atlas cluster URI (optional in local preview; required for persistent cloud state)
- Local or hosted Jenkins server (`http://localhost:8080`, job `CloudOps-CI-CD`)
- AWS EC2 Ubuntu 24.04 instance with IAM role/credentials (optional for live EC2 discovery & SSM deployment)

---

## 2. Environment Configuration
Copy `.env.example` to `.env` and populate server-side secrets (never commit `.env`):

```bash
cp .env.example .env
```

Key environment variables:
- `MONGODB_URI`, `MONGODB_DB_NAME=cloudops` — MongoDB Atlas connection string (`app_state` collection).
- `CLOUDOPS_API_TOKEN` — Bearer token guarding privileged `/api/integrations/*` routes.
- `GITHUB_TOKEN`, `GITHUB_WEBHOOK_SECRET` — GitHub REST API token and HMAC-SHA256 webhook verification secret.
- `JENKINS_URL=http://localhost:8080`, `JENKINS_USER`, `JENKINS_API_TOKEN`, `JENKINS_DEFAULT_JOB=CloudOps-CI-CD` — Jenkins CI/CD server connection.
- `DOCKER_SOCKET_PATH=/var/run/docker.sock` or `DOCKER_HOST=https://host:2376` (`DOCKER_API_TOKEN`) — Docker Engine endpoint.
- `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_EC2_INSTANCE_ID` — AWS EC2 & SSM deployment credentials.
- `PROMETHEUS_URL=http://localhost:9090`, `GRAFANA_URL=http://localhost:3001`, `GRAFANA_ADMIN_PASSWORD` — Monitoring stack credentials.

---

## 3. Local Development & Automated Tests

```bash
npm install
npm run lint        # TypeScript static type check (tsc --noEmit)
npm test            # Jest + Supertest unit and API integration tests
npm run build       # Vite production frontend bundle -> dist/
npm run dev         # Starts Express + Vite on http://localhost:3000
```

Verify live endpoints:
```bash
curl http://localhost:3000/api/health
curl http://localhost:3000/metrics
```

---

## 4. Docker + Prometheus + Node Exporter + Grafana Stack
Start the complete CloudOps monitoring and container stack:

```bash
docker compose up -d --build
```

Exposed services:
- **CloudOps Web + API**: `http://localhost:3000` (health `/api/health`, Prometheus metrics `/metrics`)
- **Prometheus**: `http://localhost:9090` (scrapes `cloudops:3000`, `node-exporter:9100`, `prometheus:9090` via `infra/prometheus/prometheus.yml` & `alert_rules.yml`)
- **Node Exporter**: `http://localhost:9100`
- **Grafana**: `http://localhost:3001` (auto-provisioned Prometheus datasource, **CloudOps Production Overview** dashboard, and alerting rules under `infra/grafana/provisioning/`)

---

## 5. GitHub Webhook & Local Windows Jenkins (`http://localhost:8080`)

### Why GitHub/Vercel Cannot Reach `localhost:8080` Directly
GitHub webhooks and the Vercel-hosted CloudOps app (`https://cloud-ops-ten.vercel.app`) run on the public internet and **cannot connect to `http://localhost:8080`** directly unless exposed through an authenticated tunnel or hosted on a reachable server.

### Option A: Secure Webhook Tunnel to Local Windows Jenkins (Recommended)
1. Install **Cloudflare Tunnel** (`cloudflared`) or **ngrok** on the Windows Jenkins machine:
   ```powershell
   cloudflared tunnel --url http://localhost:8080
   ```
2. Copy the generated `https://<tunnel-host>` URL and configure **two GitHub webhooks** (or use CloudOps as primary):
   - **CloudOps Webhook**: `https://cloud-ops-ten.vercel.app/api/webhooks/github` (`application/json`, secret = `GITHUB_WEBHOOK_SECRET`, event = `Just the push event`).
   - **Jenkins Webhook**: `https://<tunnel-host>/github-webhook/` (`application/json`, event = `Just the push event`).
3. Configure the Jenkins job **`CloudOps-CI-CD`**:
   - Type: **Pipeline**
   - Build Triggers: Enable **GitHub hook trigger for GITScm polling** (and optionally **Poll SCM** `H/2 * * * *` as a fallback when the tunnel is offline).
   - Definition: **Pipeline script from SCM** -> Git -> `https://github.com/gowdarakshitha674-lgtm/CloudOps.git`, branch `*/main`, Script Path `Jenkinsfile`.
   - Ensure `Node.js 22+` and `Docker Desktop` (Windows Linux containers) are installed and on the Jenkins agent `PATH`.

### Pipeline Stages Executed by `Jenkinsfile`
1. `Checkout`
2. `Install Dependencies` (`npm ci` / `npm install`)
3. `TypeScript Validation` (`npm run lint`)
4. `Application Build` (`npm run build`)
5. `Automated Tests` (`npm test`)
6. `Docker Image Build` (`docker build -t cloudops:%BUILD_NUMBER% -t cloudops:latest .`)
7. `Docker Image Verification` (starts temporary container on port `13000`, validates `/api/health` and `/metrics`, and cleans up in `post.always`)
8. `Deployment Preparation` (writes `build-metadata.json` and archives deployment artifacts; optional EC2 deploy only runs when `ENABLE_EC2_DEPLOY=true` and SSH credentials exist)

---

## 6. AWS EC2 Deployment Setup (Docker + Health Check + Rollback)
1. Launch an **Ubuntu 24.04 LTS** EC2 instance (`t3.medium` recommended).
2. Configure **EC2 Security Group** inbound rules:
   - TCP `22`: SSH from trusted admin/Jenkins IP only
   - TCP `80` / `443`: HTTP/HTTPS public ingress
   - TCP `3000`: CloudOps Express app (or reverse-proxy behind Nginx/ALB on 80/443)
   - TCP `3001`: Grafana (restrict to admin CIDR)
   - TCP `9090`: Prometheus (restrict to VPC/admin CIDR)
   - TCP `9100`: Node Exporter (restrict to Prometheus security group)
3. Configure IAM permissions:
   - Attach an EC2 **IAM Instance Role** with `AmazonSSMManagedInstanceCore` if using AWS Systems Manager (`POST /api/integrations/aws/deploy`).
   - Grant the CloudOps backend IAM principal least-privilege permissions: `ec2:DescribeInstances`, `ssm:SendCommand` (scoped to target instance and `AWS-RunShellScript`), and `ssm:ListCommandInvocations`.
4. Bootstrap Docker on the EC2 host:
   ```bash
   sudo bash infra/aws/ec2-bootstrap.sh
   ```
5. Create `/opt/cloudops/.env` from `.env.example` with production secrets, then deploy using the rollback-safe EC2 script:
   ```bash
   IMAGE_TAG=cloudops:latest ENV_FILE=/opt/cloudops/.env bash infra/aws/deploy-ec2.sh
   ```
   If `/api/health` fails after startup, `deploy-ec2.sh` automatically restores and starts the previous container.
   For the full monitoring + CloudOps stack on EC2, run:
   ```bash
   docker compose up -d --build
   ```
