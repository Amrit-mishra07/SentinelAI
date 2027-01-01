from unittest.mock import MagicMock
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from app.services.auth_service import authenticate_user, register_user
from app.schemas.user import UserCreate, UserLogin
from app.models.user import User

def test_register_user_success():
    db = MagicMock()
    # Mock that email doesn't exist
    db.query().filter().first.return_value = None
    
    user_create = UserCreate(email="New@Example.COM", password="password123")
    new_user = register_user(db, user_create)
    
    assert new_user.email == "new@example.com"
    assert new_user.is_active is True
    assert new_user.token_version == 0
    assert new_user.verify_password("password123") is True
    db.add.assert_called_once_with(new_user)
    db.commit.assert_called_once()

def test_register_user_duplicate_email():
    db = MagicMock()
    # Mock that email already exists
    existing_user = User(id="1", email="exist@example.com", is_active=True)
    db.query().filter().first.return_value = existing_user
    
    user_create = UserCreate(email="exist@example.com", password="password123")
    
    with pytest.raises(HTTPException) as exc:
        register_user(db, user_create)
    
    assert exc.value.status_code == 400
    assert exc.value.detail == "Email already registered"

def test_authenticate_user_success():
    db = MagicMock()
    existing_user = User(id="1", email="exist@example.com", is_active=True)
    existing_user.set_password("correct-password")
    db.query().filter().first.return_value = existing_user
    
    user_login = UserLogin(email="Exist@Example.COM", password="correct-password")
    user = authenticate_user(db, user_login)
    
    assert user.id == "1"
    assert user.email == "exist@example.com"

def test_authenticate_user_inactive_rejected():
    db = MagicMock()
    disabled_user = User(id="1", email="disabled@example.com", is_active=False)
    disabled_user.set_password("correct-password")
    db.query().filter().first.return_value = disabled_user

    with pytest.raises(HTTPException) as exc:
        authenticate_user(db, UserLogin(email="disabled@example.com", password="correct-password"))

    assert exc.value.status_code == 403

def test_authenticate_user_wrong_password():
    db = MagicMock()
    existing_user = User(id="1", email="exist@example.com", is_active=True)
    existing_user.set_password("correct-password")
    db.query().filter().first.return_value = existing_user

    with pytest.raises(HTTPException) as exc:
        authenticate_user(db, UserLogin(email="exist@example.com", password="wrong-password"))

    assert exc.value.status_code == 401

@pytest.mark.parametrize("bad_password", ["short", "", "x" * 73, "é" * 37])
def test_user_create_password_policy(bad_password):
    with pytest.raises(ValidationError):
        UserCreate(email="new@example.com", password=bad_password)
