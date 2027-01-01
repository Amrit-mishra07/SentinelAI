from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime, timedelta
from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.scan import Scan
from app.models.repository import Repository
from app.models.report import Report, SeverityLevel
from app.models.vulnerability import Vulnerability, PatchStatus

router = APIRouter()

@router.get("/metrics")
async def get_dashboard_metrics(user_id: str = Depends(get_current_user), db: Session = Depends(get_db)):
    # 1. Total Scans Today
    today = datetime.utcnow().date()
    scans_today = db.query(func.count(Scan.id)).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        func.date(Scan.created_at) == today
    ).scalar() or 0

    # 2. Total Vulnerabilities (for user's completed scans)
    total_vulns = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id
    ).scalar() or 0

    # 3. Critical Count
    critical_count = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        Vulnerability.severity == SeverityLevel.CRITICAL
    ).scalar() or 0

    # 4. Severity Distribution
    severity_distribution = {
        "critical": critical_count,
        "high": db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(Repository.owner_id == user_id, Vulnerability.severity == SeverityLevel.HIGH).scalar() or 0,
        "medium": db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(Repository.owner_id == user_id, Vulnerability.severity == SeverityLevel.MEDIUM).scalar() or 0,
        "low": db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(Repository.owner_id == user_id, Vulnerability.severity == SeverityLevel.LOW).scalar() or 0,
    }

    # 5. Patched Percentage
    total_patches = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        Vulnerability.patch_status == PatchStatus.PR_OPENED
    ).scalar() or 0
    patched_percentage = int((total_patches / total_vulns * 100)) if total_vulns > 0 else 0

    # 6. Timeline (last 30 days) — aggregated in two queries (no N+1 loop)
    severity_rank = {"low": 1, "medium": 2, "high": 3, "critical": 4}
    start_date = today - timedelta(days=29)
    start_dt = datetime.combine(start_date, datetime.min.time())

    scan_rows = (
        db.query(func.date(Scan.created_at), func.count(Scan.id))
        .join(Repository, Scan.repository_id == Repository.id)
        .filter(Repository.owner_id == user_id, Scan.created_at >= start_dt)
        .group_by(func.date(Scan.created_at))
        .all()
    )
    scans_by_day = {str(day)[:10]: count for day, count in scan_rows if day is not None}

    vuln_rows = (
        db.query(func.date(Vulnerability.created_at), Vulnerability.severity)
        .join(Report, Vulnerability.report_id == Report.id)
        .join(Scan, Report.scan_id == Scan.id)
        .join(Repository, Scan.repository_id == Repository.id)
        .filter(Repository.owner_id == user_id, Vulnerability.created_at >= start_dt)
        .group_by(func.date(Vulnerability.created_at), Vulnerability.severity)
        .all()
    )
    highest_by_day: dict[str, str] = {}
    for day, sev in vuln_rows:
        if day is None or sev is None:
            continue
        day_key = str(day)[:10]
        sev_str = str(getattr(sev, "value", sev)).lower()
        current = highest_by_day.get(day_key)
        if severity_rank.get(sev_str, 0) > severity_rank.get(current or "", 0):
            highest_by_day[day_key] = sev_str

    timeline = []
    for i in range(29, -1, -1):
        date_str = (today - timedelta(days=i)).isoformat()
        timeline.append({
            "date": date_str,
            "count": scans_by_day.get(date_str, 0),
            "severity": highest_by_day.get(date_str),
        })

    # Calculate trends compared to yesterday
    yesterday = today - timedelta(days=1)
    
    scans_yesterday = db.query(func.count(Scan.id)).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        func.date(Scan.created_at) == yesterday
    ).scalar() or 0
    scans_today_trend = scans_today - scans_yesterday

    vulns_today = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        func.date(Vulnerability.created_at) == today
    ).scalar() or 0
    vulns_yesterday = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        func.date(Vulnerability.created_at) == yesterday
    ).scalar() or 0
    vulns_trend = vulns_today - vulns_yesterday

    critical_today = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        Vulnerability.severity == SeverityLevel.CRITICAL,
        func.date(Vulnerability.created_at) == today
    ).scalar() or 0
    critical_yesterday = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        Vulnerability.severity == SeverityLevel.CRITICAL,
        func.date(Vulnerability.created_at) == yesterday
    ).scalar() or 0
    critical_trend = critical_today - critical_yesterday

    patches_today = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        Vulnerability.patch_status == PatchStatus.PR_OPENED,
        func.date(Vulnerability.created_at) == today
    ).scalar() or 0
    patches_yesterday = db.query(func.count(Vulnerability.id)).join(Report, Vulnerability.report_id == Report.id).join(Scan, Report.scan_id == Scan.id).join(Repository, Scan.repository_id == Repository.id).filter(
        Repository.owner_id == user_id,
        Vulnerability.patch_status == PatchStatus.PR_OPENED,
        func.date(Vulnerability.created_at) == yesterday
    ).scalar() or 0
    
    patched_pct_today = int((patches_today / vulns_today * 100)) if vulns_today > 0 else 0
    patched_pct_yesterday = int((patches_yesterday / vulns_yesterday * 100)) if vulns_yesterday > 0 else 0
    patched_pct_trend = patched_pct_today - patched_pct_yesterday

    return {
        "metrics": {
            "total_vulnerabilities": total_vulns,
            "critical_count": critical_count,
            "scans_today": scans_today,
            "patched_percentage": patched_percentage,
            "draft_prs_opened": total_patches
        },
        "trends": {
            "total_vulnerabilities": vulns_trend,
            "critical_count": critical_trend,
            "scans_today": scans_today_trend,
            "patched_percentage": patched_pct_trend
        },
        "severity_distribution": severity_distribution,
        "timeline": timeline
    }
