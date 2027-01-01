import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user
from app.dependencies.db import get_db
from app.models.report import Report
from app.models.repository import Repository
from app.models.scan import Scan
from app.models.vulnerability import Vulnerability
from app.schemas.repository import RepositoryCreate, RepositoryResponse

router = APIRouter()


@router.get("/list", response_model=list[RepositoryResponse])
async def list_repositories(user_id: str = Depends(get_current_user), db: Session = Depends(get_db)):
    repos = db.query(Repository).filter(Repository.owner_id == user_id).all()
    if not repos:
        return []
    vuln_counts = dict(
        db.query(Scan.repository_id, func.count(Vulnerability.id))
        .join(Report, Report.scan_id == Scan.id)
        .join(Vulnerability, Vulnerability.report_id == Report.id)
        .join(Repository, Scan.repository_id == Repository.id)
        .filter(Repository.owner_id == user_id)
        .group_by(Scan.repository_id)
        .all()
    )
    return [
        RepositoryResponse.model_validate(repo).model_copy(
            update={"total_vulnerabilities": vuln_counts.get(repo.id, 0)}
        )
        for repo in repos
    ]


@router.post("/connect", response_model=RepositoryResponse)
async def connect_repository(
    repo_data: RepositoryCreate,
    user_id: str = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Parse repo name from URL (e.g. https://github.com/owner/repo)
    existing = db.query(Repository).filter(Repository.owner_id == user_id, Repository.url == repo_data.url).first()
    if existing:
        return existing
    parts = repo_data.url.strip("/").split("/")
    if len(parts) < 2:
        raise HTTPException(status_code=400, detail="Invalid repository URL")

    repo_name = parts[-1]
    if repo_name.endswith(".git"):
        repo_name = repo_name[:-4]

    repo = Repository(
        id=str(uuid.uuid4()),
        name=repo_name,
        url=repo_data.url,
        owner_id=user_id,
        default_branch=repo_data.branch,
    )

    db.add(repo)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = db.query(Repository).filter(Repository.owner_id == user_id, Repository.url == repo_data.url).first()
        if existing:
            return existing
        raise HTTPException(status_code=409, detail="Repository could not be connected due to a conflict") from exc
    db.refresh(repo)

    return repo
