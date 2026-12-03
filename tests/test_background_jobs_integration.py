"""Opt-in integration coverage for a loopback disposable PostgreSQL database."""

import os
from urllib.parse import urlsplit
import unittest
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from unittest.mock import patch
from types import SimpleNamespace
import uuid

os.environ["PYTHON_DOTENV_DISABLED"] = "1"

import psycopg2
import app as live
from io import BytesIO
from zipfile import ZipFile
from pypdf import PdfReader

TEST_DATABASE_URL = os.environ.get("LIVEYOURS_TEST_DATABASE_URL", "")


@unittest.skipUnless(TEST_DATABASE_URL, "set LIVEYOURS_TEST_DATABASE_URL to a disposable loopback PostgreSQL database")
class BackgroundJobPostgresIntegrationTests(unittest.TestCase):
    def test_application_document_docx_and_pdf_exports_read_a_saved_version(self):
        parsed = urlsplit(TEST_DATABASE_URL)
        if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            self.fail("integration tests only run against a loopback PostgreSQL instance")

        marker = f"DOCX integration {uuid.uuid4()}"
        opportunity_id = application_id = document_id = None
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "DATABASE_URL", TEST_DATABASE_URL):
            try:
                with live.get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute("INSERT INTO opportunities (title) VALUES (%s) RETURNING id", (marker,))
                        opportunity_id = cur.fetchone()["id"]
                        cur.execute(
                            "INSERT INTO applications (opportunity_id, status) VALUES (%s, 'preparing') RETURNING id",
                            (opportunity_id,),
                        )
                        application_id = cur.fetchone()["id"]
                        cur.execute(
                            """INSERT INTO application_documents
                                   (application_id, document_type, version, content, opportunity_version, source_facts)
                               VALUES (%s, 'cv', 1, %s, 1, '{}'::jsonb) RETURNING id""",
                            (application_id, f"Verified skills: {marker}"),
                        )
                        document_id = cur.fetchone()["id"]

                response = client.get(f"/api/applications/{application_id}/documents/{document_id}/export.docx")
                self.assertEqual(response.status_code, 200)
                with ZipFile(BytesIO(response.data)) as archive:
                    self.assertIn(marker.encode(), archive.read("word/document.xml"))

                pdf_response = client.get(f"/api/applications/{application_id}/documents/{document_id}/export.pdf")
                self.assertEqual(pdf_response.status_code, 200)
                self.assertIn(marker, PdfReader(BytesIO(pdf_response.data)).pages[0].extract_text())
            finally:
                with psycopg2.connect(TEST_DATABASE_URL) as connection:
                    with connection.cursor() as cursor:
                        if document_id is not None:
                            cursor.execute("DELETE FROM application_documents WHERE id = %s", (document_id,))
                        if application_id is not None:
                            cursor.execute("DELETE FROM applications WHERE id = %s", (application_id,))
                        if opportunity_id is not None:
                            cursor.execute("DELETE FROM opportunities WHERE id = %s", (opportunity_id,))

    def test_z_due_feed_source_runs_as_a_durable_job_and_is_not_requeued_after_success(self):
        parsed = urlsplit(TEST_DATABASE_URL)
        if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            self.fail("integration tests only run against a loopback PostgreSQL instance")

        marker = f"scheduled source {uuid.uuid4()}"
        source_id = None
        deadline_job_id = None
        with patch.object(live, "DATABASE_URL", TEST_DATABASE_URL), patch.object(
            live, "fetch_public_feed",
            return_value=SimpleNamespace(body=b"<rss><channel></channel></rss>", final_url="https://feeds.example.org/rss"),
        ):
            try:
                with live.get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """INSERT INTO opportunity_registered_sources (name, source_type, source_url, ingestion_config, created_at)
                               VALUES (%s, 'rss', 'https://feeds.example.org/rss',
                                       '{\"max_entries\":25,\"refresh_interval_minutes\":60}'::jsonb,
                                       CURRENT_TIMESTAMP - INTERVAL '2 days') RETURNING id""",
                            (marker,),
                        )
                        source_id = cur.fetchone()["id"]

                first = live.run_scheduler_tick()
                self.assertTrue(first["processed"])
                deadline_job_id = first["job_id"]
                second = live.run_scheduler_tick()
                self.assertTrue(second["processed"])
                self.assertIn("source_run_id", second)
                self.assertEqual(second["created_count"], 0)

                with live.get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "SELECT status FROM opportunity_ingestion_runs WHERE source_id = %s",
                            (source_id,),
                        )
                        self.assertEqual(cur.fetchone()["status"], "succeeded")
                        cur.execute(
                            "SELECT count(*) AS count FROM background_jobs WHERE job_type = 'source_ingestion' AND payload->>'source_id' = %s",
                            (str(source_id),),
                        )
                        self.assertEqual(cur.fetchone()["count"], 1)

                third = live.run_scheduler_tick()
                self.assertFalse(third["processed"])
            finally:
                if source_id is not None:
                    with psycopg2.connect(TEST_DATABASE_URL) as connection:
                        with connection.cursor() as cursor:
                            cursor.execute(
                                "DELETE FROM background_jobs WHERE job_type = 'source_ingestion' AND payload->>'source_id' = %s",
                                (str(source_id),),
                            )
                            if deadline_job_id is not None:
                                cursor.execute("DELETE FROM background_jobs WHERE id = %s", (deadline_job_id,))
                            cursor.execute("DELETE FROM opportunity_ingestion_runs WHERE source_id = %s", (source_id,))
                            cursor.execute("DELETE FROM opportunity_registered_sources WHERE id = %s", (source_id,))

    def test_scheduler_creates_deduplicated_reminders_through_runtime_role(self):
        parsed = urlsplit(TEST_DATABASE_URL)
        if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            self.fail("integration tests only run against a loopback PostgreSQL instance")

        marker = f"scheduler integration {uuid.uuid4()}"
        today = datetime.now(ZoneInfo("Africa/Tunis")).date()
        app_id = None
        job_id = None
        opportunity_id = None
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "DATABASE_URL", TEST_DATABASE_URL), patch.object(
            live, "SCHEDULER_SHARED_SECRET", "integration-secret-".ljust(48, "x")
        ):
            try:
                with live.get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            "INSERT INTO opportunities (title) VALUES (%s) RETURNING id",
                            (marker,),
                        )
                        opportunity_id = cur.fetchone()["id"]
                        cur.execute(
                            """INSERT INTO applications (opportunity_id, status, application_deadline,
                                      next_action, next_action_at)
                               VALUES (%s, 'preparing', %s, 'Email supervisor', %s) RETURNING id""",
                            (opportunity_id, today + timedelta(days=7), today + timedelta(days=3)),
                        )
                        app_id = cur.fetchone()["id"]

                response = client.post(
                    "/api/internal/scheduler/tick",
                    headers={"Authorization": "Bearer " + "integration-secret-".ljust(48, "x")},
                    json={},
                )
                self.assertEqual(response.status_code, 200, response.get_json())
                self.assertTrue(response.json["processed"])
                job_id = response.json["job_id"]
                self.assertEqual(response.json["created_notifications"], 2)

                second = client.post(
                    "/api/internal/scheduler/tick",
                    headers={"Authorization": "Bearer " + "integration-secret-".ljust(48, "x")},
                    json={},
                )
                self.assertEqual(second.status_code, 200)
                self.assertFalse(second.json["processed"])

                notifications = client.get("/api/notifications")
                self.assertEqual(notifications.status_code, 200)
                self.assertEqual(notifications.json["unread_count"], 2)
                self.assertEqual(len(notifications.json["notifications"]), 2)
                self.assertTrue(all(row["target_path"] == f"/applications?application={app_id}" for row in notifications.json["notifications"]))

                jobs = client.get("/api/background-jobs")
                self.assertEqual(jobs.status_code, 200)
                self.assertEqual(jobs.json["jobs"][0]["status"], "succeeded")
            finally:
                with psycopg2.connect(TEST_DATABASE_URL) as connection:
                    with connection.cursor() as cursor:
                        if app_id is not None:
                            cursor.execute("DELETE FROM applications WHERE id = %s", (app_id,))
                            cursor.execute(
                                "DELETE FROM in_app_notifications WHERE target_path = %s",
                                (f"/applications?application={app_id}",),
                            )
                        if opportunity_id is not None:
                            cursor.execute("DELETE FROM opportunities WHERE id = %s", (opportunity_id,))
                        if job_id is not None:
                            cursor.execute("DELETE FROM background_jobs WHERE id = %s", (job_id,))

    def test_opt_in_telegram_reminder_is_durable_and_sent_once(self):
        parsed = urlsplit(TEST_DATABASE_URL)
        if parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
            self.fail("integration tests only run against a loopback PostgreSQL instance")

        marker = f"telegram integration {uuid.uuid4()}"
        today = datetime.now(ZoneInfo("Africa/Tunis")).date()
        opportunity_id = application_id = notification_id = deadline_job_id = None
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "DATABASE_URL", TEST_DATABASE_URL), \
             patch.object(live, "TELEGRAM_NOTIFICATIONS_ENABLED", True), \
             patch.object(live, "TELEGRAM_BOT_TOKEN", "123456:synthetic-token-value-for-tests"), \
             patch.object(live, "TELEGRAM_CHAT_ID", "123456789"), \
             patch.object(live, "send_telegram_message", return_value={"message_id": 321}) as send:
            try:
                with live.get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute("INSERT INTO opportunities (title) VALUES (%s) RETURNING id", (marker,))
                        opportunity_id = cur.fetchone()["id"]
                        cur.execute(
                            """INSERT INTO applications (opportunity_id, status, application_deadline)
                               VALUES (%s, 'preparing', %s) RETURNING id""",
                            (opportunity_id, today + timedelta(days=3)),
                        )
                        application_id = cur.fetchone()["id"]

                first = live.run_scheduler_tick()
                self.assertTrue(first["processed"])
                deadline_job_id = first["job_id"]
                second = live.run_scheduler_tick()
                self.assertEqual(second["delivery_status"], "sent")
                self.assertEqual(send.call_count, 1)
                third = live.run_scheduler_tick()
                self.assertFalse(third["processed"])
                send.assert_called_once()

                with live.get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute(
                            """SELECT n.id, delivery.status, delivery.attempt_count, delivery.telegram_message_id
                                 FROM in_app_notifications AS n
                                 JOIN notification_deliveries AS delivery ON delivery.notification_id = n.id
                                WHERE n.target_path = %s""",
                            (f"/applications?application={application_id}",),
                        )
                        delivery = cur.fetchone()
                        notification_id = delivery["id"]
                        self.assertEqual(delivery["status"], "sent")
                        self.assertEqual(delivery["attempt_count"], 1)
                        self.assertEqual(delivery["telegram_message_id"], 321)

                notifications = client.get("/api/notifications")
                self.assertEqual(notifications.status_code, 200)
                self.assertEqual(notifications.json["notifications"][0]["telegram_delivery_status"], "sent")
            finally:
                with psycopg2.connect(TEST_DATABASE_URL) as connection:
                    with connection.cursor() as cursor:
                        if notification_id is not None:
                            cursor.execute(
                                "DELETE FROM background_jobs WHERE job_type = 'telegram_notification' AND payload->>'notification_id' = %s",
                                (str(notification_id),),
                            )
                            cursor.execute("DELETE FROM in_app_notifications WHERE id = %s", (notification_id,))
                        if application_id is not None:
                            cursor.execute("DELETE FROM applications WHERE id = %s", (application_id,))
                        if opportunity_id is not None:
                            cursor.execute("DELETE FROM opportunities WHERE id = %s", (opportunity_id,))
                        if deadline_job_id is not None:
                            cursor.execute("DELETE FROM background_jobs WHERE id = %s", (deadline_job_id,))


if __name__ == "__main__":
    unittest.main()
