#!/bin/sh
# Spawned from /docker-entrypoint.d/99-reload-watcher.sh inside the Nginx container.
# Reloads Nginx when certbot writes a new value to the shared reload trigger file,
# avoiding any Docker socket mount.
set -eu

TRIGGER_FILE="${CERTBOT_RELOAD_TRIGGER:-/var/lib/certbot-reload/trigger}"
POLL_INTERVAL="${CERTBOT_RELOAD_POLL_SECONDS:-30}"

watch_trigger() {
    trap 'exit 0' TERM INT
    last_seen=""
    if [ -f "$TRIGGER_FILE" ]; then
        last_seen="$(cat "$TRIGGER_FILE" 2>/dev/null || true)"
    fi
    while :; do
        sleep "$POLL_INTERVAL" &
        wait "$!" || true
        if [ -f "$TRIGGER_FILE" ]; then
            current="$(cat "$TRIGGER_FILE" 2>/dev/null || true)"
            if [ -n "$current" ] && [ "$current" != "$last_seen" ]; then
                echo "[reload-watcher] Certbot trigger updated; validating Nginx config..."
                if nginx -t; then
                    if nginx -s reload; then
                        last_seen="$current"
                        echo "[reload-watcher] Nginx reloaded with renewed certificates."
                    else
                        echo "[reload-watcher] ERROR: nginx -s reload failed; will retry." >&2
                    fi
                else
                    echo "[reload-watcher] ERROR: nginx -t failed; refusing to reload." >&2
                fi
            fi
        fi
    done
}

watch_trigger &
