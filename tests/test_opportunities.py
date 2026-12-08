import re
import json
import os
import unittest
import copy
from pathlib import Path
from unittest.mock import MagicMock, patch
import requests

from liveyours.opportunities import CATEGORY_SECTIONS, segment_opportunities
# Unit tests must not import a developer's real provider secrets from .env.
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
import app as live


ROOT = Path(__file__).resolve().parents[1]


class _MemoryOpportunityStore:
    def __init__(self):
        self.batches = {}
        self.items = []
        self.sources = []
        self.next_batch_id = 1
        self.next_item_id = 1
        self.fail_next_source = False
        self.savepoint_state = None

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def cursor(self):
        return _MemoryOpportunityCursor(self)


class _MemoryOpportunityCursor:
    def __init__(self, store):
        self.store = store
        self.one = None
        self.many = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=None):
        query = " ".join(query.lower().split())
        params = params or ()
        self.one = None
        self.many = []
        if query.startswith("insert into opportunity_ingestion_batches"):
            pasted, source_url, request_hash, key = params
            if key not in self.store.batches:
                row = {
                    "id": self.store.next_batch_id,
                    "supplied_source_url": source_url,
                    "request_hash": request_hash,
                    "idempotency_key": key,
                    "processing_status": "processing",
                    "total_detected_items": 0,
                    "successful_items": 0,
                    "failed_items": 0,
                    "created_at": "now",
                    "updated_at": "now",
                    "original_pasted_text": pasted,
                }
                self.store.next_batch_id += 1
                self.store.batches[key] = row
                self.one = {"id": row["id"]}
        elif query.startswith("select id, request_hash from opportunity_ingestion_batches"):
            self.one = next((
                {"id": row["id"], "request_hash": row["request_hash"]}
                for row in self.store.batches.values() if row["idempotency_key"] == params[0]
            ), None)
        elif query.startswith("insert into opportunity_ingestion_items"):
            batch_id, title, description, excerpt, urls, classification = params[:6]
            status = "failed" if "'failed'" in query else "pending_review"
            row = {
                "id": self.store.next_item_id,
                "batch_id": batch_id,
                "candidate_title": title,
                "candidate_description": description,
                "original_excerpt": excerpt,
                "associated_urls": urls,
                "candidate_classification": classification,
                "processing_status": status,
                "error_code": "candidate_persistence_failed" if status == "failed" else None,
                "resulting_opportunity_id": None,
                "created_at": "now",
                "extracted_data": {},
                "extraction_schema_version": None,
                "provider_name": None,
                "model_name": None,
                "processing_attempts": 0,
                "last_processing_error": None,
                "possible_duplicate_opportunity_id": None,
                "processed_at": None,
                "reviewed_at": None,
            }
            self.store.next_item_id += 1
            self.store.items.append(row)
            if "returning id" in query:
                self.one = {"id": row["id"]}
        elif query.startswith("insert into opportunity_sources"):
            source_type, source_url, original_text, content_hash, item_id = params
            if self.store.fail_next_source:
                self.store.fail_next_source = False
                raise RuntimeError("synthetic source persistence failure")
            self.store.sources.append({
                "source_type": source_type,
                "source_url": source_url,
                "original_text": original_text,
                "content_hash": content_hash,
                "ingestion_item_id": item_id,
            })
        elif query.startswith("update opportunity_ingestion_batches"):
            status, total, successful, failed, batch_id = params
            row = next(row for row in self.store.batches.values() if row["id"] == batch_id)
            row.update({
                "processing_status": status,
                "total_detected_items": total,
                "successful_items": successful,
                "failed_items": failed,
            })
        elif query.startswith("select id, supplied_source_url, processing_status"):
            self.one = next((
                {key: row[key] for key in (
                    "id", "supplied_source_url", "processing_status", "total_detected_items",
                    "successful_items", "failed_items", "created_at", "updated_at",
                )}
                for row in self.store.batches.values() if row["id"] == params[0]
            ), None)
        elif query.startswith("select id, candidate_title, candidate_description"):
            self.many = [
                {key: row[key] for key in (
                    "id", "candidate_title", "candidate_description", "original_excerpt",
                    "associated_urls", "candidate_classification", "processing_status",
                    "error_code", "resulting_opportunity_id", "created_at",
                    "extracted_data", "extraction_schema_version", "provider_name", "model_name",
                    "processing_attempts", "last_processing_error", "possible_duplicate_opportunity_id",
                    "processed_at", "reviewed_at",
                )}
                for row in self.store.items if row["batch_id"] == params[0]
            ]
        elif query.startswith("select c.id, c.label,"):
            self.many = [
                {"id": key, "label": label, "opportunity_count": 0}
                for key, label in CATEGORY_SECTIONS
            ]
        elif query.startswith("savepoint "):
            self.store.savepoint_state = (
                copy.deepcopy(self.store.items),
                copy.deepcopy(self.store.sources),
                self.store.next_item_id,
            )
        elif query.startswith("rollback to savepoint "):
            items, sources, next_item_id = self.store.savepoint_state
            self.store.items = items
            self.store.sources = sources
            self.store.next_item_id = next_item_id
        elif query.startswith("release savepoint "):
            self.store.savepoint_state = None
        else:
            raise AssertionError(f"Unexpected SQL operation: {query[:80]}")

    def fetchone(self):
        result, self.one = self.one, None
        return result

    def fetchall(self):
        result, self.many = self.many, []
        return result


class OpportunitySegmentationTests(unittest.TestCase):
    def test_numbered_world_bank_undp_imf_course_list_yields_ten_candidates(self):
        text = """Training announcements
1. World Bank — Climate Finance Fundamentals
2. UNDP — Digital Governance Basics
3. IMF — Public Debt Analysis
4. World Bank — Poverty Measurement
5. UNDP — Sustainable Development Planning
6. IMF — Macroeconomic Statistics
7. World Bank — Procurement Essentials
8. UNDP — Humanitarian Coordination
9. IMF — Financial Programming
10. World Bank — Data for Development"""

        candidates = segment_opportunities(text)

        self.assertEqual(len(candidates), 10)
        self.assertIn("World Bank", candidates[0]["candidate_title"])
        self.assertEqual(candidates[0]["candidate_classification"], None)

    def test_bullet_list_and_continuation_are_preserved(self):
        candidates = segment_opportunities(
            "- Research internship in Berlin\n  Apply by sending a CV.\n"
            "• Fully funded fellowship in Oslo\n  Open to graduates."
        )
        self.assertEqual(len(candidates), 2)
        self.assertEqual(candidates[0]["candidate_title"], "Research internship in Berlin")
        self.assertNotIn("Research internship in Berlin", candidates[0]["candidate_description"])
        self.assertIn("sending a CV", candidates[0]["candidate_description"])
        self.assertIn("Open to graduates", candidates[1]["candidate_description"])

    def test_headings_pair_with_following_descriptions(self):
        candidates = segment_opportunities(
            "PhD in secure systems\nApplications are reviewed monthly.\n\n"
            "Scholarship for computing students\nFunding covers tuition."
        )
        self.assertEqual(len(candidates), 2)
        self.assertEqual(candidates[0]["candidate_title"], "PhD in secure systems")
        self.assertNotIn("PhD in secure systems", candidates[0]["candidate_description"])
        self.assertIn("reviewed monthly", candidates[0]["candidate_description"])

    def test_paragraph_announcements_are_separate_candidates(self):
        candidates = segment_opportunities(
            "Graduate internship at North Lab. Applicants need a computing degree.\n\n"
            "Online course from Open Institute. Registration closes soon."
        )
        self.assertEqual(len(candidates), 2)
        self.assertIn("North Lab", candidates[0]["original_excerpt"])
        self.assertIn("Open Institute", candidates[1]["original_excerpt"])

    def test_urls_are_associated_per_candidate_including_separate_url_lines(self):
        candidates = segment_opportunities(
            "1. PhD position at North Lab\nDetails: https://north.example/apply.\n"
            "https://north.example/faq\n2. Scholarship at South University\n"
            "https://south.example/apply"
        )
        self.assertEqual(candidates[0]["associated_urls"], [
            "https://north.example/apply", "https://north.example/faq"
        ])
        self.assertEqual(candidates[1]["associated_urls"], ["https://south.example/apply"])

    def test_text_without_links_remains_a_candidate_and_is_unclassified(self):
        candidates = segment_opportunities("A short announcement copied without a link.")
        self.assertEqual(len(candidates), 1)
        self.assertEqual(candidates[0]["associated_urls"], [])
        self.assertIsNone(candidates[0]["candidate_classification"])

    def test_uncertain_single_block_is_preserved_without_inventing_title(self):
        text = "Applications may open later; details are not available yet."
        candidates = segment_opportunities(text)
        self.assertEqual(len(candidates), 1)
        self.assertIsNone(candidates[0]["candidate_title"])
        self.assertEqual(candidates[0]["original_excerpt"], text)

    def test_empty_text_has_no_candidates(self):
        self.assertEqual(segment_opportunities(" \n\t "), [])


class OpportunityMigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sql = (ROOT / "migrations" / "0005_opportunity_ingestion.sql").read_text(encoding="utf-8")

    def test_category_seed_has_the_eight_requested_sections(self):
        seed_block = self.sql.split("INSERT INTO opportunity_categories", 1)[1].split("ON CONFLICT", 1)[0]
        rows = re.findall(r"\('([a-z_]+)',\s*'((?:[^']|'')*)'\)", seed_block)
        seeded_labels = {key: label.replace("''", "'") for key, label in rows}
        seeded = set(seeded_labels)
        expected = {key for key, _ in CATEGORY_SECTIONS}
        self.assertEqual(seeded, expected)
        self.assertEqual(seeded_labels["masters"], "Master's")

    def test_migration_has_relationship_and_idempotency_constraints(self):
        normalized = re.sub(r"\s+", " ", self.sql.lower())
        for fragment in (
            "references opportunities(id)",
            "references opportunity_categories(id)",
            "primary key (opportunity_id, category_id)",
            "idempotency_key text not null unique",
            "references opportunity_ingestion_batches(id)",
            "references opportunity_ingestion_items(id)",
        ):
            with self.subTest(fragment=fragment):
                self.assertIn(fragment, normalized)

    def test_deadlines_and_sources_allow_multiple_records_per_opportunity(self):
        normalized = re.sub(r"\s+", " ", self.sql.lower())
        self.assertEqual(normalized.count("opportunity_id bigint not null references opportunities(id)"), 2)
        self.assertIn("create index", normalized)
        self.assertIn("enable row level security", normalized)

    def test_migration_checks_batch_counts_and_source_reference_shape(self):
        normalized = re.sub(r"\s+", " ", self.sql.lower())
        self.assertIn("successful_items + failed_items <= total_detected_items", normalized)
        self.assertIn("source_type = 'submitted_url'", normalized)
        self.assertIn("source_url is not null", normalized)
        self.assertIn("opportunity_sources_ingestion_item_idx", normalized)


class OpportunityReviewMigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sql = (ROOT / "migrations" / "0006_opportunity_review.sql").read_text(encoding="utf-8")

    def test_review_state_preserves_existing_items_and_adds_workflow_statuses(self):
        normalized = re.sub(r"\s+", " ", self.sql.lower())
        self.assertIn("add column if not exists extracted_data jsonb", normalized)
        self.assertIn("update opportunity_ingestion_items", normalized)
        for status in ("pending_review", "processing", "processed", "needs_correction", "approved", "rejected", "duplicate", "promoted", "failed"):
            self.assertIn(f"'{status}'", normalized)
        self.assertIn("provider_name", normalized)
        self.assertIn("model_name", normalized)
        self.assertIn("last_processing_error", normalized)

    def test_canonical_extras_and_deadline_verification_are_constrained(self):
        normalized = re.sub(r"\s+", " ", self.sql.lower())
        self.assertIn("add column if not exists language_requirements", normalized)
        self.assertIn("add column if not exists availability_status", normalized)
        self.assertIn("add column if not exists precision", normalized)
        self.assertIn("add column if not exists verification_status", normalized)
        self.assertIn("precision in ('date', 'date_time', 'month', 'unknown')", normalized)


class OpportunityApiBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.client = live.app.test_client()

    def authenticated(self):
        with self.client.session_transaction() as session:
            session["authenticated"] = True

    def test_all_opportunity_endpoints_require_authentication(self):
        requests = (
            ("get", "/api/opportunity-categories"),
            ("get", "/api/ingestion-batches/1"),
            ("post", "/api/ingestion-batches"),
            ("post", "/api/ingestion-items/1/process"),
            ("put", "/api/ingestion-items/1"),
            ("post", "/api/ingestion-items/1/approve"),
            ("post", "/api/ingestion-items/1/reject"),
            ("post", "/api/ingestion-items/1/promote"),
            ("post", "/api/ingestion-items/1/merge-duplicate"),
            ("get", "/api/opportunities"),
        )
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            for method, path in requests:
                response = getattr(self.client, method)(path, json={"text": "example"})
                self.assertEqual(response.status_code, 401, path)
        get_db.assert_not_called()

    def test_recent_ingestion_history_includes_older_saved_batches(self):
        self.authenticated()
        cursor = MagicMock()
        cursor.fetchall.side_effect = [[{"id": 1}], [{"id": 9, "candidate_title": "Older saved candidate"}]]
        cursor.fetchone.return_value = {
            "id": 1, "supplied_source_url": None, "processing_status": "completed",
            "total_detected_items": 1, "successful_items": 1, "failed_items": 0,
            "created_at": "2026-12-01T00:00:00Z", "updated_at": "2026-12-01T00:00:00Z",
        }
        cursor_context = MagicMock()
        cursor_context.__enter__.return_value = cursor
        connection = MagicMock()
        connection.__enter__.return_value = connection
        connection.cursor.return_value = cursor_context
        with patch.object(live, "get_db", return_value=connection):
            response = self.client.get("/api/ingestion-batches")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["batches"][0]["items"][0]["candidate_title"], "Older saved candidate")
        self.assertIn("LIMIT 100", cursor.execute.call_args_list[0].args[0])

    def test_opportunity_api_returns_persisted_city_coordinates(self):
        self.authenticated()
        row = {
            "id": 4, "title": "City-located role", "description": None, "organization": "Example",
            "country": "France", "location_city": "Paris", "location_latitude": 48.8566,
            "location_longitude": 2.3522, "location_geocoded_at": "2026-12-04T12:00:00+00:00",
            "opportunity_type": "Job", "level": None, "field": "Cybersecurity", "funding_type": None,
            "stipend_available": None, "stipend_details": None, "coverage": None,
            "eligibility_requirements": None, "requirements": None, "language_requirements": None,
            "application_url": "https://example.org/apply", "official_source_url": "https://example.org/post",
            "availability_status": "active", "category_id": "work", "verification_status": "unverified",
        }
        cursor = MagicMock()
        cursor.fetchall.side_effect = [[row], []]
        cursor_context = MagicMock()
        cursor_context.__enter__.return_value = cursor
        connection = MagicMock()
        connection.__enter__.return_value = connection
        connection.cursor.return_value = cursor_context
        with patch.object(live, "get_db", return_value=connection):
            response = self.client.get("/api/opportunities")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["opportunities"][0]["location_city"], "Paris")
        self.assertEqual(response.json["opportunities"][0]["location_latitude"], 48.8566)
        self.assertEqual(response.json["opportunities"][0]["location_longitude"], 2.3522)
        self.assertIn("LIMIT 500", cursor.execute.call_args_list[0].args[0])

    def test_cross_origin_ingestion_is_rejected_before_database_access(self):
        self.authenticated()
        with patch.object(live, "get_db") as get_db:
            response = self.client.post(
                "/api/ingestion-batches",
                headers={"Origin": "https://outside.example"},
                json={"text": "Example opportunity", "idempotency_key": "request-0001"},
            )
        self.assertEqual(response.status_code, 403)
        get_db.assert_not_called()

    def test_malformed_empty_and_oversized_payloads_are_rejected_before_database_access(self):
        self.authenticated()
        too_many_candidates = "\n".join(f"{index}. Synthetic listing {index}" for index in range(1, 102))
        invalid_requests = (
            ({"malformed": True}, {"Content-Type": "application/json"}, b"{"),
            ({}, {}, None),
            ({"text": " \n "}, {}, None),
            ({"text": "x" * 50_001}, {}, None),
            ({"text": too_many_candidates}, {}, None),
        )
        with patch.object(live, "get_db") as get_db:
            for payload, headers, raw in invalid_requests:
                response = self.client.post(
                    "/api/ingestion-batches",
                    headers={"Origin": "http://localhost", **headers},
                    data=raw,
                    json=None if raw is not None else payload,
                )
                self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()

    def test_invalid_source_url_and_idempotency_key_are_rejected(self):
        self.authenticated()
        invalid_payloads = (
            {"text": "Example", "source_url": "javascript:alert(1)"},
            {"text": "Example", "source_url": "https://user:pass@example.org/path"},
            {"text": "Example", "source_url": "https://example.org:99999/path"},
            {"text": "Example", "idempotency_key": "bad key"},
        )
        with patch.object(live, "get_db") as get_db:
            for payload in invalid_payloads:
                response = self.client.post(
                    "/api/ingestion-batches",
                    headers={"Origin": "http://localhost"},
                    json=payload,
                )
                self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()

    def test_batch_persists_candidates_and_url_references_without_fetching_urls(self):
        self.authenticated()
        store = _MemoryOpportunityStore()
        text = "1. PhD position at North Lab\nhttps://north.example/apply\n2. Scholarship at South University"
        with patch.object(live, "get_db", return_value=store), patch.object(requests, "get") as get_url, patch.object(requests, "post") as post_url:
            response = self.client.post(
                "/api/ingestion-batches",
                headers={"Origin": "http://localhost"},
                json={"text": text, "source_url": "https://board.example/list", "idempotency_key": "batch-key-0001"},
            )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["batch"]["total_detected_items"], 2)
        self.assertEqual(response.json["batch"]["successful_items"], 2)
        self.assertFalse(response.json["replayed"])
        self.assertEqual(len(store.items), 2)
        self.assertEqual(len(store.sources), 3)
        self.assertEqual(store.items[0]["processing_status"], "pending_review")
        self.assertIsNone(store.items[0]["candidate_classification"])
        self.assertEqual(store.items[0]["candidate_title"], "PhD position at North Lab")
        self.assertNotIn("PhD position at North Lab", store.items[0]["candidate_description"])
        self.assertEqual(
            {(source["source_type"], source["source_url"]) for source in store.sources},
            {("submitted_url", "https://north.example/apply"), ("submitted_url", "https://board.example/list")},
        )
        self.assertTrue(all(source["original_text"] == store.items[source["ingestion_item_id"] - 1]["original_excerpt"] for source in store.sources))
        self.assertTrue(all(len(source["content_hash"]) == 64 for source in store.sources))
        get_url.assert_not_called()
        post_url.assert_not_called()

    def test_idempotency_replays_same_batch_and_rejects_changed_content(self):
        self.authenticated()
        store = _MemoryOpportunityStore()
        headers = {"Origin": "http://localhost"}
        with patch.object(live, "get_db", return_value=store):
            first = self.client.post(
                "/api/ingestion-batches", headers={**headers, "Idempotency-Key": "stable-key-0001"},
                json={"text": "First announcement."},
            )
            replay = self.client.post(
                "/api/ingestion-batches", headers=headers,
                json={"text": "First announcement.", "idempotency_key": "stable-key-0001"},
            )
            conflict = self.client.post(
                "/api/ingestion-batches", headers=headers,
                json={"text": "Changed announcement.", "idempotency_key": "stable-key-0001"},
            )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(replay.status_code, 200)
        self.assertTrue(replay.json["replayed"])
        self.assertEqual(replay.json["batch"]["id"], first.json["batch"]["id"])
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(len(store.batches), 1)
        self.assertEqual(len(store.items), 1)

    def test_categories_and_saved_batch_are_available_to_authenticated_user(self):
        self.authenticated()
        store = _MemoryOpportunityStore()
        with patch.object(live, "get_db", return_value=store):
            created = self.client.post(
                "/api/ingestion-batches",
                headers={"Origin": "http://localhost"},
                json={"text": "Unclear announcement; details coming later.", "idempotency_key": "review-key-001"},
            )
            batch_id = created.json["batch"]["id"]
            batch = self.client.get(f"/api/ingestion-batches/{batch_id}")
            missing = self.client.get("/api/ingestion-batches/999")
            categories = self.client.get("/api/opportunity-categories")
        self.assertEqual(batch.status_code, 200)
        self.assertEqual(batch.json["items"][0]["original_excerpt"], "Unclear announcement; details coming later.")
        self.assertIsNone(batch.json["items"][0]["candidate_title"])
        self.assertEqual(missing.status_code, 404)
        self.assertEqual(len(categories.json["categories"]), 8)

    def test_item_persistence_failure_is_retained_as_reviewable_partial_result(self):
        self.authenticated()
        store = _MemoryOpportunityStore()
        store.fail_next_source = True
        with patch.object(live, "get_db", return_value=store):
            response = self.client.post(
                "/api/ingestion-batches",
                headers={"Origin": "http://localhost"},
                json={
                    "text": "1. First opportunity\nhttps://one.example/apply\n2. Second opportunity",
                    "idempotency_key": "partial-key-001",
                },
            )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["batch"]["processing_status"], "partial_failure")
        self.assertEqual(response.json["batch"]["successful_items"], 1)
        self.assertEqual(response.json["batch"]["failed_items"], 1)
        self.assertEqual(len(response.json["items"]), 2)
        self.assertEqual(response.json["items"][0]["processing_status"], "failed")
        self.assertEqual(response.json["items"][0]["error_code"], "candidate_persistence_failed")
        self.assertEqual(response.json["items"][1]["processing_status"], "pending_review")


class _ProcessingStore:
    def __init__(self, count=1):
        self.batches = {1: {"id": 1, "supplied_source_url": None}}
        self.items = [
            {
                "id": item_id, "batch_id": 1, "candidate_title": f"Candidate {item_id}",
                "candidate_description": "Source description", "original_excerpt": f"Candidate {item_id} details",
                "associated_urls": [], "candidate_classification": None, "processing_status": "pending_review",
                "error_code": None, "resulting_opportunity_id": None, "created_at": "now",
                "extracted_data": {}, "extraction_schema_version": None, "provider_name": None,
                "model_name": None, "processing_attempts": 0, "last_processing_error": None,
                "possible_duplicate_opportunity_id": None, "processed_at": None, "reviewed_at": None,
                "processing_started_at": None,
            }
            for item_id in range(1, count + 1)
        ]
        self.opportunities = []
        self.sources = []
        self.deadlines = []
        self.category_links = []
        self.next_opportunity_id = 1

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def cursor(self):
        return _ProcessingCursor(self)


class _ProcessingCursor:
    def __init__(self, store):
        self.store = store
        self.one = None
        self.many = []
        self.rowcount = -1

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=None):
        query = " ".join(query.lower().split())
        params = params or ()
        self.one, self.many, self.rowcount = None, [], -1
        if query.startswith("select i.id, i.candidate_title"):
            item = next((row for row in self.store.items if row["id"] == params[0]), None)
            if item:
                self.one = {**item, "supplied_source_url": self.store.batches[item["batch_id"]]["supplied_source_url"]}
        elif query.startswith("select (%s < current_timestamp"):
            self.one = {"stale": False}
        elif query.startswith("update opportunity_ingestion_items set processing_status = 'processing'"):
            row = next(row for row in self.store.items if row["id"] == params[0])
            row.update({"processing_status": "processing", "processing_attempts": row["processing_attempts"] + 1})
            self.rowcount = 1
        elif query.startswith("select id, title, organization, country, application_url, official_source_url from opportunities"):
            self.many = copy.deepcopy(self.store.opportunities)
        elif query.startswith("update opportunity_ingestion_items set extracted_data = %s::jsonb"):
            raw, schema, provider, model, classification, status, duplicate_id, error, item_id = params
            row = next(row for row in self.store.items if row["id"] == item_id)
            row.update({"extracted_data": json.loads(raw), "extraction_schema_version": schema,
                        "provider_name": provider, "model_name": model, "candidate_classification": classification,
                        "processing_status": status, "possible_duplicate_opportunity_id": duplicate_id,
                        "error_code": error, "last_processing_error": None, "processed_at": "now"})
            self.rowcount = 1
        elif query.startswith("update opportunity_ingestion_items set processing_status = %s, error_code = %s"):
            status, code, last_error, item_id = params
            row = next(row for row in self.store.items if row["id"] == item_id)
            row.update({"processing_status": status, "error_code": code, "last_processing_error": last_error, "processed_at": "now"})
            self.rowcount = 1
        elif query.startswith("select id, batch_id, candidate_title, candidate_description"):
            self.one = copy.deepcopy(next((row for row in self.store.items if row["id"] == params[0]), None))
        elif query.startswith("select id from opportunity_ingestion_items where batch_id"):
            self.many = [{"id": row["id"]} for row in self.store.items if row["batch_id"] == params[0] and row["processing_status"] == "pending_review"][:2]
        else:
            raise AssertionError(f"Unexpected processing SQL: {query[:120]}")

    def fetchone(self):
        value, self.one = self.one, None
        return value

    def fetchall(self):
        value, self.many = self.many, []
        return value


class OpportunityProcessingApiTests(unittest.TestCase):
    def setUp(self):
        self.client = live.app.test_client()
        with self.client.session_transaction() as session:
            session["authenticated"] = True

    def test_review_routes_share_the_canonical_opportunity_categories(self):
        self.assertEqual(live.CATEGORY_SECTIONS, CATEGORY_SECTIONS)

    def test_promoted_item_replay_backfills_only_a_confirmed_known_city_pin(self):
        class ReplayStore:
            def __init__(self):
                self.opportunity = {"location_city": "Copenhagen", "country": "Denmark", "location_latitude": None, "location_longitude": None}
                self.queries = []

            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def cursor(self): return ReplayCursor(self)

        class ReplayCursor:
            def __init__(self, store): self.store = store; self.one = None
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def execute(self, query, params=None):
                normalized = " ".join(query.lower().split())
                self.store.queries.append(normalized)
                if normalized.startswith("select id, extracted_data, original_excerpt"):
                    self.one = {"id": 1, "extracted_data": {"title": "Security role", "city": "Copenhagen", "country": "Denmark"}, "original_excerpt": "Location: Copenhagen, Denmark", "processing_status": "promoted", "resulting_opportunity_id": 42}
                elif normalized.startswith("select location_city, country, location_latitude"):
                    self.one = self.store.opportunity.copy()
                elif normalized.startswith("update opportunities set location_latitude"):
                    latitude, longitude, _opportunity_id = params
                    self.store.opportunity.update({"location_latitude": latitude, "location_longitude": longitude})
                    self.one = None
                else:
                    raise AssertionError(f"Unexpected SQL in replay test: {normalized}")
            def fetchone(self): return self.one

        store = ReplayStore()
        with patch.object(live, "get_db", return_value=store):
            response = self.client.post("/api/ingestion-items/1/promote", headers={"Origin": "http://localhost"})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json["replayed"])
        self.assertEqual(store.opportunity["location_latitude"], 55.6867243)
        self.assertEqual(store.opportunity["location_longitude"], 12.5700724)
        self.assertFalse(any(query.startswith("insert into opportunities") for query in store.queries))

    def valid_completion(self, provider="ollama", model="qwen3:4b"):
        data = {
            "schema_version": "1.1", "title": "Secure Systems PhD", "category_id": "phd",
            "opportunity_type": "PhD position", "level": "Doctoral", "field": "Security",
            "funding": "Full tuition waiver and EUR 1,500 monthly stipend", "stipend": "EUR 1,500/month for 36 months", "funding_coverage": "Tuition and living costs",
            "country": "Germany", "city": None, "host_institution": "North University, Faculty of Computing", "eligibility": "Applicants must hold a relevant master's degree",
            "requirements": ["Two recommendation letters", "Research proposal up to 5 pages"], "language_requirements": ["IELTS Academic 6.5 overall; no band below 6.0"], "application_deadline": "Apply by 15 June 2027",
            "admission_deadline": None, "funding_deadline": None, "registration_deadline": None,
            "deadlines": [], "application_url": None, "source_post_url": None,
            "description": "Research on secure systems.", "status": "active", "confidence": 0.8,
            "missing_fields": ["eligibility"],
        }
        return {"choices": [{"message": {"content": json.dumps(data)}}], "liveyours": {"provider": provider, "model": model, "usage": {"total_tokens": 25}}}

    def test_candidate_processing_saves_validated_extraction_and_provider_metadata(self):
        store = _ProcessingStore()
        store.items[0]["associated_urls"] = ["https://north.example/phd"]
        with patch.object(live, "get_db", return_value=store), patch.object(live, "request_ai", return_value=self.valid_completion()) as completion:
            response = self.client.post("/api/ingestion-items/1/process", headers={"Origin": "http://localhost"})
        self.assertEqual(response.status_code, 200)
        item = response.json["item"]
        self.assertEqual(item["processing_status"], "processed")
        self.assertEqual(item["provider_name"], "ollama")
        self.assertEqual(item["model_name"], "qwen3:4b")
        extracted = item["extracted_data"]
        self.assertEqual(extracted["eligibility"], "Applicants must hold a relevant master's degree")
        self.assertEqual(extracted["requirements"], ["Two recommendation letters", "Research proposal up to 5 pages"])
        self.assertEqual(extracted["language_requirements"], ["IELTS Academic 6.5 overall; no band below 6.0"])
        self.assertEqual(extracted["funding"], "Full tuition waiver and EUR 1,500 monthly stipend")
        self.assertEqual(extracted["stipend"], "EUR 1,500/month for 36 months")
        self.assertEqual(extracted["host_institution"], "North University, Faculty of Computing")
        self.assertEqual(item["extracted_data"]["deadlines"][0]["normalized_date"], "2027-06-15")
        self.assertEqual(item["extracted_data"]["deadlines"][0]["original_text"], "Apply by 15 June 2027")
        extraction_user_message = completion.call_args.args[0]["messages"][1]["content"]
        self.assertIn("https://north.example/phd", extraction_user_message)
        self.assertEqual(completion.call_args.kwargs["task"], "opportunity_extraction")

    def test_reprocessing_a_processed_item_does_not_spend_another_ai_call(self):
        store = _ProcessingStore()
        store.items[0]["processing_status"] = "processed"
        with patch.object(live, "get_db", return_value=store), patch.object(live, "request_ai") as completion:
            response = self.client.post("/api/ingestion-items/1/process", headers={"Origin": "http://localhost"})
        self.assertEqual(response.status_code, 200)
        completion.assert_not_called()

    def test_batch_processing_handles_one_candidate_per_request_and_skips_failed_retries(self):
        store = _ProcessingStore(count=2)
        with patch.object(live, "get_db", return_value=store), patch.object(
            live, "request_ai", side_effect=[self.valid_completion(), RuntimeError("provider failure")]
        ) as completion:
            first = self.client.post("/api/ingestion-batches/1/process", headers={"Origin": "http://localhost"})
            self.assertEqual(first.status_code, 200)
            self.assertEqual(first.json["processed_count"], 1)
            self.assertTrue(first.json["has_more"])
            self.assertEqual([row["processing_status"] for row in store.items], ["processed", "pending_review"])
            second = self.client.post("/api/ingestion-batches/1/process", headers={"Origin": "http://localhost"})
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.json["processed_count"], 1)
        self.assertFalse(second.json["has_more"])
        self.assertEqual([row["processing_status"] for row in store.items], ["processed", "failed"])
        self.assertEqual(completion.call_count, 2)

        with patch.object(live, "get_db", return_value=store), patch.object(live, "request_ai") as completion:
            third = self.client.post("/api/ingestion-batches/1/process", headers={"Origin": "http://localhost"})
        self.assertEqual(third.json["processed_count"], 0)
        self.assertFalse(third.json["has_more"])
        completion.assert_not_called()


if __name__ == "__main__":
    unittest.main()
