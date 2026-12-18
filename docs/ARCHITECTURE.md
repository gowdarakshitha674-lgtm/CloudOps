# CloudOps System Architecture

## 1. High-Level Architecture Diagram

```mermaid
flowchart LR
    Dev[Developer Push / GitHub Repo] -->|HMAC-SHA256 Webhook| API[CloudOps Express API]
    API -->|Trigger Build| Jenkins[Jenkins CI/CD + Jenkinsfile]
    Jenkins -->|Automated Tests + Docker Build| Registry[Docker Engine / Image Registry]
    Jenkins -->|Build Status + Console Logs| API
    Registry -->|Deploy Container| EC2[AWS EC2 Ubuntu Host]
    EC2 -->|Docker Socket / SDK| API
    API -->|Persist Projects, Runs, Alerts, Team| Mongo[(MongoDB Atlas)]
    EC2 -->|Host CPU, RAM, Disk, Network| NodeExp[Prometheus Node Exporter :9100]
    API -->|/metrics Exposition| Prom[Prometheus :9090]
    NodeExp --> Prom
    Prom -->|PromQL & Datasource| Grafana[Grafana :3001]
    Prom -->|Instant Query API| API
    UI[React 19 + Tailwind Dashboard] <-->|REST + SSE /api/metrics/stream| API
```

## 2. ASCII Overview

```
+-------------------+        HTTPS / Webhook         +--------------------------+
|  GitHub Repo      | -----------------------------> |  CloudOps Backend        |
|  (owner/repo)     |  X-Hub-Signature-256 (HMAC)    |  Express + TypeScript    |
+-------------------+                                |  - /api/webhooks/github  |
                                                     |  - /api/webhooks/jenkins |
+-------------------+        REST + Crumb            |  - /api/github/repo      |
|  Jenkins Server   | <----------------------------> |  - /api/prometheus/query |
|  (Jenkinsfile)    |  Build & Console Logs          |  - /metrics (prom-client)|
+-------------------+                                +------------+-------------+
         |                                                        |
         v Docker Build + Test Gate                               | Persist
+-------------------+        Docker Engine Socket    +------------v-------------+
|  AWS EC2 Host     | <----------------------------> |  MongoDB Atlas           |
|  Security Groups  |        @aws-sdk/client-ec2     |  - projects              |
|  Ports: 80,443,   |                                |  - pipelines             |
|  3000,9090,9100   |                                |  - instances/containers  |
+---------+---------+                                |  - deployments & alerts  |
          |                                          |  - team_members/settings |
          v Scrape Metrics                           +--------------------------+
+-------------------+        PromQL HTTP API
|  Prometheus :9090 | -----------------------------> Grafana :3001 & React UI
|  + Node Exporter  |
+-------------------+
```

## 3. Core Backend Modules

- **`server.ts` / `api/index.ts`**: Entry point mounting Express + Vite dev middleware (or static `dist/` in production) and Vercel serverless handler.
- **`api/_cloudops.ts`**: Central REST + SSE API, pipeline stage runner, alert rule evaluator, and `/metrics` Prometheus exporter.
- **`api/_db.ts`**: MongoDB Atlas persistence adapter (`connectMongo`, `loadStateFromMongo`, `saveStateToMongo`) with automatic fallback when `MONGODB_URI` is unset.
- **`api/_integrations.ts`**:
  - `prom-client` metrics registry (`cloudops_host_cpu_percent`, `cloudops_host_memory_percent`, `cloudops_host_disk_percent`, `cloudops_deployments_total`, `cloudops_http_requests_total`, `cloudops_active_containers`, `cloudops_alerts_firing`).
  - Host OS telemetry collector (`os.cpus`, `os.totalmem`, `os.freemem`, `fs.statfsSync`, `os.uptime`).
  - GitHub HMAC-SHA256 webhook verifier & GitHub REST API metadata client.
  - Jenkins REST trigger (with CSRF crumb support) & console log fetcher.
  - Docker Engine socket / `DOCKER_HOST` client (`GET /containers/json`, `POST /containers/:id/{start,stop,restart}`).
  - AWS EC2 SDK (`@aws-sdk/client-ec2` `DescribeInstancesCommand`).
  - Prometheus HTTP instant query client (`/api/v1/query`).
