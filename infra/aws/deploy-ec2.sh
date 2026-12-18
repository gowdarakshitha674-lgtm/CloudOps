#!/usr/bin/env bash
set -euo pipefail

# AWS EC2 Docker Deployment & Rollback Script
# Usage:
#   CONTAINER_NAME=cloudops-app IMAGE_TAG=cloudops:latest ENV_FILE=/opt/cloudops/.env HOST_PORT=3000 CONTAINER_PORT=3000 bash infra/aws/deploy-ec2.sh

CONTAINER_NAME="${CONTAINER_NAME:-cloudops-app}"
IMAGE_TAG="${IMAGE_TAG:?Set IMAGE_TAG (e.g. cloudops:latest or <registry>/cloudops:<sha>)}"
ENV_FILE="${ENV_FILE:-/opt/cloudops/.env}"
HOST_PORT="${HOST_PORT:-3000}"
CONTAINER_PORT="${CONTAINER_PORT:-3000}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:${HOST_PORT}/api/health}"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: Required env file not found at $ENV_FILE" >&2
  exit 1
fi

PREV_IMAGE=""
if docker inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
  PREV_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$CONTAINER_NAME" || true)"
  echo "Backing up previous container $CONTAINER_NAME (image: ${PREV_IMAGE:-unknown})"
  docker rm -f "${CONTAINER_NAME}-previous" >/dev/null 2>&1 || true
  docker rename "$CONTAINER_NAME" "${CONTAINER_NAME}-previous" || true
  docker stop "${CONTAINER_NAME}-previous" >/dev/null 2>&1 || true
fi

cleanup_rollback() {
  if [ -n "$PREV_IMAGE" ] && docker inspect "${CONTAINER_NAME}-previous" >/dev/null 2>&1; then
    echo "Rolling back to previous container image $PREV_IMAGE..." >&2
    docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true
    docker rename "${CONTAINER_NAME}-previous" "$CONTAINER_NAME"
    docker start "$CONTAINER_NAME"
  fi
}

echo "Starting container $CONTAINER_NAME from image $IMAGE_TAG..."
if ! docker run -d \
  --name "$CONTAINER_NAME" \
  --restart unless-stopped \
  --env-file "$ENV_FILE" \
  -p "${HOST_PORT}:${CONTAINER_PORT}" \
  "$IMAGE_TAG"; then
  cleanup_rollback
  exit 1
fi

echo "Verifying application health at $HEALTH_URL..."
HEALTHY=0
for i in $(seq 1 20); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

if [ "$HEALTHY" -ne 1 ]; then
  echo "ERROR: Health check failed after deployment." >&2
  docker logs --tail 50 "$CONTAINER_NAME" >&2 || true
  cleanup_rollback
  exit 1
fi

docker rm -f "${CONTAINER_NAME}-previous" >/dev/null 2>&1 || true
echo "Deployment succeeded: $CONTAINER_NAME is healthy on port $HOST_PORT."
