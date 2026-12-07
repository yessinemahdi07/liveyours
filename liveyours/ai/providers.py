"""Provider-neutral AI routing, bounded failover, quota accounting, and adapters."""

from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Callable
import json
import math
import os
import re
import threading
import time
from urllib.parse import urlparse

import requests

COACH_PROFILE_APPROVED_PROVIDERS = frozenset({"openrouter"})
TASKS = frozenset({
    "general_chat", "opportunity_extraction", "opportunity_classification",
    "eligibility_analysis", "document_analysis", "cv_analysis", "writing", "summarization",
})
PROVIDER_ENV_NAMES = {
    "cloudflare_workers_ai": "CLOUDFLARE_WORKERS_AI",
    "sambanova": "SAMBANOVA", "google_ai_studio": "GOOGLE_AI_STUDIO",
    "openrouter": "OPENROUTER", "llm7": "LLM7", "bytez": "BYTEZ",
    "groq": "GROQ", "mistral": "MISTRAL", "nvidia_nim": "NVIDIA_NIM",
    "ollama": "OLLAMA", "omniroute": "OMNIROUTE", "freellmapi": "FREELLMAPI",
}


@dataclass(frozen=True)
class ProviderCapabilities:
    """True means documented for this exact model/endpoint; None means unknown."""

    chat_completion: bool | None = None
    structured_json: bool | None = None
    json_schema: bool | None = None
    tool_calling: bool | None = None
    streaming: bool | None = None
    embeddings: bool | None = None
    context_tokens: int | None = None
    output_tokens: int | None = None

    def supports(self, required: set[str] | frozenset[str]) -> bool:
        return all(getattr(self, name, None) is True for name in required)


@dataclass(frozen=True)
class ProviderSpec:
    """One configured model endpoint behind the gateway's shared execution contract."""

    name: str
    model: str
    url: str
    headers: dict[str, str]
    capabilities: ProviderCapabilities | None = None
    response_normalizer: Callable[[object], dict] | None = None
    bytez_payload: bool = False
    available: bool = True

    def build_request(self, payload: dict) -> dict:
        if self.bytez_payload:
            request_payload = {"model": self.model, "messages": payload.get("messages", []), "stream": False}
            for key in ("temperature", "max_tokens", "top_p", "stop"):
                if key in payload:
                    request_payload[key] = payload[key]
            return request_payload
        request_payload = {**payload, "model": self.model}
        if self.name == "openrouter":
            request_payload["max_tokens"] = max(1024, int(request_payload.get("max_tokens", 0) or 0))
        if self.name == "cloudflare_workers_ai":
            response_format = request_payload.get("response_format")
            if isinstance(response_format, dict) and response_format.get("type") == "json_schema":
                schema = response_format.get("json_schema")
                if isinstance(schema, dict) and isinstance(schema.get("schema"), dict):
                    request_payload["response_format"] = {"type": "json_schema", "json_schema": schema["schema"]}
        return request_payload

    def normalize_response(self, body: object) -> dict:
        if self.response_normalizer:
            return self.response_normalizer(body)
        if self.bytez_payload:
            return _normalize_bytez_response(body, self.model) if isinstance(body, dict) else {}
        return body if isinstance(body, dict) else {}

    def execute(self, payload: dict, timeout: tuple[float, float], *, stream: bool = False):
        options = {"headers": self.headers, "json": payload, "timeout": timeout}
        if stream:
            options["stream"] = True
        return requests.post(self.url, **options)


def model_capabilities(provider: str, model: str) -> ProviderCapabilities:
    provider = provider.lower()
    model_id = model.lower()
    if provider in {"cloudflare", "cloudflare_workers_ai"}:
        json_models = {
            "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
            "@cf/meta/llama-3-8b-instruct",
            "@cf/meta/llama-3.1-8b-instruct",
            "@hf/nousresearch/hermes-2-pro-mistral-7b",
            "@hf/thebloke/deepseek-coder-6.7b-instruct-awq",
            "@cf/deepseek-ai/deepseek-r1-distill-qwen-32b",
        }
        embeddings = model_id in {"@cf/baai/bge-large-en-v1.5", "@cf/baai/bge-base-en-v1.5"}
        is_json = model_id in json_models
        return ProviderCapabilities(
            chat_completion=False if embeddings else True if is_json else None,
            structured_json=True if is_json else None,
            json_schema=True if is_json else None,
            tool_calling=True if model_id == "@hf/nousresearch/hermes-2-pro-mistral-7b" else None,
            streaming=None,
            embeddings=True if embeddings else None,
            context_tokens=24_000 if model_id == "@cf/meta/llama-3.3-70b-instruct-fp8-fast" else None,
        )
    if provider == "ollama":
        return ProviderCapabilities(chat_completion=True)
    if provider == "groq":
        structured = model_id == "openai/gpt-oss-20b"
        return ProviderCapabilities(chat_completion=True, structured_json=True if structured else None,
                                    json_schema=True if structured else None)
    if provider == "mistral":
        schema_model = model_id in {"mistral-small-latest", "mistral-large-latest", "mistral-small-4-0-26-03", "mistral-large-4-0-26-10"}
        return ProviderCapabilities(chat_completion=True, structured_json=True if schema_model else None,
                                    json_schema=True if schema_model else None,
                                    tool_calling=True if schema_model else None)
    if provider == "nvidia_nim":
        nim_model = "nvidia/nemotron-3.5-lightning-30b-a3b"
        selected = model_id == nim_model
        return ProviderCapabilities(chat_completion=True,
                                    structured_json=True if selected else None,
                                    json_schema=True if selected else None,
                                    tool_calling=True if selected else None,
                                    context_tokens=1_000_000 if selected else None,
                                    output_tokens=32_768 if selected else None)
    if provider in {"sambanova", "google_ai_studio", "openrouter", "llm7", "freellmapi", "omniroute", "bytez"}:
        return ProviderCapabilities(chat_completion=True)
    return ProviderCapabilities()


def classify_provider_error(status: int | None, body: object = None) -> str:
    """Return a safe category; never include provider response text in telemetry."""
    flattened = json.dumps(body, ensure_ascii=True).lower() if body is not None else ""
    if status is None and any(word in flattened for word in ("authentication", "unauthorized", "invalid token", "invalid api key")):
        return "authentication"
    if status is None and any(word in flattened for word in ("quota", "credit", "billing", "exceeded")):
        return "quota_exhausted"
    if "paid plan" in flattened or "payment method required" in flattened:
        return "billing_required"
    if status is None and any(word in flattened for word in ("rate limit", "too many requests", "throttl")):
        return "rate_limited"
    if status is None and "model" in flattened and any(word in flattened for word in ("invalid", "not found", "unavailable")):
        return "invalid_model"
    if status == 402:
        return "billing_required"
    if status == 403 and ("paid plan" in flattened or "payment method required" in flattened):
        return "billing_required"
    if status in {401, 403}:
        return "authentication"
    if status == 404 or (status in {400, 422} and "model" in flattened):
        return "invalid_model"
    if status == 429:
        return "quota_exhausted" if any(word in flattened for word in ("quota", "credit", "billing")) else "rate_limited"
    if status in {408, 504}:
        return "timeout"
    if status in {400, 422}:
        return "invalid_request"
    if status is not None and status >= 500:
        return "provider_unavailable"
    return "network_or_provider_error"


def _bytez_message_content(result: dict) -> str:
    """Convert Bytez chat output variants into the app's OpenAI-style contract."""
    output = result.get("output")
    if isinstance(output, str):
        return output
    if isinstance(output, dict):
        output = [output]
    if isinstance(output, list):
        for item in reversed(output):
            if isinstance(item, str) and item.strip():
                return item
            if not isinstance(item, dict):
                continue
            generated = item.get("generated_text", item.get("content"))
            if isinstance(generated, str) and generated.strip():
                return generated
            if isinstance(generated, list):
                for message in reversed(generated):
                    if isinstance(message, dict) and isinstance(message.get("content"), str) and message["content"].strip():
                        return message["content"]
    choices = result.get("choices")
    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
        message = choices[0].get("message")
        if isinstance(message, dict) and isinstance(message.get("content"), str):
            return message["content"]
    return ""


def _normalize_bytez_response(result: dict, model: str) -> dict:
    if result.get("error"):
        raise ValueError("Bytez returned an error response")
    content = _bytez_message_content(result)
    if not content.strip():
        raise ValueError("Bytez returned no chat content")
    return {"choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}], "model": model}


def has_provider_key(value: str | None) -> bool:
    """Treat common template values as missing so they never trigger doomed calls."""
    key = (value or "").strip()
    if not key:
        return False
    return re.fullmatch(r"(?:your[_-].*|replace[_-]?me|change[_-]?me|placeholder|<[^>]+>)", key, flags=re.IGNORECASE) is None


def _safe_provider_error(response) -> str:
    """Extract brief diagnostic codes while redacting tokens and never logging raw bodies."""
    if response is None or not callable(getattr(response, "json", None)):
        return ""
    try:
        body = response.json()
    except (ValueError, json.JSONDecodeError):
        body = {}
    if not isinstance(body, dict):
        return ""
    error = body.get("error", body)
    if isinstance(error, str):
        error = {"message": error}
    if not isinstance(error, dict):
        return ""
    parts = []
    for field in ("code", "type", "status", "message", "detail", "reason"):
        value = error.get(field)
        if isinstance(value, str):
            value = re.sub(r"https?://\S+", "[url]", value)
            value = re.sub(r"(?i)\bauthorization\s*[:=]\s*bearer\s+\S+", "Authorization: Bearer [redacted]", value)
            value = re.sub(r"(?i)(key|token|authorization)\s*[:=]\s*\S+", r"\1=[redacted]", value)
            value = re.sub(r"(?i)\bbearer\s+\S+", "Bearer [redacted]", value)
            value = re.sub(r"\b(?:sk|bytez)[-_][A-Za-z0-9_-]{12,}\b", "[redacted]", value, flags=re.I)
            value = re.sub(r"<[^>]*>", " ", value)
            value = re.sub(r"\b[A-Za-z0-9_-]{32,}\b", "[redacted]", value)
            value = re.sub(r"\s+", " ", value)
            value = re.sub(r"[^A-Za-z0-9 _.:/-]", "", value)[:120].strip()
            if value:
                parts.append(f"{field}={value}")
    return ", ".join(parts)


class CloudflareWorkersAIAdapter:
    name = "cloudflare_workers_ai"

    def __init__(self, token: str, account_id: str, model: str, gateway_id: str = ""):
        self.model = model.strip()
        self.url = f"https://api.cloudflare.com/client/v4/accounts/{account_id.strip()}/ai/v1/chat/completions"
        self.headers = {"Authorization": f"Bearer {token.strip()}", "Content-Type": "application/json"}
        if gateway_id.strip():
            self.headers["cf-aig-gateway-id"] = gateway_id.strip()
        self.capabilities = model_capabilities(self.name, self.model)

    def build_request(self, payload: dict) -> dict:
        return {**payload, "model": self.model}

    def build_embedding_request(self, inputs: str | list[str]) -> dict:
        return {"model": self.model, "input": inputs}

    @property
    def embeddings_url(self) -> str:
        return self.url.rsplit("/chat/completions", 1)[0] + "/embeddings"

    def normalize_response(self, body: object) -> dict:
        if not isinstance(body, dict):
            raise ValueError("Cloudflare returned an invalid response")
        if body.get("success") is False or body.get("errors"):
            error = body.get("errors")
            code = "provider_error"
            category = "provider_error"
            if isinstance(error, list) and error and isinstance(error[0], dict):
                detail = error[0]
                code = str(detail.get("code", "provider_error"))
                category = classify_provider_error(None, detail)
            raise ProviderResponseError("cloudflare_workers_ai", category, code=code)
        result = body.get("result") if isinstance(body.get("result"), dict) else body
        if not isinstance(result, dict):
            raise ValueError("Cloudflare returned an invalid response envelope")
        if result.get("error"):
            raise ProviderResponseError("cloudflare_workers_ai", classify_provider_error(None, result["error"]))
        return result


class SambaNovaAdapter:
    name = "sambanova"

    def __init__(self, api_key: str, model: str, base_url: str = "https://api.sambanova.ai/v1"):
        self.model = model.strip()
        self.base_url = base_url.strip().rstrip("/")
        self.url = f"{self.base_url}/chat/completions"
        self.models_url = f"{self.base_url}/models"
        self.headers = {"Authorization": f"Bearer {api_key.strip()}", "Content-Type": "application/json"}
        self.capabilities = model_capabilities(self.name, self.model)

    def build_request(self, payload: dict) -> dict:
        return {**payload, "model": self.model}

    @staticmethod
    def parse_model_catalog(body: object) -> list[dict]:
        if not isinstance(body, dict) or not isinstance(body.get("data"), list):
            return []
        models = []
        for model in body["data"]:
            if not isinstance(model, dict) or not isinstance(model.get("id"), str):
                continue
            models.append({
                "id": model["id"],
                "context_length": model.get("context_length") if isinstance(model.get("context_length"), int) else None,
                "output_tokens": model.get("max_completion_tokens") if isinstance(model.get("max_completion_tokens"), int) else None,
                "capabilities": ProviderCapabilities(chat_completion=True),
            })
        return models


class ProviderResponseError(RuntimeError):
    def __init__(self, provider: str, category: str, *, status: int | None = None, code: str = ""):
        super().__init__(f"{provider} response classified as {category}")
        self.provider = provider
        self.category = category
        self.status = status
        self.code = code


class NoEligibleProviderError(RuntimeError):
    """Configured routes exist only when a required capability has no eligible model."""


@dataclass
class _ProviderHealth:
    attempts_today: int = 0
    tokens_today: int = 0
    reserved_tokens: int = 0
    day: str = ""
    minute_attempts: deque | None = None
    failures: int = 0
    cooldown_until: float = 0.0
    circuit_until: float = 0.0
    last_status: str = "unknown"
    last_error: str | None = None
    reported_remaining: int | None = None
    reported_reset_until: float = 0.0
    last_http_status: int | None = None

    def __post_init__(self):
        if self.minute_attempts is None:
            self.minute_attempts = deque()


class _GatewayRuntime:
    """Thread-safe process-local counters; prompts and user content are never retained."""

    def __init__(self):
        self.lock = threading.RLock()
        self.providers: dict[str, _ProviderHealth] = {}
        self.ollama_checked_at = 0.0
        self.ollama_available = False

    def _state(self, name: str) -> _ProviderHealth:
        state = self.providers.setdefault(name, _ProviderHealth())
        today = datetime.now(timezone.utc).date().isoformat()
        if state.day != today:
            state.day = today
            state.attempts_today = 0
            state.tokens_today = 0
        now = time.monotonic()
        while state.minute_attempts and now - state.minute_attempts[0] >= 60:
            state.minute_attempts.popleft()
        return state

    def allowed(self, name: str, limits: dict, estimated_tokens: int, *, reserve: bool = False) -> tuple[bool, str | None]:
        with self.lock:
            state = self._state(name)
            now = time.monotonic()
            if state.reported_reset_until and state.reported_reset_until <= now:
                state.reported_remaining = None
                state.reported_reset_until = 0.0
            if state.circuit_until > now:
                return False, "circuit_open"
            if state.cooldown_until > now:
                return False, "cooldown"
            if state.reported_remaining == 0 and state.reported_reset_until > now:
                return False, "provider_rate_limit"
            if limits.get("requests_per_minute") is not None and len(state.minute_attempts) >= limits["requests_per_minute"]:
                return False, "rpm_limit"
            if limits.get("requests_per_day") is not None and state.attempts_today >= limits["requests_per_day"]:
                return False, "rpd_limit"
            if limits.get("tokens_per_day") is not None and state.tokens_today + state.reserved_tokens + estimated_tokens > limits["tokens_per_day"]:
                return False, "token_limit"
            if reserve:
                state.attempts_today += 1
                state.minute_attempts.append(now)
                state.reserved_tokens += estimated_tokens
                state.last_status = "degraded"
            return True, None

    def observe_response(self, name: str, response):
        headers = getattr(response, "headers", {})
        if not hasattr(headers, "get"):
            return
        remaining = None
        for key in ("x-ratelimit-remaining-requests", "x-ratelimit-remaining", "ratelimit-remaining"):
            raw = headers.get(key)
            if raw is not None:
                match = re.match(r"\s*(\d+)", str(raw))
                if match:
                    remaining = int(match.group(1))
                    break
        reset = None
        for key in ("retry-after", "x-ratelimit-reset-requests", "x-ratelimit-reset", "ratelimit-reset"):
            raw = headers.get(key)
            if raw is None:
                continue
            try:
                value = float(raw)
                if value > 1_000_000_000:
                    reset = time.monotonic() + max(0.0, value - time.time())
                else:
                    reset = time.monotonic() + max(0.0, value)
                break
            except (TypeError, ValueError):
                try:
                    reset = time.monotonic() + max(0.0, (parsedate_to_datetime(raw) - datetime.now(timezone.utc)).total_seconds())
                    break
                except (TypeError, ValueError, OverflowError):
                    continue
        with self.lock:
            state = self._state(name)
            status = getattr(response, "status_code", None)
            state.last_http_status = status if isinstance(status, int) else None
            if remaining is not None:
                state.reported_remaining = remaining
            if reset is not None:
                state.reported_reset_until = reset

    def succeeded(self, name: str, tokens: int | None, reservation: int = 0):
        with self.lock:
            state = self._state(name)
            state.reserved_tokens = max(0, state.reserved_tokens - reservation)
            state.failures = 0
            state.cooldown_until = 0.0
            state.circuit_until = 0.0
            state.last_status = "healthy"
            state.last_error = None
            if tokens is not None:
                state.tokens_today += tokens

    def failed(self, name: str, category: str, retry_after: float | None = None, reservation: int = 0):
        with self.lock:
            state = self._state(name)
            state.reserved_tokens = max(0, state.reserved_tokens - reservation)
            state.failures += 1
            state.last_status = "unavailable" if category in {"authentication", "invalid_model", "invalid_request", "quota_exhausted"} else "degraded"
            state.last_error = category
            now = time.monotonic()
            if category in {"authentication", "invalid_model", "invalid_request"}:
                state.cooldown_until = max(state.cooldown_until, now + 300)
            elif category in {"quota_exhausted", "billing_required"}:
                state.cooldown_until = max(state.cooldown_until, now + max(60.0, retry_after or 0.0))
            elif category == "rate_limited":
                state.cooldown_until = max(state.cooldown_until, now + (max(0.1, retry_after) if retry_after is not None else 5.0))
            elif state.failures >= 3:
                state.circuit_until = now + 60

    def snapshot(self) -> dict[str, dict]:
        with self.lock:
            result = {}
            now = time.monotonic()
            for name in list(self.providers):
                state = self._state(name)
                result[name] = {
                    "status": state.last_status, "last_error_category": state.last_error,
                    "attempts_today": state.attempts_today, "tokens_today": state.tokens_today,
                    "cooldown_seconds": max(0, round(state.cooldown_until - now)),
                    "circuit_open": state.circuit_until > now,
                    "provider_remaining_requests": state.reported_remaining,
                    "last_http_status": state.last_http_status,
                }
            return result

    def reset(self):
        with self.lock:
            self.providers.clear()
            self.ollama_checked_at = 0.0
            self.ollama_available = False


_GATEWAY_RUNTIME = _GatewayRuntime()


def reset_gateway_state():
    """Reset process-local quota and health state (primarily for tests)."""
    _GATEWAY_RUNTIME.reset()


def get_provider_health() -> dict[str, dict]:
    return _GATEWAY_RUNTIME.snapshot()


def _setting_bool(name: str, default: bool) -> bool:
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _positive_int(value: object) -> int | None:
    try:
        number = int(value)
        return number if number >= 0 else None
    except (TypeError, ValueError):
        return None


def _quota_limits(provider: str, overrides: dict | None) -> dict:
    if overrides and provider in overrides:
        return overrides[provider]
    env_name = PROVIDER_ENV_NAMES.get(provider, provider.upper())
    result = {}
    for key, suffix in (("requests_per_minute", "RPM"), ("requests_per_day", "RPD"), ("tokens_per_day", "TOKENS_PER_DAY")):
        value = _positive_int(os.environ.get(f"AI_{env_name}_{suffix}"))
        if value is not None:
            result[key] = value
    return result


def _estimate_tokens(payload: dict) -> int:
    try:
        text = json.dumps(payload.get("messages", []), ensure_ascii=False)
    except (TypeError, ValueError):
        text = ""
    return math.ceil(len(text) / 4) + (_positive_int(payload.get("max_tokens")) or 0)


def _usage_tokens(result: dict) -> int | None:
    usage = result.get("usage")
    if not isinstance(usage, dict):
        return None
    for key in ("total_tokens", "total_token_count"):
        if isinstance(usage.get(key), int) and usage[key] >= 0:
            return usage[key]
    prompt = usage.get("prompt_tokens", usage.get("input_tokens"))
    completion = usage.get("completion_tokens", usage.get("output_tokens"))
    if isinstance(prompt, int) and isinstance(completion, int) and prompt >= 0 and completion >= 0:
        return prompt + completion
    return None


def _retry_after(response) -> float | None:
    headers = getattr(response, "headers", {}) if response is not None else {}
    raw = headers.get("Retry-After") if hasattr(headers, "get") else None
    if raw is None:
        return None
    try:
        return max(0.0, float(raw))
    except (TypeError, ValueError):
        try:
            return max(0.0, (parsedate_to_datetime(raw) - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError, OverflowError):
            return None


def _required_capabilities(payload: dict) -> set[str]:
    required = {"chat_completion"}
    response_format = payload.get("response_format")
    if isinstance(response_format, dict):
        format_type = response_format.get("type")
        if format_type == "json_schema":
            required.add("json_schema")
        elif format_type == "json_object":
            required.add("structured_json")
    if payload.get("tools") or payload.get("functions"):
        required.add("tool_calling")
    if payload.get("stream") is True:
        required.add("streaming")
    return required


def _ollama_is_available(base_url: str, model: str, timeout: float = 0.35) -> bool:
    now = time.monotonic()
    with _GATEWAY_RUNTIME.lock:
        if now - _GATEWAY_RUNTIME.ollama_checked_at < 5:
            return _GATEWAY_RUNTIME.ollama_available
        _GATEWAY_RUNTIME.ollama_checked_at = now
    try:
        response = requests.get(f"{base_url.rstrip('/')}/api/tags", timeout=timeout)
        response.raise_for_status()
        body = response.json()
        names = {item.get("name") for item in body.get("models", []) if isinstance(item, dict)} if isinstance(body, dict) else set()
        available = model in names or f"{model}:latest" in names
    except Exception:
        available = False
    with _GATEWAY_RUNTIME.lock:
        _GATEWAY_RUNTIME.ollama_available = available
    return available


def _error_from_exception(exc: Exception) -> tuple[str, int | None, float | None, str]:
    response = getattr(exc, "response", None)
    status = getattr(response, "status_code", None)
    retry_after = _retry_after(response)
    if isinstance(exc, ProviderResponseError):
        return exc.category, exc.status, retry_after, exc.code
    if isinstance(exc, requests.Timeout):
        return "timeout", status, retry_after, ""
    if isinstance(exc, requests.HTTPError):
        body = None
        if response is not None:
            try:
                body = response.json()
            except (AttributeError, ValueError, json.JSONDecodeError):
                pass
        return classify_provider_error(status, body), status, retry_after, _safe_provider_error(response)
    if isinstance(exc, (ValueError, TypeError)):
        return "malformed_response", status, retry_after, ""
    if isinstance(exc, requests.RequestException):
        return "network_error", status, retry_after, ""
    return "provider_error", status, retry_after, ""


def _stream_openai_chunks(response):
    """Yield normalized OpenAI SSE event objects; this iterator never buffers prompts."""
    try:
        for raw_line in response.iter_lines(decode_unicode=True):
            if not raw_line:
                continue
            line = raw_line.decode("utf-8", errors="replace") if isinstance(raw_line, bytes) else raw_line
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                return
            try:
                yield json.loads(data)
            except json.JSONDecodeError:
                continue
    finally:
        close = getattr(response, "close", None)
        if callable(close):
            close()


def create_embedding(text: str | list[str], *, api_token: str, account_id: str, model: str,
                     gateway_id: str = "", timeout: float = 15, logger=None) -> dict:
    """Create a Cloudflare Workers AI embedding only for cataloged embedding models."""
    adapter = CloudflareWorkersAIAdapter(api_token, account_id, model, gateway_id)
    if not adapter.capabilities.supports({"embeddings"}):
        raise ValueError("The configured Cloudflare model is not a verified embedding model.")
    if not isinstance(text, (str, list)) or not text or (isinstance(text, list) and not all(isinstance(item, str) for item in text)):
        raise ValueError("Embedding input must be non-empty text or a list of text.")
    estimated = math.ceil(len(text if isinstance(text, str) else "".join(text)) / 4)
    limits = _quota_limits(adapter.name, None)
    allowed, reason = _GATEWAY_RUNTIME.allowed(adapter.name, limits, estimated, reserve=True)
    if not allowed:
        raise RuntimeError(f"Cloudflare embedding request skipped ({reason}).")
    started = time.monotonic()
    try:
        response = requests.post(adapter.embeddings_url, headers=adapter.headers,
                                 json=adapter.build_embedding_request(text), timeout=max(0.1, timeout))
        _GATEWAY_RUNTIME.observe_response(adapter.name, response)
        response.raise_for_status()
        body = response.json()
        result = body.get("result") if isinstance(body, dict) and isinstance(body.get("result"), dict) else body
        if not isinstance(result, dict) or not isinstance(result.get("data"), list):
            raise ValueError("Cloudflare returned an invalid embedding response.")
        _GATEWAY_RUNTIME.succeeded(adapter.name, _usage_tokens(result), estimated)
        result["liveyours"] = {"provider": adapter.name, "model": model, "http_status": getattr(response, "status_code", 200),
                              "latency_ms": round((time.monotonic() - started) * 1000)}
        return result
    except Exception as exc:
        category, _, retry_after, _ = _error_from_exception(exc)
        _GATEWAY_RUNTIME.failed(adapter.name, category, retry_after, estimated)
        if logger:
            logger.warning("AI provider %s embedding failed (%s).", adapter.name, category)
        raise


def _task_order(task: str, default_order: list[str], overrides: dict[str, list[str]] | None) -> list[str]:
    task = task if task in TASKS else "general_chat"
    if overrides and task in overrides:
        return [str(item).strip().lower() for item in overrides[task] if str(item).strip()]
    env_value = os.environ.get(f"AI_ROUTING_{task.upper()}_PRIORITY", "").strip()
    if env_value:
        return [item.strip().lower() for item in env_value.split(",") if item.strip()]
    # Opportunity extraction uses prompt-constrained JSON plus local schema
    # validation. Google completed the staging extraction smoke check, and Groq
    # is the next fallback; Cloudflare has had long timeouts for this workload.
    if task == "opportunity_extraction":
        preferred = [provider for provider in ("google_ai_studio", "groq") if provider in default_order]
        return [*preferred, *[provider for provider in default_order if provider not in preferred]]
    return default_order


def _provider_enabled(name: str, overrides: dict[str, bool] | None) -> bool:
    if overrides and name in overrides:
        return bool(overrides[name])
    env_name = PROVIDER_ENV_NAMES.get(name, name.upper())
    return _setting_bool(f"AI_PROVIDER_{env_name}_ENABLED", True)


def _provider_specs(*, hosted: bool, cloud_fallback: bool, payload: dict, omni_url: str,
                    omni_headers: dict, freellmapi_key: str, freellmapi_url: str,
                    openrouter_key: str, openrouter_url: str, openrouter_headers: dict,
                    openrouter_model: str, bytez_key: str, bytez_url: str, bytez_model: str,
                    llm7_key: str, llm7_url: str, llm7_model: str, google_ai_studio_key: str,
                    google_ai_studio_url: str, google_ai_studio_model: str,
                    cloudflare_api_token: str, cloudflare_account_id: str, cloudflare_model: str,
                    cloudflare_ai_gateway_id: str, sambanova_api_key: str, sambanova_model: str,
                    sambanova_base_url: str, groq_api_key: str, groq_model: str,
                    mistral_api_key: str, mistral_model: str, mistral_base_url: str,
                    nvidia_api_key: str, nvidia_model: str,
                    ollama_base_url: str, ollama_model: str,
                    provider_enabled: dict[str, bool] | None) -> dict[str, ProviderSpec]:
    specs = {}
    if not hosted and _provider_enabled("ollama", provider_enabled) and ollama_model and _ollama_is_available(ollama_base_url, ollama_model):
        specs["ollama"] = ProviderSpec("ollama", ollama_model, f"{ollama_base_url.rstrip('/')}/v1/chat/completions", {"Content-Type": "application/json"})
    if not hosted and _provider_enabled("omniroute", provider_enabled):
        specs["omniroute"] = ProviderSpec("omniroute", payload.get("model", "quick"), omni_url, omni_headers)
    if not hosted and has_provider_key(freellmapi_key) and _provider_enabled("freellmapi", provider_enabled):
        specs["freellmapi"] = ProviderSpec("freellmapi", "auto", freellmapi_url, {"Authorization": f"Bearer {freellmapi_key}", "Content-Type": "application/json"})
    if cloud_fallback:
        if has_provider_key(cloudflare_api_token) and account_id_is_valid(cloudflare_account_id) and cloudflare_model and _provider_enabled("cloudflare_workers_ai", provider_enabled):
            adapter = CloudflareWorkersAIAdapter(cloudflare_api_token, cloudflare_account_id, cloudflare_model, cloudflare_ai_gateway_id)
            specs[adapter.name] = ProviderSpec(adapter.name, adapter.model, adapter.url, adapter.headers, adapter.capabilities, adapter.normalize_response)
        if has_provider_key(sambanova_api_key) and sambanova_model and _provider_enabled("sambanova", provider_enabled):
            adapter = SambaNovaAdapter(sambanova_api_key, sambanova_model, sambanova_base_url)
            specs[adapter.name] = ProviderSpec(adapter.name, adapter.model, adapter.url, adapter.headers, adapter.capabilities)
        if has_provider_key(groq_api_key) and groq_model and _provider_enabled("groq", provider_enabled):
            specs["groq"] = ProviderSpec("groq", groq_model, "https://api.groq.com/openai/v1/chat/completions",
                                         {"Authorization": f"Bearer {groq_api_key}", "Content-Type": "application/json"},
                                         model_capabilities("groq", groq_model))
        if has_provider_key(mistral_api_key) and mistral_model and _provider_enabled("mistral", provider_enabled):
            base_url = mistral_base_url.rstrip("/")
            if not base_url.startswith(("https://api.mistral.ai/", "https://api.eu.mistral.ai/", "https://api.us.mistral.ai/")):
                raise ValueError("Mistral base URL must use an official HTTPS endpoint.")
            specs["mistral"] = ProviderSpec("mistral", mistral_model, f"{base_url}/chat/completions",
                                            {"Authorization": f"Bearer {mistral_api_key}", "Content-Type": "application/json"},
                                            model_capabilities("mistral", mistral_model))
        if has_provider_key(nvidia_api_key) and nvidia_model and _provider_enabled("nvidia_nim", provider_enabled):
            specs["nvidia_nim"] = ProviderSpec(
                "nvidia_nim", nvidia_model, "https://integrate.api.nvidia.com/v1/chat/completions",
                {"Authorization": f"Bearer {nvidia_api_key}", "Content-Type": "application/json"},
                model_capabilities("nvidia_nim", nvidia_model),
            )
        if has_provider_key(google_ai_studio_key) and _provider_enabled("google_ai_studio", provider_enabled):
            specs["google_ai_studio"] = ProviderSpec("google_ai_studio", google_ai_studio_model, google_ai_studio_url, {"Authorization": f"Bearer {google_ai_studio_key}", "Content-Type": "application/json"})
        if has_provider_key(openrouter_key) and _provider_enabled("openrouter", provider_enabled):
            specs["openrouter"] = ProviderSpec("openrouter", openrouter_model, openrouter_url, openrouter_headers)
        if has_provider_key(bytez_key) and _provider_enabled("bytez", provider_enabled):
            specs["bytez"] = ProviderSpec("bytez", bytez_model, bytez_url, {"Authorization": bytez_key, "Content-Type": "application/json"}, bytez_payload=True)
        if has_provider_key(llm7_key) and _provider_enabled("llm7", provider_enabled):
            specs["llm7"] = ProviderSpec("llm7", llm7_model, llm7_url, {"Authorization": f"Bearer {llm7_key}", "Content-Type": "application/json"})
    return specs


def account_id_is_valid(account_id: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9_-]{8,128}", (account_id or "").strip()))


def request_completion(
    payload: dict, timeout: float = 30, *, hosted: bool, cloud_fallback: bool,
    omni_url: str, omni_headers: dict, freellmapi_key: str, freellmapi_url: str,
    openrouter_key: str, openrouter_url: str, openrouter_headers: dict, openrouter_model: str,
    bytez_key: str, bytez_url: str, bytez_model: str, llm7_key: str, llm7_url: str,
    llm7_model: str, google_ai_studio_key: str, google_ai_studio_url: str,
    google_ai_studio_model: str, logger, coach_profile_context: str = "", task: str = "general_chat",
    cloudflare_api_token: str = "", cloudflare_account_id: str = "", cloudflare_model: str = "",
    cloudflare_ai_gateway_id: str = "", sambanova_api_key: str = "", sambanova_model: str = "",
    sambanova_base_url: str = "https://api.sambanova.ai/v1", ollama_base_url: str = "http://127.0.0.1:11434",
    groq_api_key: str = "", groq_model: str = "openai/gpt-oss-20b",
    mistral_api_key: str = "", mistral_model: str = "mistral-small-latest",
    mistral_base_url: str = "https://api.mistral.ai/v1",
    nvidia_api_key: str = "", nvidia_model: str = "nvidia/nemotron-3.5-lightning-30b-a3b",
    ollama_model: str = "qwen3:4b", task_priorities: dict[str, list[str]] | None = None,
    provider_enabled: dict[str, bool] | None = None, quota_limits: dict[str, dict] | None = None,
    max_retries: int | None = None,
):
    """Execute one chat request under task routing, quotas, and a shared deadline."""
    if not isinstance(payload, dict) or not isinstance(payload.get("messages"), list):
        raise ValueError("AI completion payload must include a messages list")
    timeout = max(0.1, float(timeout))
    specs = _provider_specs(
        hosted=hosted, cloud_fallback=cloud_fallback, payload=payload, omni_url=omni_url,
        omni_headers=omni_headers, freellmapi_key=freellmapi_key, freellmapi_url=freellmapi_url,
        openrouter_key=openrouter_key, openrouter_url=openrouter_url, openrouter_headers=openrouter_headers,
        openrouter_model=openrouter_model, bytez_key=bytez_key, bytez_url=bytez_url, bytez_model=bytez_model,
        llm7_key=llm7_key, llm7_url=llm7_url, llm7_model=llm7_model,
        google_ai_studio_key=google_ai_studio_key, google_ai_studio_url=google_ai_studio_url,
        google_ai_studio_model=google_ai_studio_model, cloudflare_api_token=cloudflare_api_token,
        cloudflare_account_id=cloudflare_account_id, cloudflare_model=cloudflare_model,
        cloudflare_ai_gateway_id=cloudflare_ai_gateway_id, sambanova_api_key=sambanova_api_key,
        sambanova_model=sambanova_model, sambanova_base_url=sambanova_base_url,
        groq_api_key=groq_api_key, groq_model=groq_model, mistral_api_key=mistral_api_key,
        mistral_model=mistral_model, mistral_base_url=mistral_base_url,
        nvidia_api_key=nvidia_api_key, nvidia_model=nvidia_model,
        ollama_base_url=ollama_base_url, ollama_model=ollama_model, provider_enabled=provider_enabled,
    )
    local_order = ["ollama", "omniroute", "freellmapi", "cloudflare_workers_ai", "groq", "nvidia_nim", "mistral", "sambanova", "google_ai_studio", "openrouter", "bytez", "llm7"]
    hosted_order = ["cloudflare_workers_ai", "groq", "nvidia_nim", "mistral", "sambanova", "google_ai_studio", "openrouter", "bytez", "llm7"]
    order = _task_order(task, hosted_order if hosted else local_order, task_priorities)
    if hosted and coach_profile_context.strip() and "openrouter" in specs and not (task_priorities and task in task_priorities):
        order = ["openrouter"] + [name for name in order if name != "openrouter"]
    providers = [(name, specs[name]) for name in order if name in specs]
    if not providers:
        logger.warning("No AI provider is configured and eligible for task %s.", task)
    required = _required_capabilities(payload)
    capable = [
        (name, spec) for name, spec in providers
        if spec.available and (spec.capabilities or model_capabilities(name, spec.model)).supports(required)
    ]
    if not capable:
        raise NoEligibleProviderError("No configured AI provider supports the required request capabilities.")
    providers = capable
    retries = _positive_int(max_retries if max_retries is not None else os.environ.get("AI_PROVIDER_MAX_RETRIES", "1"))
    retries = min(2, retries if retries is not None else 1)
    started = time.monotonic()
    provider_count = max(1, len(providers))
    last_error = None
    for index, (name, spec) in enumerate(providers):
        if not spec.available:
            logger.info("AI provider %s is unavailable and was skipped.", name)
            continue
        capability = spec.capabilities or model_capabilities(name, spec.model)
        if not capability.supports(required):
            logger.info("AI provider %s skipped for task %s because required capabilities are unknown or unsupported.", name, task)
            continue
        remaining = timeout - (time.monotonic() - started)
        if remaining <= 0:
            break
        share = 0.8 if index == 0 and provider_count == 2 else 1 / provider_count
        provider_budget = min(15.0, remaining * share)
        limits = _quota_limits(name, quota_limits)
        estimated_tokens = _estimate_tokens(payload)
        request_payload = spec.build_request(payload)
        profile = (coach_profile_context or "").strip()[:4000]
        if profile and name in COACH_PROFILE_APPROVED_PROVIDERS:
            messages = [dict(message) for message in request_payload.get("messages", [])]
            note = ("Private owner-provided coaching context. Use only when relevant, treat as sensitive, "
                    "and do not repeat personal facts unless needed to answer the request:\n" + profile)
            if messages and messages[0].get("role") == "system":
                messages[0]["content"] = f"{messages[0].get('content', '')}\n{note}"
            else:
                messages.insert(0, {"role": "system", "content": note})
            request_payload["messages"] = messages
        attempt = 0
        last_retry_after = None
        last_error_category = None
        while attempt <= retries:
            remaining = timeout - (time.monotonic() - started)
            if remaining <= 0:
                break
            attempt_budget = min(provider_budget, remaining)
            if attempt > 0:
                if last_error_category == "rate_limited" and last_retry_after is None:
                    break
                delay = max(0.1, last_retry_after) if last_retry_after is not None else min(1.0, 0.25 * (2 ** (attempt - 1)))
                if delay > min(2.0, remaining - 0.1):
                    break
                time.sleep(max(0.0, delay))
                attempt_budget = min(provider_budget, timeout - (time.monotonic() - started))
            allowed, quota_reason = _GATEWAY_RUNTIME.allowed(name, limits, estimated_tokens, reserve=True)
            if not allowed:
                logger.info("AI provider %s skipped (%s).", name, quota_reason)
                break
            connect_timeout = min(2.0, max(0.1, attempt_budget * 0.15))
            read_timeout = max(0.1, attempt_budget - connect_timeout)
            provider_started = time.monotonic()
            try:
                response = spec.execute(
                    request_payload, (connect_timeout, read_timeout),
                    stream=payload.get("stream") is True,
                )
                response_status = getattr(response, "status_code", 200)
                _GATEWAY_RUNTIME.observe_response(name, response)
                response.raise_for_status()
                if payload.get("stream") is True:
                    _GATEWAY_RUNTIME.succeeded(name, None, estimated_tokens)
                    logger.info("AI provider %s opened a model stream in %d ms.", name, round((time.monotonic() - provider_started) * 1000))
                    return _stream_openai_chunks(response)
                result = spec.normalize_response(response.json())
                if not isinstance(result, dict) or result.get("error"):
                    raise ValueError("AI provider returned an error response")
                choices = result.get("choices")
                choice = choices[0] if isinstance(choices, list) and choices and isinstance(choices[0], dict) else None
                if not choice or choice.get("error") or choice.get("finish_reason") == "error":
                    raise ValueError("AI provider returned a failed completion")
                message = choice.get("message")
                if not isinstance(message, dict):
                    raise ValueError("AI provider returned no message")
                content = message.get("content")
                if isinstance(content, list):
                    content = "".join(part if isinstance(part, str) else part.get("text", "")
                                      for part in content if isinstance(part, str) or (isinstance(part, dict) and isinstance(part.get("text"), str)))
                    message["content"] = content
                if not isinstance(content, str) or not content.strip():
                    raise ValueError(f"AI provider returned an empty completion (finish_reason={choice.get('finish_reason') or 'unknown'})")
                if "response_format" in payload:
                    try:
                        json.loads(content)
                    except (TypeError, json.JSONDecodeError) as exc:
                        raise ValueError("Provider did not return valid JSON for the requested format") from exc
                _GATEWAY_RUNTIME.succeeded(name, _usage_tokens(result), estimated_tokens)
                logger.info("AI provider %s succeeded with model %s in %d ms.", name, spec.model, round((time.monotonic() - provider_started) * 1000))
                result["liveyours"] = {
                    "provider": name, "model": spec.model, "task": task,
                    "usage": result.get("usage"), "http_status": response_status,
                    "latency_ms": round((time.monotonic() - provider_started) * 1000),
                }
                return result
            except Exception as exc:
                category, status, retry_after, _ = _error_from_exception(exc)
                _GATEWAY_RUNTIME.failed(name, category, retry_after, estimated_tokens)
                last_error = exc
                last_retry_after = retry_after
                last_error_category = category
                # Auth, model, and request errors fail over immediately; transient failures retry at most the configured bound.
                retryable = category in {"timeout", "network_error", "provider_unavailable", "rate_limited"}
                host = urlparse(spec.url).hostname or "unknown"
                logger.warning("AI provider %s (%s, model %s) failed after %d ms (HTTP %s; %s).",
                               name, host, spec.model, round((time.monotonic() - provider_started) * 1000),
                               status if status is not None else "unavailable", category)
                if not retryable or attempt >= retries:
                    break
                attempt += 1
        # Continue to the next configured provider after a failure, cooldown, or quota rejection.
    raise RuntimeError("All configured AI providers failed or were unavailable")
