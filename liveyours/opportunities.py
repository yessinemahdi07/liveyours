"""Deterministic helpers for pasted opportunity announcements."""

import re
import hashlib
import json
import uuid
from urllib.parse import urlparse


CATEGORY_SECTIONS = (
    ("internships", "Internships"),
    ("fellowships", "Fellowships"),
    ("phd", "PhD"),
    ("masters", "Master's"),
    ("work", "Work"),
    ("cdi", "CDI"),
    ("free_online_courses", "Free online courses"),
    ("scholarships", "Scholarships"),
)

URL_PATTERN = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
LIST_MARKER = re.compile(r"^(?P<indent>\s{0,3})(?:[-*•‣▪]|\d{1,3}[.)])\s+(?P<text>.+?)\s*$")
TRAILING_URL_PUNCTUATION = ".,;:!?)]}"
MAX_PASTED_TEXT_CHARS = 50_000
MAX_CANDIDATES = 100
MAX_SOURCE_URL_LENGTH = 2_048
MAX_IDEMPOTENCY_KEY_LENGTH = 128
IDEMPOTENCY_KEY_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{8,128}$")


class OpportunityInputError(ValueError):
    """Raised when an intake request exceeds the validated input contract."""


def validate_ingestion_payload(payload: object, header_idempotency_key: str | None = None) -> tuple[str, str | None, str]:
    if not isinstance(payload, dict):
        raise OpportunityInputError("Send a JSON object containing pasted text.")

    text = payload.get("text")
    if not isinstance(text, str) or not text.strip():
        raise OpportunityInputError("Paste at least one opportunity announcement.")
    if len(text) > MAX_PASTED_TEXT_CHARS:
        raise OpportunityInputError(f"Pasted text must be {MAX_PASTED_TEXT_CHARS:,} characters or fewer.")

    source_url = payload.get("source_url")
    if source_url is not None:
        if not isinstance(source_url, str):
            raise OpportunityInputError("Source URL must be a valid HTTP or HTTPS URL.")
        source_url = source_url.strip()
        if not source_url:
            source_url = None
        elif len(source_url) > MAX_SOURCE_URL_LENGTH or re.search(r"\s", source_url):
            raise OpportunityInputError("Source URL must be a valid HTTP or HTTPS URL.")
        else:
            try:
                parsed = urlparse(source_url)
                valid_port = parsed.port is None or 1 <= parsed.port <= 65535
            except ValueError:
                valid_port = False
                parsed = None
            if (
                parsed is None
                or parsed.scheme.lower() not in {"http", "https"}
                or not parsed.hostname
                or parsed.username is not None
                or parsed.password is not None
                or not valid_port
            ):
                raise OpportunityInputError("Source URL must be a valid HTTP or HTTPS URL without embedded credentials.")

    key = payload.get("idempotency_key", header_idempotency_key)
    if key is None:
        key = str(uuid.uuid4())
    if not isinstance(key, str) or len(key) > MAX_IDEMPOTENCY_KEY_LENGTH or not IDEMPOTENCY_KEY_PATTERN.fullmatch(key):
        raise OpportunityInputError("Idempotency key must be 8 to 128 letters, numbers, dots, underscores, colons, or hyphens.")

    return text, source_url, key


def ingestion_request_hash(text: str, source_url: str | None) -> str:
    encoded = json.dumps([text, source_url], ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def extract_urls(text: str) -> list[str]:
    """Return unique HTTP(S) links in source order; this function never fetches."""
    urls = []
    for match in URL_PATTERN.finditer(text):
        url = match.group(0).rstrip(TRAILING_URL_PUNCTUATION)
        if url and url not in urls:
            urls.append(url)
    return urls


def _without_urls(text: str) -> str:
    return URL_PATTERN.sub("", text).strip()


def _candidate(raw_lines: list[str], title: str | None = None) -> dict[str, object]:
    excerpt = "\n".join(line.rstrip() for line in raw_lines).strip()
    clean_lines = []
    title_line_removed = False
    normalized_title = _without_urls(title).strip() if title else None
    for line in raw_lines:
        clean_line = _without_urls(line).strip()
        if not clean_line:
            continue
        if normalized_title and not title_line_removed:
            marker = LIST_MARKER.match(clean_line)
            comparable = marker.group("text").strip() if marker else clean_line
            comparable = re.sub(r"^#{1,6}\s+", "", comparable).strip()
            if comparable == normalized_title:
                title_line_removed = True
                continue
        clean_lines.append(clean_line)
    if title is None and len(clean_lines) > 1:
        first = re.sub(r"^#{1,6}\s+", "", _without_urls(clean_lines[0])).strip()
        # A short standalone line can be presented as a candidate title because
        # it came directly from a line boundary; no semantic title is inferred.
        if first and len(first) <= 180 and not re.search(r"[.!?]$", first):
            title = first
            clean_lines = clean_lines[1:]
    description = "\n".join(_without_urls(line) for line in clean_lines).strip()
    if title is not None:
        title = _without_urls(title).strip() or None
    if not title and not description:
        description = ""
    return {
        "candidate_title": title,
        "candidate_description": description,
        "original_excerpt": excerpt,
        "associated_urls": extract_urls(excerpt),
        "candidate_classification": None,
    }


def _segment_list(lines: list[str]) -> list[dict[str, object]] | None:
    candidates = []
    current_lines: list[str] = []
    current_title: str | None = None
    found_marker = False

    def flush() -> None:
        nonlocal current_lines, current_title
        if current_lines:
            candidates.append(_candidate(current_lines, current_title))
        current_lines = []
        current_title = None

    for line in lines:
        marker = LIST_MARKER.match(line)
        if marker and not marker.group("indent"):
            found_marker = True
            flush()
            current_lines = [line]
            current_title = marker.group("text").strip()
        elif current_lines:
            current_lines.append(line)
        # Text before an explicit list is general context; the complete input
        # remains stored on its batch, so it is not fabricated into an item.
    flush()
    return candidates if found_marker else None


def _looks_like_heading(paragraph: str) -> bool:
    lines = [line.strip() for line in paragraph.splitlines() if line.strip()]
    if len(lines) != 1:
        return False
    line = re.sub(r"^#{1,6}\s+", "", lines[0]).strip()
    if not line or URL_PATTERN.search(line):
        return False
    return bool(lines[0].startswith("#") or (len(line) <= 180 and not re.search(r"[.!?]$", line)))


def segment_opportunities(text: str) -> list[dict[str, object]]:
    """Split copied text into reviewable candidates without semantic guesses.

    Numbered/bulleted items take precedence. Otherwise, blank-line paragraphs
    are separate candidates; a short standalone heading is paired with the
    paragraph that follows it. Uncertain text is always retained verbatim.
    """
    if not isinstance(text, str) or not text.strip():
        return []

    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    lines = normalized.split("\n")
    listed = _segment_list(lines)
    if listed is not None:
        return listed

    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", normalized) if part.strip()]
    candidates = []
    index = 0
    while index < len(paragraphs):
        paragraph = paragraphs[index]
        title = None
        raw = paragraph
        if _looks_like_heading(paragraph) and index + 1 < len(paragraphs):
            title = re.sub(r"^#{1,6}\s+", "", paragraph.strip()).strip()
            raw = f"{paragraph}\n{paragraphs[index + 1]}"
            index += 1
        candidates.append(_candidate(raw.splitlines(), title))
        index += 1
    return candidates
