from contextlib import asynccontextmanager

import redis
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text

from app.config.settings import settings
from app.dependencies.db import engine
from app.limiter import limiter
# Import all models to ensure they are registered with Base before metadata creation
from app import models  # noqa: F401
from app.models.base import Base
from app.routers import auth, scan, repository, report, dashboard, integrations, notifications


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.RUN_CREATE_ALL:
        Base.metadata.create_all(bind=engine)
    yield


is_production = settings.APP_ENV.lower() == "production"
app = FastAPI(
    title="AIpSCR API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if is_production else "/docs",
    redoc_url=None if is_production else "/redoc",
    openapi_url=None if is_production else "/openapi.json",
)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check():
    return {"status": "healthy"}


@app.get("/ready")
def readiness_check():
    checks: dict[str, str] = {}
    healthy = True
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "unavailable"
        healthy = False

    client = None
    try:
        client = redis.from_url(
            settings.REDIS_URL,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        client.ping()
        checks["redis"] = "ok"
    except Exception:
        checks["redis"] = "unavailable"
        healthy = False
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass

    if not healthy:
        return JSONResponse(status_code=503, content={"status": "not_ready", "checks": checks})
    return {"status": "ready", "checks": checks}


app.include_router(auth.router, prefix="/api/auth", tags=["auth"])
app.include_router(scan.router, prefix="/api/scan", tags=["scan"])
app.include_router(repository.router, prefix="/api/repository", tags=["repository"])
app.include_router(report.router, prefix="/api/report", tags=["report"])
app.include_router(dashboard.router, prefix="/api/dashboard", tags=["dashboard"])
app.include_router(integrations.router, prefix="/api/integrations", tags=["integrations"])
app.include_router(notifications.router, prefix="/api/notifications", tags=["notifications"])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
