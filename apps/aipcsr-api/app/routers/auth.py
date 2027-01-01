from fastapi import APIRouter, HTTPException, status, Depends, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from datetime import timedelta
from app.schemas.user import (
    UserLogin,
    UserCreate,
    UserResponse,
    UserUpdate,
    UserUpdateResponse,
    IntegrationsUpdate,
    IntegrationsResponse,
)
from app.security.jwt import create_access_token
from app.config.settings import settings
from app.dependencies.db import get_db
from app.services.auth_service import authenticate_user, register_user
from app.dependencies.auth import get_current_user
from app.models.user import User
from app.limiter import limiter
from app.security.secrets import encrypt_secret

router = APIRouter()


@router.post("/login")
@limiter.limit("10/minute")
async def login(request: Request, user: UserLogin, db: Session = Depends(get_db)):
    db_user = authenticate_user(db, user)
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": db_user.id, "tv": db_user.token_version or 0},
        expires_delta=access_token_expires,
    )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": UserResponse.model_validate(db_user),
    }


@router.post("/register")
@limiter.limit("10/minute")
async def register(request: Request, user: UserCreate, db: Session = Depends(get_db)):
    new_user = register_user(db, user)
    return {
        "message": "User registered successfully",
        "user": UserResponse.model_validate(new_user),
    }


@router.get("/me", response_model=UserResponse)
async def get_me(user_id: str = Depends(get_current_user), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.put("/me", response_model=UserUpdateResponse)
@limiter.limit("10/minute")
async def update_me(
    request: Request,
    update_data: UserUpdate,
    user_id: str = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    changing_email = update_data.email is not None and update_data.email != user.email
    changing_password = update_data.password is not None

    if changing_email or changing_password:
        if not update_data.current_password or not user.verify_password(update_data.current_password):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Current password is required and must be valid",
            )

    if changing_email:
        conflict = db.query(User).filter(User.email == update_data.email, User.id != user.id).first()
        if conflict:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
        user.email = update_data.email

    if changing_password:
        user.set_password(update_data.password)

    new_access_token: str | None = None
    if changing_email or changing_password:
        user.token_version = (user.token_version or 0) + 1

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered") from exc
    db.refresh(user)

    if changing_email or changing_password:
        new_access_token = create_access_token(
            data={"sub": user.id, "tv": user.token_version or 0},
            expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
        )

    return UserUpdateResponse(
        id=user.id,
        email=user.email,
        access_token=new_access_token,
        token_type="bearer" if new_access_token else None,
    )


@router.get("/integrations", response_model=IntegrationsResponse)
async def get_integrations(user_id: str = Depends(get_current_user), db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {
        "has_github_token": bool(user.github_token),
        "has_openai_key": bool(user.openai_api_key),
    }


@router.put("/integrations", response_model=IntegrationsResponse)
@limiter.limit("10/minute")
async def update_integrations(
    request: Request,
    data: IntegrationsUpdate,
    user_id: str = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        github_token = encrypt_secret(data.github_token) if data.github_token is not None else user.github_token
        openai_key = encrypt_secret(data.openai_api_key) if data.openai_api_key is not None else user.openai_api_key
    except ValueError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    user.github_token = github_token
    user.openai_api_key = openai_key
    if data.github_token is not None:
        # Replacing/revoking an OAuth grant with a PAT must not leave stale refresh state.
        user.github_refresh_token = None
        user.github_token_expires_at = None
        user.github_refresh_expires_at = None

    db.commit()
    db.refresh(user)
    return {
        "has_github_token": bool(user.github_token),
        "has_openai_key": bool(user.openai_api_key),
    }
