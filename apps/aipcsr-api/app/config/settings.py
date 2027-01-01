from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_WEAK_JWT_SECRETS = {"", "your-secret-key", "changeme", "secret", "dev-secret"}
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}


class Settings(BaseSettings):
    APP_ENV: str = "development"
    RUN_CREATE_ALL: bool | None = None
    DATABASE_URL: str = "postgresql://user:password@db:5432/aipcsr"
    DB_POOL_SIZE: int = Field(default=5, ge=1, le=50)
    DB_MAX_OVERFLOW: int = Field(default=5, ge=0, le=50)
    JWT_SECRET: str = "your-secret-key"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REDIS_URL: str = "redis://redis:6379/0"
    RATE_LIMIT_STORAGE_URI: str = ""
    REQUIRE_REDIS_AUTH: bool = False
    CORS_ORIGINS: list[str] = ["http://localhost", "http://localhost:3000"]
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_TIMEOUT_SECONDS: float = Field(default=45, gt=0, le=300)
    MAX_AI_FINDINGS_PER_SCAN: int = Field(default=25, ge=0, le=1000)
    REPORTS_DIR: str = "reports"
    SECRETS_ENCRYPTION_KEY: str = ""
    SCANNER_TIMEOUT_SECONDS: int = Field(default=300, gt=0, le=1800)
    CLONE_TIMEOUT_SECONDS: int = Field(default=120, gt=0, le=600)
    PUBLIC_BASE_URL: str = "http://localhost"
    GITHUB_CLIENT_ID: str = ""
    GITHUB_CLIENT_SECRET: str = ""
    GITHUB_OAUTH_REDIRECT_URL: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = Field(default=587, ge=1, le=65535)
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_USE_TLS: bool = True

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @model_validator(mode="after")
    def validate_runtime_settings(self) -> "Settings":
        is_prod = self.APP_ENV.lower() == "production"
        if self.RUN_CREATE_ALL is None:
            self.RUN_CREATE_ALL = not is_prod
        if not is_prod:
            return self

        jwt_secret = self.JWT_SECRET.strip()
        if jwt_secret in _WEAK_JWT_SECRETS or len(jwt_secret.encode("utf-8")) < 32:
            raise ValueError("JWT_SECRET must be at least 32 bytes and non-default in production")

        if not self.SECRETS_ENCRYPTION_KEY:
            raise ValueError("SECRETS_ENCRYPTION_KEY must be configured in production")
        try:
            Fernet(self.SECRETS_ENCRYPTION_KEY.encode("ascii"))
        except (ValueError, UnicodeEncodeError) as exc:
            raise ValueError("SECRETS_ENCRYPTION_KEY must be a valid Fernet key in production") from exc

        if not self.CORS_ORIGINS or any(origin.strip() == "*" for origin in self.CORS_ORIGINS):
            raise ValueError("CORS_ORIGINS must specify explicit origins (no wildcard '*') in production")

        parsed_public = urlsplit(self.PUBLIC_BASE_URL.strip())
        if (
            parsed_public.scheme != "https"
            or not parsed_public.hostname
            or parsed_public.hostname.lower() in _LOCAL_HOSTS
        ):
            raise ValueError("PUBLIC_BASE_URL must be a non-localhost https:// URL in production")

        rate_uri = self.RATE_LIMIT_STORAGE_URI.strip()
        if rate_uri and not rate_uri.startswith(("redis://", "rediss://")):
            raise ValueError("RATE_LIMIT_STORAGE_URI must use redis:// or rediss:// in production")

        if self.REQUIRE_REDIS_AUTH:
            if not urlsplit(self.REDIS_URL.strip()).password:
                raise ValueError("REDIS_URL must include authentication credentials when REQUIRE_REDIS_AUTH is true")
            if rate_uri and not urlsplit(rate_uri).password:
                raise ValueError("RATE_LIMIT_STORAGE_URI must include authentication credentials when REQUIRE_REDIS_AUTH is true")

        return self


settings = Settings()
