# CloudOps: An Automated Cloud Deployment and Application Monitoring Platform

**Project Owner:** Rakshitha Gowda (`gowdarakshitha674@gmail.com`)  
**Repository:** `gowdarakshitha674-lgtm/CloudOps`

---

## 1. Abstract
CloudOps is a full-stack DevOps automation and observability platform designed to unify source control integration, continuous integration and automated testing, Docker containerization, AWS EC2 deployment, and real-time infrastructure monitoring. Whenever developers push code to GitHub, webhooks trigger automated build and test pipelines (via Jenkins or the built-in runner), package artifacts into Docker containers, roll out updates to AWS EC2 nodes, and stream host telemetry through Prometheus, Node Exporter, and Grafana.

## 2. Problem Statement & Objectives
Manual deployments are error-prone, slow, and lack rollback safeguards or unified server visibility. CloudOps solves this by automating the complete software delivery lifecycle:
1. **Persistent State & Auditability**: Store projects, pipeline runs, container telemetry, deployment history, alerts, and team RBAC in **MongoDB Atlas**.
2. **Source & CI/CD Integration**: Verify GitHub repositories via REST API, enforce **HMAC-SHA256** webhook signatures, execute **Jenkinsfile** multi-stage pipelines, and capture live Jenkins console logs.
3. **Containerization**: Package services using multi-stage **Dockerfile** and **Docker Compose**, and manage running containers (`start`, `stop`, `restart`, replica scaling) via the Docker Engine API.
4. **Cloud Hosting**: Discover and monitor **AWS EC2** instances (`@aws-sdk/client-ec2`), display Security Groups and open ports, and support one-click EC2 redeployment and version rollback.
5. **Observability & Alerting**: Expose real host CPU, RAM, Disk utilization, Network I/O, and server uptime via **`prom-client`** (`/metrics`), scrape via **Prometheus + Node Exporter**, visualize in **Grafana** / live React charts, and notify owners on failures or critical thresholds.

## 3. Technology Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, SSE live streaming.
- **Backend**: Node.js 22, Express 4, `prom-client`, `@aws-sdk/client-ec2`, `mongodb` driver.
- **CI/CD & Source**: GitHub REST API & Webhooks (HMAC-SHA256), Jenkins (`Jenkinsfile`).
- **Containerization & Cloud**: Docker, Docker Compose, AWS EC2 (Ubuntu 24.04 LTS).
- **Monitoring**: Prometheus, Node Exporter, Grafana.
- **Testing**: Jest 30, `ts-jest`, Supertest.

## 4. Platform Modules
1. **Control Plane Overview**: Cluster KPIs (projects, running containers, CI/CD pass rate, throughput, disk %, uptime) and 5-stage lifecycle summary.
2. **Projects & GitHub Integration**: Connect repositories, verify live GitHub metadata, toggle auto-deploy, and inspect webhook payloads.
3. **CI/CD Pipelines**: Track Jenkins / GitHub Actions stages, view automated test results, inspect Trivy CVE summaries, and pull live Jenkins console logs.
4. **AWS EC2 & Docker Hosting**: Inspect EC2 CPU/RAM/Disk bars, Security Groups, open ports, trigger EC2 redeployments, sync Docker/EC2 inventory, and run container Start/Stop/Restart/Load-Spike actions.
5. **Prometheus & Grafana Telemetry**: Real-time charts for CPU, Memory, Disk Utilization, Network I/O, Throughput, and P95 Latency, plus a live PromQL Query Explorer (`/api/prometheus/query`).
6. **Deployment History & Alerting**: One-click Docker rollback, alert incident acknowledgement/resolution, and PromQL alert rule management.
7. **Team, Access & Integrations Health**: Role-based team management (Owner, DevOps Engineer, Developer, Viewer), Owner email notification preferences, and live connector diagnostics.

## 5. Testing & Verification Coverage
- **Unit Tests (`tests/unit.test.ts`)**: Real OS host telemetry sampling, HMAC-SHA256 signature validation, repository format validation, and PromQL instant query evaluation.
- **API & Pipeline Integration Tests (`tests/api.test.ts`)**: End-to-end Supertest verification of `/api/health`, `/metrics`, `/api/state`, `/api/integrations/status`, `/api/prometheus/query`, `/api/projects`, `/api/webhooks/github` (including 401 signature rejection and test-failure halt), `/api/webhooks/jenkins`, `/api/containers/:id/action`, `/api/instances/:id/redeploy`, and `/api/notifications/preferences`.

## 6. Conclusion
CloudOps demonstrates a cohesive, production-structured DevOps workflow bridging GitHub, Jenkins, Docker, AWS EC2, MongoDB Atlas, and Prometheus/Grafana behind a single responsive control plane.
