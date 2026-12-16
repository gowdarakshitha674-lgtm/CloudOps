# CloudOps

CloudOps is the existing React + TypeScript dashboard with an Express API. This repository now includes integration-ready backend endpoints and self-hosted infrastructure examples while preserving the existing UI.

## Quick start

```bash
npm install
cp .env.example .env
# Fill in the service credentials you actually use
npm run dev
```

Open `http://localhost:3000`.

## Documentation

See [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md) for MongoDB Atlas persistence, GitHub webhook setup, Jenkins job configuration, Docker Engine access, AWS EC2/SSM deployment, Prometheus/Grafana, environment variables, and verification commands.

## Important distinction

The dashboard includes preloaded demo records and a **Simulate Git Push** workflow. These remain useful for demonstrating the UI. Real external integrations are performed only by the corresponding `/api/integrations/*` endpoints and the signed GitHub webhook handler. Environment variables being present does not prove that a remote service is reachable. See the integration guide for endpoints and prerequisites.

## Vercel

The Express API is exposed through `api/index.ts`. Configure secrets in Vercel Project Settings → Environment Variables and redeploy. MongoDB Atlas is used as the persistent state store when `MONGODB_URI` is configured. Vercel functions cannot access your laptop's Docker socket; use a secure remote Docker service or self-host the backend on a machine that can access Docker.

## GitHub Webhook Integration

CloudOps is connected to GitHub through a webhook to receive repository push events.
