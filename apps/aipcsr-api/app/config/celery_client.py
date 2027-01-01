from celery import Celery
from app.config.settings import settings

celery_client = Celery(
    "aipcsr-worker",
    broker=settings.REDIS_URL,
)

celery_client.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_ignore_result=True,
    task_default_queue="default",
    task_routes={
        "tasks.scan_task.scan_repository": {"queue": "scans"},
        "tasks.patch_task.apply_patch": {"queue": "scans"},
        "tasks.ai_analysis_task.analyze_with_ai": {"queue": "ai"},
        "tasks.report_task.generate_report": {"queue": "default"},
        "tasks.notification_task.*": {"queue": "default"},
        "tasks.integration_task.*": {"queue": "default"},
        "tasks.maintenance_task.*": {"queue": "default"},
    },
)
