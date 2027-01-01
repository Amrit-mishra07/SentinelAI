from sqlalchemy import Column, String, Boolean, DateTime, Integer, Text
from datetime import datetime
from app.models.base import Base
from app.security.passwords import hash_password, verify_password

class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, index=True)
    email = Column(String, unique=True, index=True)
    hashed_password = Column(String)
    is_active = Column(Boolean, default=True)
    token_version = Column(Integer, default=0, server_default="0", nullable=False)
    github_token = Column(String, nullable=True)
    github_refresh_token = Column(Text, nullable=True)
    github_token_expires_at = Column(DateTime, nullable=True)
    github_refresh_expires_at = Column(DateTime, nullable=True)
    openai_api_key = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    def set_password(self, password: str):
        self.hashed_password = hash_password(password)

    def verify_password(self, password: str) -> bool:
        return verify_password(password, self.hashed_password)

    def __repr__(self):
        return f"<User {self.email}>"
