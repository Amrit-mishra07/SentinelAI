import os
import sys
from logging.config import fileConfig

from sqlalchemy import create_engine, pool
from alembic import context

# ── project imports ──────────────────────────────────────────────
# prepend_sys_path in alembic.ini adds:
#   "."           → core/db-core  (so we can import base, session)
#   "../.."       → project root
#   "../../apps/aipcsr-api" → so we can import app.*
from app.config.settings import settings
from app.models.base import Base            # single shared Base

# Import every model so Base.metadata knows about all tables
from app.models import (  # noqa: F401
    User,
    Scan,
    Report,
    Repository,
    Vulnerability,
    GitHubIntegration,
    GitHubOAuthState,
    WebhookDelivery,
    NotificationPreference,
    NotificationOutbox,
)

# ── Alembic boilerplate ─────────────────────────────────────────
config = context.config

# Escape '%' so configparser interpolation never crashes on URL-encoded passwords.
config.set_main_option("sqlalchemy.url", settings.DATABASE_URL.replace("%", "%%"))

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    context.configure(
        url=settings.DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    connectable = create_engine(settings.DATABASE_URL, poolclass=pool.NullPool)
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
