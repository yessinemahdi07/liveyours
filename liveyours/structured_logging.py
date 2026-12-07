"""Compact JSON logging with common credential and contact-data redaction."""

from __future__ import annotations

import json
import logging
import re
import sys
from datetime import datetime, timezone


_REDACTIONS = (
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]+"), "Bearer [redacted]"),
    (re.compile(r"(?i)(api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret)\s*[:=]\s*([^\s,;]+)"), r"\1=[redacted]"),
    (re.compile(r"\b[0-9]{5,}:[A-Za-z0-9_-]{20,}\b"), "[redacted-telegram-token]"),
    (re.compile(r"(?i)postgres(?:ql)?://[^\s:/@]+:[^\s@]+@"), "postgresql://[redacted]@"),
    (re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.IGNORECASE), "[redacted-email]"),
)


def redact_log_text(value: str) -> str:
    """Redact common secret forms and email addresses from a bounded log message."""
    result = value[:2_000]
    for pattern, replacement in _REDACTIONS:
        result = pattern.sub(replacement, result)
    return result


class JsonEventFormatter(logging.Formatter):
    """Serialize only timestamp, severity, logger name, and redacted message."""

    def format(self, record: logging.LogRecord) -> str:
        try:
            message = redact_log_text(record.getMessage())
        except Exception:
            message = "log_message_unavailable"
        return json.dumps({
            "timestamp": datetime.fromtimestamp(record.created, timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name[:100],
            "message": message,
        }, ensure_ascii=False, separators=(",", ":"))


def configure_structured_logging() -> None:
    """Install one JSON stream handler for app and provider events."""
    root = logging.getLogger()
    handler = next((item for item in root.handlers if getattr(item, "_liveyours_json", False)), None)
    if handler is None:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(JsonEventFormatter())
        handler._liveyours_json = True  # type: ignore[attr-defined]
        root.handlers[:] = [handler]
    root.setLevel(logging.INFO)
    for name in ("gunicorn.error", "werkzeug", "urllib3"):
        logger = logging.getLogger(name)
        logger.handlers.clear()
        logger.propagate = True
    logging.getLogger("gunicorn.access").disabled = True
