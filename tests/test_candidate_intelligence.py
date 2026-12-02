import unittest
import os
from unittest.mock import patch
from pathlib import Path

from liveyours.candidate_intelligence import (
    estimate_competitiveness,
    evaluate_eligibility,
    profile_completeness,
    validate_profile,
    validate_requirements,
    build_roadmap,
)

os.environ["PYTHON_DOTENV_DISABLED"] = "1"
import app as live


class CandidateProfileValidationTests(unittest.TestCase):
    def test_valid_profile_is_normalized_without_inventing_data(self):
        profile = validate_profile({"summary": "Security student", "skills": [{"name": "Python", "level": "intermediate", "evidence_ids": []}]})
        self.assertEqual(profile["summary"], "Security student")
        self.assertEqual(profile["skills"][0]["name"], "Python")
        self.assertEqual(profile["education"], [])

    def test_invalid_profile_shapes_are_rejected(self):
        with self.assertRaises(ValueError):
            validate_profile({"skills": "Python"})

    def test_evidence_requires_type_title_and_explicit_verification(self):
        valid = {"evidence_type": "certificate", "title": "Network certificate", "verification_status": "self_reported", "date": "2025-05-10"}
        self.assertEqual(validate_profile({"evidence": [valid]})["evidence"][0]["title"], "Network certificate")
        with self.assertRaises(ValueError):
            validate_profile({"evidence": [{"title": "Certificate"}]})
        with self.assertRaises(ValueError):
            validate_profile({"evidence": [{**valid, "date": "not-a-date"}]})

    def test_profile_rejects_deep_or_oversized_nested_data(self):
        with self.assertRaises(ValueError):
            validate_profile({"projects": [{"details": [[[[[["deep"]]]]]]}]})

    def test_completeness_counts_only_supplied_sections(self):
        result = profile_completeness({"summary": "Security student", "skills": [{"name": "Python"}]})
        self.assertGreater(result["percent"], 0)
        self.assertLess(result["percent"], 100)

    def test_requirement_validation_preserves_verbatim_text_and_provenance(self):
        rows = validate_requirements([{"type": "language", "original_text": "English at C1 (certificate dated within 2 years)", "normalized": {"language": "English", "minimum_level": "C1"}, "mandatory": True, "source_id": 8}])
        self.assertEqual(rows[0]["original_text"], "English at C1 (certificate dated within 2 years)")
        self.assertEqual(rows[0]["source_id"], 8)

    def test_requirement_rejects_unknown_types_and_unbounded_text(self):
        with self.assertRaises(ValueError):
            validate_requirements([{"type": "mystery", "original_text": "x"}])
        with self.assertRaises(ValueError):
            validate_requirements([{"type": "other", "original_text": "x" * 2_001}])


class ReadinessEvaluationTests(unittest.TestCase):
    def test_eligibility_is_tri_state_and_missing_data_is_unknown(self):
        profile = {"education": [{"level": "bachelor", "field": "computer science", "grade": 15, "completed": True}], "skills": [{"name": "python", "level": "intermediate"}]}
        requirements = [
            {"type": "degree_level", "original_text": "Bachelor's degree required", "normalized": {"level": "bachelor"}, "mandatory": True},
            {"type": "language", "original_text": "English C1 required", "normalized": {"language": "English", "minimum_level": "C1"}, "mandatory": True},
            {"type": "technical_skill", "original_text": "Python required", "normalized": {"skill": "python"}, "mandatory": True},
        ]
        result = evaluate_eligibility(profile, requirements)
        self.assertEqual([item["status"] for item in result["requirements"]], ["MET", "UNKNOWN", "MET"])
        self.assertIn("English proficiency", result["requirements"][1]["missing_information"])

    def test_known_mismatch_is_not_met(self):
        result = evaluate_eligibility({"education": [{"level": "bachelor"}]}, [{"type": "degree_level", "original_text": "Master required", "normalized": {"level": "master"}, "mandatory": True}])
        self.assertEqual(result["requirements"][0]["status"], "NOT_MET")

    def test_degree_aliases_are_compared_and_claim_evidence_is_returned(self):
        profile = {"education": [{"level": "Licence", "completed": True, "evidence_ids": ["ev-1"]}],
                   "evidence": [{"id": "ev-1", "evidence_type": "academic_record", "title": "Transcript", "verification_status": "verified"}]}
        result = evaluate_eligibility(profile, [{"type": "degree_level", "original_text": "Bachelor degree", "normalized": {"level": "Bachelor"}, "mandatory": True}])
        self.assertEqual(result["requirements"][0]["status"], "MET")
        proof = result["requirements"][0]["candidate_evidence"][0]
        self.assertEqual(proof["claim_status"], "evidence_linked")
        self.assertEqual(proof["supporting_evidence"][0]["title"], "Transcript")

    def test_degree_with_unknown_completion_is_not_assumed_met(self):
        result = evaluate_eligibility({"education": [{"level": "bachelor"}]}, [{"type": "degree_level", "original_text": "Bachelor required", "normalized": {"level": "bachelor"}, "mandatory": True}])
        self.assertEqual(result["requirements"][0]["status"], "UNKNOWN")
        self.assertIn("completion", result["requirements"][0]["missing_information"][0])

    def test_incomparable_grading_scales_remain_unknown(self):
        result = evaluate_eligibility({"education": [{"grade": 3.8, "grade_scale": "4.0"}]}, [{"type": "grade", "original_text": "Minimum 12/20", "normalized": {"minimum": 12, "scale": "20"}, "mandatory": True}])
        self.assertEqual(result["requirements"][0]["status"], "UNKNOWN")

    def test_competitiveness_is_explainable_and_never_a_probability(self):
        result = estimate_competitiveness({"skills": [{"name": "python", "level": "advanced"}], "projects": [{"title": "Security lab"}]}, {"field": "Cybersecurity", "requirements": "Python security automation"})
        self.assertGreaterEqual(result["score"], 0)
        self.assertLessEqual(result["score"], 100)
        self.assertTrue(result["factors"])
        self.assertNotIn("probability", result)

    def test_roadmap_links_unknowns_to_opportunity_and_sets_status(self):
        eligibility = evaluate_eligibility({}, [{"type": "language", "original_text": "French B2", "normalized": {"language": "French", "minimum_level": "B2"}, "mandatory": True}])
        actions = build_roadmap(eligibility, {"factors": []}, 42)
        self.assertEqual(actions[0]["opportunity_ids"], [42])
        self.assertEqual(actions[0]["status"], "open")


class CandidateMigrationTests(unittest.TestCase):
    def test_migration_contains_versioned_and_immutable_history(self):
        from pathlib import Path
        sql = (Path(__file__).resolve().parents[1] / "migrations" / "0007_candidate_intelligence.sql").read_text(encoding="utf-8").lower()
        for marker in ("candidate_profile_versions", "opportunity_requirements", "opportunity_assessments", "readiness_roadmap_actions", "opportunity_version", "assessment snapshots are immutable", "enable row level security"):
            self.assertIn(marker, sql)
        self.assertIn("opportunity_snapshot jsonb", sql)
        self.assertIn("requirement_snapshot jsonb", sql)
        self.assertIn("primary key (evidence_id, profile_version_id)", sql)


class CandidateApiBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.client = live.app.test_client()

    def test_all_candidate_and_readiness_endpoints_require_authentication(self):
        requests = (
            ("get", "/api/candidate/profile"),
            ("put", "/api/candidate/profile"),
            ("get", "/api/candidate/profile/history"),
            ("get", "/api/opportunities/1/requirements"),
            ("put", "/api/opportunities/1/requirements"),
            ("get", "/api/opportunities/1/assessments"),
            ("post", "/api/opportunities/1/assessments"),
            ("get", "/api/readiness/roadmap"),
            ("patch", "/api/readiness/roadmap/1"),
        )
        with patch.object(live, "request_is_authenticated", return_value=False), patch.object(live, "get_db") as get_db:
            for method, path in requests:
                response = getattr(self.client, method)(path, json={"profile": {}})
                self.assertEqual(response.status_code, 401, path)
        get_db.assert_not_called()


class _ProfileStore:
    def __init__(self):
        self.rows = []
        self.evidence = []
        self.next_id = 1
        self.connection = _ProfileConnection(self)


class _ProfileConnection:
    def __init__(self, store): self.store = store
    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def cursor(self): return _ProfileCursor(self.store)
    def commit(self): pass


class _ProfileCursor:
    def __init__(self, store): self.store, self.one, self.many = store, None, []
    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def execute(self, query, params=()):
        normalized = " ".join(query.lower().split())
        self.one, self.many = None, []
        if normalized.startswith("select id, profile_version, profile_data from candidate_profile_versions"):
            self.one = self.store.rows[-1] if self.store.rows else None
        elif normalized.startswith("insert into candidate_profile_versions"):
            import json
            version, encoded = params
            row = {"id": self.store.next_id, "profile_version": version, "profile_data": json.loads(encoded), "created_at": "2026-12-02T00:00:00Z"}
            self.store.next_id += 1
            self.store.rows.append(row)
            self.one = {"id": row["id"], "created_at": row["created_at"]}
        elif normalized.startswith("insert into candidate_evidence"):
            self.store.evidence.append(params)
        elif normalized.startswith("select id from files"):
            self.many = []
    def fetchone(self): return self.one
    def fetchall(self): return self.many


class CandidateProfileVersionApiTests(unittest.TestCase):
    def setUp(self): self.client = live.app.test_client()

    def save(self, profile):
        return self.client.put("/api/candidate/profile", json={"profile": profile}, headers={"Origin": "http://localhost"})

    def test_profile_creation_updates_and_idempotent_replay_keep_versions(self):
        store = _ProfileStore()
        with patch.object(live, "get_db", return_value=store.connection):
            created = self.save({"summary": "First summary"})
            updated = self.save({"summary": "Revised summary"})
            replayed = self.save({"summary": "Revised summary"})
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json["profile_version"], 1)
        self.assertEqual(updated.status_code, 201)
        self.assertEqual(updated.json["profile_version"], 2)
        self.assertEqual(replayed.status_code, 200)
        self.assertTrue(replayed.json["replayed"])
        self.assertEqual([row["profile_data"]["summary"] for row in store.rows], ["First summary", "Revised summary"])

    def test_invalid_profile_is_rejected_before_database_access(self):
        with patch.object(live, "get_db") as get_db:
            response = self.client.put("/api/candidate/profile", json={"profile": {"skills": "Python"}}, headers={"Origin": "http://localhost"})
        self.assertEqual(response.status_code, 400)
        get_db.assert_not_called()


if __name__ == "__main__":
    unittest.main()
