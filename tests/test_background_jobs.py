import os
import unittest
from datetime import date, datetime, timezone
from unittest.mock import patch

os.environ["PYTHON_DOTENV_DISABLED"] = "1"

from liveyours.background_jobs import (
    deadline_notification_bucket,
    due_notification_specs,
    retry_delay_seconds,
    schedule_slot_key,
    scheduler_token_matches,
    source_ingestion_idempotency_key,
)
import app as live


class BackgroundJobPolicyTests(unittest.TestCase):
    def test_source_ingestion_key_is_stable_for_a_source_success_anchor(self):
        anchor = datetime.fromisoformat("2026-12-03T12:00:00+00:00")

        self.assertEqual(
            source_ingestion_idempotency_key(42, anchor),
            "source-ingestion:42:20261203120000000000",
        )
        self.assertEqual(
            source_ingestion_idempotency_key(42, anchor),
            source_ingestion_idempotency_key(42, anchor),
        )

    def test_schedule_slot_key_is_stable_within_a_utc_quarter_hour(self):
        first = datetime(2026, 12, 3, 12, 1, tzinfo=timezone.utc)
        second = datetime(2026, 12, 3, 12, 14, 59, tzinfo=timezone.utc)

        self.assertEqual(schedule_slot_key(first), "deadline-scan:2026-12-03T12:00Z")
        self.assertEqual(schedule_slot_key(first), schedule_slot_key(second))

    def test_schedule_slot_key_converts_aware_times_to_utc(self):
        local = datetime.fromisoformat("2026-12-03T14:07:00+02:00")

        self.assertEqual(schedule_slot_key(local), "deadline-scan:2026-12-03T12:00Z")

    def test_deadline_notifications_are_only_created_at_supported_thresholds(self):
        self.assertEqual(deadline_notification_bucket(7), "seven_days")
        self.assertEqual(deadline_notification_bucket(3), "three_days")
        self.assertEqual(deadline_notification_bucket(1), "one_day")
        self.assertEqual(deadline_notification_bucket(0), "due_today")
        self.assertEqual(deadline_notification_bucket(-1), "overdue")
        self.assertIsNone(deadline_notification_bucket(8))
        self.assertIsNone(deadline_notification_bucket(2))

    def test_due_notifications_are_idempotently_addressable_and_never_include_external_urls(self):
        application = {
            "id": 17,
            "status": "preparing",
            "opportunity_title": "Security Research Role",
            "application_deadline": date(2026, 12, 10),
            "next_action_at": date(2026, 12, 6),
            "next_action": "Email the supervisor",
            "application_url": "https://example.invalid/submit",
        }

        specs = due_notification_specs(application, date(2026, 12, 3))

        deadline = next(spec for spec in specs if spec["notification_type"] == "application_deadline")
        follow_up = next(spec for spec in specs if spec["notification_type"] == "application_follow_up")
        self.assertEqual(deadline["idempotency_key"], "application:17:application_deadline:2026-12-10:seven_days")
        self.assertEqual(deadline["target_path"], "/applications?application=17")
        self.assertNotIn("example.invalid", deadline["body"])
        self.assertIn("Email the supervisor", follow_up["body"])

    def test_terminal_applications_do_not_create_deadline_notifications(self):
        application = {
            "id": 18,
            "status": "withdrawn",
            "application_deadline": date(2026, 12, 3),
            "next_action_at": None,
        }

        self.assertEqual(due_notification_specs(application, date(2026, 12, 3)), [])

    def test_retry_delay_uses_bounded_exponential_backoff(self):
        self.assertEqual(retry_delay_seconds(1), 30)
        self.assertEqual(retry_delay_seconds(2), 60)
        self.assertEqual(retry_delay_seconds(3), 120)
        self.assertEqual(retry_delay_seconds(99), 3600)

    def test_source_ingestion_retry_respects_the_minimum_source_cooldown(self):
        class Cursor:
            rowcount = 1
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def execute(self, _query, params): self.params = params

        class Connection:
            def __init__(self): self.cursor_value = Cursor()
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def cursor(self): return self.cursor_value

        connection = Connection()
        job = {"id": 7, "job_type": "source_ingestion", "attempts": 1, "max_attempts": 6, "lease_owner": "worker"}
        with patch.object(live, "get_db", return_value=connection):
            live._finish_background_job(job, failed=True)

        self.assertEqual(connection.cursor_value.params[1], 60)

    def test_scheduler_token_comparison_fails_closed_and_does_not_accept_empty_values(self):
        self.assertTrue(scheduler_token_matches("a" * 48, "a" * 48))
        self.assertFalse(scheduler_token_matches("a" * 48, "b" * 48))
        self.assertFalse(scheduler_token_matches("", ""))
        self.assertFalse(scheduler_token_matches("a" * 48, ""))


class SchedulerAndNotificationApiAuthTests(unittest.TestCase):
    def test_scheduler_tick_requires_the_shared_token_before_database_access(self):
        client = live.app.test_client()
        with patch.object(live, "APP_PASSWORD", "configured"), patch.object(
            live, "SCHEDULER_SHARED_SECRET", "t" * 48
        ), patch.object(live, "get_db") as get_db:
            missing = client.post("/api/internal/scheduler/tick", headers={"Origin": "http://localhost"}, json={})
            wrong = client.post(
                "/api/internal/scheduler/tick",
                headers={"Origin": "http://localhost", "Authorization": "Bearer " + "x" * 48},
                json={},
            )
        self.assertEqual(missing.status_code, 401)
        self.assertEqual(wrong.status_code, 401)
        get_db.assert_not_called()

    def test_scheduler_token_is_the_only_auth_and_csrf_exception_for_tick(self):
        client = live.app.test_client()
        with patch.object(live, "SCHEDULER_SHARED_SECRET", "t" * 48), patch.object(
            live, "run_scheduler_tick", return_value={"processed": False, "enqueued": True}
        ) as run_tick:
            response = client.post(
                "/api/internal/scheduler/tick",
                headers={"Authorization": "Bearer " + "t" * 48},
                json={},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"processed": False, "enqueued": True})
        run_tick.assert_called_once_with()

    def test_private_notification_and_job_routes_require_dashboard_auth(self):
        client = live.app.test_client()
        routes = (
            ("get", "/api/notifications"),
            ("get", "/api/notifications/telegram/status"),
            ("post", "/api/notifications/telegram/test"),
            ("post", "/api/notifications/1/read"),
            ("post", "/api/notifications/read-all"),
            ("get", "/api/background-jobs"),
            ("post", "/api/background-jobs/1/retry"),
        )
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            for method, path in routes:
                response = getattr(client, method)(path, json={})
                self.assertEqual(response.status_code, 401, path)
        get_db.assert_not_called()

    def test_background_job_history_includes_database_queue_summary(self):
        from unittest.mock import MagicMock

        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        connection = MagicMock()
        cursor = MagicMock()
        connection.__enter__.return_value = connection
        connection.cursor.return_value.__enter__.return_value = cursor
        cursor.fetchone.return_value = {
            "checked_at": "2026-12-07T06:05:00+00:00", "queued": 3, "retry": 1, "running": 1, "dead": 0,
            "succeeded_last_24h": 12, "last_succeeded_at": "2026-12-07T06:00:00+00:00",
        }
        cursor.fetchall.return_value = []

        with patch.object(live, "get_db", return_value=connection):
            response = client.get("/api/background-jobs")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["summary"]["queued"], 3)
        self.assertEqual(response.json["summary"]["retry"], 1)
        self.assertEqual(response.json["summary"]["succeeded_last_24h"], 12)

    def test_telegram_status_never_returns_server_credentials(self):
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        token = "123456:synthetic-token-value-for-tests"
        with patch.object(live, "TELEGRAM_NOTIFICATIONS_ENABLED", True), \
             patch.object(live, "TELEGRAM_BOT_TOKEN", token), \
             patch.object(live, "TELEGRAM_CHAT_ID", "123456789"):
            response = client.get("/api/notifications/telegram/status")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"enabled": True, "configured": True, "ready": True})
        self.assertNotIn(token, response.get_data(as_text=True))

    def test_telegram_test_message_is_explicit_and_contains_no_candidate_data(self):
        from unittest.mock import MagicMock

        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        connection = MagicMock()
        connection.__enter__.return_value = connection
        connection.cursor.return_value.__enter__.return_value = connection.cursor.return_value
        connection.cursor.return_value.fetchone.return_value = {"status": "queued"}
        with patch.object(live, "_telegram_notifications_ready", return_value=True), patch.object(
            live, "create_telegram_test_notification", return_value=42
        ) as create_test, patch.object(live, "get_db", return_value=connection):
            response = client.post(
                "/api/notifications/telegram/test",
                headers={"Origin": "http://localhost", "Idempotency-Key": "telegram-test:request-1234"},
                json={},
            )

        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.json, {"success": True, "notification_id": 42, "delivery_status": "queued"})
        create_test.assert_called_once_with(unittest.mock.ANY, "telegram-test:request-1234")

    def test_retry_is_blocked_when_telegram_delivery_outcome_is_unknown(self):
        from unittest.mock import MagicMock

        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        connection = MagicMock()
        connection.__enter__.return_value = connection
        cursor = connection.cursor.return_value.__enter__.return_value
        cursor.fetchone.side_effect = [
            {"job_type": "telegram_notification", "payload": {"notification_id": 42}},
            {"status": "failed", "last_error_code": "telegram_delivery_unknown"},
        ]
        with patch.object(live, "get_db", return_value=connection):
            response = client.post("/api/background-jobs/7/retry", headers={"Origin": "http://localhost"}, json={})

        self.assertEqual(response.status_code, 409)
        self.assertFalse(any("UPDATE background_jobs" in call.args[0] for call in cursor.execute.call_args_list))


if __name__ == "__main__":
    unittest.main()
