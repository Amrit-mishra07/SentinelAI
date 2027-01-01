"""Atomic PDF generation; the scan completes only after the artifact is ready."""
import ast
from datetime import datetime, timezone
from html import escape
import json
import os
from pathlib import Path
import re
import sys
import tempfile

base_dir = Path(__file__).resolve().parents[3]
for relative in ("apps/aipcsr-api", "core/db-core", "core/observability"):
    sys.path.insert(0, str(base_dir / relative))
from celery import shared_task

_REPORT_ID_RE = re.compile(r"^[A-Za-z0-9_-]+$")
MAX_PDF_FINDINGS = max(1, int(os.getenv("MAX_PDF_FINDINGS", "500")))
MAX_PDF_HTML_BYTES = max(65536, int(os.getenv("MAX_PDF_HTML_BYTES", str(2 * 1024 * 1024))))
MAX_PDF_FIELD_CHARS = 8192


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _get_logger():
    try:
        from logger import StructuredLogger
        return StructuredLogger("sentinelai.worker.report")
    except ImportError:
        return None


def _safe_report_path(reports_dir: str, report_id: str) -> tuple[Path, Path]:
    if not isinstance(report_id, str) or not _REPORT_ID_RE.fullmatch(report_id):
        raise ValueError("Invalid report identifier")
    directory = Path(reports_dir).resolve()
    path = (directory / f"report_{report_id}.pdf").resolve()
    if not path.is_relative_to(directory):
        raise ValueError("Report path escapes REPORTS_DIR")
    return directory, path


def _analysis(value: str | None) -> dict:
    if not value:
        return {}
    try:
        parsed = json.loads(value)
    except (ValueError, TypeError):
        try:
            parsed = ast.literal_eval(value)
        except (ValueError, SyntaxError, MemoryError, RecursionError):
            return {}
    return parsed if isinstance(parsed, dict) else {}


def render_report(scan, repo, findings: list) -> str:
    """Escape every repository/AI value; enforce bounds; no external resources are accepted."""
    def text(value, max_chars: int = MAX_PDF_FIELD_CHARS):
        raw = str(value if value is not None else "—")
        if len(raw) > max_chars:
            raw = raw[:max_chars] + "\n...[truncated in PDF; view full text in SentinelAI]"
        return escape(raw)

    parts = ['<html><head><style>body{font-family:Helvetica;font-size:11px}pre{white-space:pre-wrap;font-size:9px}h2{margin-top:20px}</style></head><body>',
             '<h1>SentinelAI security assessment</h1>',
             f'<p>Repository: {text(repo.name, 256)}<br/>Branch: {text(scan.branch, 256)}<br/>Commit: {text(scan.commit_hash, 64)}</p>',
             f'<p>Total findings: {len(findings)}. This assessment covers the configured scanner rules only.</p>']
    if not findings:
        parts.append('<p>No findings were detected by the successfully completed configured scanners.</p>')
    byte_count = sum(len(p.encode("utf-8")) for p in parts)
    truncated_count = 0
    for idx, finding in enumerate(findings):
        if idx >= MAX_PDF_FINDINGS or byte_count >= MAX_PDF_HTML_BYTES:
            truncated_count = len(findings) - idx
            break
        severity = getattr(finding.severity, "value", finding.severity)
        analysis = _analysis(finding.ai_patch_code)
        section = "".join([
            f'<h2>{text(severity, 32)} · {text(finding.rule_id, 256)}</h2>',
            f'<p>{text(finding.file_path, 1024)}:{text(finding.line_number, 32)}</p>',
            f'<p>{text(finding.message, 2048)}</p>',
            f'<p>AI status: {text(analysis.get("status", "unavailable"), 64)}</p>',
            f'<p>{text(analysis.get("analysis", ""))}</p>',
            f'<pre>{text(analysis.get("fix", ""))}</pre>',
        ])
        parts.append(section)
        byte_count += len(section.encode("utf-8"))
    if truncated_count > 0:
        parts.append(
            f'<p><strong>Note:</strong> {truncated_count} additional finding(s) were omitted to keep PDF generation bounded. '
            'Review the complete paginated list in the SentinelAI web interface.</p>'
        )
    parts.append('</body></html>')
    return "".join(parts)


@shared_task(bind=True, soft_time_limit=180, time_limit=240)
def generate_report(self, report_id: str):
    from session import SessionLocal
    from app.config.settings import settings
    from app.models.report import Report
    from app.models.scan import Scan, ScanStatus
    from app.models.repository import Repository
    from app.models.vulnerability import Vulnerability
    from xhtml2pdf import pisa
    db = SessionLocal()
    temporary = None
    logger = _get_logger()
    try:
        directory, path = _safe_report_path(settings.REPORTS_DIR, report_id)
        report = db.query(Report).filter(Report.id == report_id).with_for_update().first()
        if not report:
            raise ValueError("Report not found")
        scan = db.query(Scan).filter(Scan.id == report.scan_id).first()
        if not scan:
            raise ValueError("Scan not found")
        repo = db.query(Repository).filter(Repository.id == scan.repository_id).first()
        if not repo:
            raise ValueError("Repository not found")
        if report.status == "ready" and path.is_file():
            return {"report_id": report_id, "status": "generated", "pdf_path": str(path)}
        scan.stage = "reporting"
        report.status = "pending"
        report.error_message = None
        self.update_state(state="PROGRESS", meta={"status": "reporting"})
        findings = db.query(Vulnerability).filter(Vulnerability.report_id == report_id).all()
        directory.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode="wb", suffix=".pdf", dir=directory, delete=False) as handle:
            temporary = handle.name
            outcome = pisa.CreatePDF(render_report(scan, repo, findings), dest=handle,
                                     link_callback=lambda uri, relative: (_ for _ in ()).throw(ValueError("External resources are disabled")))
            if outcome.err:
                raise RuntimeError("PDF rendering failed")
        if Path(temporary).stat().st_size == 0:
            raise RuntimeError("PDF rendering produced an empty artifact")
        os.replace(temporary, path)
        temporary = None
        report.status = "ready"
        scan.status = ScanStatus.COMPLETED
        scan.stage = "completed"
        scan.completed_at = _utc_now()
        scan.error_message = None
        from tasks.notification_task import enqueue_scan_notification
        notification = enqueue_scan_notification(db, scan, repo, report)
        db.commit()
        if notification:
            # The persisted outbox is recovered by beat if this dispatch fails.
            try:
                from tasks.notification_task import send_notification
                send_notification.delay(notification.id)
            except Exception as dispatch_error:
                if logger:
                    logger.log_error(
                        "notification_dispatch_deferred",
                        report_id=report_id,
                        notification_id=notification.id,
                        error_type=type(dispatch_error).__name__,
                    )
        return {"report_id": report_id, "status": "generated", "pdf_path": str(path)}
    except Exception as error:
        if logger:
            logger.log_error("generate_report_failed", report_id=report_id, error_type=type(error).__name__)
        try:
            db.rollback()
            report = db.query(Report).filter(Report.id == report_id).first()
            if report:
                report.status = "failed"
                report.error_message = str(error)[:1000]
                scan = db.query(Scan).filter(Scan.id == report.scan_id).first()
                if scan:
                    scan.status = ScanStatus.FAILED
                    scan.stage = "failed"
                    scan.error_message = "Report generation failed"
                    scan.completed_at = _utc_now()
                db.commit()
        except Exception as cleanup_error:
            if logger:
                logger.log_error("report_failure_persist_error", report_id=report_id, error_type=type(cleanup_error).__name__)
        raise
    finally:
        if temporary:
            Path(temporary).unlink(missing_ok=True)
        db.close()
