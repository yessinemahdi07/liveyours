import os
from pathlib import Path
import unittest
from unittest.mock import patch

os.environ["PYTHON_DOTENV_DISABLED"] = "1"

from liveyours.application_documents import (
    DOCUMENT_TYPES,
    build_application_document,
    validate_document_request,
)
import app as live


class ApplicationDocumentTests(unittest.TestCase):
    def test_supported_document_types_are_explicit(self):
        self.assertEqual(DOCUMENT_TYPES, {
            "cv", "cover_letter", "motivation_letter", "statement_of_purpose",
            "research_statement", "recruiter_email", "project_description",
        })

    def test_draft_uses_only_claims_linked_to_verified_evidence(self):
        profile = {
            "summary": "Unverified summary must not be copied.",
            "skills": [
                {"name": "Python", "level": "Intermediate", "evidence_ids": ["ev-python"]},
                {"name": "Cloud security", "evidence_ids": ["ev-cloud"]},
            ],
            "evidence": [
                {"id": "ev-python", "title": "Course completion", "verification_status": "verified"},
                {"id": "ev-cloud", "title": "Personal note", "verification_status": "self_reported"},
            ],
        }
        opportunity = {
            "title": "Security Research Internship",
            "organization": "Example Institute",
            "description": "Research secure systems.",
            "application_url": "https://example.org/apply",
        }

        result = build_application_document("cover_letter", opportunity, profile)

        self.assertIn("Security Research Internship", result["content"])
        self.assertIn("Example Institute", result["content"])
        self.assertIn("Python", result["content"])
        self.assertNotIn("Cloud security", result["content"])
        self.assertNotIn("Unverified summary", result["content"])
        self.assertIn("[Add your motivation", result["content"])
        self.assertEqual(result["source_facts"]["verified_evidence_ids"], ["ev-python"])
        self.assertIn("motivation", " ".join(result["missing_information"]).lower())

    def test_draft_is_deterministic_and_bounded(self):
        opportunity = {"title": "Role", "description": "x" * 10_000}
        first = build_application_document("cv", opportunity, {})
        second = build_application_document("cv", opportunity, {})
        self.assertEqual(first, second)
        self.assertLessEqual(len(first["content"]), 50_000)

    def test_document_request_rejects_unknown_type_and_oversized_content(self):
        for body in (
            {"document_type": "unknown"},
            {"document_type": "cv", "content": "x" * 50_001},
            {"document_type": "cv", "content": 4},
            {"document_type": "cv", "content": "bad\x00text"},
            {"document_type": "cv", "unexpected": True},
        ):
            with self.subTest(body=list(body)), self.assertRaises(ValueError):
                validate_document_request(body)

    def test_application_document_migration_is_private_and_versioned(self):
        migration = Path(__file__).resolve().parents[1] / "migrations" / "0011_application_documents.sql"
        sql = migration.read_text(encoding="utf-8").lower()
        for marker in (
            "create table application_documents",
            "references applications(id) on delete cascade",
            "references candidate_profile_versions(id) on delete set null",
            "unique (application_id, document_type, version)",
            "enable row level security",
            "create policy application_documents_runtime_access",
            "revoke all on table application_documents from anon",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, sql)
        self.assertNotIn("drop table", sql)
        self.assertNotIn("delete from", sql)


class ApplicationDocumentApiAuthTests(unittest.TestCase):
    def test_document_routes_require_authentication_before_database_access(self):
        client = live.app.test_client()
        requests = (
            ("get", "/api/applications/1/documents"),
            ("post", "/api/applications/1/documents"),
            ("post", "/api/applications/1/documents/1/approve"),
            ("post", "/api/applications/1/documents/1/restore"),
        )
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            for method, path in requests:
                response = getattr(client, method)(path, json={})
                self.assertEqual(response.status_code, 401, path)
        get_db.assert_not_called()

    def test_invalid_document_request_is_rejected_before_database_access(self):
        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "get_db") as get_db:
            response = client.post(
                "/api/applications/1/documents", headers={"Origin": "http://localhost"},
                json={"document_type": "not-a-document"},
            )
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()


if __name__ == "__main__":
    unittest.main()
