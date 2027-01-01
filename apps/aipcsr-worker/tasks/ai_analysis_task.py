"""Analyze persisted findings against their exact scanned source snapshots."""

import json
import os
import sys
import time

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded

base_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
for relative in ("apps/aipcsr-api", "core/db-core", "core/ai-core", "core/observability"):
    sys.path.insert(0, os.path.join(base_dir, relative))


def _get_logger():
    try:
        from logger import StructuredLogger
        return StructuredLogger("sentinelai.worker.ai")
    except ImportError:
        return None


def _deadline_seconds() -> int:
    try:
        value = int(os.getenv("AI_SCAN_DEADLINE_SECONDS", "600"))
    except ValueError:
        return 600
    return max(30, min(value, 840))


@shared_task(bind=True, soft_time_limit=900, time_limit=960)
def analyze_with_ai(self, report_id: str, scan_id: str) -> dict:
    """Persist explicit AI provenance, then hand off report generation."""
    from session import SessionLocal
    from app.config.settings import settings
    from app.models.vulnerability import Vulnerability
    from app.models.scan import Scan, ScanStatus
    from app.models.report import Report
    from app.models.repository import Repository
    from app.models.user import User
    from app.security.secrets import get_secret
    from providers.openai_provider import OpenAIProvider

    db = SessionLocal()
    logger = _get_logger()
    deadline = time.monotonic() + _deadline_seconds()
    skipped_for_time = 0
    try:
        scan = db.query(Scan).filter(Scan.id == scan_id).first()
        report = db.query(Report).filter(Report.id == report_id, Report.scan_id == scan_id).first()
        if not scan or not report:
            raise ValueError("Scan or report not found")
        if report.status == "ready":
            return {"report_id": report_id, "scan_id": scan_id, "status": "already_completed"}
        repository = db.query(Repository).filter(Repository.id == scan.repository_id).first()
        user = db.query(User).filter(User.id == repository.owner_id).first() if repository else None
        credential_error = None
        try:
            api_key = get_secret(user.openai_api_key) if user and user.openai_api_key else settings.OPENAI_API_KEY
        except ValueError:
            api_key = ""
            credential_error = "Saved OpenAI credential could not be decrypted; save the integration again"
        provider = OpenAIProvider(api_key=api_key)
        scan.stage = "analyzing"
        db.commit()
        self.update_state(state="PROGRESS", meta={"status": "analyzing"})
        vulnerabilities = db.query(Vulnerability).filter(Vulnerability.report_id == report_id).all()
        rank = {"critical": 0, "high": 1, "medium": 2, "low": 3}
        vulnerabilities.sort(key=lambda item: rank.get(getattr(item.severity, "value", item.severity), 3))
        limit = settings.MAX_AI_FINDINGS_PER_SCAN
        time_budget_hit = False
        for index, vuln in enumerate(vulnerabilities):
            data = {
                "file": vuln.file_path,
                "line": vuln.line_number,
                "issue": vuln.message,
                "rule_id": vuln.rule_id,
                "severity": vuln.severity.value if hasattr(vuln.severity, "value") else vuln.severity,
                "source_content": vuln.source_content,
                "source_context": vuln.source_context,
                "commit_hash": scan.commit_hash,
            }
            if time_budget_hit or (provider.api_key and index < limit and time.monotonic() >= deadline):
                time_budget_hit = True
                skipped_for_time += 1
                analysis = OpenAIProvider(api_key="").analyze_vulnerability(data)
                analysis["error"] = "AI analysis skipped because this scan reached its configured time budget"
            else:
                analyzer = provider if index < limit else OpenAIProvider(api_key="")
                try:
                    analysis = analyzer.analyze_vulnerability(data)
                except SoftTimeLimitExceeded:
                    time_budget_hit = True
                    skipped_for_time += 1
                    analysis = OpenAIProvider(api_key="").analyze_vulnerability(data)
                    analysis["error"] = "AI analysis skipped because this scan reached its configured time budget"
                if index >= limit and provider.api_key:
                    analysis["error"] = "AI analysis skipped because this scan reached its configured finding budget"
            if credential_error:
                analysis["error"] = credential_error
            vuln.ai_patch_code = json.dumps(analysis)
        scan.stage = "reporting"
        db.commit()
        from tasks.report_task import generate_report
        generate_report.delay(report_id)
        if logger:
            logger.log_event(
                "ai_analysis_complete",
                scan_id=scan_id,
                report_id=report_id,
                analysis_count=len(vulnerabilities),
                skipped_for_time=skipped_for_time,
            )
        return {
            "report_id": report_id,
            "scan_id": scan_id,
            "status": "awaiting_report",
            "analysis_count": len(vulnerabilities),
            "skipped_for_time": skipped_for_time,
        }
    except Exception as exc:
        if logger:
            logger.log_error("ai_analysis_failed", scan_id=scan_id, report_id=report_id, error_type=type(exc).__name__)
        try:
            db.rollback()
            scan = db.query(Scan).filter(Scan.id == scan_id).first()
            if scan:
                scan.status = ScanStatus.FAILED
                scan.stage = "failed"
                scan.error_message = "AI analysis or report dispatch failed; retry the scan"
            report = db.query(Report).filter(Report.id == report_id).first()
            if report:
                report.status = "failed"
                report.error_message = "AI analysis or report dispatch failed"
            db.commit()
        except Exception as cleanup_error:
            if logger:
                logger.log_error("ai_failure_persist_error", scan_id=scan_id, error_type=type(cleanup_error).__name__)
        raise
    finally:
        db.close()
