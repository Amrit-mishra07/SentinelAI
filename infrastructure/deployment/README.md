# Deployment Runbook (Docker Compose)

SentinelAI ships as a multi-service Docker Compose stack with isolated networks:

- **`edge`**: `nginx`, `web`, `api` (inbound `80`/`443` only; `api` also gets outbound HTTPS for GitHub OAuth).
- **`backend` (`internal: true`)**: `db`, `redis`, `migrate`, `api`, `worker`, `beat` (no direct internet or edge access).
- **`scanning` (`internal: true`)**: `worker`, `scanner` (credential-free, read-only scanner container with no egress).
- **`egress`**: `worker` (GitHub clone/PR, OpenAI, SMTP) and `certbot` (Let's Encrypt ACME).

## Recommended Hosting (v1)

- Single hardened Linux VM: **4 vCPU, 16 GB RAM, 80+ GB SSD**, Docker Engine + Compose v2.
- Inbound firewall: `80/tcp`, `443/tcp` (SSH restricted by IP/VPN/key only). Never expose `5432`, `6379`, `8000`, or `9000`.
- Outbound firewall: allow `github.com:443`, `api.openai.com:443`, and SMTP (`587`/`465`) for `worker` and ACME API (`443`) for `certbot`.

## Initial Production Setup

1. **Generate `.env` (`umask 077`)** from `.env.example` using distinct random values:
   ```bash
   umask 077
   python3 -c "import secrets; print(secrets.token_urlsafe(48))"          # JWT_SECRET
   python3 -c "import secrets; print(secrets.token_urlsafe(48))"          # SCANNER_SERVICE_TOKEN
   python3 -c "import base64,secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"  # SECRETS_ENCRYPTION_KEY
   python3 -c "import secrets; print(secrets.token_urlsafe(32))"          # POSTGRES_PASSWORD (URL-safe)
   python3 -c "import secrets; print(secrets.token_urlsafe(32))"          # REDIS_PASSWORD (URL-safe)
   ```
   Back up `SECRETS_ENCRYPTION_KEY` in a KMS/vault separately from database backups. Losing it permanently strands encrypted user tokens.
   Set `NGINX_SERVER_NAME=<domain>`, `PUBLIC_BASE_URL=https://<domain>`, `CORS_ORIGINS=["https://<domain>"]`, `DATABASE_URL`, and `IMAGE_TAG=<git-sha>`.

2. **Bootstrap Let's Encrypt TLS** (before starting `nginx`):
   ```bash
   NGINX_SERVER_NAME=app.example.com CERTBOT_EMAIL=ops@example.com \
     bash infrastructure/deployment/bootstrap_tls.sh
   ```
   Pass `--staging` first to verify DNS/ACME without hitting rate limits. Renewals run automatically in the `certbot` container and trigger `certbot-deploy-hook.sh` -> `infrastructure/nginx/reload-watcher.sh` (no Docker socket mount).

3. **Deploy**:
   ```bash
   bash infrastructure/deployment/deploy.sh
   ```
   This validates Compose and `nginx -t`, takes a pre-deploy backup if `db` is running, builds/pulls images, runs the one-shot `migrate` service (`alembic upgrade head`), starts all services with `--wait`, and runs smoke checks (`/health` on `scanner`, `/ready` on `api`, `/login` through HTTPS Nginx).

## Post-Deploy Verification

- Check TLS headers and HTTP→HTTPS `301` redirect: `curl -sSI https://<domain>/login`.
- Verify `certbot renew --dry-run`: `docker compose -f docker-compose.prod.yml exec certbot certbot renew --dry-run`.
- Run one authorized live scan against a dedicated test repository and download its PDF via `/api/report/{id}/download`.
- Confirm two distinct client IPs do not share a single `slowapi` rate-limit bucket.

## Backups, Monitoring & Rollback

- **Backups**: schedule `infrastructure/deployment/backup.sh` daily (cron/systemd timer) and sync `backups/` offsite with encryption (e.g., `restic` to S3/R2). Test `pg_restore` monthly against a disposable database.
- **Monitoring**: monitor `https://<domain>/login`, TLS expiry (<14 days), container restarts/health, disk & `/tmp` tmpfs usage, Redis `LLEN` across queues (`scans`, `ai`, `default`), `5xx` rate, and failed/stuck scan or notification outbox rows.
- **Rollback**: keep previous immutable `:<prev-sha>` images. Re-set `IMAGE_TAG=<prev-sha>` and run `bash infrastructure/deployment/deploy.sh --pull-only --skip-backup`. Prefer forward-fix migrations over destructive `alembic downgrade`; restore the pre-deploy `pg_dump` only if data was corrupted.
