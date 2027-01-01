#!/bin/sh
# Invoked by Certbot --deploy-hook only when a certificate is renewed.
# Signals the Nginx container's reload-watcher.sh via a shared volume file
# (no Docker socket mount required).
set -eu

reload_dir="/var/lib/certbot-reload"
mkdir -p "$reload_dir"
tmp_file="$(mktemp "$reload_dir/.trigger.XXXXXX")"
date -u +"%Y-%m-%dT%H:%M:%SZ" > "$tmp_file"
chmod 644 "$tmp_file"
mv "$tmp_file" "$reload_dir/trigger"
