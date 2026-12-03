"""Preference-aware, idempotent notification persistence."""

from __future__ import annotations

import re

NOTIFICATION_CATEGORIES = (
    {"type": "application_deadline", "label": "Application deadlines"},
    {"type": "application_follow_up", "label": "Application follow-ups"},
    {"type": "opportunity_match", "label": "Approved opportunities"},
    {"type": "application_status", "label": "Application status changes"},
    {"type": "ingestion_summary", "label": "Successful feed checks"},
    {"type": "automation_failure", "label": "Failed scheduled jobs"},
    {"type": "telegram_test", "label": "Telegram connection tests"},
)
_CATEGORY_TYPES = frozenset(category["type"] for category in NOTIFICATION_CATEGORIES)
_IDEMPOTENCY_KEY = re.compile(r"^[A-Za-z0-9._:-]{8,200}$")


def enqueue_telegram_delivery(cursor, notification_id: int) -> bool:
    cursor.execute(
        """INSERT INTO notification_deliveries (notification_id)
           VALUES (%s) ON CONFLICT (notification_id) DO NOTHING
           RETURNING notification_id""",
        (notification_id,),
    )
    if not cursor.fetchone():
        return False
    cursor.execute(
        """INSERT INTO background_jobs (job_type, idempotency_key, payload, max_attempts)
           VALUES ('telegram_notification', %s, jsonb_build_object('notification_id', %s), 6)
           ON CONFLICT (job_type, idempotency_key) DO NOTHING
           RETURNING id""",
        (f"telegram-notification:{notification_id}", notification_id),
    )
    return cursor.fetchone() is not None


def create_notification(
    cursor,
    *,
    notification_type: str,
    title: str,
    body: str,
    target_path: str,
    idempotency_key: str,
    telegram_enabled: bool = False,
) -> int | None:
    """Persist a notification only for configured channels; queue at most one Telegram delivery."""
    if notification_type not in _CATEGORY_TYPES:
        raise ValueError("Unsupported notification category.")
    if (
        not isinstance(title, str) or not title.strip() or len(title) > 160
        or not isinstance(body, str) or not body.strip() or len(body) > 1000
        or not isinstance(target_path, str) or not target_path.startswith("/")
        or target_path.startswith("//") or "\\" in target_path
        or not isinstance(idempotency_key, str) or not _IDEMPOTENCY_KEY.fullmatch(idempotency_key)
    ):
        raise ValueError("Invalid notification content.")

    cursor.execute(
        """SELECT in_app_enabled, telegram_enabled FROM notification_preferences
           WHERE notification_type = %s""",
        (notification_type,),
    )
    preference = cursor.fetchone()
    if not preference:
        return None
    send_telegram = bool(telegram_enabled and preference["telegram_enabled"])
    if not preference["in_app_enabled"] and not send_telegram:
        return None

    cursor.execute(
        """INSERT INTO in_app_notifications
               (notification_type, title, body, target_path, idempotency_key)
           VALUES (%s, %s, %s, %s, %s)
           ON CONFLICT (idempotency_key) DO NOTHING
           RETURNING id""",
        (notification_type, title, body, target_path, idempotency_key),
    )
    notification = cursor.fetchone()
    if not notification:
        return None
    if send_telegram:
        enqueue_telegram_delivery(cursor, notification["id"])
    return notification["id"]


def create_telegram_test_notification(cursor, idempotency_key: str) -> int:
    """Persist an explicitly requested Telegram test and enqueue at most one delivery."""
    if not isinstance(idempotency_key, str) or not _IDEMPOTENCY_KEY.fullmatch(idempotency_key):
        raise ValueError("Invalid notification idempotency key.")
    cursor.execute(
        """INSERT INTO in_app_notifications
               (notification_type, title, body, target_path, idempotency_key)
           VALUES ('telegram_test', 'Telegram test notification',
                   'This test confirms the configured LiveYours Telegram delivery path.',
                   '/notifications', %s)
           ON CONFLICT (idempotency_key) DO NOTHING
           RETURNING id""",
        (idempotency_key,),
    )
    notification = cursor.fetchone()
    if notification:
        notification_id = notification["id"]
        enqueue_telegram_delivery(cursor, notification_id)
        return notification_id
    cursor.execute("SELECT id FROM in_app_notifications WHERE idempotency_key = %s", (idempotency_key,))
    existing = cursor.fetchone()
    if not existing:
        raise RuntimeError("notification_idempotency_lookup_failed")
    return existing["id"]
