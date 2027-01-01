import os
import sys
from celery import Celery
from celery.signals import worker_ready
from kombu import Queue

# Add parent directory to path for imports
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'aipcsr-api'))

from app.config.settings import settings

celery_app = Celery(
    "aipcsr-worker",
    broker=settings.REDIS_URL,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    worker_concurrency=2,
    worker_prefetch_multiplier=1,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    task_ignore_result=True,
    broker_transport_options={"visibility_timeout": 3600},
    task_soft_time_limit=1200,
    task_time_limit=1260,
    worker_max_tasks_per_child=50,
    worker_max_memory_per_child=1500000,
    task_default_queue="default",
    task_queues=(
        Queue("scans"),
        Queue("ai"),
        Queue("default"),
    ),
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

celery_app.conf.imports = (
    "tasks.scan_task",
    "tasks.ai_analysis_task",
    "tasks.report_task",
    "tasks.patch_task",
    "tasks.notification_task",
    "tasks.integration_task",
    "tasks.maintenance_task",
)

celery_app.conf.beat_schedule = {
    "recover-webhook-dispatch": {
        "task": "tasks.integration_task.dispatch_received_webhooks",
        "schedule": 60.0,
    },
    "recover-notification-outbox": {
        "task": "tasks.notification_task.dispatch_pending_notifications",
        "schedule": 60.0,
    },
    "reap-stale-jobs": {
        "task": "tasks.maintenance_task.reap_stale_jobs",
        "schedule": 300.0,
    },
}


@worker_ready.connect
def _cleanup_on_boot(**_kwargs):
    from tasks.maintenance_task import cleanup_stale_temp_dirs
    try:
        max_age = max(60, int(os.getenv("TEMP_CLEANUP_AGE_SECONDS", "300")))
    except ValueError:
        max_age = 300
    cleanup_stale_temp_dirs(max_age_seconds=max_age)
