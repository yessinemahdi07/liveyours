import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

from liveyours.applications import APPLICATION_STATUSES, build_required_document_checklist, validate_application_payload

os.environ["PYTHON_DOTENV_DISABLED"] = "1"
import app as live


class ApplicationValidationTests(unittest.TestCase):
    def test_valid_application_payload_preserves_checklist_and_notes(self):
        result = validate_application_payload({
            "opportunity_id": 12,
            "status": "preparing",
            "application_deadline": "2027-03-15",
            "application_url": "https://example.org/apply",
            "notes": "Ask professor for a recommendation.",
            "required_documents": ["CV", "Transcript"],
            "contact_name": "Admissions team",
            "contact_email": "admissions@example.org",
        })

        self.assertEqual(result["required_documents"], [
            {"name": "CV", "complete": False},
            {"name": "Transcript", "complete": False},
        ])
        self.assertEqual(result["notes"], "Ask professor for a recommendation.")

    def test_omitted_notes_default_to_empty_text_for_database_not_null_column(self):
        result = validate_application_payload({"opportunity_id": 12})
        self.assertEqual(result["notes"], "")

    def test_statuses_match_application_lifecycle(self):
        self.assertEqual(APPLICATION_STATUSES, {
            "interested", "saved", "preparing", "ready_to_apply", "submitted", "under_review",
            "interview", "assessment", "offer", "accepted", "rejected", "withdrawn", "expired", "archived",
        })

    def test_required_document_checklist_uses_only_explicit_opportunity_requirements(self):
        derived = build_required_document_checklist([], ["Transcript", " CV ", "transcript", None, ""])
        self.assertEqual(derived, [{"name": "Transcript", "complete": False}, {"name": "CV", "complete": False}])
        supplied = [{"name": "User-selected item", "complete": True}]
        self.assertEqual(build_required_document_checklist(supplied, ["Transcript"]), supplied)

    def test_invalid_status_dates_urls_and_document_lists_are_rejected(self):
        invalid_payloads = (
            {"opportunity_id": 1, "status": "auto_submitted"},
            {"opportunity_id": 1, "application_deadline": "tomorrow"},
            {"opportunity_id": 1, "application_url": "javascript:alert(1)"},
            {"opportunity_id": 1, "required_documents": "CV"},
            {"opportunity_id": 1, "required_documents": ["x" * 201]},
        )
        for payload in invalid_payloads:
            with self.subTest(payload=payload), self.assertRaises(ValueError):
                validate_application_payload(payload)

    def test_partial_update_rejects_empty_payload_and_invalid_field(self):
        with self.assertRaises(ValueError):
            validate_application_payload({}, partial=True)
        with self.assertRaises(ValueError):
            validate_application_payload({"status": "not_started"}, partial=True)

    def test_application_event_rejects_non_string_event_type_as_validation_error(self):
        from liveyours.applications import validate_application_event

        for event_type in ([], {}, 1, True):
            with self.subTest(event_type=type(event_type).__name__), self.assertRaises(ValueError):
                validate_application_event({"event_type": event_type, "content": "Follow-up"})


class ApplicationMigrationTests(unittest.TestCase):
    def test_application_tables_include_lifecycle_checks_and_private_access(self):
        migration = Path(__file__).resolve().parents[1] / "migrations" / "0009_applications.sql"
        sql = migration.read_text(encoding="utf-8").lower()
        for marker in (
            "create table if not exists applications",
            "references opportunities(id) on delete restrict",
            "application_events",
            "enable row level security",
            "revoke all on table",
            "opportunity_id bigint not null unique references opportunities(id)",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, sql)
        self.assertNotIn("drop table", sql)
        self.assertNotIn("delete from", sql)


class ApplicationApiAuthTests(unittest.TestCase):
    def test_application_routes_require_authentication_before_database_access(self):
        client = live.app.test_client()
        requests = (
            ("get", "/api/applications"),
            ("post", "/api/applications"),
            ("patch", "/api/applications/1"),
            ("post", "/api/applications/1/events"),
        )
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            for method, path in requests:
                response = getattr(client, method)(path, json={})
                self.assertEqual(response.status_code, 401, path)
        get_db.assert_not_called()

    def test_invalid_application_input_is_rejected_before_database_access(self):
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "get_db") as get_db:
            response = client.post(
                "/api/applications",
                headers={"Origin": "http://localhost"},
                json={"opportunity_id": 0, "status": "auto_submitted"},
            )
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()

class _ApplicationStore:
    def __init__(self):
        self.opportunities = {12}
        self.applications = {}
        self.events = []
        self.requirements = []
        self.next_application_id = 1
        self.next_event_id = 1


class _ApplicationCursor:
    def __init__(self, store):
        self.store = store
        self.one = None
        self.many = []

    def __enter__(self): return self
    def __exit__(self, *_args): return False

    def execute(self, query, params=()):
        normalized = " ".join(query.lower().split())
        self.one, self.many = None, []
        if normalized.startswith("select id from opportunities where id"):
            if params[0] in self.store.opportunities:
                self.one = {"id": params[0]}
        elif normalized.startswith("select r.original_text from opportunity_requirements"):
            self.many = [{"original_text": value} for value in self.store.requirements]
        elif normalized.startswith("insert into applications"):
            opportunity_id, status, deadline, application_url, submitted_at, notes, required_documents, contact_name, contact_email, next_action, next_action_at = params
            if any(row["opportunity_id"] == opportunity_id for row in self.store.applications.values()):
                return
            app_id = self.store.next_application_id
            self.store.next_application_id += 1
            self.store.applications[app_id] = {
                "id": app_id, "opportunity_id": opportunity_id, "status": status,
                "application_deadline": deadline, "application_url": application_url,
                "submitted_at": submitted_at, "notes": notes,
                "required_documents": json.loads(required_documents), "contact_name": contact_name,
                "contact_email": contact_email, "next_action": next_action, "next_action_at": next_action_at,
                "created_at": "2026-12-03T00:00:00+00:00", "updated_at": "2026-12-03T00:00:00+00:00",
            }
            self.one = {"id": app_id}
        elif normalized.startswith("insert into application_events"):
            if "returning id" in normalized:
                app_id, event_type, content, occurred_at = params
            else:
                app_id = params[0]
                event_type, content, occurred_at = "other", "Application tracker entry created.", None
            event = {
                "id": self.store.next_event_id, "application_id": app_id, "event_type": event_type,
                "content": content, "occurred_at": occurred_at,
                "created_at": "2026-12-03T00:00:00+00:00",
            }
            self.store.next_event_id += 1
            self.store.events.append(event)
            if "returning id" in normalized:
                self.one = {key: value for key, value in event.items() if key != "application_id"}
        elif normalized.startswith("select id from applications where opportunity_id"):
            row = next((row for row in self.store.applications.values() if row["opportunity_id"] == params[0]), None)
            self.one = {"id": row["id"]} if row else None
        elif normalized.startswith("select id from applications where id"):
            self.one = {"id": params[0]} if params[0] in self.store.applications else None
        elif normalized.startswith("select a.id, a.opportunity_id"):
            row = self.store.applications.get(params[0])
            if row:
                self.one = {
                    **row, "opportunity_title": "Security PhD", "organization": "North University",
                    "country": "Germany", "opportunity_application_url": "https://north.example/apply",
                }
        elif normalized.startswith("select id, event_type, content, occurred_at, created_at from application_events"):
            self.many = [
                {key: value for key, value in event.items() if key != "application_id"}
                for event in self.store.events if event["application_id"] == params[0]
            ]
        else:
            raise AssertionError(f"Unexpected application SQL: {normalized}")

    def fetchone(self):
        value, self.one = self.one, None
        return value

    def fetchall(self):
        value, self.many = self.many, []
        return value


class _ApplicationConnection:
    def __init__(self, store): self.store = store
    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def cursor(self): return _ApplicationCursor(self.store)


class ApplicationApiFlowTests(unittest.TestCase):
    def setUp(self):
        self.client = live.app.test_client()
        with self.client.session_transaction() as session:
            session["authenticated"] = True
        self.store = _ApplicationStore()
        self.db_patch = patch.object(live, "get_db", return_value=_ApplicationConnection(self.store))
        self.db_patch.start()
        self.addCleanup(self.db_patch.stop)

    def test_user_can_track_an_opportunity_and_append_a_contact_event(self):
        created = self.client.post(
            "/api/applications", headers={"Origin": "http://localhost"},
            json={"opportunity_id": 12, "application_deadline": "2027-03-15", "required_documents": ["CV"]},
        )
        self.assertEqual(created.status_code, 201)
        application = created.json["application"]
        self.assertEqual(application["opportunity_title"], "Security PhD")
        self.assertEqual(application["required_documents"], [{"name": "CV", "complete": False}])

        event = self.client.post(
            f"/api/applications/{application['id']}/events",
            headers={"Origin": "http://localhost"},
            json={"event_type": "contact", "content": "Asked about language test validity."},
        )
        self.assertEqual(event.status_code, 201)
        self.assertEqual(event.json["event"]["event_type"], "contact")
        self.assertEqual(len(self.store.events), 2)

    def test_duplicate_opportunity_is_not_added_twice(self):
        first = self.client.post(
            "/api/applications", headers={"Origin": "http://localhost"}, json={"opportunity_id": 12},
        )
        duplicate = self.client.post(
            "/api/applications", headers={"Origin": "http://localhost"}, json={"opportunity_id": 12},
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(duplicate.status_code, 409)
        self.assertEqual(len(self.store.applications), 1)

    def test_application_checklist_is_seeded_from_explicit_document_requirements(self):
        self.store.requirements = ["Official transcript", "Two recommendation letters"]
        created = self.client.post(
            "/api/applications", headers={"Origin": "http://localhost"}, json={"opportunity_id": 12},
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json["application"]["required_documents"], [
            {"name": "Official transcript", "complete": False},
            {"name": "Two recommendation letters", "complete": False},
        ])

    def test_invalid_event_payload_is_rejected_without_database_access(self):
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "get_db") as get_db:
            response = client.post(
                "/api/applications/1/events",
                headers={"Origin": "http://localhost"},
                json={"event_type": "submit_for_me", "content": "Submit"},
            )
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()
