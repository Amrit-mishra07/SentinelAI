from slowapi import Limiter
from slowapi.util import get_remote_address

from app.config.settings import settings


def resolve_rate_limit_storage_uri() -> str:
    """Use Redis in production and explicit URI or memory:// in dev/test."""
    configured = settings.RATE_LIMIT_STORAGE_URI.strip()
    if configured:
        return configured
    if settings.APP_ENV.lower() == "production":
        return settings.REDIS_URL
    return "memory://"


limiter = Limiter(
    key_func=get_remote_address,
    storage_uri=resolve_rate_limit_storage_uri(),
    in_memory_fallback_enabled=settings.APP_ENV.lower() != "production",
)
