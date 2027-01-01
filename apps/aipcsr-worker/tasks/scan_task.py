"""Repository-to-findings pipeline. Failed scans never substitute demonstration data."""
from datetime import datetime, timezone
from pathlib import Path
import sys
import uuid

base_dir = Path(__file__).resolve().parents[3]
for relative in ("apps/aipcsr-api", "core/db-core", "core/scanner-core", "core/observability"):
    sys.path.insert(0, str(base_dir / relative))

from celery import shared_task


def _utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _get_logger():
    try:
        from logger import StructuredLogger
        return StructuredLogger("sentinelai.worker.scan")
    except ImportError:
        return None


def _source_path(root: Path, raw: str) -> Path:
    if raw.startswith("/scan/"):
        raw = raw[len("/scan/"):]
    candidate = Path(raw)
    if not candidate.is_absolute():
        candidate = root / candidate
    if candidate.is_symlink():
        raise ValueError("Scanner returned a symlink")
    resolved = candidate.resolve()
    resolved.relative_to(root.resolve())
    return resolved


def _context_snippet(content: str, line_number: int | None, window: int = 15) -> str:
    """Extract a bounded line window around the finding instead of duplicating the whole file."""
    lines = content.splitlines(keepends=True)
    if not lines:
        return ""
    if isinstance(line_number, int) and line_number > 0:
        start = max(0, line_number - 1 - window)
        end = min(len(lines), line_number + window)
        return "".join(lines[start:end])[:4096]
    return "".join(lines[:40])[:4096]


def _read_source(path: Path, line_number: int | None = None) -> tuple[str | None, str | None]:
    if path.name.startswith(".env") or path.suffix in {".pem", ".key", ".p12", ".pfx"}:
        return None, None
    if not path.is_file() or path.stat().st_size > 128 * 1024:
        return None, None
    try:
        content = path.read_bytes().decode("utf-8")
        if "\x00" in content:
            return None, None
        return content, _context_snippet(content, line_number)
    except (OSError, UnicodeError):
        return None, None


@shared_task(bind=True, soft_time_limit=600, time_limit=660)
def scan_repository(self, scan_id: str, repository_url: str):
    from session import SessionLocal
    from app.models.scan import Scan, ScanStatus
    from app.models.report import Report, SeverityLevel
    from app.models.repository import Repository
    from app.models.vulnerability import Vulnerability
    from app.models.user import User
    from app.services.github_credentials import get_github_token
    from orchestrator import ScannerOrchestrator
    from repo_cloner import RepoCloner
    from tasks.ai_analysis_task import analyze_with_ai

    db = SessionLocal()
    cloner = RepoCloner()
    logger = _get_logger()
    try:
        scan = db.query(Scan).filter(Scan.id == scan_id).first()
        if not scan:
            raise ValueError("Scan not found")
        claimed = db.query(Scan).filter(Scan.id == scan_id, Scan.status == ScanStatus.PENDING).update(
            {Scan.status: ScanStatus.SCANNING, Scan.stage: "cloning", Scan.started_at: _utc_now()},
            synchronize_session=False)
        db.commit()
        if not claimed:
            return {"scan_id": scan_id, "status": "already_started"}
        db.refresh(scan)
        repo = db.query(Repository).filter(Repository.id == scan.repository_id).first()
        if not repo or repo.url != repository_url:
            raise ValueError("Scan repository does not match the saved repository")
        user = db.query(User).filter(User.id == repo.owner_id).first()
        token = get_github_token(user, db) if user and user.github_token else None
        # Persist any rotated OAuth refresh token before external clone can fail/roll back.
        repo_url = repo.url
        branch = scan.branch
        requested_commit = getattr(scan, "requested_commit", None)
        db.commit()
        self.update_state(state="PROGRESS", meta={"status": "cloning"})
        directory = cloner.clone(repo_url, branch, token)
        commit_hash = cloner.commit_hash(directory)
        scan = db.query(Scan).filter(Scan.id == scan_id).first()
        if not scan:
            raise ValueError("Scan was deleted while cloning")
        scan.commit_hash = commit_hash
        if requested_commit and scan.commit_hash != requested_commit:
            raise ValueError("Repository branch changed after the GitHub event; scan the current commit again")
        scan.stage = "scanning"
        db.commit()
        self.update_state(state="PROGRESS", meta={"status": "scanning"})
        results = ScannerOrchestrator().scan(directory)
        scan.engine_results = {
            name: {k: v for k, v in outcome.items() if k != "vulnerabilities"}
            for name, outcome in results["engines_results"].items()
        }
        db.commit()
        if results.get("status") != "success":
            raise RuntimeError("; ".join(results.get("failures", ["Scanner execution failed"]))[:2000])

        root = Path(directory).resolve()
        findings = []
        seen = set()
        for finding in results["vulnerabilities"]:
            path = _source_path(root, finding["file"])
            relative = path.relative_to(root).as_posix()
            severity = finding.get("severity", "low").lower()
            if severity not in {"critical", "high", "medium", "low"}:
                severity = "low"
            rule_id = finding.get("rule_id") or finding.get("engine", "unknown")
            key = (relative, finding.get("line"), rule_id, finding.get("engine"))
            if key in seen:
                continue
            seen.add(key)
            findings.append((finding, path, relative, severity, rule_id))
        rank = {"critical": 4, "high": 3, "medium": 2, "low": 1}
        highest = max((f[3] for f in findings), key=lambda value: rank[value], default=None)
        report = Report(id=str(uuid.uuid4()), scan_id=scan_id, vulnerabilities_count=len(findings),
                        severity=SeverityLevel(highest) if highest else None, status="pending")
        db.add(report)
        file_cache: dict[Path, str | None] = {}
        for finding, path, relative, severity, rule_id in findings:
            if path not in file_cache:
                content, _ = _read_source(path)
                file_cache[path] = content
            content = file_cache[path]
            line_number = finding.get("line")
            context = _context_snippet(content, line_number) if content is not None else None
            db.add(Vulnerability(id=str(uuid.uuid4()), report_id=report.id, rule_id=rule_id,
                                 message=finding.get("issue", "Security finding"), file_path=relative,
                                 line_number=line_number, severity=SeverityLevel(severity),
                                 source_content=content, source_context=context))
        repo = db.query(Repository).filter(Repository.id == scan.repository_id).first()
        if repo:
            repo.last_scan_at = _utc_now()
            repo.last_scan_severity = highest
        scan.stage = "analyzing"
        db.commit()
        analyze_with_ai.delay(report.id, scan_id)
        if logger:
            logger.log_event("scan_complete_awaiting_ai", scan_id=scan_id, report_id=report.id, findings=len(findings))
        return {"scan_id": scan_id, "status": "scanning_complete_awaiting_ai",
                "report_id": report.id, "vulnerabilities_found": len(findings)}
    except Exception as error:
        if logger:
            logger.log_error("scan_repository_failed", scan_id=scan_id, error_type=type(error).__name__)
        try:
            db.rollback()
            scan = db.query(Scan).filter(Scan.id == scan_id).first()
            if scan:
                scan.status = ScanStatus.FAILED
                scan.stage = "failed"
                scan.completed_at = _utc_now()
                scan.error_message = str(error)[:2000]
                report = db.query(Report).filter(Report.scan_id == scan_id).first()
                if report and report.status != "ready":
                    report.status = "failed"
                    report.error_message = "Scan pipeline failed before report completion"
                db.commit()
        except Exception as cleanup_error:
            if logger:
                logger.log_error("scan_failure_persist_error", scan_id=scan_id, error_type=type(cleanup_error).__name__)
        raise
    finally:
        cloner.cleanup_all()
        db.close()
