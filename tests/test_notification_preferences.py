import unittest
from unittest.mock import MagicMock
from unittest.mock import patch

import app as live
from liveyours.notifications import (
    NOTIFICATION_CATEGORIES,
    create_notification,
)


class _Cursor:
    def __init__(self, preferences, *, duplicate=False):
        self.preferences = preferences
        self.duplicate = duplicate
        self.one = None
        self.queries = []

    def execute(self, query, params=()):
        normalized = " ".join(query.lower().split())
        self.queries.append((normalized, params))
        self.one = None
        if normalized.startswith("select in_app_enabled, telegram_enabled"):
            self.one = self.preferences
        elif normalized.startswith("insert into in_app_notifications") and not self.duplicate:
            self.one = {"id": 42}
        elif normalized.startswith("insert into notification_deliveries"):
            self.one = {"notification_id": 42}
        elif normalized.startswith("insert into background_jobs"):
            self.one = {"id": 7}

    def fetchone(self):
        row, self.one = self.one, None
        return row


class NotificationPreferenceTests(unittest.TestCase):
    def test_supported_notification_categories_cover_the_required_workflows(self):
        categories = {item["type"] for item in NOTIFICATION_CATEGORIES}
        self.assertTrue({
            "application_deadline", "application_follow_up", "opportunity_match",
            "application_status", "ingestion_summary", "automation_failure", "telegram_test",
        }.issubset(categories))

    def test_notification_respects_per_category_channel_opt_in(self):
        cursor = _Cursor({"in_app_enabled": True, "telegram_enabled": True})

        notification_id = create_notification(
            cursor,
            notification_type="opportunity_match",
            title="New opportunity: Funded Security PhD",
            body="Approved opportunity from North University.",
            target_path="/opportunities",
            idempotency_key="approved-opportunity:42",
            telegram_enabled=False,
        )

        self.assertEqual(notification_id, 42)
        self.assertTrue(any(query.startswith("insert into in_app_notifications") for query, _ in cursor.queries))
        self.assertFalse(any(query.startswith("insert into notification_deliveries") for query, _ in cursor.queries))

    def test_telegram_delivery_requires_global_and_category_opt_in(self):
        cursor = _Cursor({"in_app_enabled": True, "telegram_enabled": True})

        create_notification(
            cursor,
            notification_type="application_status",
            title="Application status updated",
            body="An application status changed.",
            target_path="/applications?application=5",
            idempotency_key="application-status:5:event:12",
            telegram_enabled=True,
        )

        self.assertTrue(any(query.startswith("insert into notification_deliveries") for query, _ in cursor.queries))
        self.assertTrue(any(query.startswith("insert into background_jobs") for query, _ in cursor.queries))

    def test_telegram_test_notification_is_persisted_and_queued(self):
        from liveyours.notifications import create_telegram_test_notification

        cursor = _Cursor({"in_app_enabled": True, "telegram_enabled": False})
        notification_id = create_telegram_test_notification(cursor, "telegram-test:request-1234")

        self.assertEqual(notification_id, 42)
        self.assertTrue(any(query.startswith("insert into in_app_notifications") for query, _ in cursor.queries))
        self.assertTrue(any(query.startswith("insert into notification_deliveries") for query, _ in cursor.queries))
        self.assertTrue(any(query.startswith("insert into background_jobs") for query, _ in cursor.queries))

    def test_duplicate_notification_does_not_enqueue_another_telegram_delivery(self):
        cursor = _Cursor({"in_app_enabled": True, "telegram_enabled": True}, duplicate=True)

        notification_id = create_notification(
            cursor,
            notification_type="ingestion_summary",
            title="Feed check complete",
            body="New candidates are ready for review.",
            target_path="/opportunities",
            idempotency_key="source-run:13",
            telegram_enabled=True,
        )

        self.assertIsNone(notification_id)
        self.assertFalse(any(query.startswith("insert into notification_deliveries") for query, _ in cursor.queries))

    def test_unknown_preference_fails_closed(self):
        cursor = _Cursor(None)

        notification_id = create_notification(
            cursor,
            notification_type="automation_failure",
            title="Automation needs attention",
            body="A scheduled job stopped after retries.",
            target_path="/automation",
            idempotency_key="job-failed:99",
            telegram_enabled=True,
        )

        self.assertIsNone(notification_id)
        self.assertFalse(any(query.startswith("insert into in_app_notifications") for query, _ in cursor.queries))


class NotificationPreferenceApiTests(unittest.TestCase):
    def test_preference_routes_require_authentication_before_database_access(self):
        client = live.app.test_client()
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            get_response = client.get("/api/notifications/preferences")
            patch_response = client.patch(
                "/api/notifications/preferences/opportunity_match",
                json={"telegram_enabled": True},
            )
        self.assertEqual(get_response.status_code, 401)
        self.assertEqual(patch_response.status_code, 401)
        get_db.assert_not_called()

    def test_unknown_preference_fields_are_rejected_before_database_access(self):
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "get_db") as get_db:
            response = client.patch(
                "/api/notifications/preferences/opportunity_match",
                headers={"Origin": "http://localhost"},
                json={"telegram_enabled": True, "chat_id": "6948311397"},
            )
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()

    def test_authenticated_user_can_read_and_update_category_preferences(self):
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        connection = MagicMock()
        connection.__enter__.return_value = connection
        cursor = connection.cursor.return_value.__enter__.return_value
        cursor.fetchall.return_value = [{
            "notification_type": "opportunity_match",
            "in_app_enabled": True,
            "telegram_enabled": False,
        }]
        cursor.fetchone.return_value = {
            "notification_type": "opportunity_match",
            "in_app_enabled": True,
            "telegram_enabled": True,
        }

        with patch.object(live, "get_db", return_value=connection):
            get_response = client.get("/api/notifications/preferences")
            patch_response = client.patch(
                "/api/notifications/preferences/opportunity_match",
                headers={"Origin": "http://localhost"},
                json={"telegram_enabled": True},
            )

        self.assertEqual(get_response.status_code, 200)
        self.assertEqual(get_response.json["preferences"][0]["telegram_enabled"], False)
        self.assertEqual(patch_response.status_code, 200)
        self.assertEqual(patch_response.json["preference"]["telegram_enabled"], True)


if __name__ == "__main__":
    unittest.main()
