#!/usr/bin/env bash
# Safe production deployment script for docker-compose.prod.yml.
# Sequence: pre-deploy backup -> config check -> nginx -t -> build/pull -> migrate -> up --wait -> smoke checks.
# Usage:
#   bash infrastructure/deployment/deploy.sh [--pull-only] [--skip-backup]
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$repo_root"

compose_file="${COMPOSE_FILE:-$repo_root/docker-compose.prod.yml}"
pull_only=0
skip_backup=0

for arg in "$@"; do
  case "$arg" in
    --pull-only) pull_only=1 ;;
    --skip-backup) skip_backup=1 ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

echo "[deploy] Validating Compose configuration..."
docker compose -f "$compose_file" config --quiet

server_name="$(docker compose -f "$compose_file" config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["nginx"]["environment"]["NGINX_SERVER_NAME"])')"
public_url="$(docker compose -f "$compose_file" config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["services"]["api"]["environment"]["PUBLIC_BASE_URL"])')"

if [[ ! -f "$repo_root/certbot/conf/live/${server_name}/fullchain.pem" ]]; then
  echo "[deploy] ERROR: Missing TLS certificate for ${server_name}. Run infrastructure/deployment/bootstrap_tls.sh first." >&2
  exit 1
fi

echo "[deploy] Validating Nginx configuration syntax..."
docker run --rm --network none \
  --add-host api:127.0.0.1 --add-host web:127.0.0.1 \
  -e "NGINX_SERVER_NAME=${server_name}" \
  -e "NGINX_ENVSUBST_FILTER=^NGINX_" \
  -v "$repo_root/infrastructure/nginx/nginx.prod.conf.template:/etc/nginx/templates/default.conf.template:ro" \
  -v "$repo_root/certbot/conf:/etc/letsencrypt:ro" \
  -v "$repo_root/certbot/www:/var/www/certbot:ro" \
  nginx:stable-alpine \
  sh -c '/docker-entrypoint.d/20-envsubst-on-templates.sh && nginx -t'

if [[ "$skip_backup" -eq 0 ]] && docker compose -f "$compose_file" ps --status running db 2>/dev/null | grep -q db; then
  echo "[deploy] Running pre-deploy backup..."
  COMPOSE_FILE="$compose_file" bash "$repo_root/infrastructure/deployment/backup.sh"
fi

if [[ "$pull_only" -eq 1 ]]; then
  echo "[deploy] Pulling pre-built images..."
  docker compose -f "$compose_file" pull
else
  echo "[deploy] Building application images..."
  docker compose -f "$compose_file" build --pull api worker web
fi

echo "[deploy] Starting PostgreSQL and Redis..."
docker compose -f "$compose_file" up -d --wait db redis

echo "[deploy] Running one-shot Alembic migrations..."
docker compose -f "$compose_file" run --rm --no-deps migrate

echo "[deploy] Starting application, scanner, worker, beat, web, nginx, and certbot..."
docker compose -f "$compose_file" up -d --no-build --wait --wait-timeout 180 api scanner worker beat web nginx certbot

echo "[deploy] Running smoke checks..."
docker compose -f "$compose_file" exec -T scanner /usr/local/bin/python -c \
  "import os, urllib.request; assert not os.getenv('DATABASE_URL'); urllib.request.urlopen('http://127.0.0.1:9000/health', timeout=3)"
docker compose -f "$compose_file" exec -T api python -c \
  "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=3)"
curl --fail --silent --show-error --max-time 10 "${public_url%/}/login" >/dev/null

echo "[deploy] Deployment succeeded."
docker compose -f "$compose_file" ps
