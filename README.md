# CloudOps — Automated Cloud Deployment & Application Monitoring Platform

CloudOps is a React + TypeScript + Express DevOps control plane with CI/CD pipeline orchestration (`Jenkinsfile`), Docker containerization, AWS EC2 deployment automation, MongoDB Atlas persistence, and Prometheus + Grafana observability.

## Quick Start

```bash
npm install
cp .env.example .env
# Populate only the credentials for services you run
npm run lint
npm test
npm run dev
```

Open `http://localhost:3000`.

## Full Self-Hosted Monitoring & App Stack

```bash
docker compose up -d --build
```

- **CloudOps UI & API**: `http://localhost:3000` (`/api/health`, `/metrics`)
- **Prometheus**: `http://localhost:9090`
- **Node Exporter**: `http://localhost:9100`
- **Grafana**: `http://localhost:3001` (auto-provisioned Prometheus datasource, overview dashboard, and alert rules)

## Documentation

- [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md) — Step-by-step setup for local dev, Docker Compose, GitHub webhook + local Windows Jenkins (`http://localhost:8080`, job `CloudOps-CI-CD`), AWS EC2 security groups/IAM, and Prometheus/Grafana.
- [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) — Connector security (`CLOUDOPS_API_TOKEN`, HMAC webhook verification), real vs. fallback behavior, and verification commands.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System architecture and module responsibilities.
