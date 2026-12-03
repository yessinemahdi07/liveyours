"""Durable scheduling primitives for small, idempotent background tasks."""

from __future__ import annotations

from datetime import date, datetime, timezone
import hmac

DEADLINE_THRESHOLDS = {7: "seven_days", 3: "three_days", 1: "one_day", 0: "due_today"}
TERMINAL_APPLICATION_STATES = {"accepted", "rejected", "withdrawn", "expired", "archived"}
MAX_JOB_ATTEMPTS = 6
JOB_LEASE_SECONDS = 120
SOURCE_FETCH_COOLDOWN_SECONDS = 60
DEFAULT_SOURCE_REFRESH_MINUTES = 360
MIN_SOURCE_REFRESH_MINUTES = 60
MAX_SOURCE_REFRESH_MINUTES = 10_080


def schedule_slot_key(now: datetime | None = None) -> str:
    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    current = current.astimezone(timezone.utc)
    minute = current.minute - current.minute % 15
    current = current.replace(minute=minute, second=0, microsecond=0)
    return f"deadline-scan:{current:%Y-%m-%dT%H:%MZ}"


def source_ingestion_idempotency_key(source_id: int, due_anchor: datetime) -> str:
    if due_anchor.tzinfo is None:
        due_anchor = due_anchor.replace(tzinfo=timezone.utc)
    anchor = due_anchor.astimezone(timezone.utc)
    return f"source-ingestion:{source_id}:{anchor:%Y%m%d%H%M%S%f}"


def deadline_notification_bucket(days_remaining: int) -> str | None:
    if days_remaining < 0:
        return "overdue"
    return DEADLINE_THRESHOLDS.get(days_remaining)


def retry_delay_seconds(attempt: int) -> int:
    bounded_attempt = min(max(attempt, 1), 8)
    return min(3600, 30 * (2 ** (bounded_attempt - 1)))


def scheduler_token_matches(configured: str | None, supplied: str | None) -> bool:
    if not configured or not supplied:
        return False
    return hmac.compare_digest(configured.encode("utf-8"), supplied.encode("utf-8"))


def enqueue_deadline_scan(cursor, now: datetime | None = None) -> tuple[int, bool]:
    key = schedule_slot_key(now)
    cursor.execute(
        """INSERT INTO background_jobs (job_type, idempotency_key, payload, max_attempts)
           VALUES ('deadline_scan', %s, '{}'::jsonb, %s)
           ON CONFLICT (job_type, idempotency_key) DO NOTHING
           RETURNING id""",
        (key, MAX_JOB_ATTEMPTS),
    )
    row = cursor.fetchone()
    if row:
        return row["id"], True
    cursor.execute(
        "SELECT id FROM background_jobs WHERE job_type = 'deadline_scan' AND idempotency_key = %s",
        (key,),
    )
    return cursor.fetchone()["id"], False


def enqueue_due_source_ingestions(cursor, limit: int = 100) -> int:
    cursor.execute(
        """SELECT source.id, COALESCE(source.last_succeeded_at, source.created_at) AS due_anchor
                 FROM opportunity_registered_sources AS source
                WHERE source.enabled
                  AND source.source_type IN ('rss', 'atom')
                  AND COALESCE(source.last_succeeded_at, source.created_at) <= CURRENT_TIMESTAMP
                      - make_interval(mins => CASE
                          WHEN COALESCE(source.ingestion_config->>'refresh_interval_minutes', '') ~ '^[0-9]{1,5}$'
                          THEN CASE
                              WHEN (source.ingestion_config->>'refresh_interval_minutes')::integer BETWEEN 60 AND 10080
                              THEN (source.ingestion_config->>'refresh_interval_minutes')::integer
                              ELSE 360
                          END
                          ELSE 360
                        END)
                  AND NOT EXISTS (
                      SELECT 1 FROM background_jobs AS active
                       WHERE active.job_type = 'source_ingestion'
                         AND active.payload->>'source_id' = source.id::text
                         AND active.status IN ('queued', 'retry', 'running')
                  )
                ORDER BY due_anchor, source.id
                LIMIT %s
                FOR UPDATE OF source SKIP LOCKED""",
        (limit,),
    )
    created = 0
    for source in cursor.fetchall():
        cursor.execute(
            """INSERT INTO background_jobs (job_type, idempotency_key, payload, max_attempts)
               VALUES ('source_ingestion', %s, jsonb_build_object('source_id', %s), %s)
               ON CONFLICT (job_type, idempotency_key) DO NOTHING
               RETURNING id""",
            (source_ingestion_idempotency_key(source["id"], source["due_anchor"]), source["id"], MAX_JOB_ATTEMPTS),
        )
        created += int(cursor.fetchone() is not None)
    return created


def claim_next_job(cursor, worker_id: str) -> dict | None:
    cursor.execute(
        """UPDATE background_jobs SET status = 'dead', finished_at = CURRENT_TIMESTAMP,
                  last_error_code = COALESCE(last_error_code, 'attempt_limit_reached'),
                  lease_owner = NULL, lease_expires_at = NULL, updated_at = CURRENT_TIMESTAMP
           WHERE attempts >= max_attempts AND (
               (status IN ('queued', 'retry') AND available_at <= CURRENT_TIMESTAMP)
               OR (status = 'running' AND lease_expires_at <= CURRENT_TIMESTAMP)
           )"""
    )
    cursor.execute(
        """WITH candidate AS (
               SELECT id FROM background_jobs
                WHERE attempts < max_attempts AND (
                    (status IN ('queued', 'retry') AND available_at <= CURRENT_TIMESTAMP)
                    OR (status = 'running' AND lease_expires_at <= CURRENT_TIMESTAMP)
                )
                ORDER BY available_at, created_at, id
                FOR UPDATE SKIP LOCKED LIMIT 1
           )
           UPDATE background_jobs AS job
              SET status = 'running', attempts = job.attempts + 1,
                  lease_owner = %s,
                  lease_expires_at = CURRENT_TIMESTAMP + (%s * INTERVAL '1 second'),
                  started_at = COALESCE(job.started_at, CURRENT_TIMESTAMP),
                  updated_at = CURRENT_TIMESTAMP
             FROM candidate
            WHERE job.id = candidate.id
           RETURNING job.id, job.job_type, job.idempotency_key, job.payload,
                     job.attempts, job.max_attempts""",
        (worker_id, JOB_LEASE_SECONDS),
    )
    row = cursor.fetchone()
    return dict(row) if row else None


def due_notification_specs(application: dict, today: date) -> list[dict]:
    if application.get("status") in TERMINAL_APPLICATION_STATES:
        return []
    specs = []
    opportunity_title = str(application.get("opportunity_title") or "Application").strip()[:160]
    for date_field, kind, label in (
        ("application_deadline", "application_deadline", "Application deadline"),
        ("next_action_at", "application_follow_up", str(application.get("next_action") or "Application follow-up").strip()[:160]),
    ):
        due = application.get(date_field)
        if isinstance(due, str):
            try:
                due = date.fromisoformat(due)
            except ValueError:
                continue
        if not isinstance(due, date):
            continue
        bucket = deadline_notification_bucket((due - today).days)
        if bucket is None:
            continue
        days = (due - today).days
        if days < 0:
            message = f"{label} for {opportunity_title} passed on {due.isoformat()}. Review the application record."
        elif days == 0:
            message = f"{label} for {opportunity_title} is today."
        else:
            message = f"{label} for {opportunity_title} is in {days} day(s), on {due.isoformat()}."
        specs.append({
            "notification_type": kind,
            "title": f"{label} · {bucket.replace('_', ' ')}",
            "body": message[:1000],
            "target_path": f"/applications?application={application['id']}",
            "idempotency_key": f"application:{application['id']}:{kind}:{due.isoformat()}:{bucket}",
        })
    return specs


def enqueue_telegram_notification(cursor, notification_id: int) -> bool:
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
           VALUES ('telegram_notification', %s, jsonb_build_object('notification_id', %s), %s)
           ON CONFLICT (job_type, idempotency_key) DO NOTHING
           RETURNING id""",
        (f"telegram-notification:{notification_id}", notification_id, MAX_JOB_ATTEMPTS),
    )
    return cursor.fetchone() is not None


def create_due_notifications(cursor, today: date, *, telegram_enabled: bool = False) -> int:
    cursor.execute(
        """SELECT a.id, a.status, a.application_deadline, a.next_action_at, a.next_action,
                  o.title AS opportunity_title
             FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
            WHERE a.status <> ALL(%s)
              AND (a.application_deadline <= %s + 7 OR a.next_action_at <= %s + 7)
            ORDER BY a.id""",
        (list(TERMINAL_APPLICATION_STATES), today, today),
    )
    applications = cursor.fetchall()
    created = 0
    for application in applications:
        for spec in due_notification_specs(dict(application), today):
            cursor.execute(
                """INSERT INTO in_app_notifications
                       (notification_type, title, body, target_path, idempotency_key)
                   VALUES (%s, %s, %s, %s, %s)
                   ON CONFLICT (idempotency_key) DO NOTHING
                   RETURNING id""",
                (spec["notification_type"], spec["title"], spec["body"],
                 spec["target_path"], spec["idempotency_key"]),
            )
            notification = cursor.fetchone()
            created += int(notification is not None)
            if telegram_enabled and notification:
                enqueue_telegram_notification(cursor, notification["id"])
    return created
