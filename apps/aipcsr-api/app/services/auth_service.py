import uuid
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.user import UserCreate, UserLogin


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def authenticate_user(db: Session, user_login: UserLogin) -> User:
    email = _normalize_email(str(user_login.email))
    user = db.query(User).filter(User.email == email).first()
    if not user or not user.verify_password(user_login.password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )
    return user


def register_user(db: Session, user_create: UserCreate) -> User:
    email = _normalize_email(str(user_create.email))
    existing_user = db.query(User).filter(User.email == email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )
    user_id = str(uuid.uuid4())
    new_user = User(id=user_id, email=email, is_active=True, token_version=0)
    new_user.set_password(user_create.password)
    db.add(new_user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        ) from exc
    db.refresh(new_user)
    return new_user
