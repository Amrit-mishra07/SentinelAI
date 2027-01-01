#!/usr/bin/env bash
# Back up PostgreSQL (custom format dump) and the shared PDF reports volume.
# Store SECRETS_ENCRYPTION_KEY separately in a vault/KMS (never next to DB dumps).
# Usage:
#   BACKUP_DIR=/var/backups/sentinelai bash infrastructure/deployment/backup.sh
set -euo pipefail

repo_root="$(cd -- "$(dirname -- "$0")/../.." && pwd)"
cd "$repo_root"

compose_file="${COMPOSE_FILE:-$repo_root/docker-compose.prod.yml}"
backup_dir="${BACKUP_DIR:-$repo_root/backups}"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
retention_days="${BACKUP_RETENTION_DAYS:-14}"

mkdir -p "$backup_dir"
chmod 700 "$backup_dir"
umask 077

db_dump="$backup_dir/postgres_${timestamp}.dump"
reports_archive="$backup_dir/reports_${timestamp}.tar.gz"

echo "[backup] Dumping PostgreSQL database to ${db_dump}..."
docker compose -f "$compose_file" exec -T db \
  sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$db_dump"

if [[ ! -s "$db_dump" ]]; then
  echo "[backup] ERROR: PostgreSQL dump is empty." >&2
  exit 1
fi

echo "[backup] Archiving reports volume to ${reports_archive}..."
project_name="$(docker compose -f "$compose_file" config --format json | python3 -c 'import json,sys; print(json.load(sys.stdin)["name"])')"
reports_volume="${REPORTS_VOLUME:-${project_name}_reports}"
docker run --rm \
  -v "${reports_volume}:/reports:ro" \
  -v "${backup_dir}:/backup" \
  alpine:3.21 \
  tar -czf "/backup/$(basename "$reports_archive")" -C /reports .

echo "[backup] Pruning backups older than ${retention_days} days..."
find "$backup_dir" -maxdepth 1 -type f \( -name 'postgres_*.dump' -o -name 'reports_*.tar.gz' \) -mtime +"$retention_days" -delete

echo "[backup] Completed: ${db_dump} and ${reports_archive}"
