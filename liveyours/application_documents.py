"""Evidence-grounded application document scaffolds with no external inference."""

from __future__ import annotations

DOCUMENT_TYPES = frozenset({
    "cv", "cover_letter", "motivation_letter", "statement_of_purpose",
    "research_statement", "recruiter_email", "project_description",
})
MAX_DOCUMENT_CHARS = 50_000
MAX_DOCUMENT_VERSIONS = 50
MAX_SOURCE_TEXT = 4_000
PROFILE_SECTIONS = (
    ("education", "Education"), ("experience", "Experience"),
    ("skills", "Skills"), ("certifications", "Certifications"),
    ("projects", "Projects"), ("research", "Research"),
    ("languages", "Languages"), ("publications", "Publications"),
)
_PRIVATE_OR_META_KEYS = {
    "id", "evidence_id", "evidence_ids", "document_id", "verification_status",
    "source", "source_url", "url", "email", "phone", "address", "nationality",
}
_OPPORTUNITY_FIELDS = (
    ("title", "Opportunity"), ("organization", "Institution / employer"),
    ("country", "Country"), ("level", "Level"), ("field", "Field"),
    ("description", "Selection context"),
)


def validate_document_request(payload: object, *, allow_content: bool = True) -> dict:
    if not isinstance(payload, dict) or set(payload) - {"document_type", "content"}:
        raise ValueError("Send a supported document type and optional edited content.")
    document_type = payload.get("document_type")
    if not isinstance(document_type, str) or document_type not in DOCUMENT_TYPES:
        raise ValueError("Choose a supported application document type.")
    content = payload.get("content")
    if content is not None:
        if not allow_content or not isinstance(content, str) or not content.strip() or len(content) > MAX_DOCUMENT_CHARS or "\x00" in content:
            raise ValueError("Document content must contain 1 to 50,000 characters.")
        content = content.strip()
    return {"document_type": document_type, "content": content}


def _plain(value: object, limit: int = 500) -> str:
    if isinstance(value, (str, int, float)) and not isinstance(value, bool):
        return str(value).strip()[:limit]
    return ""


def _verified_profile_facts(profile: dict) -> tuple[list[str], list[str]]:
    evidence = {
        row.get("id"): row for row in profile.get("evidence", [])
        if isinstance(row, dict) and row.get("id") and row.get("verification_status") == "verified"
    }
    facts: list[str] = []
    used_ids: list[str] = []
    for field, label in PROFILE_SECTIONS:
        rows = profile.get(field, [])
        if not isinstance(rows, list):
            continue
        for row in rows[:100]:
            if not isinstance(row, dict):
                continue
            linked = [item for item in row.get("evidence_ids", []) if item in evidence] if isinstance(row.get("evidence_ids"), list) else []
            if not linked:
                continue
            pieces = []
            for key, value in row.items():
                if key in _PRIVATE_OR_META_KEYS:
                    continue
                text = _plain(value, 300)
                if text:
                    pieces.append(text)
            if pieces:
                facts.append(f"{label}: " + " · ".join(pieces)[:800])
                used_ids.extend(linked)
    return facts[:80], sorted(set(used_ids))


def build_application_document(document_type: str, opportunity: dict, profile: dict) -> dict:
    if document_type not in DOCUMENT_TYPES:
        raise ValueError("Choose a supported application document type.")
    opportunity = opportunity if isinstance(opportunity, dict) else {}
    profile = profile if isinstance(profile, dict) else {}
    facts, evidence_ids = _verified_profile_facts(profile)
    values = {key: _plain(opportunity.get(key), MAX_SOURCE_TEXT) for key, _ in _OPPORTUNITY_FIELDS}
    title = values["title"] or "[Opportunity title not provided]"
    organization = values["organization"] or "[Institution / employer not provided]"
    missing = []
    if not values["title"]:
        missing.append("Confirm the opportunity title from its official source.")
    if not values["organization"]:
        missing.append("Confirm the institution or employer.")
    if not facts:
        missing.append("Add profile claims linked to evidence marked verified.")
    if document_type in {"cover_letter", "motivation_letter", "statement_of_purpose", "research_statement", "recruiter_email"}:
        missing.append("[Add your motivation and specific fit using facts you have reviewed and approved.]")

    verified_section = "\n".join(f"- {fact}" for fact in facts) if facts else "[No verified candidate evidence is linked yet.]"
    context = "\n".join(
        f"- {label}: {values[key]}" for key, label in _OPPORTUNITY_FIELDS
        if values.get(key)
    ) or "[Opportunity details need confirmation from the original source.]"

    templates = {
        "cv": (
            "[Your name]\n[Your contact details]\n\n"
            f"Application target: {title} — {organization}\n\n"
            "PROFILE\n[Write a concise profile summary after reviewing your evidence.]\n\n"
            f"VERIFIED PROFILE EVIDENCE\n{verified_section}\n\n"
            "ADDITIONAL SECTIONS\n[Add only reviewed, accurate information for each relevant section.]\n"
        ),
        "cover_letter": (
            "[Your name]\n[Your contact details]\n[Date]\n\n"
            f"Re: {title} at {organization}\n\nDear Selection Committee,\n\n"
            f"I am applying for {title} at {organization}.\n\n"
            f"Verified experience and qualifications available for this draft:\n{verified_section}\n\n"
            "[Add your motivation and specific fit using facts you have reviewed and approved.]\n\n"
            "Sincerely,\n[Your name]\n"
        ),
        "motivation_letter": (
            f"Motivation letter — {title}\n{organization}\n\n"
            "[Explain why this opportunity fits your goals; this draft does not infer your motivation.]\n\n"
            f"Verified profile evidence:\n{verified_section}\n\n[Add a reviewed closing and signature.]\n"
        ),
        "statement_of_purpose": (
            f"Statement of purpose — {title}\n{organization}\n\n"
            "Academic and professional goals\n[Describe your goals in your own words.]\n\n"
            "Relevant verified preparation\n" + verified_section + "\n\n"
            "Fit with this programme\n[Connect verified preparation to confirmed programme criteria.]\n"
        ),
        "research_statement": (
            f"Research statement — {title}\n{organization}\n\n"
            f"Opportunity context:\n{context}\n\n"
            "Verified research and preparation evidence:\n" + verified_section + "\n\n"
            "Research interests\n[Describe interests, methods and questions you can substantiate.]\n"
        ),
        "recruiter_email": (
            f"Subject: Application — {title}\n\nDear [name / hiring team],\n\n"
            f"I am contacting you about {title} at {organization}.\n\n"
            f"Relevant verified evidence:\n{verified_section}\n\n"
            "[Add a concise, reviewed question or purpose for this message.]\n\nBest regards,\n[Your name]\n"
        ),
        "project_description": (
            f"Project description for {title}\n\n"
            "[Project name and dates]\n[Problem and your contribution]\n"
            f"Verified profile evidence available:\n{verified_section}\n\n"
            "[Add methods and outcomes only when supported by your records.]\n"
        ),
    }
    content = templates[document_type][:MAX_DOCUMENT_CHARS]
    source_facts = {
        "verified_evidence_ids": evidence_ids,
        "opportunity_fields": [key for key, _ in _OPPORTUNITY_FIELDS if values.get(key)],
        "generation_mode": "deterministic_scaffold_no_external_ai",
    }
    return {"content": content, "missing_information": missing, "source_facts": source_facts}
