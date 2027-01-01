import json
import logging
from datetime import datetime, timezone


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class StructuredLogger:
    def __init__(self, name: str):
        self.logger = logging.getLogger(name)
        self.logger.setLevel(logging.INFO)
        self.logger.propagate = False
        if not self.logger.handlers:
            handler = logging.StreamHandler()
            handler.setFormatter(logging.Formatter('%(asctime)s - %(name)s - %(levelname)s - %(message)s'))
            self.logger.addHandler(handler)

    def log_event(self, event_type: str, **kwargs):
        log_data = {
            "timestamp": _utc_iso(),
            "event_type": event_type,
            **kwargs
        }
        self.logger.info(json.dumps(log_data, default=str))

    def log_error(self, error: str, **kwargs):
        log_data = {
            "timestamp": _utc_iso(),
            "error": error,
            **kwargs
        }
        self.logger.error(json.dumps(log_data, default=str))
