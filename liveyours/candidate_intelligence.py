"""Validated, provider-neutral candidate readiness rules.

These routines use only supplied profile and opportunity facts. They never infer
that an absent profile field means the candidate fails a requirement.
"""

from __future__ import annotations

import re
import math
from datetime import date
from copy import deepcopy

PROFILE_LIST_FIELDS = (
    "education", "skills", "certifications", "experience", "projects",
    "research", "languages", "publications", "portfolios", "documents",
    "preferences", "goals", "evidence",
)
PROFILE_TEXT_FIELDS = ("summary", "professional_summary")
MAX_PROFILE_TEXT = 120_000
MAX_LIST_ITEMS = 200
MAX_ITEM_TEXT = 2_000
REQUIREMENT_TYPES = {
    "education", "degree_level", "field_of_study", "grade", "technical_skill",
    "experience_years", "language", "nationality", "residency", "funding_condition",
    "required_document", "other",
}


def _bounded_json_value(value: object, depth: int = 0) -> bool:
    if depth > 5:
        return False
    if value is None or isinstance(value, (str, bool, int)):
        return not isinstance(value, str) or len(value) <= MAX_ITEM_TEXT
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, list):
        return len(value) <= 50 and all(_bounded_json_value(item, depth + 1) for item in value)
    if isinstance(value, dict):
        return len(value) <= 30 and all(isinstance(key, str) and len(key) <= 100 and _bounded_json_value(item, depth + 1) for key, item in value.items())
    return False


def _canonical_degree(value: object) -> str | None:
    words = _words(value)
    if words & {"phd", "doctorate", "doctoral"}:
        return "doctorate"
    if words & {"master", "masters", "msc", "ma", "bac+5"}:
        return "master"
    if words & {"bachelor", "bachelors", "licence", "license", "bac+3"}:
        return "bachelor"
    return None


def validate_requirements(value: object) -> list[dict]:
    if not isinstance(value, list) or len(value) > 100:
        raise ValueError("Requirements must be a list of at most 100 items.")
    result = []
    for item in value:
        if not isinstance(item, dict):
            raise ValueError("Each requirement must be an object.")
        kind = item.get("type")
        original = item.get("original_text")
        normalized = item.get("normalized", {})
        mandatory = item.get("mandatory")
        if kind not in REQUIREMENT_TYPES:
            raise ValueError("Unknown requirement type.")
        if not isinstance(original, str) or not original.strip() or len(original) > MAX_ITEM_TEXT:
            raise ValueError("Requirement wording is required and must be under 2,000 characters.")
        if not isinstance(normalized, dict) or len(normalized) > 20:
            raise ValueError("Normalized requirement data must be an object.")
        if not all(_bounded_json_value(item) for item in normalized.values()):
            raise ValueError("Normalized requirement data contains unsupported or oversized values.")
        if mandatory not in (True, False, None):
            raise ValueError("Mandatory must be true, false, or null.")
        source_id = item.get("source_id")
        if source_id is not None and (not isinstance(source_id, int) or isinstance(source_id, bool) or source_id < 1):
            raise ValueError("Source reference must be a positive integer.")
        result.append({"type": kind, "original_text": original.strip(), "normalized": deepcopy(normalized),
                       "mandatory": mandatory, "source_id": source_id})
    return result


def validate_profile(value: object) -> dict:
    if not isinstance(value, dict):
        raise ValueError("Profile must be an object.")
    allowed = set(PROFILE_TEXT_FIELDS) | set(PROFILE_LIST_FIELDS)
    if set(value) - allowed:
        raise ValueError("Profile contains unsupported fields.")
    result = {key: "" for key in PROFILE_TEXT_FIELDS}
    result.update({key: [] for key in PROFILE_LIST_FIELDS})
    for key in PROFILE_TEXT_FIELDS:
        field = value.get(key, "")
        if not isinstance(field, str) or len(field) > MAX_PROFILE_TEXT:
            raise ValueError(f"{key} must be text under {MAX_PROFILE_TEXT} characters.")
        result[key] = field.strip()
    for key in PROFILE_LIST_FIELDS:
        items = value.get(key, [])
        if not isinstance(items, list) or len(items) > MAX_LIST_ITEMS:
            raise ValueError(f"{key} must be a list of at most {MAX_LIST_ITEMS} items.")
        normalized = []
        for item in items:
            if not isinstance(item, dict) or len(item) > 32:
                raise ValueError(f"Each {key} item must be an object.")
            if any(not isinstance(k, str) or not isinstance(v, (str, int, float, bool, list, dict, type(None))) for k, v in item.items()):
                raise ValueError(f"Invalid {key} item value.")
            if any(not _bounded_json_value(v) for v in item.values()):
                raise ValueError(f"{key} item contains unsupported or oversized values.")
            if key == "evidence":
                if item.get("id") is not None and (not isinstance(item.get("id"), str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", item["id"])):
                    raise ValueError("Evidence id must be a short text identifier.")
                if item.get("evidence_type") not in {"certificate", "project", "internship", "employment", "academic_record", "language_test", "publication", "portfolio", "other"}:
                    raise ValueError("Each evidence record needs a supported evidence_type.")
                if not isinstance(item.get("title"), str) or not item["title"].strip():
                    raise ValueError("Each evidence record needs a title.")
                if item.get("verification_status") not in {"self_reported", "unverified", "pending", "verified", "conflicting"}:
                    raise ValueError("Evidence verification_status must be stated explicitly.")
                if item.get("date") not in (None, ""):
                    try:
                        date.fromisoformat(item["date"])
                    except (TypeError, ValueError) as exc:
                        raise ValueError("Evidence date must use YYYY-MM-DD.") from exc
                if item.get("document_id") is not None and (not isinstance(item["document_id"], int) or isinstance(item["document_id"], bool) or item["document_id"] < 1):
                    raise ValueError("Evidence document_id must be a positive integer.")
            normalized.append(deepcopy(item))
        result[key] = normalized
    return result


def profile_completeness(profile: dict) -> dict:
    sections = {
        "summary": bool(profile.get("summary") or profile.get("professional_summary")),
        **{field: bool(profile.get(field)) for field in PROFILE_LIST_FIELDS if field != "evidence"},
    }
    complete = sum(sections.values())
    return {"percent": round(100 * complete / len(sections)), "completed_sections": complete,
            "total_sections": len(sections), "sections": sections}


def _words(value: object) -> set[str]:
    if not isinstance(value, str):
        return set()
    return {word for word in re.findall(r"[a-z0-9+#.]+", value.casefold()) if len(word) > 1}


def _linked_evidence(profile: dict, claims: list[dict]) -> list[dict]:
    by_id = {item.get("id"): item for item in profile.get("evidence", []) if item.get("id")}
    linked = []
    for claim in claims:
        ids = claim.get("evidence_ids", [])
        supporting = [by_id[evidence_id] for evidence_id in ids if evidence_id in by_id]
        linked.append({"claim": claim, "supporting_evidence": supporting,
                       "claim_status": "evidence_linked" if supporting else "self_reported"})
    return linked


def _items_text(profile: dict, fields: tuple[str, ...]) -> str:
    chunks = []
    for field in fields:
        for item in profile.get(field, []) or []:
            if isinstance(item, dict):
                chunks.extend(str(v) for v in item.values() if isinstance(v, (str, int, float)))
    return " ".join(chunks)


def evaluate_eligibility(profile: dict, requirements: list[dict]) -> dict:
    results = []
    for req in requirements:
        kind = req.get("type", "other")
        original = req.get("original_text", "")
        data = req.get("normalized") or {}
        mandatory = req.get("mandatory") is True
        status, evidence, explanation, missing = "UNKNOWN", [], "The available information is insufficient to evaluate this requirement.", []
        if not mandatory:
            status, explanation = "UNKNOWN", "This requirement is not marked mandatory; review it manually."
        elif kind == "degree_level" and data.get("level"):
            levels = {_canonical_degree(x.get("level")) for x in profile.get("education", []) if x.get("level")}
            target = _canonical_degree(data["level"])
            levels.discard(None)
            if levels:
                if target:
                    matching = [x for x in profile["education"] if _canonical_degree(x.get("level")) == target]
                    if not matching:
                        status = "NOT_MET"
                        explanation = f"Recorded education does not list the required {data['level']} level."
                    elif data.get("requires_completion", True) and any(x.get("completed") is True or str(x.get("status", "")).casefold() in {"completed", "graduated"} for x in matching):
                        status = "MET"
                        explanation = f"A completed candidate qualification matches the required {data['level']} level."
                        evidence = [x for x in matching if x.get("completed") is True or str(x.get("status", "")).casefold() in {"completed", "graduated"}]
                    elif data.get("requires_completion", True) and all(x.get("completed") is False or str(x.get("status", "")).casefold() in {"in_progress", "in progress", "ongoing"} for x in matching):
                        status = "NOT_MET"
                        explanation = f"The matching {data['level']} qualification is recorded as incomplete or in progress."
                        evidence = matching
                    elif not data.get("requires_completion", True):
                        status = "MET"
                        explanation = f"Candidate education includes the required {data['level']} level."
                        evidence = matching
                    else:
                        missing = ["qualification completion status"]
                        evidence = matching
                else:
                    missing = ["comparable degree level"]
            else:
                missing = ["education level"]
        elif kind == "field_of_study" and data.get("field"):
            entries = profile.get("education", [])
            fields = [(x, _words(x.get("field", ""))) for x in entries]
            target = _words(data["field"])
            if any(words for _, words in fields):
                matching = [item for item, words in fields if target and target <= words]
                status = "MET" if matching else "NOT_MET"
                evidence = matching
                explanation = "A candidate education record matches the field." if matching else "Recorded fields of study do not match the requirement."
            else:
                missing = ["field of study"]
        elif kind == "grade" and data.get("minimum") is not None:
            candidate_scale = data.get("scale")
            grade_rows = [x for x in profile.get("education", []) if isinstance(x.get("grade"), (int, float))]
            grades = [x.get("grade") for x in grade_rows if candidate_scale and x.get("grade_scale") == candidate_scale]
            if grades:
                status = "MET" if max(grades) >= float(data["minimum"]) else "NOT_MET"
                evidence = [{"grade": max(grades), "scale": candidate_scale}]
                explanation = "Recorded grade meets the numeric threshold." if status == "MET" else "Recorded grade is below the numeric threshold."
            else:
                missing = ["academic grade on the requirement's comparable scale"]
        elif kind == "technical_skill" and data.get("skill"):
            target = _words(data["skill"])
            skills = profile.get("skills", [])
            available = [(item, _words(item.get("name", ""))) for item in skills]
            if available:
                matching = [item for item, words in available if target and target <= words]
                status = "MET" if matching else "NOT_MET"
                evidence = matching
                explanation = "The skill is listed in the candidate profile." if matching else "The recorded skills do not include the required skill."
            else:
                missing = ["technical skills"]
        elif kind == "language" and data.get("language"):
            languages = profile.get("languages", [])
            matches = [x for x in languages if str(x.get("name", "")).casefold() == str(data["language"]).casefold()]
            if matches:
                evidence = matches
                target_level, current = data.get("minimum_level"), str(matches[0].get("level", ""))
                order = {"a1": 1, "a2": 2, "b1": 3, "b2": 4, "c1": 5, "c2": 6}
                if target_level and str(target_level).casefold() in order and current.casefold() in order:
                    status = "MET" if order[current.casefold()] >= order[str(target_level).casefold()] else "NOT_MET"
                    explanation = "Recorded language level meets the threshold." if status == "MET" else "Recorded language level is below the threshold."
                else:
                    missing = ["comparable language proficiency level"]
            else:
                missing = [str(data["language"]) + " proficiency"]
        elif kind in {"experience_years", "nationality", "residency", "funding_condition", "required_document"}:
            profile_key = {"experience_years": "experience", "nationality": "preferences", "residency": "preferences", "funding_condition": "preferences", "required_document": "documents"}[kind]
            entries = profile.get(profile_key, [])
            if entries:
                missing = ["manual review of " + kind.replace("_", " ")]
            else:
                missing = [kind.replace("_", " ")]
        elif kind == "other":
            missing = ["structured interpretation of requirement"]
        evidence = _linked_evidence(profile, evidence)
        if missing:
            status = "UNKNOWN"
            explanation = "Missing or non-comparable information: " + ", ".join(missing) + "."
        results.append({"requirement": req, "status": status, "candidate_evidence": evidence,
                        "explanation": explanation, "confidence": 1.0 if status != "UNKNOWN" else 0.0,
                        "confidence_basis": "rule_comparable" if status != "UNKNOWN" else "missing_or_noncomparable_data",
                        "missing_information": missing})
    return {"requirements": results, "summary": {status: sum(1 for row in results if row["status"] == status) for status in ("MET", "NOT_MET", "UNKNOWN")}}


def estimate_competitiveness(profile: dict, opportunity: dict) -> dict:
    requirements = " ".join(str(opportunity.get(key) or "") for key in ("field", "requirements", "eligibility_requirements", "language_requirements"))
    target = _words(requirements)
    categories = {
        "technical_alignment": ("skills", "Technical skills listed in the candidate profile."),
        "academic_alignment": ("education", "Education and academic records."),
        "relevant_experience": ("experience", "Work and internship records."),
        "projects_and_achievements": ("projects", "Projects and practical achievements."),
        "research_alignment": ("research", "Research experience and interests."),
        "language_readiness": ("languages", "Language proficiency records."),
        "supporting_documents": ("documents", "Supporting documents linked in the profile."),
    }
    factors, strengths, weaknesses = [], [], []
    earned = possible = 0
    for key, (field, label) in categories.items():
        items = profile.get(field, []) or []
        present = bool(items)
        text = " ".join(str(v) for item in items if isinstance(item, dict) for v in item.values() if isinstance(v, (str, int, float)))
        matches = len(target & _words(text))
        # A populated section gets partial credit; relevance is only lexical evidence, not a quality judgment.
        score = (0 if not present else 5 + min(10, round(10 * matches / max(1, min(8, len(target))))))
        factors.append({"key": key, "label": label, "score": score, "max_score": 15,
                        "evidence": items[:5], "explanation": "No profile information supplied." if not present else f"{len(items)} record(s) supplied; {matches} requirement term(s) overlap."})
        possible += 15
        earned += score
        if score >= 10:
            strengths.append(label)
        else:
            weaknesses.append(label)
    score = round(100 * earned / possible) if possible else 0
    tier = "strong_alignment" if score >= 70 else "developing_alignment" if score >= 40 else "limited_evidence"
    return {"score": score, "tier": tier, "factors": factors, "positive_factors": strengths,
            "weaknesses": weaknesses, "notice": "This is an explainable profile-alignment estimate, not an admission or recruitment probability."}


def build_roadmap(eligibility: dict, competitiveness: dict, opportunity_id: int) -> list[dict]:
    actions = []
    for row in eligibility.get("requirements", []):
        if row["status"] == "NOT_MET" or row["status"] == "UNKNOWN":
            requirement = row["requirement"]
            actions.append({"title": "Resolve " + str(requirement.get("type", "requirement")).replace("_", " "),
                            "reason": row["explanation"], "opportunity_ids": [opportunity_id],
                            "priority": "high" if row["status"] == "NOT_MET" else "medium",
                            "estimated_effort": "Review and add evidence", "milestones": ["Confirm the criterion", "Add supporting evidence"], "status": "open"})
    for factor in competitiveness.get("factors", []):
        if factor["score"] < 10:
            actions.append({"title": "Strengthen " + factor["key"].replace("_", " "), "reason": factor["explanation"],
                            "opportunity_ids": [opportunity_id], "priority": "medium", "estimated_effort": "To be estimated",
                            "milestones": ["Choose a relevant next step", "Record evidence of completion"], "status": "open"})
    return actions
