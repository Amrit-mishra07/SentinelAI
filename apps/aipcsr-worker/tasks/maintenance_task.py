"""Worker maintenance: orphan temp checkout cleanup and stale job reaping."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time

from celery import shared_task

root = Path(__file__).resolve().parents[3]
for relative in ("apps/aipcsr-api", "core/db-core", "core/observability"):
    sys.path.insert(0, str(root / relative))

TEMP_PREFIXES = ("sentinel_scan_", "sentinel_git_", "sentinel_patch_validation_")


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _get_logger():
    try:
        from logger import StructuredLogger
        return StructuredLogger("sentinelai.worker.maintenance")
    except ImportError:
        return None


def cleanup_stale_temp_dirs(max_age_seconds: int = 1800, temp_root: str | None = None) -> int:
    """Remove orphaned clone/validation directories left behind after SIGKILL or OOM."""
    base = Path(temp_root or tempfile.gettempdir())
    cutoff = time.time() - max(max_age_seconds, 0)
    removed = 0
    if not base.is_dir():
        return 0
    for entry in base.iterdir():
        if not entry.name.startswith(TEMP_PREFIXES):
            continue
        try:
            if entry.is_symlink() or not entry.is_dir():
                continue
            if entry.stat().st_mtime > cutoff:
                continue
            shutil.rmtree(entry, ignore_errors=True)
            removed += 1
        except OSError:
            continue
    return removed


def _parse_iso(value: object) -> datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is not None:
        parsed = parsed.astimezone(timezone.utc).replace(tzinfo=None)
    return parsed


@shared_task(soft_time_limit=120, time_limit=150)
def reap_stale_jobs() -> dict:
    """Fail scans/patches abandoned by crashed workers and sweep stale temp checkouts."""
    from session import SessionLocal
    from app.models.scan import Scan, ScanStatus
    from app.models.report import Report
    from app.models.vulnerability import Vulnerability, PatchStatus

    stale_scan_seconds = max(300, int(os.getenv("STALE_SCAN_SECONDS", "1800")))
    stale_patch_seconds = max(300, int(os.getenv("STALE_PATCH_SECONDS", "1200")))
    temp_age_seconds = max(300, int(os.getenv("TEMP_CLEANUP_AGE_SECONDS", "1800")))

    removed_dirs = cleanup_stale_temp_dirs(max_age_seconds=temp_age_seconds)
    now = _utc_now()
    scan_cutoff = now - timedelta(seconds=stale_scan_seconds)
    patch_cutoff = now - timedelta(seconds=stale_patch_seconds)
    reaped_scans = 0
    reaped_patches = 0

    db = SessionLocal()
    try:
        scanning = db.query(Scan).filter(Scan.status == ScanStatus.SCANNING).limit(200).all()
        for scan in scanning:
            last_activity = scan.started_at or scan.updated_at or scan.created_at
            if last_activity and last_activity < scan_cutoff:
                scan.status = ScanStatus.FAILED
                scan.stage = "failed"
                scan.completed_at = now
                scan.error_message = "Scan timed out or worker stopped before completion; retry the scan"
                report = db.query(Report).filter(Report.scan_id == scan.id).first()
                if report and report.status != "ready":
                    report.status = "failed"
                    report.error_message = "Scan timed out before report completion"
                reaped_scans += 1

        validating = db.query(Vulnerability).filter(
            Vulnerability.patch_status == PatchStatus.VALIDATING
        ).limit(200).all()
        for vuln in validating:
            try:
                data = json.loads(vuln.ai_patch_code or "{}")
            except (ValueError, TypeError):
                data = {}
            validation = data.get("validation") if isinstance(data, dict) else None
            started_at = _parse_iso(validation.get("started_at")) if isinstance(validation, dict) else None
            if started_at and started_at < patch_cutoff:
                error = "Patch validation timed out or worker stopped; retry patch generation"
                vuln.patch_status = PatchStatus.FAILED
                vuln.patch_error = error
                if isinstance(data, dict):
                    data["validation"] = {"status": "failed", "checks": [], "error": error}
                    vuln.ai_patch_code = json.dumps(data)
                reaped_patches += 1

        db.commit()
    finally:
        db.close()

    logger = _get_logger()
    if logger and (reaped_scans or reaped_patches or removed_dirs):
        logger.log_event(
            "reap_stale_jobs",
            reaped_scans=reaped_scans,
            reaped_patches=reaped_patches,
            removed_temp_dirs=removed_dirs,
        )
    return {
        "reaped_scans": reaped_scans,
        "reaped_patches": reaped_patches,
        "removed_temp_dirs": removed_dirs,
    }
