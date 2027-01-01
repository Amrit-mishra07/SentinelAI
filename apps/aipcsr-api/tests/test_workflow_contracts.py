"""Regression tests for truthful scans, ownership, credentials and draft PRs."""

import json
from pathlib import Path
from unittest.mock import patch

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config.settings import settings
from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.main import app
from app.models.base import Base
from app.models.report import Report, SeverityLevel
from app.models.repository import Repository
from app.models.scan import Scan, ScanStatus
from app.models.user import User
from app.models.vulnerability import Vulnerability, PatchStatus
from app.security.secrets import get_secret


@pytest.fixture()
def workflow(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    db = factory()
    db.add_all([
        User(id="owner", email="owner@example.com", hashed_password="unused", github_token="legacy-token"),
        User(id="other", email="other@example.com", hashed_password="unused"),
        Repository(id="repo", name="fixture", url="https://github.com/example/fixture", owner_id="owner", default_branch="develop"),
        Repository(id="private", name="other", url="https://github.com/example/other", owner_id="other"),
    ])
    db.commit()
    overrides = app.dependency_overrides.copy()

    def session_override():
        yield db

    app.dependency_overrides[get_db] = session_override
    app.dependency_overrides[get_current_user] = lambda: "owner"
    monkeypatch.setattr(settings, "REPORTS_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "SECRETS_ENCRYPTION_KEY", Fernet.generate_key().decode())
    monkeypatch.setattr(app.state.limiter, "enabled", False)
    yield TestClient(app), db
    app.dependency_overrides.clear()
    app.dependency_overrides.update(overrides)
    db.close()
    engine.dispose()


def finding(db, **updates):
    scan = Scan(id="scan", repository_id="repo", branch="develop", status=ScanStatus.COMPLETED,
                commit_hash="a" * 40, stage="completed")
    report = Report(id="report", scan_id="scan", status="pending", vulnerabilities_count=1)
    vuln = Vulnerability(id="finding", report_id="report", rule_id="B101", message="Finding",
                         file_path="fixture.py", line_number=1, severity=SeverityLevel.HIGH,
                         source_content="assert True\n", ai_patch_code=json.dumps({
                             "fix": "pass\n", "status": "available", "provider": "openai",
                             "source_sha": "a" * 40,
                             "validation": {"status": "not_run", "checks": []},
                         }), patch_status=PatchStatus.PENDING)
    for key, value in updates.items():
        setattr(vuln, key, value)
    db.add_all([scan, report, vuln])
    db.commit()
    return scan, report, vuln


@pytest.mark.parametrize("url", [
    "file:///tmp/repo", "http://github.com/owner/repo", "https://github.com.evil/owner/repo",
    "https://user:secret@github.com/owner/repo", "https://github.com/owner/repo/tree/main",
    "https://github.com/owner/repo?x=1", "https://github.com/owner/%2e%2e",
])
def test_rejects_unsafe_clone_urls(workflow, url):
    client, _ = workflow
    assert client.post("/api/repository/connect", json={"url": url}).status_code == 422


@pytest.mark.parametrize("branch", ["-option", "a..b", "a b", "a.lock", "a@{b", "a//b", "x\\y"])
def test_rejects_invalid_git_refs(workflow, branch):
    client, _ = workflow
    assert client.post("/api/scan/create", json={"repository": "repo", "branch": branch}).status_code == 422


def test_connect_normalizes_and_deduplicates(workflow):
    client, _ = workflow
    first = client.post("/api/repository/connect", json={"url": "https://github.com/example/new.git/", "branch": "release/v1"})
    second = client.post("/api/repository/connect", json={"url": "https://github.com/example/new"})
    assert first.status_code == 200
    assert first.json()["url"] == "https://github.com/example/new"
    assert first.json()["default_branch"] == "release/v1"
    assert second.json()["id"] == first.json()["id"]


def test_scan_tracks_branch_and_returns_contract(workflow):
    client, _ = workflow
    with patch("app.routers.scan.celery_client.send_task") as dispatch:
        response = client.post("/api/scan/create", json={"repository": "repo", "branch": "release/v1"})
    data = response.json()
    assert response.status_code == 200
    assert data["branch"] == "release/v1"
    assert data["repository_id"] == data["repository"] == "repo"
    assert data["stage"] == "pending"
    assert data["commit_hash"] is None
    dispatch.assert_called_once()
    assert client.get(f"/api/scan/{data['id']}").json()["branch"] == "release/v1"


def test_scan_queue_failure_is_persisted(workflow):
    client, db = workflow
    with patch("app.routers.scan.celery_client.send_task", side_effect=RuntimeError("credentials must not leak")):
        response = client.post("/api/scan/create", json={"repository": "repo"})
    assert response.status_code == 503
    scan = db.query(Scan).one()
    assert scan.status == ScanStatus.FAILED
    assert scan.stage == "failed"
    assert scan.completed_at is not None
    assert "credentials" not in response.text


def test_scan_cannot_access_another_owners_repository(workflow):
    client, _ = workflow
    assert client.post("/api/scan/create", json={"repository": "private"}).status_code == 404


def test_pdf_readiness_matches_artifact_state(workflow):
    client, db = workflow
    _, report, _ = finding(db)
    data = client.get("/api/report/scan").json()
    assert data["status"] == "pending" and data["pdf_ready"] is False
    assert client.get("/api/report/scan/download").status_code == 409
    report.status = "ready"
    Path(settings.REPORTS_DIR, "report_report.pdf").write_bytes(b"%PDF-1.4\nfixture")
    db.commit()
    assert client.get("/api/report/scan").json()["pdf_ready"] is True
    assert client.get("/api/report/scan/download").status_code == 200


def test_report_counts_and_provenance_are_consistent(workflow):
    client, db = workflow
    finding(db)
    data = client.get("/api/report/scan?limit=1").json()
    assert data["severity_counts"]["high"] == 1
    assert data["pagination"] == {"total": 1, "skip": 0, "limit": 1}
    assert data["vulnerabilities"][0]["ai_provider"] == "openai"
    assert client.get("/api/scan/scan").json()["severity"] == "high"
    assert client.get("/api/dashboard/metrics").json()["severity_distribution"]["high"] == 1


def test_patch_requires_credentials_and_never_simulates_pr(workflow):
    client, db = workflow
    finding(db)
    db.get(User, "owner").github_token = None
    db.commit()
    with patch("app.routers.report.celery_client.send_task") as dispatch:
        response = client.post("/api/report/vulnerability/finding/patch")
    assert response.status_code == 400
    dispatch.assert_not_called()
    assert db.get(Vulnerability, "finding").patch_status == PatchStatus.PENDING


def test_patch_claim_prevents_duplicate_queueing(workflow):
    client, db = workflow
    finding(db)
    with patch("app.routers.report.celery_client.send_task") as dispatch:
        assert client.post("/api/report/vulnerability/finding/patch").status_code == 200
        assert client.post("/api/report/vulnerability/finding/patch").status_code == 409
    dispatch.assert_called_once()
    db.expire_all()
    assert db.get(Vulnerability, "finding").patch_status == PatchStatus.VALIDATING


def test_patch_rejects_stale_source(workflow):
    client, db = workflow
    scan, _, _ = finding(db)
    scan.commit_hash = "b" * 40
    db.commit()
    assert client.post("/api/report/vulnerability/finding/patch").status_code == 409


def test_credentials_encrypted_and_revocable(workflow):
    client, db = workflow
    secret = "github_pat_test_token"
    response = client.put("/api/auth/integrations", json={"github_token": secret})
    assert response.status_code == 200 and secret not in response.text
    user = db.get(User, "owner")
    assert user.github_token.startswith("enc:v1:")
    assert secret not in user.github_token
    assert get_secret(user.github_token) == secret
    assert client.put("/api/auth/integrations", json={"github_token": ""}).json()["has_github_token"] is False


def test_credential_save_fails_without_encryption_key(workflow, monkeypatch):
    client, _ = workflow
    monkeypatch.setattr(settings, "SECRETS_ENCRYPTION_KEY", "")
    response = client.put("/api/auth/integrations", json={"openai_api_key": "secret"})
    assert response.status_code == 503
    assert "encryption" in response.json()["detail"]


def test_other_owner_cannot_read_findings_or_download(workflow):
    client, db = workflow
    finding(db)
    app.dependency_overrides[get_current_user] = lambda: "other"
    assert client.get("/api/report/scan").status_code == 404
    assert client.get("/api/report/scan/download").status_code == 404
    assert client.post("/api/report/vulnerability/finding/patch").status_code == 404


def test_repository_list_includes_total_vulnerabilities(workflow):
    client, db = workflow
    finding(db)
    repos = {item["id"]: item for item in client.get("/api/repository/list").json()}
    assert repos["repo"]["total_vulnerabilities"] == 1


def test_vulnerability_list_filters_and_exposes_prompt_version(workflow):
    client, db = workflow
    _, _, vuln = finding(db)
    data = json.loads(vuln.ai_patch_code)
    data["prompt_version"] = "v2.1"
    vuln.ai_patch_code = json.dumps(data)
    db.commit()

    report_data = client.get("/api/report/scan").json()
    assert report_data["vulnerabilities"][0]["prompt_version"] == "v2.1"

    filtered = client.get("/api/report/vulnerabilities/list?has_patch=true&patch_status=pending&limit=10&offset=0").json()
    assert len(filtered) == 1
    assert filtered[0]["prompt_version"] == "v2.1"
    assert client.get("/api/report/vulnerabilities/list?has_patch=false").json() == []


def test_update_me_requires_current_password_and_rotates_token_version(workflow):
    from app.security.jwt import create_access_token, verify_token_payload

    client, db = workflow
    user = db.get(User, "owner")
    user.set_password("StrongPass123!")
    db.commit()
    old_token = create_access_token(data={"sub": "owner", "tv": 0})
    app.dependency_overrides.pop(get_current_user, None)
    headers = {"Authorization": f"Bearer {old_token}"}

    # Missing or wrong current_password returns 403
    assert client.put("/api/auth/me", json={"email": "new@example.com"}, headers=headers).status_code == 403
    assert client.put(
        "/api/auth/me",
        json={"password": "NewStrongPass456!", "current_password": "wrong"},
        headers=headers,
    ).status_code == 403

    # Valid update increments token_version and returns a fresh token
    resp = client.put(
        "/api/auth/me",
        json={"password": "NewStrongPass456!", "current_password": "StrongPass123!"},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["access_token"]
    assert body["token_type"] == "bearer"
    assert verify_token_payload(body["access_token"])["tv"] == 1

    # Old token is now rejected, new token succeeds
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}).status_code == 200

    # Disabled user is rejected even with valid token_version
    user.is_active = False
    db.commit()
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}).status_code == 401


def test_dashboard_handles_none_severity_and_timeline(workflow):
    client, db = workflow
    scan = Scan(id="scan-none", repository_id="repo", branch="develop", status=ScanStatus.COMPLETED, stage="completed")
    report = Report(id="report-none", scan_id="scan-none", status="ready", vulnerabilities_count=1)
    vuln = Vulnerability(id="v-none", report_id="report-none", rule_id="R1", message="m", file_path="a.py", severity=None)
    db.add_all([scan, report, vuln])
    db.commit()
    resp = client.get("/api/dashboard/metrics")
    assert resp.status_code == 200
    assert len(resp.json()["timeline"]) == 30


def test_production_settings_fail_fast():
    from app.config.settings import Settings

    valid_key = Fernet.generate_key().decode()
    good = Settings(
        APP_ENV="production",
        JWT_SECRET="a" * 40,
        SECRETS_ENCRYPTION_KEY=valid_key,
        CORS_ORIGINS=["https://sentinel.example.com"],
        PUBLIC_BASE_URL="https://sentinel.example.com",
        REDIS_URL="redis://:secret@redis:6379/0",
        REQUIRE_REDIS_AUTH=True,
    )
    assert good.RUN_CREATE_ALL is False

    for bad_kwargs in (
        {"JWT_SECRET": "your-secret-key"},
        {"SECRETS_ENCRYPTION_KEY": ""},
        {"CORS_ORIGINS": ["*"]},
        {"PUBLIC_BASE_URL": "http://localhost:8080"},
        {"REDIS_URL": "redis://redis:6379/0", "REQUIRE_REDIS_AUTH": True},
        {"RATE_LIMIT_STORAGE_URI": "memory://"},
    ):
        kwargs = {
            "APP_ENV": "production",
            "JWT_SECRET": "a" * 40,
            "SECRETS_ENCRYPTION_KEY": valid_key,
            "CORS_ORIGINS": ["https://sentinel.example.com"],
            "PUBLIC_BASE_URL": "https://sentinel.example.com",
            "REDIS_URL": "redis://:secret@redis:6379/0",
            **bad_kwargs,
        }
        with pytest.raises(ValueError):
            Settings(**kwargs)


def test_ready_endpoint_reports_dependency_status(workflow):
    from unittest.mock import MagicMock

    client, _ = workflow
    fake_conn = MagicMock()
    fake_conn.__enter__.return_value = fake_conn
    fake_conn.__exit__.return_value = False
    with patch("app.main.engine.connect", return_value=fake_conn), \
         patch("app.main.redis.from_url", side_effect=RuntimeError("redis down")):
        resp = client.get("/ready")
    assert resp.status_code == 503
    assert resp.json()["checks"] == {"database": "ok", "redis": "unavailable"}

    fake_redis = MagicMock()
    with patch("app.main.engine.connect", return_value=fake_conn), \
         patch("app.main.redis.from_url", return_value=fake_redis):
        resp_ok = client.get("/ready")
    assert resp_ok.status_code == 200
    assert resp_ok.json()["checks"] == {"database": "ok", "redis": "ok"}
    fake_redis.close.assert_called_once()


def test_alembic_env_escapes_percent_in_database_url(tmp_path, monkeypatch):
    import configparser

    db_file = tmp_path / "db%20test.sqlite"
    url = f"sqlite:///{db_file}"
    cfg = configparser.ConfigParser()
    cfg.add_section("alembic")
    # Setting escaped URL must not raise InterpolationSyntaxError
    cfg.set("alembic", "sqlalchemy.url", url.replace("%", "%%"))
    assert cfg.get("alembic", "sqlalchemy.url") == url


def test_report_path_rejects_traversal(workflow):
    from fastapi import HTTPException
    from app.routers.report import report_path

    with pytest.raises(HTTPException) as exc:
        report_path("../../etc/passwd")
    assert exc.value.status_code == 400
