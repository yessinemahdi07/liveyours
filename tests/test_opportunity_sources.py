import socket
import os
import unittest
from unittest.mock import patch

from liveyours import opportunity_sources as sources

os.environ["PYTHON_DOTENV_DISABLED"] = "1"
import app as live


def dns_record(ip):
    family = socket.AF_INET6 if ":" in ip else socket.AF_INET
    return (family, socket.SOCK_STREAM, 6, "", (ip, 443))


class OpportunitySourceValidationTests(unittest.TestCase):
    def test_source_refresh_interval_defaults_and_enforces_bounded_hours(self):
        base = {
            "name": "Research Feed", "source_type": "rss",
            "source_url": "https://feeds.example.org/rss", "source_category": "research",
        }

        self.assertEqual(live._validate_source_payload(base)["ingestion_config"]["refresh_interval_minutes"], 360)
        self.assertEqual(
            live._validate_source_payload({**base, "refresh_interval_minutes": 60})["ingestion_config"]["refresh_interval_minutes"],
            60,
        )
        self.assertEqual(
            live._validate_source_payload({**base, "refresh_interval_minutes": 10080})["ingestion_config"]["refresh_interval_minutes"],
            10080,
        )
        for invalid in (0, 59, 10081, True, "360"):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                live._validate_source_payload({**base, "refresh_interval_minutes": invalid})

    def test_feed_url_requires_https_hostname_without_credentials_or_custom_port(self):
        for url in (
            "http://feeds.example.org/jobs.xml",
            "https://user:pass@feeds.example.org/jobs.xml",
            "https://feeds.example.org:8443/jobs.xml",
            "https://127.0.0.1/jobs.xml",
            "https://localhost/jobs.xml",
            "file:///etc/passwd",
        ):
            with self.subTest(url=url), self.assertRaises(sources.FeedSourceError):
                sources.validate_feed_url(url, resolve=False)

    def test_feed_url_rejects_private_dns_answers_and_dns_failures(self):
        with patch.object(sources.socket, "getaddrinfo", return_value=[dns_record("203.0.113.12")]):
            with self.assertRaises(sources.FeedSourceError):
                sources.validate_feed_url("https://feeds.example.org/jobs.xml")

        with patch.object(sources.socket, "getaddrinfo", side_effect=socket.gaierror("synthetic DNS failure")):
            with self.assertRaises(sources.FeedSourceError):
                sources.validate_feed_url("https://feeds.example.org/jobs.xml")


class FeedParsingTests(unittest.TestCase):
    def test_rss_entries_preserve_title_link_summary_and_publication(self):
        xml = b"""<?xml version="1.0"?><rss version="2.0"><channel><title>Research</title>
          <item><title>Security PhD</title><link>https://uni.example/phd</link>
          <guid>position-1</guid><pubDate>Tue, 01 Dec 2026 12:00:00 +0000</pubDate>
          <description><![CDATA[Funded study in secure systems.]]></description></item>
        </channel></rss>"""
        entries, count = sources.parse_feed(xml, "rss")

        self.assertEqual(count, 1)
        self.assertEqual(entries[0].title, "Security PhD")
        self.assertEqual(entries[0].url, "https://uni.example/phd")
        self.assertEqual(entries[0].summary, "Funded study in secure systems.")
        self.assertIn("2026-12-01", entries[0].published_at)

    def test_atom_entries_preserve_alternate_link_and_content(self):
        xml = b"""<feed xmlns="http://www.w3.org/2005/Atom"><title>Jobs</title><entry>
          <id>urn:job:42</id><title>Graduate SOC analyst</title>
          <link rel="self" href="https://jobs.example/feed/42"/>
          <link rel="alternate" href="https://jobs.example/42"/>
          <updated>2026-12-02T10:30:00Z</updated><summary>Entry level security work.</summary>
        </entry></feed>"""
        entries, count = sources.parse_feed(xml, "atom")

        self.assertEqual(count, 1)
        self.assertEqual(entries[0].title, "Graduate SOC analyst")
        self.assertEqual(entries[0].url, "https://jobs.example/42")
        self.assertEqual(entries[0].summary, "Entry level security work.")

    def test_rss_one_rdf_feed_is_supported(self):
        xml = b"""<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
          <item><title>Research engineer</title><link>https://uni.example/job</link></item>
        </rdf:RDF>"""
        entries, count = sources.parse_feed(xml, "rss")
        self.assertEqual(count, 1)
        self.assertEqual(entries[0].title, "Research engineer")

    def test_malformed_xml_wrong_feed_type_and_entity_declarations_are_rejected(self):
        cases = (
            (b"<rss><channel>", "rss"),
            (b"<html><body>not a feed</body></html>", "rss"),
            (b"<!DOCTYPE rss [<!ENTITY x 'expanded'>]><rss><channel/></rss>", "rss"),
            (b"<feed xmlns='http://www.w3.org/2005/Atom'/>", "rss"),
        )
        for xml, kind in cases:
            with self.subTest(xml=xml[:30]), self.assertRaises(sources.FeedSourceError):
                sources.parse_feed(xml, kind)

    def test_deep_xml_is_rejected_with_bounded_complexity(self):
        xml = ("<rss><channel>" + "<x>" * 70 + "item" + "</x>" * 70 + "</channel></rss>").encode()
        with self.assertRaises(sources.FeedSourceError) as raised:
            sources.parse_feed(xml, "rss")
        self.assertEqual(raised.exception.code, "xml_too_complex")

    def test_feed_entry_count_and_content_are_bounded(self):
        items = "".join(f"<item><title>Job {index}</title></item>" for index in range(40))
        entries, count = sources.parse_feed(f"<rss><channel>{items}</channel></rss>".encode(), "rss")
        self.assertEqual(count, 40)
        self.assertEqual(len(entries), sources.MAX_FEED_ENTRIES)

        large = b"<rss><channel><item><title>" + b"x" * (sources.MAX_FEED_BYTES + 1) + b"</title></item></channel></rss>"
        with self.assertRaises(sources.FeedSourceError):
            sources.parse_feed(large, "rss")

    def test_feed_entry_limit_can_be_configured_but_never_exceeds_global_cap(self):
        items = "".join(f"<item><title>Job {index}</title></item>" for index in range(8))
        body = f"<rss><channel>{items}</channel></rss>".encode()
        entries, count = sources.parse_feed(body, "rss", max_entries=3)
        self.assertEqual(count, 8)
        self.assertEqual(len(entries), 3)
        for invalid in (0, 26, True, "3"):
            with self.subTest(invalid=invalid), self.assertRaises(sources.FeedSourceError):
                sources.parse_feed(body, "rss", max_entries=invalid)


class SafeFeedFetchTests(unittest.TestCase):
    def test_redirect_to_private_destination_is_rejected_before_second_connection(self):
        first = type("Response", (), {"status": 302, "getheader": lambda *_args, **_kwargs: "https://private.example/feed", "read": lambda *_args: b""})()
        connection = type("Connection", (), {"request": lambda *_a, **_k: None, "getresponse": lambda *_a: first, "close": lambda *_a: None})()
        with patch.object(sources, "resolve_public_addresses", side_effect=[["93.184.216.34"], sources.FeedSourceError("private_address")]) as resolve, patch.object(sources, "_PinnedHTTPSConnection", return_value=connection) as connect:
            with self.assertRaises(sources.FeedSourceError):
                sources.fetch_public_feed("https://feeds.example.org/jobs.xml")
        self.assertEqual(resolve.call_count, 2)
        connect.assert_called_once()

    def test_fetch_rejects_html_content_type_and_oversized_body(self):
        class Response:
            status = 200
            def __init__(self, content_type, body):
                self.content_type, self.body = content_type, body
            def getheader(self, key, default=None):
                return {"Content-Type": self.content_type, "Content-Length": str(len(self.body))}.get(key, default)
            def read(self, limit):
                return self.body[:limit]

        for response in (Response("text/html", b"<html/>"), Response("application/rss+xml", b"x" * (sources.MAX_FEED_BYTES + 1))):
            connection = type("Connection", (), {"request": lambda *_a, **_k: None, "getresponse": lambda *_a, r=response: r, "close": lambda *_a: None})()
            with patch.object(sources, "resolve_public_addresses", return_value=["93.184.216.34"]), patch.object(sources, "_PinnedHTTPSConnection", return_value=connection):
                with self.assertRaises(sources.FeedSourceError):
                    sources.fetch_public_feed("https://feeds.example.org/jobs.xml")


class _FakeCursor:
    def __init__(self, replies):
        self.replies = replies
        self.last = None
        self.statements = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=None):
        normalized = " ".join(query.lower().split())
        self.statements.append(normalized)
        self.last = next(
            (value for prefix, value in self.replies.items() if normalized.startswith(prefix)),
            None,
        )

    def fetchone(self):
        return self.last

    def fetchall(self):
        return self.last or []


class _FakeConnection:
    def __init__(self, cursor):
        self._cursor = cursor

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def cursor(self):
        return self._cursor


class _FeedPersistCursor(_FakeCursor):
    def __init__(self):
        super().__init__({})
        self.last = None
        self.batch_params = None
        self.item_params = None
        self.source_params = None

    def execute(self, query, params=None):
        normalized = " ".join(query.lower().split())
        self.last = None
        if normalized.startswith("insert into opportunity_ingestion_batches"):
            self.batch_params = params
            self.last = {"id": 77}
        elif normalized.startswith("select id, content_hash, ingestion_item_id from opportunity_feed_entries"):
            self.last = None
        elif normalized.startswith("select ingestion_item_id from opportunity_feed_entries"):
            self.last = None
        elif normalized.startswith("insert into opportunity_ingestion_items"):
            self.item_params = params
            self.last = {"id": 91}
        elif normalized.startswith("insert into opportunity_sources"):
            self.source_params = params
        elif normalized.startswith("select id, source_id, status, batch_id"):
            self.last = {
                "id": 12, "source_id": 3, "status": "succeeded", "batch_id": 77,
                "discovered_count": 1, "created_count": 1, "duplicate_count": 0,
            }


class _DuplicateFeedCursor(_FeedPersistCursor):
    def execute(self, query, params=None):
        normalized = " ".join(query.lower().split())
        self.last = None
        if normalized.startswith("insert into opportunity_ingestion_batches"):
            self.batch_params = params
            self.last = {"id": 78}
        elif normalized.startswith("select id, content_hash, ingestion_item_id from opportunity_feed_entries"):
            self.last = {"id": 55, "content_hash": "b" * 64, "ingestion_item_id": 91}
        elif normalized.startswith("select id, source_id, status, batch_id"):
            self.last = {
                "id": 13, "source_id": 3, "status": "succeeded", "batch_id": 78,
                "discovered_count": 1, "created_count": 0, "duplicate_count": 1,
            }


class OpportunitySourceApiTests(unittest.TestCase):
    def setUp(self):
        self.client = live.app.test_client()

    def authenticate(self):
        with self.client.session_transaction() as session:
            session["authenticated"] = True

    def test_source_endpoints_require_authentication(self):
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            response = self.client.get("/api/opportunity-sources")
            self.assertEqual(response.status_code, 401)
            response = self.client.post("/api/opportunity-sources", json={})
            self.assertEqual(response.status_code, 401)
            response = self.client.put("/api/opportunity-sources/1", json={})
            self.assertEqual(response.status_code, 401)
            response = self.client.post("/api/opportunity-sources/1/ingest", headers={"Origin": "http://localhost"})
            self.assertEqual(response.status_code, 401)
            response = self.client.get("/api/opportunity-sources/1/runs")
            self.assertEqual(response.status_code, 401)
            response = self.client.post("/api/opportunity-sources/import-curated", json={"sources": []})
            self.assertEqual(response.status_code, 401)
        get_db.assert_not_called()

    def test_curated_source_import_is_idempotent_and_stores_links_as_references(self):
        self.authenticate()

        class ImportCursor(_FakeCursor):
            def __init__(self):
                super().__init__({})
                self.last = None
                self.inserted = []
                self.category_inserts = []
                self.existing = [{"id": 4, "source_url": "https://euraxess.ec.europa.eu/jobs/search/"}]

            def execute(self, query, params=None):
                normalized = " ".join(query.lower().split())
                self.statements.append(normalized)
                if normalized.startswith("select id, source_url from opportunity_registered_sources"):
                    self.last = list(self.existing)
                elif normalized.startswith("insert into opportunity_registered_sources"):
                    self.inserted.append(params)
                    self.last = {"id": 20 + len(self.inserted)}
                    self.existing.append({"id": self.last["id"], "source_url": params[2]})
                elif normalized.startswith("insert into opportunity_registered_source_categories"):
                    self.category_inserts.append(params)
                    self.last = None
                else:
                    self.last = None

            def fetchall(self):
                return self.last or []

        cursor = ImportCursor()
        sources_payload = [
            {"name": "EURAXESS", "source_type": "manual", "source_url": "https://euraxess.ec.europa.eu/jobs/search", "source_category": "research", "category_ids": ["phd"]},
            {"name": "Official careers", "source_type": "manual", "source_url": "https://careers.example.org/security", "source_category": "employer", "category_ids": ["work"]},
            {"name": "Duplicate", "source_type": "manual", "source_url": "https://careers.example.org/security/", "source_category": "employer", "category_ids": ["work"]},
        ]
        response_source = {
            "id": 21, "name": "Official careers", "source_type": "manual", "source_url": "https://careers.example.org/security",
            "source_category": "employer", "geographic_scope": None, "country": None, "enabled": True,
            "last_attempted_at": None, "last_succeeded_at": None, "last_status": "never", "last_error_code": None,
            "ingestion_config": {"max_entries": 25, "refresh_interval_minutes": 360},
            "created_at": "2026-12-03T00:00:00+00:00", "updated_at": "2026-12-03T00:00:00+00:00", "category_ids": ["work"],
        }
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "_registered_source_response", return_value=response_source), \
             patch.object(live, "fetch_public_feed") as fetch:
            response = self.client.post(
                "/api/opportunity-sources/import-curated",
                headers={"Origin": "http://localhost"},
                json={"sources": sources_payload},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json["created_count"], 1)
        self.assertEqual(response.json["skipped_count"], 2)
        self.assertEqual(len(response.json["sources"]), 1)
        self.assertEqual(len(cursor.inserted), 1)
        self.assertEqual(cursor.inserted[0][1], "manual")
        self.assertIn("pg_advisory_xact_lock", " ".join(cursor.statements))
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "_registered_source_response", return_value=response_source):
            replay = self.client.post(
                "/api/opportunity-sources/import-curated",
                headers={"Origin": "http://localhost"},
                json={"sources": sources_payload},
            )
        self.assertEqual(replay.status_code, 200)
        self.assertEqual(replay.json["created_count"], 0)
        self.assertEqual(replay.json["skipped_count"], 3)
        fetch.assert_not_called()

    def test_curated_source_import_rejects_unsafe_payload_before_database_access(self):
        self.authenticate()
        with patch.object(live, "get_db") as get_db:
            response = self.client.post(
                "/api/opportunity-sources/import-curated",
                headers={"Origin": "http://localhost"},
                json={"sources": [{"name": "Unsafe", "source_type": "manual", "source_url": "http://127.0.0.1/private", "source_category": "other"}]},
            )
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()

    def test_invalid_feed_registration_is_rejected_before_database_access(self):
        self.authenticate()
        payload = {
            "name": "Unsafe feed", "source_type": "rss", "source_url": "http://127.0.0.1/private",
            "source_category": "research", "category_ids": ["phd"],
        }
        with patch.object(live, "get_db") as get_db:
            response = self.client.post(
                "/api/opportunity-sources", headers={"Origin": "http://localhost"}, json=payload,
            )
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()

    def test_manual_linkedin_source_is_saved_without_fetching_it(self):
        self.authenticate()
        cursor = _FakeCursor({"insert into opportunity_registered_sources": {"id": 7}})
        expected = {
            "id": 7, "name": "LinkedIn post", "source_type": "manual",
            "source_url": "https://www.linkedin.com/posts/example", "source_category": "linkedin",
            "geographic_scope": None, "country": None, "enabled": True, "category_ids": ["work"],
        }
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "_registered_source_response", return_value=expected), \
             patch.object(live, "fetch_public_feed") as fetch:
            response = self.client.post(
                "/api/opportunity-sources", headers={"Origin": "http://localhost"},
                json={
                    "name": "LinkedIn post", "source_type": "manual",
                    "source_url": "https://www.linkedin.com/posts/example",
                    "source_category": "linkedin", "category_ids": ["work"],
                },
            )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json["source"]["source_type"], "manual")
        fetch.assert_not_called()

    def test_feed_run_failure_is_reported_without_returning_raw_details(self):
        self.authenticate()
        cursor = _FakeCursor({
            "select id, name, source_type, source_url, enabled, ingestion_config from opportunity_registered_sources": {
                "id": 3, "name": "Research Feed", "source_type": "rss",
                "source_url": "https://feeds.example.org/rss", "enabled": True,
                "ingestion_config": {"max_entries": 25},
            },
            "select id, request_hash from opportunity_ingestion_runs": None,
            "select (last_attempted_at > current_timestamp - interval '60 seconds') as limited": {"limited": False},
            "insert into opportunity_ingestion_runs": {"id": 12},
        })
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "fetch_public_feed", side_effect=sources.FeedSourceError("private_address")), \
             patch.object(live, "_finish_opportunity_source_run") as finish:
            response = self.client.post(
                "/api/opportunity-sources/3/ingest",
                headers={"Origin": "http://localhost", "Idempotency-Key": "feed-run-key-001"},
            )
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json["error_code"], "private_address")
        self.assertNotIn("feeds.example.org", response.get_data(as_text=True))
        finish.assert_called_once_with(3, 12, "failed", "private_address")

    def test_run_idempotency_replay_does_not_fetch_again(self):
        self.authenticate()
        cursor = _FakeCursor({
            "select id, name, source_type, source_url, enabled, ingestion_config from opportunity_registered_sources": {
                "id": 3, "name": "Research Feed", "source_type": "rss",
                "source_url": "https://feeds.example.org/rss", "enabled": True,
                "ingestion_config": {"max_entries": 25},
            },
            "select id, request_hash from opportunity_ingestion_runs": {"id": 12, "request_hash": live.hashlib.sha256(b"opportunity-source:3:rss:https://feeds.example.org/rss").hexdigest()},
        })
        expected = {"id": 12, "source_id": 3, "status": "succeeded"}
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "_ingestion_run_response", return_value=expected), \
             patch.object(live, "fetch_public_feed") as fetch:
            response = self.client.post(
                "/api/opportunity-sources/3/ingest",
                headers={"Origin": "http://localhost", "Idempotency-Key": "feed-run-key-001"},
            )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json["replayed"])
        fetch.assert_not_called()

    def test_source_cooldown_rejects_repeat_before_fetch(self):
        self.authenticate()
        cursor = _FakeCursor({
            "select id, name, source_type, source_url, enabled, ingestion_config from opportunity_registered_sources": {
                "id": 3, "name": "Research Feed", "source_type": "rss",
                "source_url": "https://feeds.example.org/rss", "enabled": True,
                "ingestion_config": {"max_entries": 25},
            },
            "select id, request_hash from opportunity_ingestion_runs": None,
            "select (last_attempted_at > current_timestamp - interval '60 seconds') as limited": {"limited": True},
        })
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "fetch_public_feed") as fetch:
            response = self.client.post(
                "/api/opportunity-sources/3/ingest",
                headers={"Origin": "http://localhost", "Idempotency-Key": "feed-run-key-002"},
            )
        self.assertEqual(response.status_code, 429)
        fetch.assert_not_called()

    def test_scheduled_source_ingestion_obeys_the_same_cooldown_as_manual_ingestion(self):
        cursor = _FakeCursor({
            "select id, name, source_type, source_url, enabled, ingestion_config from opportunity_registered_sources": {
                "id": 3, "name": "Research Feed", "source_type": "rss",
                "source_url": "https://feeds.example.org/rss", "enabled": True,
                "ingestion_config": {"max_entries": 25},
            },
            "select id, request_hash from opportunity_ingestion_runs": None,
            "select (last_attempted_at > current_timestamp - interval '60 seconds') as limited": {"limited": True},
        })
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)), \
             patch.object(live, "fetch_public_feed") as fetch:
            result, status = live._execute_registered_feed_ingestion(3, "scheduled-feed-key-001", scheduled=True)

        self.assertEqual(status, 429)
        self.assertIn("recently", result["error"])
        fetch.assert_not_called()

    def test_unchanged_feed_entry_is_not_created_twice(self):
        entry = sources.FeedEntry(
            "Funded security PhD", "https://uni.example/phd", "Secure systems project.",
            "2026-12-01T12:00:00+00:00", "position-9", "b" * 64,
        )
        cursor = _DuplicateFeedCursor()
        source = {"id": 3, "name": "Research Feed", "source_type": "rss", "source_url": "https://feeds.example.org/rss"}
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)):
            result = live._persist_opportunity_feed_run(source, 13, [entry], 1, source["source_url"])
        self.assertEqual(result["duplicate_count"], 1)
        self.assertEqual(result["created_count"], 0)
        self.assertIsNone(cursor.item_params)
        self.assertIsNone(cursor.source_params)

    def test_feed_entries_become_unapproved_candidates_with_source_provenance(self):
        entry = sources.FeedEntry(
            "Funded security PhD", "https://uni.example/phd", "Secure systems project.",
            "2026-12-01T12:00:00+00:00", "position-9", "a" * 64,
        )
        cursor = _FeedPersistCursor()
        source = {"id": 3, "name": "Research Feed", "source_type": "rss", "source_url": "https://feeds.example.org/rss"}
        with patch.object(live, "get_db", return_value=_FakeConnection(cursor)):
            result = live._persist_opportunity_feed_run(source, 12, [entry], 1, source["source_url"])

        self.assertEqual(result["created_count"], 1)
        self.assertEqual(cursor.batch_params[1], source["source_url"])
        self.assertIn("Funded security PhD", cursor.batch_params[0])
        self.assertEqual(cursor.item_params[0], 77)
        self.assertEqual(cursor.item_params[1], "Funded security PhD")
        self.assertEqual(cursor.item_params[-1], ["https://uni.example/phd"])
        self.assertEqual(cursor.source_params[0], "https://uni.example/phd")
        self.assertIn("Source feed: https://feeds.example.org/rss", cursor.source_params[1])
        self.assertEqual(cursor.source_params[-1], 91)


if __name__ == "__main__":
    unittest.main()
