"""Validation for opportunity-linked application tracking records."""

from __future__ import annotations

import re
from datetime import date
from urllib.parse import urlsplit


APPLICATION_STATUSES = frozenset({
    "saved", "interested", "preparing", "ready_to_apply", "submitted", "under_review",
    "interview", "assessment", "offer", "accepted", "rejected", "withdrawn", "expired", "archived",
})
APPLICATION_FIELDS = frozenset({
    "status", "application_deadline", "application_url", "submitted_at", "notes",
    "required_documents", "contact_name", "contact_email", "next_action", "next_action_at",
})
_EMAIL = re.compile(r"^[^\s@]{1,128}@[^\s@.]{1,128}(?:\.[^\s@.]{1,63})+$")


def _date_value(value: object, field: str) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise ValueError(f"{field} must be an ISO date.")
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError as exc:
        raise ValueError(f"{field} must be an ISO date.") from exc


def _application_url(value: object) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str) or len(value) > 2_048:
        raise ValueError("Application URL is invalid.")
    try:
        parsed = urlsplit(value.strip())
        if parsed.scheme.lower() != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None, 443):
            raise ValueError("Application URL must be HTTPS and cannot contain credentials or a custom port.")
    except ValueError as exc:
        raise ValueError("Application URL must be HTTPS and cannot contain credentials or a custom port.") from exc
    return value.strip()


def validate_application_payload(payload: object, *, partial: bool = False) -> dict:
    if not isinstance(payload, dict):
        raise ValueError("Send application details as a JSON object.")
    allowed = APPLICATION_FIELDS | (frozenset() if partial else {"opportunity_id"})
    if any(key not in allowed for key in payload):
        raise ValueError("Application details contain an unsupported field.")
    if partial and not payload:
        raise ValueError("Provide at least one application field to update.")

    result = {}
    if not partial or "opportunity_id" in payload:
        opportunity_id = payload.get("opportunity_id")
        if isinstance(opportunity_id, bool) or not isinstance(opportunity_id, int) or opportunity_id < 1:
            raise ValueError("Choose a valid opportunity.")
        result["opportunity_id"] = opportunity_id

    if "status" in payload or not partial:
        status = payload.get("status", "saved")
        if not isinstance(status, str) or status not in APPLICATION_STATUSES:
            raise ValueError("Choose a valid application status.")
        result["status"] = status

    for key in ("application_deadline", "submitted_at", "next_action_at"):
        if key in payload or not partial:
            result[key] = _date_value(payload.get(key), key.replace("_", " ").capitalize())

    if "application_url" in payload or not partial:
        result["application_url"] = _application_url(payload.get("application_url"))

    for key, limit in (("notes", 10_000), ("contact_name", 160), ("contact_email", 254), ("next_action", 500)):
        if key in payload or not partial:
            value = payload.get(key)
            if value is not None and (not isinstance(value, str) or len(value.strip()) > limit):
                raise ValueError(f"{key.replace('_', ' ').capitalize()} is too long or invalid.")
            normalized_value = value.strip() if isinstance(value, str) and value.strip() else None
            if key == "notes":
                normalized_value = normalized_value or ""
            result[key] = normalized_value
    if result.get("contact_email") and not _EMAIL.fullmatch(result["contact_email"]):
        raise ValueError("Contact email is invalid.")

    if "required_documents" in payload or not partial:
        documents = payload.get("required_documents", [])
        if not isinstance(documents, list) or len(documents) > 40:
            raise ValueError("Required documents must be a list of at most 40 items.")
        normalized = []
        for document in documents:
            if isinstance(document, str):
                name, complete = document, False
            elif isinstance(document, dict) and set(document).issubset({"name", "complete"}):
                name, complete = document.get("name"), document.get("complete", False)
            else:
                raise ValueError("Each required document needs a name and completion state.")
            if not isinstance(name, str) or not name.strip() or len(name.strip()) > 200 or not isinstance(complete, bool):
                raise ValueError("Required document names must be 1 to 200 characters.")
            normalized.append({"name": name.strip(), "complete": complete})
        result["required_documents"] = normalized
    return result


def validate_application_event(payload: object) -> dict:
    if not isinstance(payload, dict) or set(payload) - {"event_type", "content", "occurred_at"}:
        raise ValueError("Send a supported application event.")
    event_type = payload.get("event_type", "note")
    if not isinstance(event_type, str) or event_type not in {"note", "contact", "interview", "outcome", "other"}:
        raise ValueError("Choose a valid event type.")
    content = payload.get("content")
    if not isinstance(content, str) or not content.strip() or len(content.strip()) > 4_000:
        raise ValueError("Event details must contain 1 to 4,000 characters.")
    return {
        "event_type": event_type,
        "content": content.strip(),
        "occurred_at": _date_value(payload.get("occurred_at"), "Event date"),
    }


def build_required_document_checklist(existing: list[dict], opportunity_requirements: list[object]) -> list[dict]:
    """Use explicit opportunity document requirements only when the user gave none."""
    if existing:
        return existing[:40]
    result = []
    seen = set()
    for value in opportunity_requirements:
        if not isinstance(value, str):
            continue
        name = " ".join(value.split())
        key = name.casefold()
        if name and len(name) <= 200 and key not in seen:
            result.append({"name": name, "complete": False})
            seen.add(key)
        if len(result) == 40:
            break
    return result
