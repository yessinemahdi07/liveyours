import os
from io import BytesIO
from pathlib import Path
import unittest
from xml.etree import ElementTree
from zipfile import ZipFile
from pypdf import PdfReader
from unittest.mock import patch

os.environ["PYTHON_DOTENV_DISABLED"] = "1"

from liveyours.application_documents import (
    DOCUMENT_TYPES,
    build_application_document,
    build_docx_bytes,
    build_pdf_bytes,
    validate_document_request,
)
import app as live


class ApplicationDocumentTests(unittest.TestCase):
    def test_pdf_export_is_parseable_and_contains_saved_document_text(self):
        content = "Security role\nVerified skills: Python"

        reader = PdfReader(BytesIO(build_pdf_bytes(content)))

        self.assertEqual(len(reader.pages), 1)
        self.assertIn("Security role", reader.pages[0].extract_text())
        self.assertIn("Verified skills: Python", reader.pages[0].extract_text())

    def test_pdf_export_rejects_unrepresentable_characters_instead_of_corrupting_text(self):
        with self.assertRaisesRegex(ValueError, "Windows-1252"):
            build_pdf_bytes("Research experience: العربية")

    def test_pdf_export_creates_multiple_parseable_pages_for_long_documents(self):
        content = "\n".join(f"Verified section {index}" for index in range(100))
        reader = PdfReader(BytesIO(build_pdf_bytes(content)))

        self.assertGreater(len(reader.pages), 1)
        extracted = "\n".join(page.extract_text() for page in reader.pages)
        self.assertIn("Verified section 0", extracted)
        self.assertIn("Verified section 99", extracted)

    def test_docx_export_is_a_valid_word_package_and_preserves_reviewed_text(self):
        content = "Security role & research\n\nVerified: Python <3>"

        archive = ZipFile(BytesIO(build_docx_bytes(content)))
        document = ElementTree.fromstring(archive.read("word/document.xml"))
        paragraphs = [
            "".join(node.text or "" for node in paragraph.findall(".//{*}t"))
            for paragraph in document.findall(".//{*}p")
        ]

        self.assertEqual(paragraphs, ["Security role & research", "", "Verified: Python <3>"])
        self.assertIn("[Content_Types].xml", archive.namelist())
        self.assertIn("_rels/.rels", archive.namelist())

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
            ("get", "/api/applications/1/documents/1/export.docx"),
            ("get", "/api/applications/1/documents/1/export.pdf"),
            ("post", "/api/applications/1/documents"),
            ("post", "/api/applications/1/documents/1/approve"),
            ("post", "/api/applications/1/documents/1/restore"),
        )
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            for method, path in requests:
                response = getattr(client, method)(path, json={})
                self.assertEqual(response.status_code, 401, path)
        get_db.assert_not_called()

    def test_saved_document_export_returns_a_scoped_docx_attachment(self):
        class Cursor:
            rowcount = 1
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def execute(self, query, params):
                self.query, self.params = query, params
            def fetchone(self):
                return {"document_type": "cv", "version": 2, "content": "Verified skills\nPython"}

        class Connection:
            def __init__(self): self.cursor_value = Cursor()
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def cursor(self): return self.cursor_value

        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        connection = Connection()
        with patch.object(live, "get_db", return_value=connection):
            response = client.get("/api/applications/4/documents/12/export.docx")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
        self.assertIn("application-4-v2.docx", response.headers["Content-Disposition"])
        self.assertEqual(connection.cursor_value.params, (12, 4))
        archive = ZipFile(BytesIO(response.data))
        self.assertIn(b"Verified skills", archive.read("word/document.xml"))

    def test_saved_document_export_returns_a_scoped_pdf_attachment(self):
        class Cursor:
            rowcount = 1
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def execute(self, query, params): self.query, self.params = query, params
            def fetchone(self):
                return {"document_type": "cv", "version": 2, "content": "Verified skills: Python"}

        class Connection:
            def __init__(self): self.cursor_value = Cursor()
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def cursor(self): return self.cursor_value

        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        connection = Connection()
        with patch.object(live, "get_db", return_value=connection):
            response = client.get("/api/applications/4/documents/12/export.pdf")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "application/pdf")
        self.assertIn("application-4-v2.pdf", response.headers["Content-Disposition"])
        self.assertEqual(connection.cursor_value.params, (12, 4))
        self.assertIn("Verified skills: Python", PdfReader(BytesIO(response.data)).pages[0].extract_text())

    def test_pdf_export_explains_unsupported_scripts_without_returning_document_text(self):
        class Cursor:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def execute(self, _query, _params): pass
            def fetchone(self): return {"document_type": "cv", "version": 2, "content": "private Arabic text"}

        class Connection:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def cursor(self): return Cursor()

        client = live.app.test_client()
        with client.session_transaction() as session:
            session["authenticated"] = True
        with patch.object(live, "get_db", return_value=Connection()), patch.object(
            live, "build_pdf_bytes", side_effect=ValueError("PDF export currently supports Windows-1252 text; use DOCX for other scripts.")
        ):
            response = client.get("/api/applications/4/documents/12/export.pdf")

        self.assertEqual(response.status_code, 422)
        self.assertIn("use DOCX for other scripts", response.json["error"])
        self.assertNotIn("private Arabic text", response.get_data(as_text=True))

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
