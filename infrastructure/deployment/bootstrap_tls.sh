#!/usr/bin/env bash
# One-time Let's Encrypt certificate bootstrap using an HTTP-only ACME config.
# Usage:
#   NGINX_SERVER_NAME=app.example.com CERTBOT_EMAIL=ops@example.com \
#     bash infrastructure/deployment/bootstrap_tls.sh [--staging]
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$repo_root"

: "${NGINX_SERVER_NAME:?Set NGINX_SERVER_NAME to the public DNS hostname}"
: "${CERTBOT_EMAIL:?Set CERTBOT_EMAIL for Let's Encrypt registration}"

staging_args=()
if [[ "${1:-}" == "--staging" ]]; then
  staging_args+=(--staging)
fi

mkdir -p certbot/conf certbot/www certbot/reload
chmod 755 certbot/www certbot/reload

compose_file="$repo_root/docker-compose.prod.yml"
acme_container="sentinelai-acme-bootstrap"

cleanup() {
  docker rm -f "$acme_container" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[bootstrap-tls] Starting temporary HTTP-only Nginx for ACME challenge on ${NGINX_SERVER_NAME}..."
docker run -d --name "$acme_container" \
  -p 80:80 \
  -e "NGINX_SERVER_NAME=${NGINX_SERVER_NAME}" \
  -e "NGINX_ENVSUBST_FILTER=^NGINX_" \
  -v "$repo_root/infrastructure/nginx/nginx.acme.conf.template:/etc/nginx/templates/default.conf.template:ro" \
  -v "$repo_root/certbot/www:/var/www/certbot:ro" \
  nginx:stable-alpine >/dev/null

sleep 2

echo "[bootstrap-tls] Requesting certificate from Let's Encrypt..."
docker compose -f "$compose_file" run --rm --no-deps --entrypoint certbot certbot \
  certonly --webroot -w /var/www/certbot \
  -d "$NGINX_SERVER_NAME" \
  --email "$CERTBOT_EMAIL" \
  --agree-tos --no-eff-email --keep-until-expiring \
  "${staging_args[@]}"

cleanup
trap - EXIT

echo "[bootstrap-tls] Validating production Nginx configuration syntax..."
docker run --rm --network none \
  --add-host api:127.0.0.1 --add-host web:127.0.0.1 \
  -e "NGINX_SERVER_NAME=${NGINX_SERVER_NAME}" \
  -e "NGINX_ENVSUBST_FILTER=^NGINX_" \
  -v "$repo_root/infrastructure/nginx/nginx.prod.conf.template:/etc/nginx/templates/default.conf.template:ro" \
  -v "$repo_root/certbot/conf:/etc/letsencrypt:ro" \
  -v "$repo_root/certbot/www:/var/www/certbot:ro" \
  nginx:stable-alpine \
  sh -c '/docker-entrypoint.d/20-envsubst-on-templates.sh && nginx -t'

echo "[bootstrap-tls] Done. Certificates stored under certbot/conf/live/${NGINX_SERVER_NAME}/."
