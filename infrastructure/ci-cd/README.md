# CI/CD Workflows

Automated pipelines live in `.github/workflows/`:

- **`test.yml`**: Runs on pushes/PRs to `main` and manual dispatch.
  - `backend`: PostgreSQL 16 + Redis 7 services, pinned scanner tooling (`bandit`, `semgrep`, `eslint`), `run_ci_tests.sh`, Alembic idempotence check, and `pip-audit` advisory check.
  - `frontend`: `npm ci`, `npm audit --audit-level=moderate`, `npm test`, `typecheck`, `lint`, and production build (`NEXT_PUBLIC_API_URL=/api`).
  - `container-images`: builds production API, worker, and standalone frontend images; verifies non-root imports (`UID 10001`), credential-free/network-none `scanner_probe.py`, frontend startup, `docker compose -f docker-compose.prod.yml config --quiet`, and `nginx -t` on the rendered `nginx.prod.conf.template`.
- **`live-public-scan.yml`**: Manual dispatch (or workflow-change PR) running an end-to-end public GitHub scan through a fresh Compose stack and verifying the downloaded PDF report.

Helper scripts in this directory:
- `scanner_probe.py`: verifies the isolated scanner container without credentials or network access.
- `live_scan.py`: exercises register -> connect -> scan -> PDF download through the HTTP API with redacted CI failure output.
- `full_stack_fixture.py`: disposable controlled local Git fixture for full-stack testing without external AI/SMTP credentials.
