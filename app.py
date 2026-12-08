import os
import json
import re
import hmac
import hashlib
import ipaddress
import math
import secrets
import uuid
import threading
import time
from liveyours.structured_logging import configure_structured_logging
from io import BytesIO
from contextlib import contextmanager
import psycopg2
from psycopg2.extras import RealDictCursor
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from flask import Flask, request, jsonify, send_file, send_from_directory, Response, session
from dotenv import load_dotenv
from urllib.parse import urlparse, urlsplit
from werkzeug.utils import secure_filename
from liveyours.documents import DocumentLimits, extract_document_text as _extract_document_text, select_document_excerpt, sample_document_text
from liveyours.ai.providers import account_id_is_valid, has_provider_key, request_completion
from liveyours.opportunities import (
    CATEGORY_SECTIONS,
    MAX_CANDIDATES,
    OpportunityInputError,
    ingestion_request_hash,
    segment_opportunities,
    validate_ingestion_payload,
)
from liveyours.opportunity_sources import (
    FeedSourceError,
    fetch_public_feed,
    parse_feed,
    validate_feed_url,
)
from liveyours.opportunity_processing import (
    EXTRACTION_SCHEMA_VERSION,
    OpportunityExtractionError,
    find_possible_duplicate,
    process_candidate_text,
    classify_opportunity_type,
    validate_extracted_opportunity,
    city_is_explicit,
)
from liveyours.opportunity_geocoding import geocode_explicit_city, known_city_coordinates
from liveyours.candidate_intelligence import (
    build_roadmap,
    estimate_competitiveness,
    evaluate_eligibility,
    profile_completeness,
    validate_profile,
    validate_requirements,
)
from liveyours.applications import (
    build_required_document_checklist,
    validate_application_event,
    validate_application_payload,
)
from liveyours.application_documents import (
    DOCX_MIME_TYPE,
    PDF_MIME_TYPE,
    MAX_DOCUMENT_CHARS,
    MAX_DOCUMENT_VERSIONS,
    build_application_document,
    build_docx_bytes,
    build_pdf_bytes,
    validate_document_request,
)
from liveyours.background_jobs import (
    claim_next_job,
    create_due_notifications,
    DEFAULT_SOURCE_REFRESH_MINUTES,
    enqueue_deadline_scan,
    enqueue_due_source_ingestions,
    MAX_SOURCE_REFRESH_MINUTES,
    SOURCE_FETCH_COOLDOWN_SECONDS,
    MIN_SOURCE_REFRESH_MINUTES,
    retry_delay_seconds,
    scheduler_token_matches,
)
from liveyours.telegram import TelegramDeliveryError, send_telegram_message, telegram_configuration_is_valid
from liveyours.notifications import (
    NOTIFICATION_CATEGORIES,
    create_notification,
    create_telegram_test_notification,
)
from liveyours.login_throttle import LoginAttemptLimiter, settings_from_environment
from liveyours.env_check import session_secret_is_adequate

load_dotenv()
app = Flask(__name__, static_folder='frontend/dist')
configure_structured_logging()
MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_DOCUMENT_PAGES = 50
MAX_STORED_DOCUMENT_CHARS = 30_000
MAX_SPREADSHEET_SHEETS = 12
MAX_SPREADSHEET_ROWS = 5_000
MAX_SPREADSHEET_COLUMNS = 64
MAX_SPREADSHEET_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
MAX_CHAT_ATTACHMENT_CHARS = 12_000
MAX_FLASHCARD_SOURCE_CHARS = 16_000
MAX_CHAT_HISTORY_CHARS = 6_000
MAX_CHAT_MESSAGE_CHARS = 10_000
# iPhone 13 photographs are about 12 MP; keep one full-resolution scan usable
# while limiting worst-case OCR memory on Render's small free instance.
MAX_IMAGE_PIXELS = 13_000_000
app.config['MAX_CONTENT_LENGTH'] = MAX_UPLOAD_BYTES
APP_USERNAME = os.environ.get("APP_USERNAME", "liveyours")
APP_PASSWORD = os.environ.get("APP_PASSWORD", "")
SESSION_SECRET_KEY = os.environ.get("SESSION_SECRET_KEY", "")
LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN = os.environ.get(
    "LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN", ""
).strip()
_LOGIN_THROTTLE_SETTINGS, LOGIN_THROTTLE_CONFIG_ERRORS = settings_from_environment()
LOGIN_FAILURE_LIMIT = _LOGIN_THROTTLE_SETTINGS.limit
LOGIN_FAILURE_WINDOW_SECONDS = _LOGIN_THROTTLE_SETTINGS.window_seconds
LOGIN_FAILURE_MAX_CLIENTS = _LOGIN_THROTTLE_SETTINGS.max_clients
RENDER_DEPLOYMENT = os.environ.get("RENDER") == "true"
SCHEDULER_SHARED_SECRET = os.environ.get("SCHEDULER_SHARED_SECRET", "")
TELEGRAM_NOTIFICATIONS_ENABLED = os.environ.get("TELEGRAM_NOTIFICATIONS_ENABLED", "false").lower() == "true"
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "")
LIVEYOURS_TIMEZONE = os.environ.get("LIVEYOURS_TIMEZONE", "Africa/Tunis")
_LOGIN_THROTTLER = LoginAttemptLimiter(_LOGIN_THROTTLE_SETTINGS)
CLOUD_AI_FALLBACK = os.environ.get("CLOUD_AI_FALLBACK", "false").lower() in ("1", "true", "yes")
if os.environ.get("RENDER") == "true" and not APP_PASSWORD:
    raise RuntimeError("APP_PASSWORD must be configured before deploying LiveYours on Render")
if os.environ.get("RENDER") == "true" and not SESSION_SECRET_KEY:
    raise RuntimeError("SESSION_SECRET_KEY must be configured before deploying LiveYours on Render")
if RENDER_DEPLOYMENT and not session_secret_is_adequate(SESSION_SECRET_KEY):
    raise RuntimeError("SESSION_SECRET_KEY must contain at least 32 characters before deploying LiveYours on Render")

app.config.update(
    SECRET_KEY=SESSION_SECRET_KEY or secrets.token_urlsafe(48),
    SESSION_COOKIE_NAME="liveyours_session",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SECURE=os.environ.get("RENDER") == "true",
    SESSION_COOKIE_SAMESITE="Lax",
    PERMANENT_SESSION_LIFETIME=timedelta(days=30),
    SESSION_REFRESH_EACH_REQUEST=False,
)


def request_is_local_development():
    hostname = (urlparse(f"//{request.host}").hostname or "").lower()
    return (
        not APP_PASSWORD
        and request.remote_addr in {"localhost", "127.0.0.1", "::1"}
        and hostname in {"localhost", "127.0.0.1", "::1"}
    )


def login_client_address():
    """Use socket identity locally; on Render trust only its Cloudflare edge IP header."""
    candidate = request.remote_addr or ""
    if RENDER_DEPLOYMENT:
        forwarded_client = request.headers.get("CF-Connecting-IP", "").strip()
        try:
            candidate = ipaddress.ip_address(forwarded_client).compressed
        except ValueError:
            pass
    try:
        return ipaddress.ip_address(candidate).compressed
    except ValueError:
        return "unknown"


def login_client_bucket_key(client_address: str | None = None) -> str:
    address = client_address if client_address is not None else login_client_address()
    signing_key = str(app.secret_key).encode("utf-8")
    return hmac.new(signing_key, f"login-throttle:{address}".encode("utf-8"), hashlib.sha256).hexdigest()


def login_attempt_retry_after(client_key: str | None = None) -> int | None:
    key = client_key if client_key is not None else login_client_bucket_key()
    return _LOGIN_THROTTLER.retry_after(key)


def login_attempt_is_throttled(client_key: str | None = None) -> bool:
    return login_attempt_retry_after(client_key) is not None


def record_login_failure(client_key: str | None = None) -> None:
    key = client_key if client_key is not None else login_client_bucket_key()
    _LOGIN_THROTTLER.record_failure(key)


def clear_login_failures(client_key: str | None = None) -> None:
    _LOGIN_THROTTLER.clear(client_key)


def request_is_authenticated():
    if session.get("authenticated") is True:
        return True

    authorization = request.authorization
    if authorization is None:
        return request_is_local_development()
    client_key = login_client_bucket_key()
    if login_attempt_is_throttled(client_key):
        return False
    username_ok = authorization is not None and hmac.compare_digest(authorization.username or "", APP_USERNAME)
    password_ok = authorization is not None and bool(APP_PASSWORD) and hmac.compare_digest(authorization.password or "", APP_PASSWORD)
    if username_ok and password_ok:
        clear_login_failures(client_key)
        return True
    record_login_failure(client_key)
    return request_is_local_development()


def scheduler_request_is_authorized():
    if request.path != "/api/internal/scheduler/tick" or request.method != "POST":
        return False
    scheme, separator, token = request.headers.get("Authorization", "").partition(" ")
    return bool(separator and scheme.lower() == "bearer") and scheduler_token_matches(
        SCHEDULER_SHARED_SECRET, token.strip()
    )


def mcp_opportunities_read_request_is_authorized():
    """Authorize only the read-only opportunity MCP endpoints with their own token."""
    if request.method != "GET" or not LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN:
        return False
    if len(LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN) < 32:
        return False
    path_is_in_scope = (
        request.path in {
            "/api/mcp/v1/opportunities",
            "/api/mcp/v1/opportunity-types",
        }
        or bool(re.fullmatch(r"/api/mcp/v1/opportunities/[1-9][0-9]*", request.path))
    )
    if not path_is_in_scope:
        return False
    scheme, separator, token = request.headers.get("Authorization", "").partition(" ")
    return bool(separator and scheme.lower() == "bearer") and hmac.compare_digest(
        token.strip(), LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN
    )

@app.before_request
def require_dashboard_auth():
    if request.path in {"/healthz", "/api/auth/session", "/api/auth/login"}:
        return None
    if scheduler_request_is_authorized():
        return None
    if request.path.startswith("/api/mcp/v1/"):
        if mcp_opportunities_read_request_is_authorized():
            return None
        if not LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN:
            return jsonify({"error": "Scoped MCP access is not configured."}), 503
        return jsonify({"error": "Scoped MCP access is not authorized."}), 401
    # Serve the public application shell so the React sign-in screen can render.
    # All private data remains behind this check at the API boundary.
    if not request.path.startswith("/api/"):
        return None
    if request_is_authenticated():
        return None
    if not APP_PASSWORD and not request_is_local_development():
        return jsonify({"error": "Configure APP_PASSWORD before exposing LiveYours outside this device."}), 503
    return jsonify({"error": "Authentication required."}), 401


@app.route('/api/auth/session', methods=['GET'])
def get_auth_session():
    return jsonify({"authenticated": request_is_authenticated()})


@app.route('/api/auth/login', methods=['POST'])
def login():
    if not APP_PASSWORD:
        if request_is_local_development():
            session.clear()
            session.permanent = True
            session["authenticated"] = True
            return jsonify({"success": True})
        return jsonify({"error": "Sign-in is not configured for this server."}), 503

    data = request.get_json(silent=True) or {}
    username = data.get("username")
    password = data.get("password")
    if not isinstance(username, str) or not isinstance(password, str):
        return jsonify({"error": "Enter your username and password."}), 400

    client_key = login_client_bucket_key()
    retry_after = login_attempt_retry_after(client_key)
    if retry_after is not None:
        return jsonify({"error": "Too many sign-in attempts. Wait before trying again."}), 429, {
            "Retry-After": str(retry_after)
        }

    username_ok = hmac.compare_digest(username, APP_USERNAME)
    password_ok = hmac.compare_digest(password, APP_PASSWORD)
    if not (username_ok and password_ok):
        record_login_failure(client_key)
        return jsonify({"error": "That username or password is incorrect."}), 401

    clear_login_failures(client_key)
    session.clear()
    session.permanent = True
    session["authenticated"] = True
    return jsonify({"success": True})


@app.route('/api/auth/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({"success": True})

@app.before_request
def protect_browser_mutations():
    if request.path.startswith("/api/") and request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        if scheduler_request_is_authorized():
            return None
        origin = request.headers.get("Origin")
        if not origin or (urlparse(origin).netloc.lower() != request.host.lower()):
            return jsonify({"error": "Cross-origin request rejected."}), 403
    return None

DATABASE_URL = os.environ.get("DATABASE_URL")
OMNIROUTE_URL = os.environ.get("OMNIROUTE_URL", "http://127.0.0.1:20128/v1/chat/completions")
OMNIROUTE_API_KEY = os.environ.get("OMNIROUTE_API_KEY", "omniroute-no-auth")
OMNIROUTE_HEADERS = {"Authorization": f"Bearer {OMNIROUTE_API_KEY}", "Content-Type": "application/json"}
FREELLMAPI_API_KEY = os.environ.get("FREELLMAPI_API_KEY", "")
FREELLMAPI_URL = os.environ.get("FREELLMAPI_URL", "http://127.0.0.1:3001/v1/chat/completions")
OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "")
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = os.environ.get("OPENROUTER_MODEL", "openrouter/free")
OPENROUTER_HEADERS = {"Authorization": f"Bearer {OPENROUTER_API_KEY}", "Content-Type": "application/json"}
BYTEZ_API_KEY = os.environ.get("BYTEZ_API_KEY", "")
BYTEZ_URL = "https://api.bytez.com/models/v2/openai/v1/chat/completions"
BYTEZ_MODEL = os.environ.get("BYTEZ_MODEL", "Qwen/Qwen3-4B")
BYTEZ_ENABLED = os.environ.get("BYTEZ_ENABLED", "false").lower() in ("1", "true", "yes")
LLM7_API_KEY = os.environ.get("LLM7_API_KEY", "")
LLM7_URL = "https://api.llm7.io/v1/chat/completions"
LLM7_MODEL = os.environ.get("LLM7_MODEL", "gpt-4o-mini-2024-07-18")
GOOGLE_AI_STUDIO_API_KEY = os.environ.get("GOOGLE_AI_STUDIO_API_KEY", "")
GOOGLE_AI_STUDIO_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
GOOGLE_AI_STUDIO_MODEL = os.environ.get("GOOGLE_AI_STUDIO_MODEL", "gemini-3.1-flash-lite")
CLOUDFLARE_API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN", "")
CLOUDFLARE_ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
CLOUDFLARE_MODEL = os.environ.get("CLOUDFLARE_MODEL", "").strip()
CLOUDFLARE_AI_GATEWAY_ID = os.environ.get("CLOUDFLARE_AI_GATEWAY_ID", "")
SAMBANOVA_API_KEY = os.environ.get("SAMBANOVA_API_KEY", "")
SAMBANOVA_MODEL = os.environ.get("SAMBANOVA_MODEL", "")
SAMBANOVA_BASE_URL = os.environ.get("SAMBANOVA_BASE_URL", "https://api.sambanova.ai/v1")
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
GROQ_MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-20b")
MISTRAL_API_KEY = os.environ.get("MISTRAL_API_KEY", "")
MISTRAL_MODEL = os.environ.get("MISTRAL_MODEL", "mistral-small-latest")
MISTRAL_BASE_URL = os.environ.get("MISTRAL_BASE_URL", "https://api.mistral.ai/v1")
NVIDIA_NIM_API_KEY = os.environ.get("NVIDIA_NIM_API_KEY", "")
NVIDIA_NIM_MODEL = os.environ.get("NVIDIA_NIM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b")
OLLAMA_BASE_URL = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen3:4b")
LIVEYOURS_COACH_PROFILE = os.environ.get("LIVEYOURS_COACH_PROFILE", "").strip()[:4000]

def request_ai(payload, timeout=30, coach_profile_context="", task="general_chat"):
    """Compatibility boundary between Flask routes and the provider service."""
    return request_completion(
        payload,
        timeout,
        hosted=os.environ.get("RENDER") == "true",
        cloud_fallback=CLOUD_AI_FALLBACK,
        omni_url=OMNIROUTE_URL,
        omni_headers=OMNIROUTE_HEADERS,
        freellmapi_key=FREELLMAPI_API_KEY,
        freellmapi_url=FREELLMAPI_URL,
        openrouter_key=OPENROUTER_API_KEY,
        openrouter_url=OPENROUTER_URL,
        openrouter_headers=OPENROUTER_HEADERS,
        openrouter_model=OPENROUTER_MODEL,
        bytez_key=BYTEZ_API_KEY if BYTEZ_ENABLED else "",
        bytez_url=BYTEZ_URL,
        bytez_model=BYTEZ_MODEL,
        llm7_key=LLM7_API_KEY,
        llm7_url=LLM7_URL,
        llm7_model=LLM7_MODEL,
        google_ai_studio_key=GOOGLE_AI_STUDIO_API_KEY,
        google_ai_studio_url=GOOGLE_AI_STUDIO_URL,
        google_ai_studio_model=GOOGLE_AI_STUDIO_MODEL,
        cloudflare_api_token=CLOUDFLARE_API_TOKEN,
        cloudflare_account_id=CLOUDFLARE_ACCOUNT_ID,
        cloudflare_model=CLOUDFLARE_MODEL,
        cloudflare_ai_gateway_id=CLOUDFLARE_AI_GATEWAY_ID,
        sambanova_api_key=SAMBANOVA_API_KEY,
        sambanova_model=SAMBANOVA_MODEL,
        sambanova_base_url=SAMBANOVA_BASE_URL,
        groq_api_key=GROQ_API_KEY,
        groq_model=GROQ_MODEL,
        mistral_api_key=MISTRAL_API_KEY,
        mistral_model=MISTRAL_MODEL,
        mistral_base_url=MISTRAL_BASE_URL,
        nvidia_api_key=NVIDIA_NIM_API_KEY,
        nvidia_model=NVIDIA_NIM_MODEL,
        ollama_base_url=OLLAMA_BASE_URL,
        ollama_model=OLLAMA_MODEL,
        logger=app.logger,
        coach_profile_context=coach_profile_context,
        task=task,
    )

def ai_unavailable_message():
    """Return a deployment-aware hint without exposing provider credentials."""
    if os.environ.get("RENDER") == "true":
        if not CLOUD_AI_FALLBACK:
            return (
                "Hosted AI is disabled. Render cannot reach OmniRoute at your PC's 127.0.0.1; "
                "enable CLOUD_AI_FALLBACK and configure a cloud AI key in Render."
            )
        cloud_configured = (
            has_provider_key(CLOUDFLARE_API_TOKEN) and account_id_is_valid(CLOUDFLARE_ACCOUNT_ID) and bool(CLOUDFLARE_MODEL)
            or has_provider_key(SAMBANOVA_API_KEY) and bool(SAMBANOVA_MODEL)
            or has_provider_key(GROQ_API_KEY) and bool(GROQ_MODEL) and os.environ.get("AI_PROVIDER_GROQ_ENABLED", "true").lower() not in ("0", "false", "no", "off")
            or has_provider_key(NVIDIA_NIM_API_KEY) and bool(NVIDIA_NIM_MODEL) and os.environ.get("AI_PROVIDER_NVIDIA_NIM_ENABLED", "true").lower() not in ("0", "false", "no", "off")
            or has_provider_key(MISTRAL_API_KEY) and bool(MISTRAL_MODEL) and os.environ.get("AI_PROVIDER_MISTRAL_ENABLED", "false").lower() in ("1", "true", "yes")
            or any(map(has_provider_key, (GOOGLE_AI_STUDIO_API_KEY, OPENROUTER_API_KEY, LLM7_API_KEY)))
            or BYTEZ_ENABLED and has_provider_key(BYTEZ_API_KEY)
        )
        if not cloud_configured:
            providers = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "SAMBANOVA_API_KEY", "SAMBANOVA_MODEL", "GROQ_API_KEY", "NVIDIA_NIM_API_KEY", "MISTRAL_API_KEY", "GOOGLE_AI_STUDIO_API_KEY", "OPENROUTER_API_KEY"]
            if BYTEZ_ENABLED:
                providers.insert(2, "BYTEZ_API_KEY")
            return f"Hosted AI needs a valid {', '.join(providers)} in Render. Your logs are still saved."
        return "AI providers are temporarily unavailable. Your logs are still saved; retry shortly."
    if FREELLMAPI_API_KEY:
        return "AI is unavailable. Check that OmniRoute and FreeLLMAPI are running and their configured providers are ready."
    return "AI is unavailable. Check that OmniRoute is running or configure the local FreeLLMAPI fallback."

@contextmanager
def get_db():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not configured")
    connection = psycopg2.connect(DATABASE_URL, cursor_factory=RealDictCursor, connect_timeout=10)
    try:
        with connection:
            yield connection
    finally:
        connection.close()



def extract_document_text(upload, filename):
    """Apply the configured upload budgets through the document service."""
    limits = DocumentLimits(
        upload_bytes=MAX_UPLOAD_BYTES,
        document_pages=MAX_DOCUMENT_PAGES,
        stored_document_chars=MAX_STORED_DOCUMENT_CHARS,
        spreadsheet_sheets=MAX_SPREADSHEET_SHEETS,
        spreadsheet_rows=MAX_SPREADSHEET_ROWS,
        spreadsheet_columns=MAX_SPREADSHEET_COLUMNS,
        spreadsheet_uncompressed_bytes=MAX_SPREADSHEET_UNCOMPRESSED_BYTES,
        image_pixels=MAX_IMAGE_PIXELS,
    )
    return _extract_document_text(upload, filename, limits)


@app.errorhandler(404)
def not_found(e):
    if request.path.startswith('/api/'):
        return jsonify({"error": "API Route Not Found"}), 404
    return send_from_directory(app.static_folder, 'index.html')

@app.errorhandler(413)
def request_too_large(_error):
    return jsonify({"error": "Upload is too large. The maximum request size is 20 MB."}), 413

@app.after_request
def set_cache_headers(response):
    # The HTML entry point must be revalidated so browsers pick up new hashed bundles.
    if response.mimetype == 'text/html':
        response.headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
        response.headers['Pragma'] = 'no-cache'
        response.headers['Expires'] = '0'
    elif request.path.startswith('/api/'):
        # API responses can contain private health, finance, and study data.
        # Keep browsers and intermediary caches from reusing them across sessions.
        response.headers['Cache-Control'] = 'no-store'
    elif request.path == '/service-worker.js':
        # Browsers must revalidate the worker script after a deployment so it
        # can activate the new cache version and evict stale hashed assets.
        response.headers['Cache-Control'] = 'no-cache'
    elif request.path.startswith('/assets/'):
        # Vite filenames are content-hashed, so these are safe to cache long term.
        response.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
    response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
    if os.environ.get("RENDER") == "true":
        response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    return response

@app.route('/', defaults={'path': ''})
@app.route('/<path:path>')
def serve(path):
    if path != "" and os.path.exists(os.path.join(app.static_folder, path)):
        return send_from_directory(app.static_folder, path)
    return send_from_directory(app.static_folder, 'index.html')

@app.route('/healthz')
def health_check():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
        return jsonify({"status": "ok"})
    except Exception:
        return jsonify({"status": "unavailable", "database": "unavailable"}), 503

@app.route('/api/privacy', methods=['GET'])
def privacy_settings():
    return jsonify({"cloud_ai_fallback": CLOUD_AI_FALLBACK, "ai_mode": "cloud-fallback" if CLOUD_AI_FALLBACK else "local-only"})


def _ingestion_batch_response(cursor, batch_id):
    cursor.execute(
        """SELECT id, supplied_source_url, processing_status, total_detected_items,
                  successful_items, failed_items, created_at, updated_at
           FROM opportunity_ingestion_batches WHERE id = %s""",
        (batch_id,),
    )
    batch = cursor.fetchone()
    if not batch:
        return None
    cursor.execute(
        """SELECT id, candidate_title, candidate_description, original_excerpt,
                  associated_urls, candidate_classification, processing_status,
                  error_code, resulting_opportunity_id, created_at, extracted_data,
                  extraction_schema_version, provider_name, model_name,
                  processing_attempts, last_processing_error,
                  possible_duplicate_opportunity_id, processed_at, reviewed_at
           FROM opportunity_ingestion_items WHERE batch_id = %s ORDER BY id""",
        (batch_id,),
    )
    return {"batch": batch, "items": cursor.fetchall()}


def _empty_candidate_profile():
    return validate_profile({})


def _candidate_profile_response(cursor):
    cursor.execute("SELECT id, profile_version, profile_data, created_at FROM candidate_profile_versions ORDER BY profile_version DESC LIMIT 1")
    row = cursor.fetchone()
    if not row:
        profile = _empty_candidate_profile()
        return {"profile": profile, "profile_version": None, "created_at": None,
                "completeness": profile_completeness(profile)}
    profile = row["profile_data"]
    return {"profile": profile, "profile_version": row["profile_version"],
            "created_at": row["created_at"], "completeness": profile_completeness(profile)}


@app.route('/api/candidate/profile', methods=['GET'])
def get_candidate_profile():
    with get_db() as conn:
        with conn.cursor() as cur:
            return jsonify(_candidate_profile_response(cur))


@app.route('/api/candidate/profile', methods=['PUT'])
def save_candidate_profile():
    payload = request.get_json(silent=True)
    try:
        profile = validate_profile(payload.get("profile") if isinstance(payload, dict) else None)
        for evidence in profile["evidence"]:
            if not evidence.get("id"):
                evidence["id"] = str(uuid.uuid4())
        evidence_ids = {item.get("id") for item in profile["evidence"] if isinstance(item.get("id"), str)}
        for section in ("education", "skills", "certifications", "experience", "projects", "research", "languages", "publications", "portfolios", "documents"):
            for claim in profile[section]:
                refs = claim.get("evidence_ids", [])
                if not isinstance(refs, list) or any(not isinstance(ref, str) or ref not in evidence_ids for ref in refs):
                    raise ValueError("Profile claim references evidence that is not in the evidence portfolio.")
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT pg_advisory_xact_lock(741205031)")
                cur.execute("SELECT id, profile_version, profile_data FROM candidate_profile_versions ORDER BY profile_version DESC LIMIT 1")
                previous = cur.fetchone()
                if previous and previous["profile_data"] == profile:
                    return jsonify({"profile": profile, "profile_version": previous["profile_version"], "replayed": True,
                                    "completeness": profile_completeness(profile)})
                version = (previous["profile_version"] if previous else 0) + 1
                document_ids = [item["document_id"] for item in profile["evidence"] if item.get("document_id") is not None]
                if document_ids:
                    cur.execute("SELECT id FROM files WHERE id = ANY(%s) AND deleted_at IS NULL", (document_ids,))
                    found_document_ids = {row["id"] for row in cur.fetchall()}
                    if found_document_ids != set(document_ids):
                        return jsonify({"error": "Evidence references a missing or deleted library document."}), 400
                cur.execute("INSERT INTO candidate_profile_versions (profile_version, profile_data) VALUES (%s, %s::jsonb) RETURNING id, created_at",
                            (version, json.dumps(profile)))
                saved = cur.fetchone()
                for evidence in profile["evidence"]:
                    cur.execute("""INSERT INTO candidate_evidence
                        (evidence_id, profile_version_id, evidence_type, title, evidence_date, verification_status, source, document_id)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (evidence["id"], saved["id"], evidence["evidence_type"], evidence["title"], evidence.get("date") or None,
                         evidence["verification_status"], evidence.get("source"), evidence.get("document_id")))
            conn.commit()
        return jsonify({"profile": profile, "profile_version": version, "created_at": saved["created_at"],
                        "replayed": False, "completeness": profile_completeness(profile)}), 201
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@app.route('/api/candidate/profile/history', methods=['GET'])
def get_candidate_profile_history():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, profile_version, created_at FROM candidate_profile_versions ORDER BY profile_version DESC LIMIT 50")
            return jsonify(cur.fetchall())


def _fallback_opportunity_requirements(opportunity):
    rows = []
    if opportunity.get("level"):
        rows.append({"type": "degree_level", "original_text": opportunity["level"],
                     "normalized": {"level": opportunity["level"]}, "mandatory": None, "source_id": None})
    if opportunity.get("field"):
        rows.append({"type": "field_of_study", "original_text": opportunity["field"],
                     "normalized": {"field": opportunity["field"]}, "mandatory": None, "source_id": None})
    for key in ("eligibility_requirements", "requirements", "language_requirements"):
        if opportunity.get(key):
            rows.append({"type": "other", "original_text": opportunity[key], "normalized": {}, "mandatory": None, "source_id": None})
    return rows


@app.route('/api/opportunities/<int:opportunity_id>/requirements', methods=['GET'])
def get_opportunity_requirements(opportunity_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT opportunity_version FROM opportunities WHERE id = %s", (opportunity_id,))
            opportunity = cur.fetchone()
            if not opportunity:
                return jsonify({"error": "Opportunity not found."}), 404
            cur.execute("""SELECT requirement_type AS type, original_text, normalized_data AS normalized,
                                 mandatory, source_id FROM opportunity_requirements
                           WHERE opportunity_id = %s AND opportunity_version = %s ORDER BY id""",
                        (opportunity_id, opportunity["opportunity_version"]))
            rows = cur.fetchall()
            return jsonify({"opportunity_version": opportunity["opportunity_version"],
                            "requirements": rows if rows else _fallback_opportunity_requirements({**opportunity, **_opportunity_requirement_source_fields(cur, opportunity_id)})})


def _opportunity_requirement_source_fields(cursor, opportunity_id):
    cursor.execute("SELECT level, field, eligibility_requirements, requirements, language_requirements FROM opportunities WHERE id = %s", (opportunity_id,))
    return cursor.fetchone() or {}


@app.route('/api/opportunities/<int:opportunity_id>/requirements', methods=['PUT'])
def save_opportunity_requirements(opportunity_id):
    payload = request.get_json(silent=True)
    try:
        requirements = validate_requirements(payload.get("requirements") if isinstance(payload, dict) else None)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT opportunity_version FROM opportunities WHERE id = %s FOR UPDATE", (opportunity_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "Opportunity not found."}), 404
            source_ids = [requirement["source_id"] for requirement in requirements if requirement["source_id"] is not None]
            if source_ids:
                cur.execute("SELECT id FROM opportunity_sources WHERE id = ANY(%s) AND opportunity_id = %s", (source_ids, opportunity_id))
                if {item["id"] for item in cur.fetchall()} != set(source_ids):
                    return jsonify({"error": "Requirement source reference does not belong to this opportunity."}), 400
            cur.execute("UPDATE opportunities SET opportunity_version = opportunity_version + 1 WHERE id = %s RETURNING opportunity_version", (opportunity_id,))
            version = cur.fetchone()["opportunity_version"]
            cur.execute("DELETE FROM opportunity_requirements WHERE opportunity_id = %s AND opportunity_version = %s", (opportunity_id, version))
            for requirement in requirements:
                cur.execute("""INSERT INTO opportunity_requirements
                    (opportunity_id, opportunity_version, requirement_type, original_text, normalized_data, mandatory, source_id)
                    VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s)""",
                    (opportunity_id, version, requirement["type"], requirement["original_text"],
                     json.dumps(requirement["normalized"]), requirement["mandatory"], requirement["source_id"]))
        conn.commit()
    return jsonify({"opportunity_version": version, "requirements": requirements}), 200


@app.route('/api/opportunities/<int:opportunity_id>/assessments', methods=['GET', 'POST'])
def opportunity_assessments(opportunity_id):
    if request.method == "GET":
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("""SELECT a.id, a.opportunity_id, a.opportunity_version, a.profile_version_id,
                                     p.profile_version, a.eligibility, a.competitiveness, a.recommendations,
                                     a.provider_name, a.model_name, a.assessed_at
                               FROM opportunity_assessments a
                               JOIN candidate_profile_versions p ON p.id = a.profile_version_id
                               WHERE a.opportunity_id = %s ORDER BY a.assessed_at DESC LIMIT 20""", (opportunity_id,))
                return jsonify(cur.fetchall())
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, profile_version, profile_data FROM candidate_profile_versions ORDER BY profile_version DESC LIMIT 1")
            profile_row = cur.fetchone()
            if not profile_row:
                return jsonify({"error": "Create a candidate profile before assessing readiness."}), 409
            cur.execute("""SELECT id, title, description, organization, country, opportunity_type, level, field,
                                 funding_type, eligibility_requirements, requirements, language_requirements,
                                 opportunity_version, application_url, official_source_url
                           FROM opportunities WHERE id = %s""", (opportunity_id,))
            opportunity = cur.fetchone()
            if not opportunity:
                return jsonify({"error": "Opportunity not found."}), 404
            cur.execute("""SELECT requirement_type AS type, original_text, normalized_data AS normalized,
                                 mandatory, source_id FROM opportunity_requirements
                           WHERE opportunity_id = %s AND opportunity_version = %s ORDER BY id""",
                        (opportunity_id, opportunity["opportunity_version"]))
            requirements = cur.fetchall() or _fallback_opportunity_requirements(opportunity)
            profile = profile_row["profile_data"]
            eligibility = evaluate_eligibility(profile, requirements)
            competitiveness = estimate_competitiveness(profile, opportunity)
            recommendations = build_roadmap(eligibility, competitiveness, opportunity_id)
            cur.execute("""INSERT INTO opportunity_assessments
                (opportunity_id, opportunity_version, profile_version_id, opportunity_snapshot, requirement_snapshot,
                 eligibility, competitiveness, recommendations, provider_name, model_name)
                VALUES (%s, %s, %s, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, %s::jsonb, NULL, NULL)
                RETURNING id, assessed_at""",
                (opportunity_id, opportunity["opportunity_version"], profile_row["id"], json.dumps(opportunity, default=str),
                 json.dumps(requirements, default=str), json.dumps(eligibility, default=str), json.dumps(competitiveness, default=str), json.dumps(recommendations, default=str)))
            assessment = cur.fetchone()
            for action in recommendations:
                cur.execute("""INSERT INTO readiness_roadmap_actions
                    (assessment_id, title, reason, supported_opportunity_ids, priority, estimated_effort, milestones)
                    VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)""",
                    (assessment["id"], action["title"], action["reason"], action["opportunity_ids"], action["priority"],
                     action["estimated_effort"], json.dumps(action["milestones"])))
        conn.commit()
    return jsonify({"id": assessment["id"], "opportunity_id": opportunity_id,
                    "opportunity_version": opportunity["opportunity_version"],
                    "profile_version": profile_row["profile_version"], "assessed_at": assessment["assessed_at"],
                    "eligibility": eligibility, "competitiveness": competitiveness,
                    "recommendations": recommendations, "provider_name": None, "model_name": None}), 201


@app.route('/api/readiness/roadmap', methods=['GET'])
def get_readiness_roadmap():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("""SELECT id, assessment_id, title, reason, supported_opportunity_ids,
                                 priority, estimated_effort, milestones, status, created_at, updated_at
                           FROM readiness_roadmap_actions ORDER BY
                           CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, created_at DESC LIMIT 200""")
            return jsonify(cur.fetchall())


@app.route('/api/readiness/roadmap/<int:action_id>', methods=['PATCH'])
def update_readiness_roadmap_action(action_id):
    payload = request.get_json(silent=True)
    status = payload.get("status") if isinstance(payload, dict) else None
    if status not in {"open", "in_progress", "completed", "dismissed"}:
        return jsonify({"error": "Unknown roadmap status."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("""UPDATE readiness_roadmap_actions SET status = %s, updated_at = CURRENT_TIMESTAMP
                           WHERE id = %s RETURNING id, status, updated_at""", (status, action_id))
            row = cur.fetchone()
        conn.commit()
    if not row:
        return jsonify({"error": "Roadmap action not found."}), 404
    return jsonify(row)


@app.route('/api/opportunity-categories', methods=['GET'])
def get_opportunity_categories():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT c.id, c.label, COUNT(DISTINCT o.id) AS opportunity_count
                       FROM opportunity_categories c
                       LEFT JOIN opportunity_category_links l ON l.category_id = c.id
                       LEFT JOIN opportunities o ON o.id = l.opportunity_id
                       GROUP BY c.id, c.label
                       ORDER BY c.id"""
                )
                rows = cur.fetchall()
        return jsonify({"categories": rows})
    except Exception:
        return jsonify({"error": "Opportunity categories are temporarily unavailable."}), 503


SOURCE_CATEGORIES = {"university", "research", "employer", "job_board", "scholarship", "linkedin", "other"}
MAX_CURATED_SOURCE_IMPORT = 50
CURATED_SOURCE_IMPORT_LOCK = 5_176_204_031_917
SOURCE_TYPES = {"rss", "atom", "manual"}
SOURCE_FIELDS = {"internships", "fellowships", "phd", "masters", "work", "cdi", "free_online_courses", "scholarships"}
SOURCE_ERROR_MESSAGES = {
    "invalid_url": "Enter a valid HTTPS feed URL without credentials or a custom port.",
    "invalid_host": "This feed host is not valid for public retrieval.",
    "ip_literal": "Feed URLs must use a hostname rather than an IP address.",
    "private_address": "This feed resolves to a private or reserved network address.",
    "dns_failed": "The feed host could not be resolved.",
    "dns_timeout": "The feed host lookup timed out.",
    "dns_busy": "Feed host lookups are temporarily busy. Retry shortly.",
    "fetch_timeout": "The feed server timed out.",
    "fetch_failed": "The feed server could not be reached.",
    "http_error": "The feed server returned an unsuccessful response.",
    "redirect_limit": "The feed redirected too many times or returned an invalid redirect.",
    "unsupported_content_type": "The URL did not return an RSS or Atom XML feed.",
    "feed_too_large": "The feed is larger than the 512 KB limit.",
    "invalid_content_length": "The feed response had an invalid size declaration.",
    "unsafe_xml": "The feed contains prohibited XML entity declarations.",
    "malformed_xml": "The feed XML is malformed.",
    "xml_too_complex": "The feed XML structure exceeds the safe processing limit.",
    "wrong_feed_type": "The response does not match the registered RSS or Atom format.",
    "invalid_entry_limit": "The feed entry limit is invalid.",
}


def _validate_source_payload(payload, *, partial=False):
    if not isinstance(payload, dict):
        raise ValueError("Send a JSON object with source details.")
    result = {}
    if not partial or "name" in payload:
        name = payload.get("name")
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 160:
            raise ValueError("Source name must contain 1 to 160 characters.")
        result["name"] = name.strip()
    if not partial or "source_type" in payload:
        source_type = payload.get("source_type")
        if not isinstance(source_type, str) or source_type not in SOURCE_TYPES:
            raise ValueError("Choose RSS, Atom, or manual source type.")
        result["source_type"] = source_type
    source_type = result.get("source_type", payload.get("source_type"))
    if not partial or "source_url" in payload:
        source_url = payload.get("source_url")
        if source_type in {"rss", "atom"}:
            if not isinstance(source_url, str):
                raise ValueError("RSS and Atom sources need a feed URL.")
            try:
                source_url = str(validate_feed_url(source_url.strip(), resolve=False)["url"])
            except FeedSourceError as exc:
                raise ValueError(SOURCE_ERROR_MESSAGES.get(exc.code, "This feed URL is not allowed.")) from exc
        elif source_url is not None and source_url != "":
            if not isinstance(source_url, str) or len(source_url) > 2048:
                raise ValueError("Manual source URL must be a valid HTTPS URL.")
            try:
                parsed = urlsplit(source_url.strip())
                if parsed.scheme.lower() != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None, 443):
                    raise ValueError("Manual source URL must be a valid HTTPS URL without credentials.")
            except ValueError as exc:
                raise ValueError("Manual source URL must be a valid HTTPS URL without credentials.") from exc
            source_url = source_url.strip()
        else:
            source_url = None
        result["source_url"] = source_url
    if not partial or "source_category" in payload:
        category = payload.get("source_category", "other")
        if not isinstance(category, str) or category not in SOURCE_CATEGORIES:
            raise ValueError("Choose a valid source category.")
        result["source_category"] = category
    for key, max_length in (("geographic_scope", 160), ("country", 100)):
        if not partial or key in payload:
            value = payload.get(key)
            if value is not None and (not isinstance(value, str) or len(value.strip()) > max_length):
                raise ValueError(f"{key.replace('_', ' ').capitalize()} is too long.")
            result[key] = value.strip() if isinstance(value, str) and value.strip() else None
    if not partial or "category_ids" in payload:
        categories = payload.get("category_ids", [])
        if not isinstance(categories, list) or len(categories) > len(SOURCE_FIELDS) or any(not isinstance(value, str) or value not in SOURCE_FIELDS for value in categories):
            raise ValueError("Choose valid opportunity categories.")
        result["category_ids"] = list(dict.fromkeys(categories))
    max_entries = payload.get("max_entries", 25)
    if isinstance(max_entries, bool) or not isinstance(max_entries, int) or not 1 <= max_entries <= 25:
        raise ValueError("Maximum entries per check must be between 1 and 25.")
    refresh_interval = payload.get("refresh_interval_minutes", DEFAULT_SOURCE_REFRESH_MINUTES)
    if isinstance(refresh_interval, bool) or not isinstance(refresh_interval, int) or not MIN_SOURCE_REFRESH_MINUTES <= refresh_interval <= MAX_SOURCE_REFRESH_MINUTES:
        raise ValueError("Refresh interval must be between 60 and 10,080 minutes.")
    result["ingestion_config"] = {"max_entries": max_entries, "refresh_interval_minutes": refresh_interval}
    if "enabled" in payload:
        if not isinstance(payload["enabled"], bool):
            raise ValueError("Enabled must be true or false.")
        result["enabled"] = payload["enabled"]
    elif not partial:
        result["enabled"] = True
    if source_type in {"rss", "atom"} and not result.get("source_url", payload.get("source_url")):
        raise ValueError("RSS and Atom sources need a feed URL.")
    return result


def _registered_source_response(cursor, source_id):
    cursor.execute(
        """SELECT s.id, s.name, s.source_type, s.source_url, s.source_category,
                  s.geographic_scope, s.country, s.enabled, s.last_attempted_at,
                  s.last_succeeded_at, s.last_status, s.last_error_code, s.ingestion_config,
                  s.created_at, s.updated_at,
                  COALESCE(array_agg(c.category_id) FILTER (WHERE c.category_id IS NOT NULL), ARRAY[]::text[]) AS category_ids
           FROM opportunity_registered_sources s
           LEFT JOIN opportunity_registered_source_categories c ON c.source_id = s.id
           WHERE s.id = %s
           GROUP BY s.id""",
        (source_id,),
    )
    row = cursor.fetchone()
    return dict(row) if row else None


def _normalized_registered_source_url(source_url):
    if not isinstance(source_url, str) or not source_url.strip():
        return None
    parsed = urlsplit(source_url.strip())
    hostname = (parsed.hostname or "").lower()
    if not hostname:
        return None
    port = parsed.port
    netloc = hostname if port in (None, 443) else f"{hostname}:{port}"
    path = parsed.path.rstrip("/") or "/"
    return (parsed.scheme.lower(), netloc, path, parsed.query)


@app.route('/api/opportunity-sources', methods=['GET'])
def list_opportunity_sources():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT s.id, s.name, s.source_type, s.source_url, s.source_category,
                              s.geographic_scope, s.country, s.enabled, s.last_attempted_at,
                              s.last_succeeded_at, s.last_status, s.last_error_code, s.ingestion_config,
                              s.created_at, s.updated_at,
                              COALESCE(array_agg(c.category_id) FILTER (WHERE c.category_id IS NOT NULL), ARRAY[]::text[]) AS category_ids
                       FROM opportunity_registered_sources s
                       LEFT JOIN opportunity_registered_source_categories c ON c.source_id = s.id
                       GROUP BY s.id ORDER BY s.enabled DESC, s.name"""
                )
                rows = [dict(row) for row in cur.fetchall()]
        return jsonify({"sources": rows})
    except Exception:
        return jsonify({"error": "Opportunity sources are temporarily unavailable."}), 503


@app.route('/api/opportunity-sources', methods=['POST'])
def create_opportunity_source():
    try:
        source = _validate_source_payload(request.get_json(silent=True))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """INSERT INTO opportunity_registered_sources
                           (name, source_type, source_url, source_category, geographic_scope, country, enabled, ingestion_config)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s::jsonb) RETURNING id""",
                    (source["name"], source["source_type"], source["source_url"], source["source_category"],
                     source["geographic_scope"], source["country"], source["enabled"], json.dumps(source["ingestion_config"])),
                )
                source_id = cur.fetchone()["id"]
                for category_id in source["category_ids"]:
                    cur.execute(
                        "INSERT INTO opportunity_registered_source_categories (source_id, category_id) VALUES (%s, %s)",
                        (source_id, category_id),
                    )
                created = _registered_source_response(cur, source_id)
        return jsonify({"source": created}), 201
    except Exception:
        return jsonify({"error": "This source could not be saved."}), 503


@app.route('/api/opportunity-sources/import-curated', methods=['POST'])
def import_curated_opportunity_sources():
    payload = request.get_json(silent=True)
    raw_sources = payload.get("sources") if isinstance(payload, dict) else None
    if not isinstance(raw_sources, list) or not raw_sources or len(raw_sources) > MAX_CURATED_SOURCE_IMPORT:
        return jsonify({"error": f"Send between 1 and {MAX_CURATED_SOURCE_IMPORT} curated sources."}), 400
    try:
        sources = []
        seen_urls = set()
        skipped_count = 0
        for item in raw_sources:
            source = _validate_source_payload(item)
            if not source.get("source_url"):
                raise ValueError("Curated sources need a secure HTTPS reference URL.")
            normalized_url = _normalized_registered_source_url(source["source_url"])
            if not normalized_url:
                raise ValueError("Curated source URL is invalid.")
            if normalized_url in seen_urls:
                skipped_count += 1
                continue
            seen_urls.add(normalized_url)
            sources.append((source, normalized_url))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    try:
        created = []
        with get_db() as conn:
            with conn.cursor() as cur:
                # Serialize directory imports so concurrent page loads cannot create duplicates.
                cur.execute("SELECT pg_advisory_xact_lock(%s)", (CURATED_SOURCE_IMPORT_LOCK,))
                cur.execute(
                    "SELECT id, source_url FROM opportunity_registered_sources WHERE source_url IS NOT NULL FOR UPDATE"
                )
                existing_urls = {
                    _normalized_registered_source_url(row.get("source_url"))
                    for row in cur.fetchall()
                    if isinstance(row, dict)
                }
                for source, normalized_url in sources:
                    if normalized_url in existing_urls:
                        skipped_count += 1
                        continue
                    cur.execute(
                        """INSERT INTO opportunity_registered_sources
                               (name, source_type, source_url, source_category, geographic_scope, country, enabled, ingestion_config)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s::jsonb) RETURNING id""",
                        (source["name"], source["source_type"], source["source_url"], source["source_category"],
                         source["geographic_scope"], source["country"], source["enabled"], json.dumps(source["ingestion_config"])),
                    )
                    source_id = cur.fetchone()["id"]
                    for category_id in source["category_ids"]:
                        cur.execute(
                            "INSERT INTO opportunity_registered_source_categories (source_id, category_id) VALUES (%s, %s)",
                            (source_id, category_id),
                        )
                    registered_source = _registered_source_response(cur, source_id)
                    if registered_source:
                        created.append(registered_source)
                    existing_urls.add(normalized_url)
        return jsonify({"sources": created, "created_count": len(created), "skipped_count": skipped_count})
    except Exception:
        return jsonify({"error": "Curated sources could not be imported."}), 503


@app.route('/api/opportunity-sources/<int:source_id>', methods=['PUT'])
def update_opportunity_source(source_id):
    try:
        source = _validate_source_payload(request.get_json(silent=True))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not source:
        return jsonify({"error": "Provide source fields to update."}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id, source_type, source_url FROM opportunity_registered_sources WHERE id = %s FOR UPDATE", (source_id,))
                existing = cur.fetchone()
                if not existing:
                    return jsonify({"error": "Source not found."}), 404
                cur.execute(
                    """UPDATE opportunity_registered_sources SET
                           name = %s, source_type = %s, source_url = %s, ingestion_config = %s::jsonb,
                           source_category = %s, geographic_scope = %s, country = %s,
                           enabled = %s, updated_at = CURRENT_TIMESTAMP
                       WHERE id = %s""",
                    (source["name"], source["source_type"], source["source_url"], json.dumps(source["ingestion_config"]), source["source_category"],
                     source["geographic_scope"], source["country"], source["enabled"], source_id),
                )
                cur.execute("DELETE FROM opportunity_registered_source_categories WHERE source_id = %s", (source_id,))
                for category_id in source["category_ids"]:
                    cur.execute("INSERT INTO opportunity_registered_source_categories (source_id, category_id) VALUES (%s, %s)", (source_id, category_id))
                updated = _registered_source_response(cur, source_id)
        return jsonify({"source": updated})
    except Exception:
        return jsonify({"error": "This source could not be updated."}), 503


def _ingestion_run_response(cursor, run_id):
    cursor.execute(
        """SELECT id, source_id, status, batch_id, discovered_count, created_count,
                  duplicate_count, error_code, started_at, finished_at, created_at
           FROM opportunity_ingestion_runs WHERE id = %s""",
        (run_id,),
    )
    row = cursor.fetchone()
    return dict(row) if row else None


@app.route('/api/opportunity-sources/<int:source_id>/runs', methods=['GET'])
def list_opportunity_source_runs(source_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM opportunity_registered_sources WHERE id = %s", (source_id,))
                if not cur.fetchone():
                    return jsonify({"error": "Source not found."}), 404
                cur.execute(
                    """SELECT id, source_id, status, batch_id, discovered_count, created_count,
                              duplicate_count, error_code, started_at, finished_at, created_at
                       FROM opportunity_ingestion_runs WHERE source_id = %s
                       ORDER BY created_at DESC LIMIT 20""",
                    (source_id,),
                )
                rows = [dict(row) for row in cur.fetchall()]
        return jsonify({"runs": rows})
    except Exception:
        return jsonify({"error": "Source history is temporarily unavailable."}), 503


@app.route('/api/opportunity-sources/<int:source_id>/ingest', methods=['POST'])
def ingest_opportunity_source(source_id):
    idempotency_key = request.headers.get("Idempotency-Key", "").strip()
    if not re.fullmatch(r"[A-Za-z0-9._:-]{8,128}", idempotency_key):
        return jsonify({"error": "A valid Idempotency-Key header is required."}), 400
    result, status = _execute_registered_feed_ingestion(source_id, idempotency_key)
    return jsonify(result), status


def _execute_registered_feed_ingestion(source_id, idempotency_key, *, scheduled=False):
    run_id = None
    source = None
    request_hash = None
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id, name, source_type, source_url, enabled, ingestion_config FROM opportunity_registered_sources WHERE id = %s FOR UPDATE", (source_id,))
                source = cur.fetchone()
                if not source:
                    return {"error": "Source not found."}, 404
                if source["source_type"] == "manual":
                    return {"error": "Manual sources are not fetched. Paste their public content in the intake form."}, 409
                if not source["enabled"]:
                    return {"error": "Enable this source before ingesting it."}, 409
                request_hash = hashlib.sha256(
                    f"opportunity-source:{source_id}:{source['source_type']}:{source['source_url']}".encode("utf-8")
                ).hexdigest()
                cur.execute(
                    "SELECT id, request_hash FROM opportunity_ingestion_runs WHERE source_id = %s AND idempotency_key = %s",
                    (source_id, idempotency_key),
                )
                previous = cur.fetchone()
                if previous:
                    if previous["request_hash"].strip() != request_hash:
                        return {"error": "This idempotency key was already used for another request."}, 409
                    replayed = _ingestion_run_response(cur, previous["id"])
                    return {"run": replayed, "replayed": True}, 200
                cur.execute(
                    """SELECT (last_attempted_at > CURRENT_TIMESTAMP - INTERVAL '60 seconds') AS limited
                       FROM opportunity_registered_sources WHERE id = %s""",
                    (source_id,),
                )
                if cur.fetchone()["limited"]:
                    return {"error": "This source was fetched recently. Wait one minute before trying again."}, 429
                cur.execute(
                    """UPDATE opportunity_ingestion_runs SET status = 'failed',
                           error_code = 'stale_run_recovered', finished_at = CURRENT_TIMESTAMP
                       WHERE source_id = %s AND status = 'running'
                         AND started_at < CURRENT_TIMESTAMP - INTERVAL '2 minutes'""",
                    (source_id,),
                )
                cur.execute(
                    """INSERT INTO opportunity_ingestion_runs (source_id, idempotency_key, request_hash, status, started_at)
                       VALUES (%s, %s, %s, 'running', CURRENT_TIMESTAMP) RETURNING id""",
                    (source_id, idempotency_key, request_hash),
                )
                run_id = cur.fetchone()["id"]
                cur.execute(
                    """UPDATE opportunity_registered_sources
                       SET last_attempted_at = CURRENT_TIMESTAMP, last_status = 'running',
                           last_error_code = NULL, updated_at = CURRENT_TIMESTAMP
                       WHERE id = %s""",
                    (source_id,),
                )
        fetched = fetch_public_feed(source["source_url"])
        config = source.get("ingestion_config") or {}
        max_entries = config.get("max_entries", 25) if isinstance(config, dict) else 25
        if isinstance(max_entries, bool) or not isinstance(max_entries, int) or not 1 <= max_entries <= 25:
            raise FeedSourceError("invalid_entry_limit")
        entries, discovered_count = parse_feed(fetched.body, source["source_type"], max_entries)
        run = _persist_opportunity_feed_run(source, run_id, entries, discovered_count, fetched.final_url)
        return {"run": run, "replayed": False}, 201
    except FeedSourceError as exc:
        code = exc.code
        _finish_opportunity_source_run(source_id, run_id, "failed", code)
        return {"error": SOURCE_ERROR_MESSAGES.get(code, "The registered feed could not be processed."), "error_code": code}, 502
    except Exception:
        _finish_opportunity_source_run(source_id, run_id, "failed", "processing_failed")
        return {"error": "The registered feed could not be processed. Its run was saved for review or retry.", "error_code": "processing_failed"}, 503


def _finish_opportunity_source_run(source_id, run_id, status, error_code):
    if not run_id:
        return
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE opportunity_ingestion_runs SET status = %s, error_code = %s,
                           finished_at = CURRENT_TIMESTAMP WHERE id = %s""",
                    (status, error_code, run_id),
                )
                cur.execute(
                    """UPDATE opportunity_registered_sources SET last_status = %s, last_error_code = %s,
                           updated_at = CURRENT_TIMESTAMP WHERE id = %s""",
                    (status, error_code, source_id),
                )
    except Exception:
        app.logger.warning("Opportunity source run state update failed.")


def _persist_opportunity_feed_run(source, run_id, entries, discovered_count, feed_url):
    source_id = source["id"]
    candidate_entries = [entry for entry in entries if entry.title or entry.summary]
    batch_id = None
    created_count = 0
    duplicate_count = 0
    with get_db() as conn:
        with conn.cursor() as cur:
            if candidate_entries:
                body = "\n\n".join(
                    "\n".join(part for part in (
                        entry.title,
                        entry.summary,
                        f"Published: {entry.published_at}" if entry.published_at else "",
                        f"Application or announcement URL: {entry.url}" if entry.url else "",
                    ) if part)
                    for entry in candidate_entries
                )
                request_hash = hashlib.sha256(f"feed-run:{run_id}".encode("utf-8")).hexdigest()
                cur.execute(
                    """INSERT INTO opportunity_ingestion_batches
                           (original_pasted_text, supplied_source_url, request_hash, idempotency_key,
                            processing_status, total_detected_items, successful_items)
                       VALUES (%s, %s, %s, %s, 'completed', %s, %s) RETURNING id""",
                    (body, feed_url, request_hash, f"feed-source-run-{run_id}", discovered_count, discovered_count),
                )
                batch_id = cur.fetchone()["id"]
            for entry in candidate_entries:
                identity = entry.external_id or entry.url or entry.content_hash
                entry_key = hashlib.sha256(identity.strip().encode("utf-8")).hexdigest()
                excerpt_parts = [part for part in (
                    entry.title, entry.summary,
                    f"Published: {entry.published_at}" if entry.published_at else "",
                    f"Source feed: {feed_url}",
                    f"Announcement URL: {entry.url}" if entry.url else "",
                ) if part]
                excerpt = "\n".join(excerpt_parts)[:20_000]
                cur.execute(
                    """SELECT id, content_hash, ingestion_item_id FROM opportunity_feed_entries
                       WHERE source_id = %s AND source_entry_key = %s FOR UPDATE""",
                    (source_id, entry_key),
                )
                previous = cur.fetchone()
                if previous and previous["content_hash"].strip() == entry.content_hash:
                    cur.execute(
                        "UPDATE opportunity_feed_entries SET last_seen_at = CURRENT_TIMESTAMP, run_id = %s WHERE id = %s",
                        (run_id, previous["id"]),
                    )
                    duplicate_count += 1
                    continue
                existing_item_id = previous["ingestion_item_id"] if previous else None
                if existing_item_id is None:
                    cur.execute(
                        """SELECT ingestion_item_id FROM (
                               SELECT ingestion_item_id, 0 AS rank, id AS order_id
                               FROM opportunity_feed_entries
                               WHERE ingestion_item_id IS NOT NULL
                                 AND (content_hash = %s OR (%s IS NOT NULL AND entry_url = %s))
                               UNION ALL
                               SELECT osr.ingestion_item_id, 0 AS rank, osr.id AS order_id
                               FROM opportunity_sources osr
                               JOIN opportunity_ingestion_items item ON item.id = osr.ingestion_item_id
                               WHERE %s IS NOT NULL
                                 AND (osr.source_url = %s OR %s = ANY(item.associated_urls))
                           ) matches
                           ORDER BY rank, order_id LIMIT 1""",
                        (entry.content_hash, entry.url, entry.url, entry.url, entry.url, entry.url),
                    )
                    match = cur.fetchone()
                    existing_item_id = match["ingestion_item_id"] if match else None
                if existing_item_id is None:
                    cur.execute(
                        """INSERT INTO opportunity_ingestion_items
                               (batch_id, candidate_title, candidate_description, original_excerpt,
                                associated_urls, candidate_classification, processing_status)
                           VALUES (%s, %s, %s, %s, %s, NULL, 'pending_review') RETURNING id""",
                        (batch_id, entry.title or None, entry.summary, excerpt,
                         [entry.url] if entry.url else [],),
                    )
                    existing_item_id = cur.fetchone()["id"]
                    created_count += 1
                else:
                    duplicate_count += 1
                reference_url = entry.url or feed_url
                content_hash = hashlib.sha256(excerpt.encode("utf-8")).hexdigest()
                cur.execute(
                    """INSERT INTO opportunity_sources
                           (source_type, source_url, original_text, content_hash, ingestion_item_id)
                       VALUES ('submitted_url', %s, %s, %s, %s)""",
                    (reference_url, excerpt, content_hash, existing_item_id),
                )
                if previous:
                    cur.execute(
                        """UPDATE opportunity_feed_entries SET content_hash = %s, entry_title = %s,
                               entry_url = %s, published_at = %s, ingestion_item_id = %s,
                               run_id = %s, last_seen_at = CURRENT_TIMESTAMP WHERE id = %s""",
                        (entry.content_hash, entry.title, entry.url, entry.published_at, existing_item_id, run_id, previous["id"]),
                    )
                else:
                    cur.execute(
                        """INSERT INTO opportunity_feed_entries
                               (source_id, run_id, source_entry_key, content_hash, entry_title,
                                entry_url, published_at, ingestion_item_id)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
                        (source_id, run_id, entry_key, entry.content_hash, entry.title,
                         entry.url, entry.published_at, existing_item_id),
                    )
            cur.execute(
                """UPDATE opportunity_ingestion_runs SET status = 'succeeded', batch_id = %s,
                       discovered_count = %s, created_count = %s, duplicate_count = %s,
                       finished_at = CURRENT_TIMESTAMP WHERE id = %s""",
                (batch_id, discovered_count, created_count, duplicate_count, run_id),
            )
            cur.execute(
                """UPDATE opportunity_registered_sources SET last_succeeded_at = CURRENT_TIMESTAMP,
                       last_status = 'succeeded', last_error_code = NULL, updated_at = CURRENT_TIMESTAMP
                   WHERE id = %s""",
                (source_id,),
            )
            result = _ingestion_run_response(cur, run_id)
            if created_count:
                create_notification(
                    cur,
                    notification_type="ingestion_summary",
                    title="New opportunities ready for review",
                    body=f"A registered feed check added {created_count} new candidate(s) for review.",
                    target_path="/opportunities",
                    idempotency_key=f"ingestion-summary:{run_id}",
                    telegram_enabled=_telegram_notifications_ready(),
                )
    return result


@app.route('/api/ingestion-batches', methods=['POST'])
def create_opportunity_ingestion_batch():
    payload = request.get_json(silent=True)
    try:
        text, source_url, idempotency_key = validate_ingestion_payload(
            payload, request.headers.get("Idempotency-Key")
        )
    except OpportunityInputError as exc:
        return jsonify({"error": str(exc)}), 400

    candidates = segment_opportunities(text)
    if not candidates:
        return jsonify({"error": "No opportunity candidates could be segmented from this text."}), 400
    if len(candidates) > MAX_CANDIDATES:
        return jsonify({"error": f"This paste contains more than {MAX_CANDIDATES} candidates. Split it into smaller batches."}), 400

    request_hash = ingestion_request_hash(text, source_url)
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """INSERT INTO opportunity_ingestion_batches
                           (original_pasted_text, supplied_source_url, request_hash, idempotency_key)
                       VALUES (%s, %s, %s, %s)
                       ON CONFLICT (idempotency_key) DO NOTHING
                       RETURNING id""",
                    (text, source_url, request_hash, idempotency_key),
                )
                inserted = cur.fetchone()
                if inserted is None:
                    cur.execute(
                        """SELECT id, request_hash FROM opportunity_ingestion_batches
                           WHERE idempotency_key = %s""",
                        (idempotency_key,),
                    )
                    existing = cur.fetchone()
                    if not existing:
                        return jsonify({"error": "The intake request could not be confirmed. Retry with the same key."}), 503
                    if existing["request_hash"].strip() != request_hash:
                        return jsonify({"error": "This idempotency key was already used for different content."}), 409
                    result = _ingestion_batch_response(cur, existing["id"])
                    if result is None:
                        return jsonify({"error": "The previous intake batch is unavailable."}), 503
                    result["replayed"] = True
                    return jsonify(result), 200

                batch_id = inserted["id"]
                successful = 0
                failed = 0
                for candidate in candidates:
                    cur.execute("SAVEPOINT opportunity_candidate")
                    try:
                        cur.execute(
                            """INSERT INTO opportunity_ingestion_items
                                   (batch_id, candidate_title, candidate_description, original_excerpt,
                                    associated_urls, candidate_classification, processing_status)
                               VALUES (%s, %s, %s, %s, %s, %s, 'pending_review')
                               RETURNING id""",
                            (
                                batch_id,
                                candidate["candidate_title"],
                                candidate["candidate_description"],
                                candidate["original_excerpt"],
                                candidate["associated_urls"],
                                candidate["candidate_classification"],
                            ),
                        )
                        item_id = cur.fetchone()["id"]
                        urls = list(candidate["associated_urls"])
                        if source_url and source_url not in urls:
                            urls.append(source_url)
                        source_references = [("submitted_url", url) for url in urls]
                        if not source_references:
                            source_references = [("pasted_text", None)]
                        content_hash = hashlib.sha256(str(candidate["original_excerpt"]).encode("utf-8")).hexdigest()
                        for source_type, reference_url in source_references:
                            cur.execute(
                                """INSERT INTO opportunity_sources
                                       (source_type, source_url, original_text, content_hash, ingestion_item_id)
                                   VALUES (%s, %s, %s, %s, %s)""",
                                (source_type, reference_url, candidate["original_excerpt"], content_hash, item_id),
                            )
                        cur.execute("RELEASE SAVEPOINT opportunity_candidate")
                        successful += 1
                    except Exception:
                        cur.execute("ROLLBACK TO SAVEPOINT opportunity_candidate")
                        cur.execute("RELEASE SAVEPOINT opportunity_candidate")
                        cur.execute(
                            """INSERT INTO opportunity_ingestion_items
                                   (batch_id, candidate_title, candidate_description, original_excerpt,
                                    associated_urls, candidate_classification, processing_status, error_code)
                               VALUES (%s, %s, %s, %s, %s, %s, 'failed', 'candidate_persistence_failed')""",
                            (
                                batch_id,
                                candidate["candidate_title"],
                                candidate["candidate_description"],
                                candidate["original_excerpt"],
                                candidate["associated_urls"],
                                candidate["candidate_classification"],
                            ),
                        )
                        failed += 1

                status = "completed" if failed == 0 else "partial_failure"
                cur.execute(
                    """UPDATE opportunity_ingestion_batches
                       SET processing_status = %s, total_detected_items = %s,
                           successful_items = %s, failed_items = %s, updated_at = CURRENT_TIMESTAMP
                       WHERE id = %s""",
                    (status, len(candidates), successful, failed, batch_id),
                )
                result = _ingestion_batch_response(cur, batch_id)
                if result is None:
                    raise RuntimeError("Created batch could not be read back")
                result["replayed"] = False
        return jsonify(result), 201
    except Exception:
        # Pasted source text is intentionally excluded from logs and error responses.
        return jsonify({"error": "The pasted opportunities could not be saved. Please retry."}), 503


@app.route('/api/ingestion-batches/<int:batch_id>', methods=['GET'])
def get_opportunity_ingestion_batch(batch_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                result = _ingestion_batch_response(cur, batch_id)
        if result is None:
            return jsonify({"error": "Ingestion batch not found."}), 404
        result["replayed"] = False
        return jsonify(result)
    except Exception:
        return jsonify({"error": "Ingestion batch is temporarily unavailable."}), 503


def _item_response(cursor, item_id):
    cursor.execute(
        """SELECT id, batch_id, candidate_title, candidate_description, original_excerpt,
                  associated_urls, candidate_classification, processing_status,
                  error_code, resulting_opportunity_id, created_at, extracted_data,
                  extraction_schema_version, provider_name, model_name,
                  processing_attempts, last_processing_error,
                  possible_duplicate_opportunity_id, processed_at, reviewed_at
           FROM opportunity_ingestion_items WHERE id = %s""",
        (item_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None
    item = dict(row)
    if isinstance(item.get("extracted_data"), str):
        try:
            item["extracted_data"] = json.loads(item["extracted_data"])
        except json.JSONDecodeError:
            item["extracted_data"] = {}
    item["extracted_data"] = item.get("extracted_data") or {}
    return {"item": item}


def _load_opportunity_rows(cursor):
    cursor.execute(
        """SELECT id, title, organization, country, application_url, official_source_url
           FROM opportunities ORDER BY id DESC LIMIT 500"""
    )
    return cursor.fetchall()


def _process_opportunity_item(item_id):
    finalized = {"processed", "approved", "rejected", "duplicate", "promoted"}
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """SELECT i.id, i.candidate_title, i.candidate_description, i.original_excerpt,
                          i.associated_urls, i.processing_status, i.processing_attempts,
                          i.processing_started_at, b.supplied_source_url
                   FROM opportunity_ingestion_items i
                   JOIN opportunity_ingestion_batches b ON b.id = i.batch_id
                   WHERE i.id = %s FOR UPDATE OF i""",
                (item_id,),
            )
            candidate = cur.fetchone()
            if not candidate:
                return jsonify({"error": "Opportunity candidate not found."}), 404
            status = candidate["processing_status"]
            if status in finalized:
                return jsonify(_item_response(cur, item_id)), 200
            if status == "processing" and candidate.get("processing_started_at"):
                cur.execute("SELECT (%s < CURRENT_TIMESTAMP - INTERVAL '15 minutes') AS stale", (candidate["processing_started_at"],))
                stale = cur.fetchone()["stale"]
                if not stale:
                    return jsonify({"error": "This candidate is already being processed."}), 409
            if status not in {"pending_review", "failed", "needs_correction", "processing"}:
                return jsonify({"error": "This candidate cannot be processed in its current state."}), 409
            attempts = int(candidate.get("processing_attempts") or 0)
            if attempts >= 5:
                return jsonify({"error": "This candidate reached its processing attempt limit."}), 429
            cur.execute(
                """UPDATE opportunity_ingestion_items
                   SET processing_status = 'processing', processing_started_at = CURRENT_TIMESTAMP,
                       processing_attempts = processing_attempts + 1,
                       last_processing_error = NULL, error_code = NULL
                   WHERE id = %s""",
                (item_id,),
            )
            candidate_urls = list(candidate.get("associated_urls") or [])
            source_urls = list(candidate_urls)
            supplied_source = candidate.get("supplied_source_url")
            if supplied_source and supplied_source not in source_urls:
                source_urls.append(supplied_source)
            existing = _load_opportunity_rows(cur)

    # A matching URL can be checked without spending inference. It is only a suggestion;
    # the user must explicitly merge it or continue review.
    early_match = find_possible_duplicate(
        {"title": candidate.get("candidate_title"), "host_institution": None, "country": None,
         "application_url": None, "source_post_url": candidate_urls[0] if candidate_urls else None},
        candidate.get("original_excerpt", ""), existing,
    )
    if early_match:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE opportunity_ingestion_items
                       SET processing_status = 'needs_correction',
                           possible_duplicate_opportunity_id = %s,
                           error_code = 'possible_duplicate', processed_at = CURRENT_TIMESTAMP
                       WHERE id = %s""",
                    (early_match["opportunity_id"], item_id),
                )
                return jsonify(_item_response(cur, item_id)), 200

    try:
        extracted = process_candidate_text(
            candidate.get("original_excerpt", ""), request_ai, source_urls,
        )
        data = extracted["data"]
        match = find_possible_duplicate(data, candidate.get("original_excerpt", ""), existing)
        status = "needs_correction" if match else "processed"
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE opportunity_ingestion_items
                       SET extracted_data = %s::jsonb, extraction_schema_version = %s,
                           provider_name = %s, model_name = %s, candidate_classification = %s,
                           processing_status = %s, possible_duplicate_opportunity_id = %s,
                           error_code = %s, processed_at = CURRENT_TIMESTAMP,
                           last_processing_error = NULL
                       WHERE id = %s""",
                    (
                        json.dumps(data, ensure_ascii=False), EXTRACTION_SCHEMA_VERSION,
                        extracted.get("provider"), extracted.get("model"),
                        data.get("category_id") or data.get("opportunity_type"), status,
                        match["opportunity_id"] if match else None,
                        "possible_duplicate" if match else None, item_id,
                    ),
                )
                return jsonify(_item_response(cur, item_id)), 200
    except Exception as exc:
        invalid = isinstance(exc, OpportunityExtractionError)
        state = "needs_correction" if invalid else "failed"
        code = "invalid_extraction" if invalid else "provider_unavailable"
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE opportunity_ingestion_items
                       SET processing_status = %s, error_code = %s, last_processing_error = %s,
                           processed_at = CURRENT_TIMESTAMP
                       WHERE id = %s""",
                    (state, code, code, item_id),
                )
                return jsonify(_item_response(cur, item_id)), 200


@app.route('/api/ingestion-batches', methods=['GET'])
def list_opportunity_ingestion_batches():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                # Keep older saved candidates discoverable on the Opportunities page.
                # The UI renders all non-finalized candidates as compact summary cards.
                cur.execute("SELECT id FROM opportunity_ingestion_batches ORDER BY created_at DESC LIMIT 100")
                batch_ids = [row["id"] if isinstance(row, dict) else row[0] for row in cur.fetchall()]
                results = [
                    {**result, "replayed": False}
                    for batch_id in batch_ids
                    if (result := _ingestion_batch_response(cur, batch_id))
                ]
        return jsonify({"batches": results})
    except Exception:
        return jsonify({"error": "Opportunity batches are temporarily unavailable."}), 503


@app.route('/api/ingestion-batches/<int:batch_id>/process', methods=['POST'])
def process_opportunity_ingestion_batch(batch_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT id FROM opportunity_ingestion_items
                       WHERE batch_id = %s AND processing_status = 'pending_review'
                       ORDER BY id LIMIT 2""",
                    (batch_id,),
                )
                item_ids = [row["id"] if isinstance(row, dict) else row[0] for row in cur.fetchall()]
        has_more = len(item_ids) > 1
        results = []
        if item_ids:
            response, status = _process_opportunity_item(item_ids[0])
            results.append({"status": status, **response.get_json()})
        return jsonify({"results": results, "processed_count": len(results), "has_more": has_more}), 200
    except Exception:
        return jsonify({"error": "This batch could not be processed. Try again later."}), 503


@app.route('/api/ingestion-items/<int:item_id>/process', methods=['POST'])
def process_opportunity_ingestion_item(item_id):
    return _process_opportunity_item(item_id)


@app.route('/api/ingestion-items/<int:item_id>/classify', methods=['POST'])
def classify_saved_opportunity_item(item_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT id, candidate_title, candidate_description, original_excerpt,
                              extracted_data, candidate_classification, processing_status
                       FROM opportunity_ingestion_items WHERE id = %s""",
                    (item_id,),
                )
                candidate = cur.fetchone()
        if not candidate:
            return jsonify({"error": "Opportunity candidate not found."}), 404
        existing_data = candidate.get("extracted_data") or {}
        if isinstance(existing_data, str):
            existing_data = json.loads(existing_data)
        existing_data = existing_data if isinstance(existing_data, dict) else {}
        supported_categories = {category_id for category_id, _label in CATEGORY_SECTIONS}
        if existing_data.get("category_id") in supported_categories:
            with get_db() as conn:
                with conn.cursor() as cur:
                    return jsonify(_item_response(cur, item_id)), 200
        if candidate.get("processing_status") in {"rejected", "duplicate", "promoted"}:
            return jsonify({"error": "This listing can no longer be classified."}), 409

        source_text = "\n\n".join(filter(None, [
            str(candidate.get("candidate_description") or ""),
            str(candidate.get("original_excerpt") or ""),
        ]))
        classified = classify_opportunity_type(
            str(existing_data.get("title") or candidate.get("candidate_title") or ""),
            source_text,
            request_ai,
        )

        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT extracted_data, processing_status FROM opportunity_ingestion_items
                       WHERE id = %s FOR UPDATE""",
                    (item_id,),
                )
                current = cur.fetchone()
                if not current:
                    return jsonify({"error": "Opportunity candidate not found."}), 404
                if current.get("processing_status") in {"rejected", "duplicate", "promoted"}:
                    return jsonify({"error": "This listing can no longer be classified."}), 409
                data = current.get("extracted_data") or {}
                if isinstance(data, str):
                    data = json.loads(data)
                data = data if isinstance(data, dict) else {}
                if data.get("category_id") not in supported_categories:
                    if classified.get("category_id"):
                        data["category_id"] = classified["category_id"]
                        data["opportunity_type"] = classified.get("opportunity_type") or data.get("opportunity_type")
                        classification = classified["category_id"]
                    else:
                        classification = "unclassified"
                    cur.execute(
                        """UPDATE opportunity_ingestion_items
                           SET extracted_data = %s::jsonb,
                               candidate_classification = %s,
                               provider_name = COALESCE(%s, provider_name),
                               model_name = COALESCE(%s, model_name)
                           WHERE id = %s""",
                        (json.dumps(data, ensure_ascii=False), classification,
                         classified.get("provider"), classified.get("model"), item_id),
                    )
                return jsonify(_item_response(cur, item_id)), 200
    except Exception:
        return jsonify({"error": "The opportunity type could not be classified. The listing is still saved."}), 503


@app.route('/api/ingestion-items/<int:item_id>', methods=['PUT'])
def edit_opportunity_ingestion_item(item_id):
    payload = request.get_json(silent=True)
    extracted_data = payload.get("extracted_data") if isinstance(payload, dict) else None
    try:
        data = validate_extracted_opportunity(extracted_data)
    except OpportunityExtractionError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE opportunity_ingestion_items
                       SET extracted_data = %s::jsonb, extraction_schema_version = %s,
                           candidate_classification = %s, processing_status = 'needs_correction',
                           error_code = NULL, last_processing_error = NULL
                       WHERE id = %s AND processing_status NOT IN ('processing', 'promoted', 'rejected', 'duplicate')""",
                    (json.dumps(data, ensure_ascii=False), EXTRACTION_SCHEMA_VERSION,
                     data.get("category_id") or data.get("opportunity_type"), item_id),
                )
                if cur.rowcount == 0:
                    return jsonify({"error": "This candidate cannot be edited in its current state."}), 409
                return jsonify(_item_response(cur, item_id))
    except Exception:
        return jsonify({"error": "Candidate changes could not be saved."}), 503


@app.route('/api/ingestion-items/<int:item_id>/approve', methods=['POST'])
def approve_opportunity_ingestion_item(item_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT extracted_data, processing_status FROM opportunity_ingestion_items WHERE id = %s FOR UPDATE", (item_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "Opportunity candidate not found."}), 404
            data = row["extracted_data"] or {}
            if isinstance(data, str):
                data = json.loads(data)
            if row["processing_status"] not in {"processed", "needs_correction", "pending_review"}:
                return jsonify({"error": "This candidate cannot be approved in its current state."}), 409
            if not isinstance(data, dict) or not str(data.get("title") or "").strip() or data.get("category_id") not in {item[0] for item in CATEGORY_SECTIONS}:
                return jsonify({"error": "Add a title and category before approving this candidate."}), 400
            cur.execute(
                """UPDATE opportunity_ingestion_items SET processing_status = 'approved',
                   reviewed_at = CURRENT_TIMESTAMP, error_code = NULL WHERE id = %s""",
                (item_id,),
            )
            return jsonify(_item_response(cur, item_id))


@app.route('/api/ingestion-items/<int:item_id>/reject', methods=['POST'])
def reject_opportunity_ingestion_item(item_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """UPDATE opportunity_ingestion_items SET processing_status = 'rejected',
                   reviewed_at = CURRENT_TIMESTAMP WHERE id = %s
                   AND processing_status NOT IN ('processing', 'promoted', 'duplicate')""",
                (item_id,),
            )
            if cur.rowcount == 0:
                return jsonify({"error": "This candidate cannot be rejected in its current state."}), 409
            return jsonify(_item_response(cur, item_id))


@app.route('/api/ingestion-items/<int:item_id>/merge-duplicate', methods=['POST'])
def merge_opportunity_duplicate(item_id):
    payload = request.get_json(silent=True) or {}
    target_id = payload.get("opportunity_id")
    if not isinstance(target_id, int) or target_id < 1:
        return jsonify({"error": "Choose an existing opportunity to merge this source into."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id FROM opportunities WHERE id = %s FOR UPDATE", (target_id,))
            if not cur.fetchone():
                return jsonify({"error": "The selected opportunity no longer exists."}), 404
            cur.execute(
                """UPDATE opportunity_ingestion_items SET processing_status = 'duplicate',
                   possible_duplicate_opportunity_id = %s, resulting_opportunity_id = %s,
                   reviewed_at = CURRENT_TIMESTAMP, error_code = NULL
                   WHERE id = %s AND processing_status NOT IN ('processing', 'promoted', 'rejected')""",
                (target_id, target_id, item_id),
            )
            if cur.rowcount == 0:
                return jsonify({"error": "This candidate cannot be merged in its current state."}), 409
            cur.execute("UPDATE opportunity_sources SET opportunity_id = %s WHERE ingestion_item_id = %s", (target_id, item_id))
            return jsonify(_item_response(cur, item_id))


@app.route('/api/ingestion-items/<int:item_id>/promote', methods=['POST'])
def promote_opportunity_ingestion_item(item_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """SELECT id, extracted_data, original_excerpt, processing_status, resulting_opportunity_id
                   FROM opportunity_ingestion_items WHERE id = %s FOR UPDATE""",
                (item_id,),
            )
            item = cur.fetchone()
            if not item:
                return jsonify({"error": "Opportunity candidate not found."}), 404
            if item["processing_status"] == "promoted" and item["resulting_opportunity_id"]:
                cur.execute(
                    """SELECT location_city, country, location_latitude, location_longitude
                       FROM opportunities WHERE id = %s FOR UPDATE""",
                    (item["resulting_opportunity_id"],),
                )
                opportunity = cur.fetchone()
                if opportunity and (opportunity.get("location_latitude") is None or opportunity.get("location_longitude") is None):
                    data = item["extracted_data"] or {}
                    if isinstance(data, str):
                        data = json.loads(data)
                    city, country = data.get("city"), data.get("country")
                    if city_is_explicit(city, country, item.get("original_excerpt", "")):
                        location = known_city_coordinates(city, country)
                        if location:
                            cur.execute(
                                """UPDATE opportunities SET location_latitude = %s,
                                   location_longitude = %s, location_geocoded_at = CURRENT_TIMESTAMP
                                   WHERE id = %s AND (location_latitude IS NULL OR location_longitude IS NULL)""",
                                (location["latitude"], location["longitude"], item["resulting_opportunity_id"]),
                            )
                return jsonify({"opportunity_id": item["resulting_opportunity_id"], "replayed": True}), 200
            if item["processing_status"] != "approved":
                return jsonify({"error": "Approve this candidate before promoting it."}), 409
            data = item["extracted_data"] or {}
            if isinstance(data, str):
                data = json.loads(data)
            try:
                data = validate_extracted_opportunity(data)
            except OpportunityExtractionError:
                return jsonify({"error": "Correct this candidate before promoting it."}), 400
            city = data.get("city")
            country = data.get("country")
            location = None
            if city_is_explicit(city, country, item.get("original_excerpt", "")):
                # Serialize public geocoder calls across app workers and stay well below Nominatim's limit.
                cur.execute("SELECT pg_advisory_xact_lock(%s)", (981734021,))
                time.sleep(1.1)
                location = geocode_explicit_city(city, country)
            else:
                city = None
            cur.execute(
                """SELECT id, title, organization, country, application_url, official_source_url
                   FROM opportunities ORDER BY id DESC LIMIT 500"""
            )
            duplicate = find_possible_duplicate(data, "", cur.fetchall())
            if duplicate:
                cur.execute(
                    """UPDATE opportunity_ingestion_items SET processing_status = 'needs_correction',
                       possible_duplicate_opportunity_id = %s, error_code = 'possible_duplicate'
                       WHERE id = %s""",
                    (duplicate["opportunity_id"], item_id),
                )
                return jsonify({"error": "A possible duplicate needs your review.", "possible_duplicate_opportunity_id": duplicate["opportunity_id"]}), 409
            if not data.get("title") or not data.get("category_id"):
                return jsonify({"error": "A title and category are required for promotion."}), 400
            stipend = (data.get("stipend") or "").strip().lower()
            stipend_available = False if stipend.startswith(("no", "none", "not offered")) else True if stipend else None
            cur.execute(
                """INSERT INTO opportunities
                   (title, description, organization, country, location_city, location_latitude, location_longitude,
                    location_geocoded_at, opportunity_type, level, field,
                    funding_type, stipend_available, stipend_details, coverage, eligibility_requirements,
                    requirements, language_requirements, application_url, official_source_url, availability_status)
                   VALUES (%s, %s, %s, %s, %s, %s, %s, CASE WHEN %s IS NOT NULL THEN CURRENT_TIMESTAMP END,
                           %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                   RETURNING id""",
                (
                    data["title"], data.get("description"), data.get("host_institution"), country,
                    city, location.get("latitude") if location else None,
                    location.get("longitude") if location else None,
                    location.get("latitude") if location else None,
                    data.get("opportunity_type"), data.get("level"), data.get("field"), data.get("funding"),
                    stipend_available, data.get("stipend"), data.get("funding_coverage"), data.get("eligibility"),
                    "\n".join(data.get("requirements", [])) or None,
                    "\n".join(data.get("language_requirements", [])) or None,
                    data.get("application_url"), data.get("source_post_url"), data.get("status", "unknown"),
                ),
            )
            opportunity_id = cur.fetchone()["id"]
            cur.execute(
                "INSERT INTO opportunity_category_links (opportunity_id, category_id) VALUES (%s, %s)",
                (opportunity_id, data["category_id"]),
            )
            cur.execute(
                """SELECT id, source_url FROM opportunity_sources
                   WHERE ingestion_item_id = %s ORDER BY id""",
                (item_id,),
            )
            sources = cur.fetchall()
            primary_source_id = next((source["id"] for source in sources if source.get("source_url") == data.get("source_post_url")), sources[0]["id"] if sources else None)
            cur.execute("UPDATE opportunity_sources SET opportunity_id = %s WHERE ingestion_item_id = %s", (opportunity_id, item_id))
            for deadline in data.get("deadlines", []):
                cur.execute(
                    """INSERT INTO opportunity_deadlines
                       (opportunity_id, deadline_type, deadline_date, deadline_at, original_text,
                        timezone, deadline_state, confidence, source_id, precision, verification_status)
                       VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                    (
                        opportunity_id, deadline["deadline_type"], deadline.get("normalized_date"),
                        deadline.get("normalized_at"), deadline["original_text"], deadline.get("timezone"),
                        deadline["state"], deadline.get("confidence"), primary_source_id,
                        deadline.get("precision", "unknown"), deadline.get("verification_status", "unverified"),
                    ),
                )
            cur.execute(
                """UPDATE opportunity_ingestion_items SET processing_status = 'promoted',
                   resulting_opportunity_id = %s, reviewed_at = CURRENT_TIMESTAMP
                   WHERE id = %s""",
                (opportunity_id, item_id),
            )
            create_notification(
                cur,
                notification_type="opportunity_match",
                title=f"New opportunity: {data['title']}"[:160],
                body="A reviewed opportunity was added to your tracker. Check its eligibility, funding, and deadline.",
                target_path="/opportunities",
                idempotency_key=f"opportunity-promoted:{opportunity_id}",
                telegram_enabled=_telegram_notifications_ready(),
            )
            return jsonify({"opportunity_id": opportunity_id, "replayed": False}), 201


def _application_response(cursor, application_id):
    cursor.execute(
        """SELECT a.id, a.opportunity_id, a.status, a.application_deadline, a.application_url,
                  a.submitted_at, a.notes, a.required_documents, a.contact_name, a.contact_email,
                  a.next_action, a.next_action_at, a.created_at, a.updated_at,
                  o.title AS opportunity_title, o.organization, o.country, o.application_url AS opportunity_application_url
           FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
           WHERE a.id = %s""",
        (application_id,),
    )
    row = cursor.fetchone()
    if not row:
        return None
    application = dict(row)
    cursor.execute(
        """SELECT id, event_type, content, occurred_at, created_at
           FROM application_events WHERE application_id = %s
           ORDER BY COALESCE(occurred_at, created_at::date) DESC, id DESC LIMIT 50""",
        (application_id,),
    )
    application["events"] = [dict(event) for event in cursor.fetchall()]
    return application


@app.route('/api/applications', methods=['GET'])
def list_applications():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT a.id, a.opportunity_id, a.status, a.application_deadline, a.application_url,
                              a.submitted_at, a.notes, a.required_documents, a.contact_name, a.contact_email,
                              a.next_action, a.next_action_at, a.created_at, a.updated_at,
                              o.title AS opportunity_title, o.organization, o.country,
                              o.application_url AS opportunity_application_url
                       FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
                       ORDER BY a.next_action_at NULLS LAST, a.application_deadline NULLS LAST, a.updated_at DESC"""
                )
                rows = [dict(row) for row in cur.fetchall()]
                application_ids = [row["id"] for row in rows]
                if application_ids:
                    cur.execute(
                        """SELECT id, application_id, event_type, content, occurred_at, created_at
                           FROM application_events WHERE application_id = ANY(%s)
                           ORDER BY COALESCE(occurred_at, created_at::date) DESC, id DESC""",
                        (application_ids,),
                    )
                    events = cur.fetchall()
                    grouped = {}
                    for event in events:
                        grouped.setdefault(event["application_id"], []).append({key: value for key, value in dict(event).items() if key != "application_id"})
                    for row in rows:
                        row["events"] = grouped.get(row["id"], [])[:50]
        return jsonify({"applications": rows})
    except Exception:
        return jsonify({"error": "Applications are temporarily unavailable."}), 503


@app.route('/api/applications', methods=['POST'])
def create_application():
    try:
        application = validate_application_payload(request.get_json(silent=True))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM opportunities WHERE id = %s", (application["opportunity_id"],))
                if not cur.fetchone():
                    return jsonify({"error": "Opportunity not found."}), 404
                if not application["required_documents"]:
                    cur.execute(
                        """SELECT r.original_text FROM opportunity_requirements r
                           JOIN opportunities o ON o.id = r.opportunity_id
                             AND o.opportunity_version = r.opportunity_version
                           WHERE r.opportunity_id = %s AND r.requirement_type = 'required_document'
                           ORDER BY r.id LIMIT 40""",
                        (application["opportunity_id"],),
                    )
                    application["required_documents"] = build_required_document_checklist(
                        [], [row["original_text"] for row in cur.fetchall()]
                    )
                cur.execute(
                    """INSERT INTO applications
                           (opportunity_id, status, application_deadline, application_url, submitted_at, notes,
                            required_documents, contact_name, contact_email, next_action, next_action_at)
                       VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s, %s)
                       ON CONFLICT (opportunity_id) DO NOTHING RETURNING id""",
                    (application["opportunity_id"], application["status"], application["application_deadline"],
                     application["application_url"], application["submitted_at"], application["notes"],
                     json.dumps(application["required_documents"]), application["contact_name"],
                     application["contact_email"], application["next_action"], application["next_action_at"]),
                )
                inserted = cur.fetchone()
                if not inserted:
                    cur.execute("SELECT id FROM applications WHERE opportunity_id = %s", (application["opportunity_id"],))
                    return jsonify({"error": "This opportunity is already in your application tracker.", "application_id": cur.fetchone()["id"]}), 409
                application_id = inserted["id"]
                cur.execute(
                    "INSERT INTO application_events (application_id, event_type, content) VALUES (%s, 'other', 'Application tracker entry created.')",
                    (application_id,),
                )
                created = _application_response(cur, application_id)
        return jsonify({"application": created}), 201
    except Exception:
        return jsonify({"error": "The application could not be saved."}), 503


@app.route('/api/applications/<int:application_id>', methods=['PATCH'])
def update_application(application_id):
    try:
        updates = validate_application_payload(request.get_json(silent=True), partial=True)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    columns = {
        "status": "status", "application_deadline": "application_deadline", "application_url": "application_url",
        "submitted_at": "submitted_at", "notes": "notes", "required_documents": "required_documents",
        "contact_name": "contact_name", "contact_email": "contact_email", "next_action": "next_action",
        "next_action_at": "next_action_at",
    }
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT status FROM applications WHERE id = %s FOR UPDATE", (application_id,))
                existing = cur.fetchone()
                if not existing:
                    return jsonify({"error": "Application not found."}), 404
                assignments, values = [], []
                for key, value in updates.items():
                    assignments.append(f"{columns[key]} = %s::jsonb" if key == "required_documents" else f"{columns[key]} = %s")
                    values.append(json.dumps(value) if key == "required_documents" else value)
                assignments.append("updated_at = CURRENT_TIMESTAMP")
                cur.execute(
                    f"UPDATE applications SET {', '.join(assignments)} WHERE id = %s",
                    (*values, application_id),
                )
                if "status" in updates and updates["status"] != existing["status"]:
                    cur.execute(
                        "INSERT INTO application_events (application_id, event_type, content) VALUES (%s, 'outcome', %s) RETURNING id",
                        (application_id, f"Status changed to {updates['status']}.")
                    )
                    event_id = cur.fetchone()["id"]
                    cur.execute(
                        "SELECT o.title AS opportunity_title FROM applications a JOIN opportunities o ON o.id = a.opportunity_id WHERE a.id = %s",
                        (application_id,),
                    )
                    opportunity = cur.fetchone()
                    opportunity_title = (opportunity or {}).get("opportunity_title") or "your saved opportunity"
                    create_notification(
                        cur,
                        notification_type="application_status",
                        title=f"Application update: {opportunity_title}"[:160],
                        body=f"Application status changed to {updates['status'].replace('_', ' ')}.",
                        target_path=f"/applications?application={application_id}",
                        idempotency_key=f"application-status:{application_id}:event:{event_id}",
                        telegram_enabled=_telegram_notifications_ready(),
                    )
                updated = _application_response(cur, application_id)
        return jsonify({"application": updated})
    except Exception:
        return jsonify({"error": "The application could not be updated."}), 503


@app.route('/api/applications/<int:application_id>/events', methods=['GET', 'POST'])
def application_events(application_id):
    if request.method == "POST":
        try:
            event = validate_application_event(request.get_json(silent=True))
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM applications WHERE id = %s", (application_id,))
                if not cur.fetchone():
                    return jsonify({"error": "Application not found."}), 404
                if request.method == "POST":
                    cur.execute(
                        "INSERT INTO application_events (application_id, event_type, content, occurred_at) VALUES (%s, %s, %s, %s) RETURNING id, event_type, content, occurred_at, created_at",
                        (application_id, event["event_type"], event["content"], event["occurred_at"]),
                    )
                    created = dict(cur.fetchone())
                    return jsonify({"event": created}), 201
                cur.execute(
                    """SELECT id, event_type, content, occurred_at, created_at FROM application_events
                       WHERE application_id = %s ORDER BY COALESCE(occurred_at, created_at::date) DESC, id DESC LIMIT 50""",
                    (application_id,),
                )
                events = [dict(row) for row in cur.fetchall()]
        return jsonify({"events": events})
    except Exception:
        return jsonify({"error": "Application history is temporarily unavailable."}), 503


@app.route('/api/applications/<int:application_id>/documents', methods=['GET', 'POST'])
def application_documents(application_id):
    if request.method == "POST":
        try:
            document_request = validate_document_request(request.get_json(silent=True))
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                if request.method == "GET":
                    cur.execute("SELECT id FROM applications WHERE id = %s", (application_id,))
                    if not cur.fetchone():
                        return jsonify({"error": "Application not found."}), 404
                    cur.execute(
                        """SELECT id, application_id, document_type, version, content,
                                  profile_version_id, opportunity_version, source_facts,
                                  approval_status, approved_at, created_at
                           FROM application_documents WHERE application_id = %s
                           ORDER BY document_type, version DESC LIMIT %s""",
                        (application_id, MAX_DOCUMENT_VERSIONS * 7),
                    )
                    documents = [dict(row) for row in cur.fetchall()]
                    return jsonify({"documents": documents})

                # Serialize version allocation per application and keep its source
                # snapshots consistent with the version being drafted.
                cur.execute(
                    """SELECT a.id, o.title, o.organization, o.country, o.level, o.field,
                              o.description, o.opportunity_version
                       FROM applications a JOIN opportunities o ON o.id = a.opportunity_id
                       WHERE a.id = %s FOR UPDATE OF a""",
                    (application_id,),
                )
                opportunity = cur.fetchone()
                if not opportunity:
                    return jsonify({"error": "Application not found."}), 404
                cur.execute(
                    """SELECT id, profile_version, profile_data
                       FROM candidate_profile_versions ORDER BY profile_version DESC LIMIT 1"""
                )
                profile_row = cur.fetchone()
                profile = profile_row.get("profile_data") if profile_row else {}
                if not isinstance(profile, dict):
                    profile = {}

                if document_request["content"] is None:
                    draft = build_application_document(
                        document_request["document_type"], dict(opportunity), profile
                    )
                    content = draft["content"]
                    source_facts = draft["source_facts"]
                    missing_information = draft["missing_information"]
                else:
                    content = document_request["content"][:MAX_DOCUMENT_CHARS]
                    source_facts = {"generation_mode": "user_edited", "source_facts": []}
                    missing_information = []
                    cur.execute(
                        """SELECT source_facts FROM application_documents
                           WHERE application_id = %s AND document_type = %s
                           ORDER BY version DESC LIMIT 1""",
                        (application_id, document_request["document_type"]),
                    )
                    prior = cur.fetchone()
                    if prior and isinstance(prior.get("source_facts"), dict):
                        source_facts = prior["source_facts"]

                cur.execute(
                    """SELECT COALESCE(MAX(version), 0) + 1 AS next_version
                       FROM application_documents WHERE application_id = %s AND document_type = %s""",
                    (application_id, document_request["document_type"]),
                )
                version = cur.fetchone()["next_version"]
                if version > MAX_DOCUMENT_VERSIONS:
                    return jsonify({"error": "This document reached its version limit."}), 409
                cur.execute(
                    """INSERT INTO application_documents
                           (application_id, document_type, version, content, profile_version_id,
                            opportunity_version, source_facts)
                       VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
                       RETURNING id, application_id, document_type, version, content,
                                 profile_version_id, opportunity_version, source_facts,
                                 approval_status, approved_at, created_at""",
                    (application_id, document_request["document_type"], version, content,
                     profile_row["id"] if profile_row else None, opportunity["opportunity_version"],
                     json.dumps(source_facts)),
                )
                created = dict(cur.fetchone())
        return jsonify({"document": created, "missing_information": missing_information}), 201
    except Exception:
        return jsonify({"error": "Application documents are temporarily unavailable."}), 503


@app.route('/api/applications/<int:application_id>/documents/<int:document_id>/export.docx', methods=['GET'])
def export_application_document_docx(application_id, document_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT document_type, version, content FROM application_documents
                       WHERE id = %s AND application_id = %s""",
                    (document_id, application_id),
                )
                document = cur.fetchone()
        if not document:
            return jsonify({"error": "Saved document version not found."}), 404
        filename = f"liveyours-{document['document_type']}-application-{application_id}-v{document['version']}.docx"
        return send_file(
            BytesIO(build_docx_bytes(document["content"])),
            mimetype=DOCX_MIME_TYPE,
            as_attachment=True,
            download_name=filename,
            max_age=0,
        )
    except ValueError:
        return jsonify({"error": "This saved document cannot be exported."}), 422
    except Exception as exc:
        app.logger.warning("Application document export failed (category=%s).", type(exc).__name__)
        return jsonify({"error": "The saved document could not be exported."}), 503


@app.route('/api/applications/<int:application_id>/documents/<int:document_id>/export.pdf', methods=['GET'])
def export_application_document_pdf(application_id, document_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT document_type, version, content FROM application_documents
                       WHERE id = %s AND application_id = %s""",
                    (document_id, application_id),
                )
                document = cur.fetchone()
        if not document:
            return jsonify({"error": "Saved document version not found."}), 404
        filename = f"liveyours-{document['document_type']}-application-{application_id}-v{document['version']}.pdf"
        return send_file(
            BytesIO(build_pdf_bytes(document["content"])),
            mimetype=PDF_MIME_TYPE,
            as_attachment=True,
            download_name=filename,
            max_age=0,
        )
    except ValueError:
        return jsonify({"error": "PDF export currently supports Windows-1252 text; use DOCX for other scripts."}), 422
    except Exception as exc:
        app.logger.warning("Application document PDF export failed (category=%s).", type(exc).__name__)
        return jsonify({"error": "The saved document could not be exported."}), 503


@app.route('/api/applications/<int:application_id>/documents/<int:document_id>/approve', methods=['POST'])
def approve_application_document(application_id, document_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE application_documents SET approval_status = 'approved',
                              approved_at = COALESCE(approved_at, CURRENT_TIMESTAMP)
                       WHERE id = %s AND application_id = %s
                       RETURNING id, application_id, document_type, version, content,
                                 profile_version_id, opportunity_version, source_facts,
                                 approval_status, approved_at, created_at""",
                    (document_id, application_id),
                )
                document = cur.fetchone()
                if not document:
                    return jsonify({"error": "Document version not found."}), 404
        return jsonify({"document": dict(document)})
    except Exception:
        return jsonify({"error": "The document could not be approved."}), 503


@app.route('/api/applications/<int:application_id>/documents/<int:document_id>/restore', methods=['POST'])
def restore_application_document(application_id, document_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM applications WHERE id = %s FOR UPDATE", (application_id,))
                if not cur.fetchone():
                    return jsonify({"error": "Application not found."}), 404
                cur.execute(
                    """SELECT document_type, version, content, profile_version_id,
                              opportunity_version, source_facts
                       FROM application_documents WHERE id = %s AND application_id = %s""",
                    (document_id, application_id),
                )
                source = cur.fetchone()
                if not source:
                    return jsonify({"error": "Document version not found."}), 404
                cur.execute(
                    """SELECT COALESCE(MAX(version), 0) + 1 AS next_version
                       FROM application_documents WHERE application_id = %s AND document_type = %s""",
                    (application_id, source["document_type"]),
                )
                next_version = cur.fetchone()["next_version"]
                if next_version > MAX_DOCUMENT_VERSIONS:
                    return jsonify({"error": "This document reached its version limit."}), 409
                source_facts = source.get("source_facts") if isinstance(source.get("source_facts"), dict) else {}
                source_facts = {**source_facts, "restored_from_version": source["version"]}
                cur.execute(
                    """INSERT INTO application_documents
                           (application_id, document_type, version, content, profile_version_id,
                            opportunity_version, source_facts)
                       VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb)
                       RETURNING id, application_id, document_type, version, content,
                                 profile_version_id, opportunity_version, source_facts,
                                 approval_status, approved_at, created_at""",
                    (application_id, source["document_type"], next_version, source["content"],
                     source["profile_version_id"], source["opportunity_version"], json.dumps(source_facts)),
                )
                restored = dict(cur.fetchone())
        return jsonify({"document": restored}), 201
    except Exception:
        return jsonify({"error": "The document version could not be restored."}), 503


def _notification_date():
    try:
        zone = ZoneInfo(LIVEYOURS_TIMEZONE)
    except ZoneInfoNotFoundError:
        app.logger.warning("Invalid LIVEYOURS_TIMEZONE; using UTC for deadline reminders.")
        zone = ZoneInfo("UTC")
    return datetime.now(zone).date()


def _telegram_notifications_ready():
    return TELEGRAM_NOTIFICATIONS_ENABLED and telegram_configuration_is_valid(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID)


def _execute_telegram_notification(notification_id):
    if not isinstance(notification_id, int) or isinstance(notification_id, bool) or notification_id <= 0:
        raise RuntimeError("invalid_notification_job")
    delivery_error = None
    text = ""
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """SELECT delivery.status, delivery.last_error_code, notification.title, notification.body
                     FROM notification_deliveries AS delivery
                     JOIN in_app_notifications AS notification ON notification.id = delivery.notification_id
                    WHERE delivery.notification_id = %s FOR UPDATE OF delivery""",
                (notification_id,),
            )
            delivery = cur.fetchone()
            if not delivery:
                raise RuntimeError("notification_delivery_missing")
            if delivery["status"] == "sent":
                return {"notification_id": notification_id, "delivery_status": "sent", "already_sent": True}
            if delivery["status"] == "sending":
                cur.execute(
                    """UPDATE notification_deliveries SET status = 'failed',
                               last_error_code = 'telegram_delivery_unknown', sending_at = NULL,
                               updated_at = CURRENT_TIMESTAMP
                         WHERE notification_id = %s AND status = 'sending'""",
                    (notification_id,),
                )
                delivery_error = TelegramDeliveryError("telegram_delivery_unknown", retryable=False)
            elif delivery["status"] == "failed":
                delivery_error = TelegramDeliveryError(
                    delivery.get("last_error_code") or "telegram_delivery_failed", retryable=False
                )
            elif not _telegram_notifications_ready():
                cur.execute(
                    """UPDATE notification_deliveries SET status = 'failed',
                               last_error_code = 'telegram_not_configured', updated_at = CURRENT_TIMESTAMP
                         WHERE notification_id = %s AND status = 'queued'""",
                    (notification_id,),
                )
                delivery_error = TelegramDeliveryError("telegram_not_configured", retryable=False)
            else:
                cur.execute(
                    """UPDATE notification_deliveries SET status = 'sending', sending_at = CURRENT_TIMESTAMP,
                               attempt_count = attempt_count + 1, last_error_code = NULL,
                               updated_at = CURRENT_TIMESTAMP
                         WHERE notification_id = %s AND status = 'queued'""",
                    (notification_id,),
                )
                text = f"{delivery['title']}\n{delivery['body']}"[:4096]

    if delivery_error:
        raise delivery_error

    try:
        result = send_telegram_message(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, text)
    except TelegramDeliveryError as exc:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE notification_deliveries SET status = CASE WHEN %s THEN 'queued' ELSE 'failed' END,
                               sending_at = NULL, last_error_code = %s, updated_at = CURRENT_TIMESTAMP
                         WHERE notification_id = %s""",
                    (exc.retryable, exc.category[:80], notification_id),
                )
        raise

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """UPDATE notification_deliveries SET status = 'sent', telegram_message_id = %s,
                           last_error_code = NULL, sending_at = NULL,
                           sent_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                     WHERE notification_id = %s AND status = 'sending'""",
                (result["message_id"], notification_id),
            )
            if cur.rowcount != 1:
                raise RuntimeError("notification_delivery_state_changed")
    return {"notification_id": notification_id, "delivery_status": "sent"}


def _finish_background_job(
    job, *, result=None, error_code="job_execution_failed", failed=False,
    permanent=False, retry_after_seconds=None,
):
    with get_db() as conn:
        with conn.cursor() as cur:
            if failed:
                delay = retry_delay_seconds(job["attempts"])
                if job["job_type"] == "source_ingestion":
                    delay = max(delay, SOURCE_FETCH_COOLDOWN_SECONDS)
                if isinstance(retry_after_seconds, int) and retry_after_seconds > 0:
                    delay = max(delay, min(retry_after_seconds, 3600))
                cur.execute(
                    """UPDATE background_jobs
                          SET status = CASE WHEN attempts >= max_attempts OR %s THEN 'dead' ELSE 'retry' END,
                              available_at = CURRENT_TIMESTAMP + (%s * INTERVAL '1 second'),
                              lease_owner = NULL, lease_expires_at = NULL,
                              finished_at = CASE WHEN attempts >= max_attempts OR %s THEN CURRENT_TIMESTAMP ELSE NULL END,
                              last_error_code = %s, updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s AND status = 'running' AND lease_owner = %s""",
                    (permanent, delay, permanent, error_code[:80], job["id"], job["lease_owner"]),
                )
            else:
                cur.execute(
                    """UPDATE background_jobs
                          SET status = 'succeeded', lease_owner = NULL, lease_expires_at = NULL,
                              finished_at = CURRENT_TIMESTAMP, last_error_code = NULL,
                              result = %s::jsonb, updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s AND status = 'running' AND lease_owner = %s""",
                    (json.dumps(result or {}),
                     job["id"], job["lease_owner"]),
                )
            if cur.rowcount != 1:
                raise RuntimeError("job_lease_lost")
            if failed and (permanent or job["attempts"] >= job["max_attempts"]):
                if job["job_type"] == "telegram_notification":
                    notification_id = (job.get("payload") or {}).get("notification_id")
                    cur.execute(
                        """UPDATE notification_deliveries SET status = 'failed', last_error_code = %s,
                                   sending_at = NULL, updated_at = CURRENT_TIMESTAMP
                             WHERE notification_id = %s AND status IN ('queued', 'sending')""",
                        (error_code[:80], notification_id),
                    )
                else:
                    create_notification(
                        cur,
                        notification_type="automation_failure",
                        title="A scheduled task needs attention",
                        body=f"A {job['job_type'].replace('_', ' ')} task failed after its configured retries.",
                        target_path="/automation",
                        idempotency_key=f"background-job-failure:{job['id']}",
                        telegram_enabled=_telegram_notifications_ready(),
                    )


def run_scheduler_tick():
    worker_id = str(uuid.uuid4())
    with get_db() as conn:
        with conn.cursor() as cur:
            enqueued_id, was_created = enqueue_deadline_scan(cur)
            enqueued_sources = enqueue_due_source_ingestions(cur)
            job = claim_next_job(cur, worker_id)
    if not job:
        return {"enqueued": was_created, "enqueued_sources": enqueued_sources, "job_id": enqueued_id, "processed": False}
    job["lease_owner"] = worker_id
    try:
        if job["job_type"] == "deadline_scan":
            with get_db() as conn:
                with conn.cursor() as cur:
                    created = create_due_notifications(
                        cur, _notification_date(), telegram_enabled=_telegram_notifications_ready()
                    )
            result = {"created_notifications": created}
        elif job["job_type"] == "source_ingestion":
            source_id = (job.get("payload") or {}).get("source_id")
            if isinstance(source_id, bool) or not isinstance(source_id, int) or source_id <= 0:
                raise RuntimeError("invalid_source_job")
            idempotency_key = f"scheduled-job-{job['id']}-attempt-{job['attempts']}"
            outcome, status = _execute_registered_feed_ingestion(source_id, idempotency_key, scheduled=True)
            if status == 409 and outcome.get("error") == "Enable this source before ingesting it.":
                result = {"source_id": source_id, "skipped": "source_disabled"}
            elif status not in (200, 201):
                raise RuntimeError("source_ingestion_failed")
            else:
                run = outcome.get("run") or {}
                result = {
                    "source_id": source_id,
                    "source_run_id": run.get("id"),
                    "created_count": run.get("created_count", 0),
                    "duplicate_count": run.get("duplicate_count", 0),
                }
        elif job["job_type"] == "telegram_notification":
            notification_id = (job.get("payload") or {}).get("notification_id")
            result = _execute_telegram_notification(notification_id)
        else:
            raise RuntimeError("unsupported_job_type")
        _finish_background_job(job, result=result)
        response = {"enqueued": was_created, "enqueued_sources": enqueued_sources, "job_id": job["id"], "processed": True}
        response.update(result)
        return response
    except Exception as exc:
        app.logger.warning("Background job failed (category=%s).", type(exc).__name__)
        error_code = getattr(exc, "category", None) or (
            "source_ingestion_failed" if job["job_type"] == "source_ingestion" else "job_execution_failed"
        )
        permanent = isinstance(exc, TelegramDeliveryError) and not exc.retryable
        try:
            _finish_background_job(
                job,
                error_code=error_code,
                failed=True,
                permanent=permanent,
                retry_after_seconds=getattr(exc, "retry_after_seconds", None),
            )
        except Exception:
            app.logger.warning("Background job failure state could not be recorded.")
        return {
            "enqueued": was_created,
            "enqueued_sources": enqueued_sources,
            "job_id": job["id"],
            "processed": True,
            "retry_scheduled": not permanent,
            "dead_lettered": permanent,
        }


@app.route('/api/internal/scheduler/tick', methods=['POST'])
def scheduler_tick():
    try:
        return jsonify(run_scheduler_tick())
    except Exception:
        return jsonify({"error": "The scheduler could not reach the job store."}), 503


@app.route('/api/background-jobs', methods=['GET'])
def list_background_jobs():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT CURRENT_TIMESTAMP AS checked_at,
                              count(*) FILTER (WHERE status = 'queued') AS queued,
                              count(*) FILTER (WHERE status = 'retry') AS retry,
                              count(*) FILTER (WHERE status = 'running') AS running,
                              count(*) FILTER (WHERE status = 'dead') AS dead,
                              count(*) FILTER (WHERE status = 'succeeded' AND finished_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours') AS succeeded_last_24h,
                              max(finished_at) FILTER (WHERE status = 'succeeded') AS last_succeeded_at
                         FROM background_jobs"""
                )
                summary = dict(cur.fetchone())
                cur.execute(
                    """SELECT id, job_type, status, attempts, max_attempts, available_at,
                              last_error_code, created_at, started_at, finished_at, result
                         FROM background_jobs ORDER BY created_at DESC, id DESC LIMIT 30"""
                )
                rows = [dict(row) for row in cur.fetchall()]
        return jsonify({"jobs": rows, "summary": summary})
    except Exception:
        return jsonify({"error": "Background job history is temporarily unavailable."}), 503


@app.route('/api/background-jobs/<int:job_id>/retry', methods=['POST'])
def retry_background_job(job_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT job_type, payload FROM background_jobs WHERE id = %s AND status = 'dead' FOR UPDATE",
                    (job_id,),
                )
                existing = cur.fetchone()
                if not existing:
                    return jsonify({"error": "Only dead jobs can be manually retried."}), 409
                if existing["job_type"] == "telegram_notification":
                    notification_id = (existing.get("payload") or {}).get("notification_id")
                    cur.execute(
                        "SELECT status, last_error_code FROM notification_deliveries WHERE notification_id = %s",
                        (notification_id,),
                    )
                    delivery = cur.fetchone()
                    if delivery and (
                        delivery["status"] == "sending"
                        or delivery["last_error_code"] == "telegram_delivery_unknown"
                    ):
                        return jsonify({"error": "Telegram did not confirm the delivery outcome; retry is blocked to prevent a duplicate."}), 409
                cur.execute(
                    """UPDATE background_jobs
                          SET status = 'queued', attempts = 0, available_at = CURRENT_TIMESTAMP,
                              lease_owner = NULL, lease_expires_at = NULL, last_error_code = NULL,
                              finished_at = NULL, updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s AND status = 'dead'
                        RETURNING id, job_type, status, attempts, max_attempts, available_at,
                                  last_error_code, created_at, started_at, finished_at, result, payload""",
                    (job_id,),
                )
                job = cur.fetchone()
                if not job:
                    return jsonify({"error": "Only dead jobs can be manually retried."}), 409
                if job["job_type"] == "telegram_notification":
                    notification_id = (job.get("payload") or {}).get("notification_id")
                    cur.execute(
                        """UPDATE notification_deliveries SET status = 'queued', last_error_code = NULL,
                                   updated_at = CURRENT_TIMESTAMP
                             WHERE notification_id = %s AND status = 'failed'""",
                        (notification_id,),
                    )
        public_job = dict(job)
        public_job.pop("payload", None)
        return jsonify({"job": public_job})
    except Exception:
        return jsonify({"error": "The job could not be retried."}), 503


@app.route('/api/notifications', methods=['GET'])
def list_notifications():
    unread_only = request.args.get("unread_only", "false").lower() in {"1", "true", "yes"}
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT notification.id, notification.notification_type, notification.title,
                              notification.body, notification.target_path, notification.created_at,
                              notification.read_at, delivery.status AS telegram_delivery_status
                         FROM in_app_notifications AS notification
                         LEFT JOIN notification_deliveries AS delivery
                           ON delivery.notification_id = notification.id
                         JOIN notification_preferences AS preference
                           ON preference.notification_type = notification.notification_type
                        WHERE preference.in_app_enabled = TRUE
                          AND (%s = FALSE OR notification.read_at IS NULL)
                        ORDER BY notification.created_at DESC, notification.id DESC LIMIT 100""",
                    (unread_only,),
                )
                rows = [dict(row) for row in cur.fetchall()]
                cur.execute(
                    """SELECT COUNT(*) AS count FROM in_app_notifications AS notification
                         JOIN notification_preferences AS preference
                           ON preference.notification_type = notification.notification_type
                        WHERE notification.read_at IS NULL AND preference.in_app_enabled = TRUE"""
                )
                unread_count = cur.fetchone()["count"]
        return jsonify({"notifications": rows, "unread_count": unread_count})
    except Exception:
        return jsonify({"error": "Notifications are temporarily unavailable."}), 503


@app.route('/api/notifications/preferences', methods=['GET'])
def get_notification_preferences():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT notification_type, in_app_enabled, telegram_enabled
                         FROM notification_preferences ORDER BY notification_type"""
                )
                preferences = [dict(row) for row in cur.fetchall()]
        return jsonify({"preferences": preferences})
    except Exception:
        return jsonify({"error": "Notification preferences are temporarily unavailable."}), 503


@app.route('/api/notifications/preferences/<notification_type>', methods=['PATCH'])
def update_notification_preferences(notification_type):
    if notification_type not in {item["type"] for item in NOTIFICATION_CATEGORIES}:
        return jsonify({"error": "Unknown notification category."}), 404
    payload = request.get_json(silent=True)
    allowed = {"in_app_enabled", "telegram_enabled"}
    if not isinstance(payload, dict) or not payload or set(payload) - allowed or any(
        not isinstance(value, bool) for value in payload.values()
    ):
        return jsonify({"error": "Provide one or more boolean notification preferences."}), 400
    assignments = ", ".join(f"{key} = %s" for key in payload)
    values = [payload[key] for key in payload]
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    f"""UPDATE notification_preferences
                           SET {assignments}, updated_at = CURRENT_TIMESTAMP
                         WHERE notification_type = %s
                         RETURNING notification_type, in_app_enabled, telegram_enabled""",
                    (*values, notification_type),
                )
                preference = cur.fetchone()
                if not preference:
                    return jsonify({"error": "Notification preference not found."}), 404
        return jsonify({"preference": dict(preference)})
    except Exception:
        return jsonify({"error": "Notification preference could not be updated."}), 503


@app.route('/api/notifications/telegram/status', methods=['GET'])
def telegram_notification_status():
    configured = telegram_configuration_is_valid(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID)
    return jsonify({
        "enabled": TELEGRAM_NOTIFICATIONS_ENABLED,
        "configured": configured,
        "ready": TELEGRAM_NOTIFICATIONS_ENABLED and configured,
    })


@app.route('/api/notifications/telegram/test', methods=['POST'])
def send_telegram_test_notification():
    if not _telegram_notifications_ready():
        return jsonify({"error": "Telegram is disabled or its server-side configuration is incomplete."}), 409
    idempotency_key = request.headers.get("Idempotency-Key", "").strip()
    if not re.fullmatch(r"telegram-test:[A-Za-z0-9._:-]{8,128}", idempotency_key):
        return jsonify({"error": "A valid Idempotency-Key header is required."}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                notification_id = create_telegram_test_notification(cur, idempotency_key)
                cur.execute("SELECT status FROM notification_deliveries WHERE notification_id = %s", (notification_id,))
                delivery = cur.fetchone()
                if not delivery:
                    raise RuntimeError("notification_delivery_missing")
        status = delivery["status"]
        response_status = 200 if status in {"sent", "failed"} else 202
        return jsonify({"success": True, "notification_id": notification_id, "delivery_status": status}), response_status
    except Exception:
        return jsonify({"error": "Telegram test notification could not be queued."}), 503


@app.route('/api/notifications/<int:notification_id>/read', methods=['POST'])
def mark_notification_read(notification_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE in_app_notifications SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP)
                         WHERE id = %s
                         RETURNING id, notification_type, title, body, target_path, created_at, read_at""",
                    (notification_id,),
                )
                notification = cur.fetchone()
                if not notification:
                    return jsonify({"error": "Notification not found."}), 404
                cur.execute(
                    "SELECT status FROM notification_deliveries WHERE notification_id = %s",
                    (notification_id,),
                )
                delivery = cur.fetchone()
                notification["telegram_delivery_status"] = delivery["status"] if delivery else None
        return jsonify({"notification": dict(notification)})
    except Exception:
        return jsonify({"error": "The notification could not be updated."}), 503


@app.route('/api/notifications/read-all', methods=['POST'])
def mark_all_notifications_read():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE in_app_notifications SET read_at = CURRENT_TIMESTAMP WHERE read_at IS NULL"
                )
                updated = cur.rowcount
        return jsonify({"updated": updated})
    except Exception:
        return jsonify({"error": "Notifications could not be updated."}), 503


@app.route('/api/opportunities', methods=['GET'])
def list_opportunities():
    category = request.args.get("category")
    if category and category not in {item[0] for item in CATEGORY_SECTIONS}:
        return jsonify({"error": "Unknown opportunity category."}), 400
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                if category:
                    cur.execute(
                        """SELECT o.id, o.title, o.description, o.organization, o.country,
                                  o.location_city, o.location_latitude, o.location_longitude, o.location_geocoded_at,
                                  o.opportunity_type, o.level, o.field, o.funding_type,
                                  o.stipend_available, o.stipend_details, o.coverage,
                                  o.eligibility_requirements, o.requirements, o.language_requirements,
                                  o.application_url, o.official_source_url, o.availability_status,
                                  l.category_id, o.verification_status
                           FROM opportunities o JOIN opportunity_category_links l ON l.opportunity_id = o.id
                           WHERE l.category_id = %s ORDER BY o.updated_at DESC LIMIT 500""",
                        (category,),
                    )
                else:
                    cur.execute(
                        """SELECT o.id, o.title, o.description, o.organization, o.country,
                                  o.location_city, o.location_latitude, o.location_longitude, o.location_geocoded_at,
                                  o.opportunity_type, o.level, o.field, o.funding_type,
                                  o.stipend_available, o.stipend_details, o.coverage,
                                  o.eligibility_requirements, o.requirements, o.language_requirements,
                                  o.application_url, o.official_source_url, o.availability_status,
                                  l.category_id, o.verification_status
                           FROM opportunities o LEFT JOIN opportunity_category_links l ON l.opportunity_id = o.id
                           ORDER BY o.updated_at DESC LIMIT 500"""
                    )
                opportunities = cur.fetchall()
                ids = [row["id"] for row in opportunities]
                deadlines = {}
                if ids:
                    cur.execute(
                        """SELECT opportunity_id, deadline_type, deadline_date, deadline_at,
                                  original_text, timezone, deadline_state, precision,
                                  confidence, verification_status
                           FROM opportunity_deadlines WHERE is_current AND opportunity_id = ANY(%s)
                           ORDER BY deadline_date NULLS LAST, id""",
                        (ids,),
                    )
                    for deadline in cur.fetchall():
                        deadlines.setdefault(deadline["opportunity_id"], []).append(deadline)
                for opportunity in opportunities:
                    opportunity["deadlines"] = deadlines.get(opportunity["id"], [])
        return jsonify({"opportunities": opportunities})
    except Exception:
        return jsonify({"error": "Opportunities are temporarily unavailable."}), 503


@app.route('/api/mcp/v1/opportunity-types', methods=['GET'])
def mcp_list_opportunity_types():
    """Read-only, explicitly scoped MCP view of opportunity categories."""
    return jsonify({"categories": [
        {"id": category_id, "label": label}
        for category_id, label in CATEGORY_SECTIONS
    ]})


def _mcp_opportunity_select():
    """Return a bounded public-opportunity projection without candidate data."""
    return """SELECT o.id, LEFT(o.title, 300) AS title,
                     LEFT(COALESCE(o.description, ''), 1200) AS description,
                     LEFT(COALESCE(o.organization, ''), 200) AS organization,
                     LEFT(COALESCE(o.country, ''), 100) AS country,
                     LEFT(COALESCE(o.location_city, ''), 100) AS location_city,
                     LEFT(COALESCE(o.opportunity_type, ''), 100) AS opportunity_type,
                     LEFT(COALESCE(o.level, ''), 100) AS level,
                     LEFT(COALESCE(o.field, ''), 200) AS field,
                     LEFT(COALESCE(o.funding_type, ''), 100) AS funding_type,
                     o.stipend_available,
                     LEFT(COALESCE(o.stipend_details, ''), 500) AS stipend_details,
                     LEFT(COALESCE(o.coverage, ''), 500) AS coverage,
                     LEFT(COALESCE(o.eligibility_requirements, ''), 1200) AS eligibility_requirements,
                     LEFT(COALESCE(o.requirements, ''), 2000) AS requirements,
                     LEFT(COALESCE(o.language_requirements, ''), 1000) AS language_requirements,
                     o.application_url,
                     o.official_source_url, o.availability_status, o.verification_status,
                     COALESCE((SELECT array_agg(l.category_id ORDER BY l.category_id)
                               FROM opportunity_category_links l
                               WHERE l.opportunity_id = o.id), ARRAY[]::TEXT[]) AS categories,
                     COALESCE((SELECT json_agg(deadline_row.payload)
                               FROM (SELECT json_build_object(
                                           'type', d.deadline_type,
                                           'date', d.deadline_date,
                                           'at', d.deadline_at,
                                           'state', d.deadline_state,
                                           'verification_status', d.verification_status
                                         ) AS payload
                                     FROM opportunity_deadlines d
                                     WHERE d.opportunity_id = o.id AND d.is_current
                                     ORDER BY d.deadline_date NULLS LAST, d.id
                                     LIMIT 20) deadline_row), '[]'::json) AS deadlines
              FROM opportunities o"""


@app.route('/api/mcp/v1/opportunities', methods=['GET'])
def mcp_search_opportunities():
    category = request.args.get("category", "").strip()
    country = request.args.get("country", "").strip()
    query = request.args.get("q", "").strip()
    limit_text = request.args.get("limit", "20")
    offset_text = request.args.get("offset", "0")
    category_ids = {item[0] for item in CATEGORY_SECTIONS}
    if category and category not in category_ids:
        return jsonify({"error": "Unknown opportunity category."}), 400
    if len(country) > 100 or len(query) > 120:
        return jsonify({"error": "Search filters exceed the allowed length."}), 400
    try:
        limit = int(limit_text)
    except (TypeError, ValueError):
        return jsonify({"error": "Limit must be an integer between 1 and 20."}), 400
    if not 1 <= limit <= 20:
        return jsonify({"error": "Limit must be an integer between 1 and 20."}), 400
    try:
        offset = int(offset_text)
    except (TypeError, ValueError):
        return jsonify({"error": "Offset must be an integer between 0 and 1000."}), 400
    if not 0 <= offset <= 1000:
        return jsonify({"error": "Offset must be an integer between 0 and 1000."}), 400

    category_value = category or None
    country_value = country or None
    query_value = query or None
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    _mcp_opportunity_select() + """
                    WHERE (%s IS NULL OR EXISTS (
                        SELECT 1 FROM opportunity_category_links l
                        WHERE l.opportunity_id = o.id AND l.category_id = %s
                    ))
                      AND (%s IS NULL OR o.country ILIKE %s)
                      AND (%s IS NULL OR POSITION(LOWER(%s) IN LOWER(CONCAT_WS(
                          ' ', o.title, o.description, o.organization, o.country,
                          o.location_city, o.opportunity_type, o.field, o.level
                      ))) > 0)
                    ORDER BY o.updated_at DESC, o.id DESC LIMIT %s OFFSET %s""",
                    (category_value, category_value, country_value,
                     f"%{country_value}%" if country_value else None,
                     query_value, query_value, limit + 1, offset),
                )
                opportunities = [dict(row) for row in cur.fetchall()]
        has_more = len(opportunities) > limit
        opportunities = opportunities[:limit]
        return jsonify({
            "opportunities": opportunities,
            "count": len(opportunities),
            "limit": limit,
            "offset": offset,
            "has_more": has_more,
        })
    except Exception:
        return jsonify({"error": "MCP opportunity search is temporarily unavailable."}), 503


@app.route('/api/mcp/v1/opportunities/<int:opportunity_id>', methods=['GET'])
def mcp_get_opportunity(opportunity_id):
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    _mcp_opportunity_select() + " WHERE o.id = %s",
                    (opportunity_id,),
                )
                row = cur.fetchone()
        if not row:
            return jsonify({"error": "Opportunity not found."}), 404
        return jsonify({"opportunity": dict(row)})
    except Exception:
        return jsonify({"error": "MCP opportunity lookup is temporarily unavailable."}), 503

# --- TASKS ---
@app.route('/api/tasks', methods=['GET'])
def get_tasks():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM tasks WHERE deleted_at IS NULL ORDER BY id ASC")
            return jsonify(cur.fetchall())

@app.route('/api/tasks/completed', methods=['GET'])
def get_completed_tasks():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, text, category, description, created_at, target_month FROM tasks WHERE done = TRUE AND deleted_at IS NULL ORDER BY created_at DESC")
            return jsonify(cur.fetchall())

@app.route('/api/tasks', methods=['POST'])
def add_task():
    data = request.get_json(silent=True) or {}
    text = str(data.get('text', '')).strip()
    if not text or len(text) > 500:
        return jsonify({"error": "A priority must contain 1–500 characters."}), 400
    target_month = data.get('target_month')
    if target_month is not None:
        try:
            target_month = datetime.strptime(str(target_month), '%Y-%m').date().replace(day=1)
        except ValueError:
            return jsonify({"error": "Choose a valid objective month."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            if target_month is None:
                cur.execute("INSERT INTO tasks (text, category, description) VALUES (%s, %s, %s)",
                            (text, str(data.get('category', 'General'))[:50], str(data.get('description', ''))[:2000]))
            else:
                cur.execute("INSERT INTO tasks (text, category, description, target_month) VALUES (%s, %s, %s, %s)",
                            (text, str(data.get('category', 'General'))[:50], str(data.get('description', ''))[:2000], target_month))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/tasks/update', methods=['POST'])
def update_task():
    data = request.get_json(silent=True) or {}
    text = str(data.get('text', '')).strip()
    if not text or len(text) > 500 or not isinstance(data.get('id'), int):
        return jsonify({"error": "A valid priority id and 1–500 character title are required."}), 400
    target_month = data.get('target_month')
    if target_month is not None:
        try:
            target_month = datetime.strptime(str(target_month), '%Y-%m').date().replace(day=1)
        except ValueError:
            return jsonify({"error": "Choose a valid objective month."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE tasks SET text = %s, category = %s, description = %s, target_month = COALESCE(%s, target_month) WHERE id = %s AND deleted_at IS NULL",
                        (text, str(data.get('category', 'General'))[:50], str(data.get('description', ''))[:2000], target_month, data['id']))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/tasks/toggle', methods=['POST'])
def toggle_task():
    data = request.get_json(silent=True) or {}
    task_id = data.get('id')
    if not isinstance(task_id, int):
        return jsonify({"error": "A valid priority id is required."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE tasks SET done = NOT done WHERE id = %s AND deleted_at IS NULL RETURNING done", (task_id,))
            row = cur.fetchone()
            if not row:
                return jsonify({"error": "Priority not found."}), 404
            new_state = row['done']
        conn.commit()
    return jsonify({"success": True, "done": new_state})

@app.route('/api/tasks/<int:task_id>', methods=['DELETE'])
def delete_task(task_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE tasks SET deleted_at = CURRENT_TIMESTAMP WHERE id = %s AND deleted_at IS NULL", (task_id,))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/undo/<string:kind>/<int:record_id>', methods=['POST'])
def restore_deleted(kind, record_id):
    tables = {"task": "tasks", "transaction": "transactions", "activity": "activities", "conversation": "conversations", "file": "files"}
    table = tables.get(kind)
    if not table:
        return jsonify({"error": "This item cannot be restored."}), 404
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute(f"UPDATE {table} SET deleted_at = NULL WHERE id = %s AND deleted_at IS NOT NULL", (record_id,))
            if cur.rowcount == 0:
                return jsonify({"error": "This item is no longer available to restore."}), 404
        conn.commit()
    return jsonify({"success": True, "kind": kind, "id": record_id})

# --- FINANCE ---
@app.route('/api/finance/balance', methods=['GET', 'POST'])
def handle_balance():
    if request.method == 'POST':
        data = request.get_json(silent=True) or {}
        try:
            amount = float(data.get('amount', 0))
        except (TypeError, ValueError):
            return jsonify({"error": "Budget must be a number."}), 400
        if not math.isfinite(amount) or amount < 0 or amount > 1_000_000_000:
            return jsonify({"error": "Budget must be between 0 and 1,000,000,000 TND."}), 400
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("INSERT INTO settings (key, value) VALUES ('monthly_balance', %s) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", (str(amount),))
            conn.commit()
        return jsonify({"success": True})
    else:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT value FROM settings WHERE key = 'monthly_balance'")
                row = cur.fetchone()
                return jsonify({"balance": float(row['value']) if row else 0.0})

@app.route('/api/finance', methods=['GET'])
def get_finance():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT value FROM settings WHERE key = 'monthly_balance'")
            balance_row = cur.fetchone()
            monthly_balance = float(balance_row['value']) if balance_row else 0.0
            cur.execute("SELECT SUM(amount) as total FROM transactions WHERE type = 'expense' AND deleted_at IS NULL AND created_at >= CURRENT_DATE - INTERVAL '30 days'")
            expenses = cur.fetchone()['total'] or 0.0
            return jsonify({"monthly_balance": monthly_balance, "expenses": float(expenses), "remaining": float(monthly_balance - expenses)})

@app.route('/api/finance/breakdown', methods=['GET'])
def get_finance_breakdown():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT category, SUM(amount) as value FROM transactions WHERE type = 'expense' AND deleted_at IS NULL AND created_at >= CURRENT_DATE - INTERVAL '30 days' GROUP BY category")
            return jsonify(cur.fetchall())

@app.route('/api/transactions', methods=['GET'])
def get_transactions():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM transactions WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 20")
            return jsonify(cur.fetchall())

@app.route('/api/finance/add', methods=['POST'])
def add_transaction():
    data = request.get_json(silent=True) or {}
    try:
        amount = float(data.get('amount'))
    except (TypeError, ValueError):
        return jsonify({"error": "Expense amount must be a number."}), 400
    if not math.isfinite(amount) or amount <= 0 or amount > 1_000_000:
        return jsonify({"error": "Expense amount must be greater than 0 and at most 1,000,000 TND."}), 400
    transaction_type = str(data.get('type', 'expense'))
    if transaction_type not in {'expense', 'income'}:
        return jsonify({"error": "Type must be expense or income."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO transactions (amount, type, category, description) VALUES (%s, %s, %s, %s)",
                        (amount, transaction_type, str(data.get('category', 'General'))[:50], str(data.get('description', ''))[:1000]))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/transactions/<int:tx_id>', methods=['DELETE'])
def delete_transaction(tx_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE transactions SET deleted_at = CURRENT_TIMESTAMP WHERE id = %s AND deleted_at IS NULL", (tx_id,))
        conn.commit()
    return jsonify({"success": True})

# --- ACTIVITIES ---
@app.route('/api/activities', methods=['GET'])
def get_all_activities():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM activities WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 10")
            return jsonify(cur.fetchall())

@app.route('/api/activities/add', methods=['POST'])
def add_activity():
    data = request.get_json(silent=True) or {}
    activity_type = str(data.get('type', ''))
    if activity_type not in {'Gym', 'Run', 'Study', 'Screen Time'}:
        return jsonify({"error": "Activity type must be Gym, Run, Study, or Screen Time."}), 400
    try:
        distance = float(data.get('distance', 0))
        duration = int(data.get('duration_minutes', 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Duration and distance must be numbers."}), 400
    if not math.isfinite(distance) or distance < 0 or duration < 0 or duration > 1440:
        return jsonify({"error": "Distance and duration must be non-negative; duration cannot exceed 24 hours."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO activities (type, distance, duration_minutes, description) VALUES (%s, %s, %s, %s)",
                        (activity_type, distance, duration, str(data.get('description', ''))[:1000]))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/activities/<int:act_id>', methods=['DELETE'])
def delete_activity(act_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE activities SET deleted_at = CURRENT_TIMESTAMP WHERE id = %s AND deleted_at IS NULL", (act_id,))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/sleep', methods=['GET', 'POST'])
def log_sleep():
    if request.method == 'GET':
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT hours, quality, date FROM sleep_logs ORDER BY date DESC LIMIT 1")
                return jsonify(cur.fetchone())
    data = request.get_json(silent=True) or {}
    try:
        hours = float(data.get('hours'))
        quality = int(data.get('quality'))
    except (TypeError, ValueError):
        return jsonify({"error": "Sleep hours and quality are required."}), 400
    if not 0 < hours <= 24 or not 1 <= quality <= 10:
        return jsonify({"error": "Sleep must be 0–24 hours and quality must be 1–10."}), 400
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("INSERT INTO sleep_logs (date, hours, quality) VALUES (CURRENT_DATE, %s, %s) ON CONFLICT (date) DO UPDATE SET hours = EXCLUDED.hours, quality = EXCLUDED.quality", (hours, quality))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/analytics', methods=['GET'])
def get_analytics():
    period = request.args.get('period', 'week')
    if period not in {'week', 'month'}:
        return jsonify({"error": "Period must be week or month."}), 400
    days_back = 7 if period == 'week' else 30
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT CURRENT_DATE AS today")
            today = cur.fetchone()['today']
            current_start = today - timedelta(days=days_back - 1)
            previous_start = current_start - timedelta(days=days_back)
            cur.execute("""
                SELECT created_at::date AS day, type,
                       ROUND(COALESCE(SUM(duration_minutes), 0) / 60.0, 1) AS hours
                FROM activities
                WHERE deleted_at IS NULL AND created_at::date >= %s AND created_at::date <= %s
                GROUP BY created_at::date, type
            """, (previous_start, today))
            rows = cur.fetchall()
    metric_types = ('Gym', 'Study', 'Run')
    invested_types = ('Gym', 'Study', 'Run')
    chart_data = {
        (current_start + timedelta(days=index)).strftime('%b %d'):
            {"date": (current_start + timedelta(days=index)).strftime('%b %d'), "Gym": 0.0, "Study": 0.0, "Run": 0.0}
        for index in range(days_back)
    }
    previous_total = 0.0
    totals_by_type = {activity_type: 0.0 for activity_type in metric_types}
    for row in rows:
        activity_type = row['type']
        if activity_type not in metric_types:
            continue
        hours = float(row['hours'] or 0)
        if row['day'] < current_start:
            previous_total += hours
        else:
            key = row['day'].strftime('%b %d')
            if key in chart_data:
                chart_data[key][activity_type] += hours
                totals_by_type[activity_type] += hours
    for activity_type in totals_by_type:
        totals_by_type[activity_type] = round(totals_by_type[activity_type], 1)
    total = round(sum(totals_by_type[activity_type] for activity_type in invested_types), 1)
    previous_total = round(previous_total, 1)
    return jsonify({
        "series": list(chart_data.values()),
        "summary": {
            "total_hours": total,
            "previous_total_hours": previous_total,
            "change_hours": round(total - previous_total, 1),
            "change_percent": round((total - previous_total) / previous_total * 100, 1) if previous_total > 0 else None,
            "hours_by_activity": totals_by_type,
        },
    })

# --- CHAT ---
@app.route('/api/conversations', methods=['GET'])
def get_conversations():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM conversations WHERE deleted_at IS NULL ORDER BY created_at DESC")
            return jsonify(cur.fetchall())

@app.route('/api/conversations/<int:conv_id>', methods=['GET'])
def get_conversation_messages(conv_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT role, content FROM chat_history WHERE conversation_id = %s AND EXISTS (SELECT 1 FROM conversations WHERE id = %s AND deleted_at IS NULL) ORDER BY id ASC", (conv_id, conv_id))
            return jsonify(cur.fetchall())

@app.route('/api/conversations/<int:conv_id>', methods=['DELETE'])
def delete_conversation(conv_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE conversations SET deleted_at = CURRENT_TIMESTAMP WHERE id = %s AND deleted_at IS NULL", (conv_id,))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/chat', methods=['POST'])
def chat():
    user_message = request.form.get('message', '')
    mode = request.form.get('mode', 'quick')
    conversation_id = request.form.get('conversation_id')
    if len(user_message) > MAX_CHAT_MESSAGE_CHARS or mode not in {'quick', 'study', 'projects', 'therapist'}:
        return jsonify({"error": "Message is too long or the selected mode is invalid."}), 400
    attachment_text = ""
    attachment_notice = ""

    if 'files' in request.files:
        files = request.files.getlist('files')
        if len(files) > 5:
            return jsonify({"error": "Attach up to five files per message."}), 400
        attachments = []
        total_extracted_chars = 0
        for file in files:
            if file.filename == '': continue
            filename = secure_filename(file.filename)
            try:
                file_text, was_truncated = extract_document_text(file, filename)
                attachments.append((filename, file_text))
                total_extracted_chars += len(file_text)
                if was_truncated:
                    attachment_notice = "One or more documents exceeded safe processing limits; only bounded content was retained."
                with get_db() as conn:
                    with conn.cursor() as cur:
                        cur.execute("INSERT INTO files (filename, content) VALUES (%s, %s)", (filename, file_text))
                    conn.commit()
            except ValueError as exc:
                return jsonify({"error": str(exc)}), 400
            except Exception:
                return jsonify({"error": f"Could not read {filename}. Check that the file is valid."}), 400

        per_file_budget = max(500, MAX_CHAT_ATTACHMENT_CHARS // max(1, len(attachments)))
        selected_total = 0
        for filename, file_text in attachments:
            remaining = MAX_CHAT_ATTACHMENT_CHARS - selected_total
            if remaining <= 0:
                break
            excerpt = select_document_excerpt(file_text, user_message, min(per_file_budget, remaining))
            attachment_text += f"\n--- File: {filename} ---\n{excerpt}\n"
            selected_total += len(excerpt)
        if total_extracted_chars > selected_total:
            budget_notice = (
                f"For lower AI usage, this reply used about {selected_total:,} of {total_extracted_chars:,} extracted attachment characters. "
                "Large documents were sampled for relevant sections. Ask about a specific topic for a more focused pass."
            )
            attachment_notice = " ".join(note for note in (attachment_notice, budget_notice) if note)

    with get_db() as conn:
        with conn.cursor() as cur:
            if not conversation_id or conversation_id == "null":
                title = user_message[:30] + "..." if len(user_message) > 30 else (user_message or "New Chat")
                cur.execute("INSERT INTO conversations (title) VALUES (%s) RETURNING id", (title,))
                conversation_id = cur.fetchone()['id']
            else:
                try:
                    conversation_id = int(conversation_id)
                except ValueError:
                    return jsonify({"error": "Conversation id is invalid."}), 400
                cur.execute("SELECT id FROM conversations WHERE id = %s AND deleted_at IS NULL", (conversation_id,))
                if not cur.fetchone():
                    return jsonify({"error": "Conversation not found."}), 404
            cur.execute("INSERT INTO chat_history (conversation_id, role, content) VALUES (%s, 'user', %s)", (conversation_id, user_message))
        conn.commit()

    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT role, content FROM chat_history WHERE conversation_id = %s ORDER BY id DESC LIMIT 10", (conversation_id,))
            history = [{"role": r['role'], "content": r['content']} for r in reversed(cur.fetchall())]
            context = ""
            if mode == 'therapist':
                cur.execute("SELECT hours FROM sleep_logs ORDER BY date DESC LIMIT 1")
                sleep = cur.fetchone()
                cur.execute("SELECT SUM(amount) as total FROM transactions WHERE type = 'expense' AND deleted_at IS NULL AND created_at >= CURRENT_DATE - INTERVAL '7 days'")
                spend = cur.fetchone()['total'] or 0.0

                cur.execute("SELECT text, description, created_at FROM tasks WHERE done = TRUE AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 3")
                recent_tasks = cur.fetchall()
                task_context = ""
                for t in recent_tasks:
                    if t['description']: task_context += f"- Finished '{t['text']}' at {t['created_at'].strftime('%H:%M')}. Context: {t['description']}\n"

                context += f"\n--- Sleep: {sleep['hours'] if sleep else 'Unknown'} hrs. Spent this week: {spend} TND. ---\n"
                if task_context: context += f"\n--- Recent Task Completions & Context ---\n{task_context}"
                cur.execute("""
                    SELECT created_at::date AS day, SUM(duration_minutes) AS minutes
                    FROM activities
                    WHERE type = 'Screen Time' AND deleted_at IS NULL
                      AND created_at >= CURRENT_DATE - INTERVAL '6 days'
                    GROUP BY created_at::date
                    ORDER BY day DESC
                    LIMIT 7
                """)
                screen_time_rows = cur.fetchall()
                if screen_time_rows:
                    screen_time_total = sum(int(row['minutes'] or 0) for row in screen_time_rows)
                    screen_time_days = "; ".join(
                        f"{row['day'].isoformat()}: {int(row['minutes'] or 0)} min"
                        for row in screen_time_rows
                    )
                    context += (
                        f"\n--- Manually logged iPhone Screen Time (past 7 days): "
                        f"{screen_time_total} minutes across {len(screen_time_rows)} logged days; "
                        f"daily entries: {screen_time_days}. Treat this as user-entered self-report, "
                        "not automatically imported or clinically verified. ---\n"
                    )

    system_prompt = (
        "You are LiveYours, a warm, candid productivity roommate and practical coach. "
        "Help the user make meaningful progress on the goals they choose, especially "
        "computer-science learning, cybersecurity practice, and hands-on projects when relevant. "
        "Be direct, energetic, and specific: identify the next concrete action, define a small "
        "focus block, and ask for a result or check-in. Challenge avoidance and vague plans "
        "without insulting, shaming, threatening, or pretending to monitor the user. "
        "Respect rest, health, and the user's autonomy; do not diagnose or replace professional care. "
        "For cybersecurity work, keep guidance legal, authorized, and lab-bounded. "
        "Treat user records and attachments as sensitive; use only relevant context and do not "
        "repeat personal details unnecessarily."
    )
    if mode == 'therapist':
        system_prompt += "\nMODE: REFLECTION. Use only the bounded study, activity, screen-time, sleep, and budget context already supplied. Describe patterns without diagnosing; offer one empathetic, practical next step."
    else:
        system_prompt += f"\nMODE: {mode.upper()}. Be a no-BS accountability partner."
    if context: system_prompt += f"\nContext:\n{context}"

    if attachment_text: user_message += f"\n\n[ATTACHMENTS]\n{attachment_text}"
    # Keep recent conversational context, but never resend an unbounded thread to a model.
    recent_history = []
    history_budget = MAX_CHAT_HISTORY_CHARS
    for item in reversed(history[:-1]):
        if history_budget <= 0:
            break
        content = item['content'][-history_budget:]
        recent_history.append({"role": item['role'], "content": content})
        history_budget -= len(content)
    recent_history.reverse()
    recent_history.append({"role": "user", "content": user_message})

    output_budget = {"quick": 900, "study": 1_400, "projects": 1_600, "therapist": 1_000}[mode]
    payload = {
        "model": mode if mode != 'therapist' else 'quick',
        "max_tokens": output_budget,
        "messages": [{"role": "system", "content": system_prompt}] + recent_history,
    }
    try:
        reply = request_ai(
            payload,
            timeout=30,
            coach_profile_context=LIVEYOURS_COACH_PROFILE,
            task="general_chat",
        )['choices'][0]['message']['content']
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("INSERT INTO chat_history (conversation_id, role, content) VALUES (%s, 'assistant', %s)", (conversation_id, reply))
            conn.commit()
        return jsonify({"reply": reply, "conversation_id": conversation_id, "attachment_notice": attachment_notice})
    except Exception as exc:
        app.logger.warning("Chat AI providers unavailable (%s).", type(exc).__name__)
        return jsonify({
            "reply": ai_unavailable_message(),
            "conversation_id": conversation_id,
        }), 503

# --- FILES & FLASHCARDS & STANDUP ---
@app.route('/api/files', methods=['GET'])
def get_all_files():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, filename FROM files WHERE deleted_at IS NULL ORDER BY id DESC")
            return jsonify(cur.fetchall())

@app.route('/api/files/<int:file_id>', methods=['DELETE'])
def delete_file(file_id):
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("UPDATE files SET deleted_at = CURRENT_TIMESTAMP WHERE id = %s AND deleted_at IS NULL", (file_id,))
        conn.commit()
    return jsonify({"success": True})

@app.route('/api/upload', methods=['POST'])
def upload_files():
    if 'files' not in request.files: return jsonify({"error": "No files"}), 400
    files = request.files.getlist('files')
    if len(files) > 5:
        return jsonify({"error": "Upload up to five files at a time."}), 400
    uploaded = []
    notices = []
    for file in files:
        if file.filename == '': continue
        filename = secure_filename(file.filename)
        extension = filename.rsplit('.', 1)[-1].lower() if '.' in filename else ''
        if extension not in {'pdf', 'png', 'jpg', 'jpeg', 'csv', 'xlsx', 'xls'}:
            return jsonify({"error": "Library files must be PDF, PNG, JPG, CSV, or Excel (.xlsx/.xls)."}), 415
        try:
            text_content, was_truncated = extract_document_text(file, filename)
        except ValueError as exc:
            return jsonify({"error": f"{filename}: {exc}"}), 400
        except Exception:
            return jsonify({"error": f"Could not read {filename}. Check that the file is valid."}), 400
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("INSERT INTO files (filename, content) VALUES (%s, %s)", (filename, text_content))
            conn.commit()
        uploaded.append(filename)
        if was_truncated:
            notices.append(f"{filename} was shortened to fit safe document-processing limits.")
    return jsonify({"success": True, "files": uploaded, "notices": notices})

@app.route('/api/flashcards', methods=['POST'])
def generate_flashcards():
    try:
        with get_db() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT filename, content FROM files WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 1")
                file = cur.fetchone()
                if not file or not file['content'].strip(): return jsonify({"error": "No text found in latest file."}), 400

        source_text, sampled = sample_document_text(file['content'], MAX_FLASHCARD_SOURCE_CHARS)
        prompt = f"Create 3 active-recall flashcards from this study text. Return ONLY valid JSON array: [{{\"q\": \"Q\", \"a\": \"A\"}}]. No markdown.\n\nText: {source_text}"
        payload = {"model": "quick", "max_tokens": 700, "messages": [{"role": "user", "content": prompt}]}
        reply = request_ai(payload, timeout=30, task="document_analysis")['choices'][0]['message']['content'].strip()

        match = re.search(r'\[.*\]', reply, re.DOTALL)
        if match:
            cards = json.loads(match.group(0))
            return jsonify({
                "flashcards": cards,
                "source_note": "Cards use representative sections from across the document to keep AI usage predictable." if sampled else "Cards use the full extracted document.",
            })
        return jsonify({"error": "AI failed to return a valid JSON array."}), 500
    except RuntimeError:
        app.logger.info("Flashcard generation has no successful configured AI provider.")
        return jsonify({"error": ai_unavailable_message()}), 503
    except Exception as exc:
        app.logger.warning("Flashcard generation failed (%s).", type(exc).__name__)
        return jsonify({"error": "Flashcard generation failed. Check the configured AI providers and retry."}), 500

@app.route('/api/standup', methods=['GET'])
def get_standup():
    with get_db() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT hours FROM sleep_logs ORDER BY date DESC LIMIT 1")
            sleep = cur.fetchone()
            sleep_text = f"{sleep['hours']} hrs" if sleep else "Unknown"
            cur.execute("SELECT SUM(amount) as total FROM transactions WHERE type = 'expense' AND deleted_at IS NULL AND created_at >= CURRENT_DATE - INTERVAL '7 days'")
            spend = cur.fetchone()['total'] or 0.0

    prompt = f"Standup: Sleep: {sleep_text}. Spent: {spend} TND. Give me a 3-bullet briefing. 1. Top priority. 2. Nudge based on sleep/money. 3. Motivational quote. Under 40 words."
    payload = {"model": "quick", "max_tokens": 250, "messages": [{"role": "user", "content": prompt}]}
    try:
        response = request_ai(payload, timeout=15, task="summarization")
        return jsonify({"standup": response['choices'][0]['message']['content']})
    except Exception as exc:
        app.logger.warning("Daily AI check-in unavailable (%s).", type(exc).__name__)
        return jsonify({"error": ai_unavailable_message()}), 503

TUNISIA_CITY_COORDS = {
    "ariana": (36.8625, 10.1956), "tunis": (36.8065, 10.1815), "bizerte": (37.2744, 9.8739),
    "hammamet": (36.4000, 10.6167), "nabeul": (36.4513, 10.7357), "sousse": (35.8256, 10.6369),
    "monastir": (35.7643, 10.8113), "kairouan": (35.6781, 10.0963), "sfax": (34.7406, 10.7603),
    "tabarka": (36.9544, 8.7580), "tozeur": (33.9197, 8.1335), "djerba": (33.8076, 10.8451),
    "medenine": (33.3549, 10.5055), "gafsa": (34.4250, 8.7842), "mahdia": (35.5047, 11.0622),
}

def haversine_km(origin, destination):
    from math import asin, cos, radians, sin, sqrt
    lat1, lon1 = map(radians, origin)
    lat2, lon2 = map(radians, destination)
    delta_lat, delta_lon = lat2 - lat1, lon2 - lon1
    value = sin(delta_lat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(delta_lon / 2) ** 2
    return 6371 * 2 * asin(sqrt(value))

@app.route('/api/plan_trip', methods=['POST'])
def plan_trip():
    data = request.get_json(silent=True) or {}
    destination = str(data.get('destination', '')).strip()
    if not destination or len(destination) > 80:
        return jsonify({"error": "Enter a Tunisian city name (up to 80 characters)."}), 400
    target_key = destination.casefold()
    origin_name = os.environ.get("HOME_CITY", "").strip()
    origin_coords = TUNISIA_CITY_COORDS.get(origin_name.casefold())
    target_coords = TUNISIA_CITY_COORDS.get(target_key)
    if not origin_coords or not target_coords:
        names = ", ".join(name.title() for name in TUNISIA_CITY_COORDS)
        return jsonify({"error": f"Choose one of these supported cities: {names}. Set HOME_CITY to change your starting point."}), 400
    try:
        budget = float(data.get('budget', 100))
        fuel_price = float(os.environ.get("FUEL_PRICE_TND_PER_LITER", "2.5"))
    except (TypeError, ValueError):
        return jsonify({"error": "Budget and configured fuel price must be numbers."}), 400
    if not math.isfinite(budget) or not math.isfinite(fuel_price) or not 1 <= budget <= 10_000 or not 0 < fuel_price <= 20:
        return jsonify({"error": "Budget must be 1–10,000 TND and fuel price must be 0–20 TND/L."}), 400

    # Great-circle distance is expanded to a road-distance estimate; fuel math stays deterministic.
    one_way_km = haversine_km(origin_coords, target_coords) * 1.25
    round_trip_km = round(one_way_km * 2, 1)
    liters = round(round_trip_km * 9 / 100, 1)
    fuel_cost = round(liters * fuel_price, 1)
    remaining = round(max(0, budget - fuel_cost), 1)
    prompt = (
        f"Plan a realistic low-cost day trip from {origin_name}, Tunisia to {destination.title()}. "
        f"The user's total budget is {budget:.0f} TND. Reserve {fuel_cost:.1f} TND for estimated round-trip fuel "
        f"({round_trip_km:.1f} km, estimated vehicle consumption 9 L/100 km, fuel at {fuel_price:.2f} TND/L). "
        f"Plan food and activities within the remaining {remaining:.1f} TND. Give a concise morning/afternoon plan, "
        "itemized approximate costs, and clearly call prices estimates. Do not claim live opening hours or availability."
    )
    try:
        result = request_ai({"model": "quick", "max_tokens": 350, "messages": [{"role": "user", "content": prompt}]}, timeout=20, task="general_chat")
        itinerary = result['choices'][0]['message']['content']
    except Exception as exc:
        app.logger.warning("Trip planner AI unavailable (%s).", type(exc).__name__)
        itinerary = (
            f"Morning — Leave {origin_name} early and head to {destination.title()}. "
            f"Keep about {fuel_cost:.1f} TND aside for round-trip fuel; that leaves {remaining:.1f} TND "
            "for food and activities.\n\n"
            f"Afternoon — Choose one low-cost local attraction, then have a simple meal within the remaining "
            f"{remaining:.1f} TND. Check current prices and opening hours before leaving.\n\n"
            "This is a quick budget-first outline; AI suggestions are temporarily unavailable."
        )
        return jsonify({
            "trip_plan": itinerary,
            "distance_km": round_trip_km,
            "fuel_liters": liters,
            "fuel_cost_tnd": fuel_cost,
            "ai_generated": False,
            "notice": "AI suggestions are temporarily unavailable; showing a quick itinerary.",
        })
    return jsonify({
        "trip_plan": itinerary,
        "distance_km": round_trip_km,
        "fuel_liters": liters,
        "fuel_cost_tnd": fuel_cost,
        "ai_generated": True,
    })

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5000, debug=False)
