"""Optional bounded synthetic completion checks for locally configured providers."""

import argparse
import logging
import os
import time

from dotenv import load_dotenv

from liveyours.ai.providers import (
    account_id_is_valid,
    get_provider_health,
    has_provider_key,
    request_completion,
    reset_gateway_state,
)

PROVIDERS = (
    "cloudflare_workers_ai", "groq", "nvidia_nim", "mistral", "sambanova", "google_ai_studio", "openrouter",
    "llm7", "bytez", "ollama", "omniroute", "freellmapi",
)
PROVIDER_ENV_NAMES = {
    "cloudflare_workers_ai": "CLOUDFLARE_WORKERS_AI", "sambanova": "SAMBANOVA",
    "nvidia_nim": "NVIDIA_NIM",
    "google_ai_studio": "GOOGLE_AI_STUDIO", "openrouter": "OPENROUTER",
    "groq": "GROQ", "mistral": "MISTRAL", "nvidia_nim": "NVIDIA_NIM",
    "llm7": "LLM7", "ollama": "OLLAMA", "omniroute": "OMNIROUTE",
    "freellmapi": "FREELLMAPI",
}


def _provider_configuration(env: dict[str, str]) -> dict[str, dict[str, str] | None]:
    """Return model names only; values whose names contain KEY/TOKEN are never returned."""
    cloudflare_ok = (
        has_provider_key(env.get("CLOUDFLARE_API_TOKEN"))
        and account_id_is_valid(env.get("CLOUDFLARE_ACCOUNT_ID", ""))
        and bool(env.get("CLOUDFLARE_MODEL", "").strip())
    )
    samba_ok = has_provider_key(env.get("SAMBANOVA_API_KEY")) and bool(env.get("SAMBANOVA_MODEL", "").strip())
    groq_ok = has_provider_key(env.get("GROQ_API_KEY")) and bool(env.get("GROQ_MODEL", "openai/gpt-oss-20b").strip())
    mistral_ok = has_provider_key(env.get("MISTRAL_API_KEY")) and bool(env.get("MISTRAL_MODEL", "mistral-small-latest").strip())
    nvidia_ok = has_provider_key(env.get("NVIDIA_NIM_API_KEY")) and bool(env.get("NVIDIA_NIM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b").strip())
    if env.get("AI_PROVIDER_NVIDIA_NIM_ENABLED", "true").strip().lower() in {"0", "false", "no", "off"}:
        nvidia_ok = False
    configured = {
        "cloudflare_workers_ai": {"model": env.get("CLOUDFLARE_MODEL", "")} if cloudflare_ok else None,
        "sambanova": {"model": env["SAMBANOVA_MODEL"]} if samba_ok else None,
        "groq": {"model": env.get("GROQ_MODEL", "openai/gpt-oss-20b")} if groq_ok else None,
        "mistral": {"model": env.get("MISTRAL_MODEL", "mistral-small-latest")} if mistral_ok else None,
        "nvidia_nim": {"model": env.get("NVIDIA_NIM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b")} if nvidia_ok else None,
        "google_ai_studio": {"model": env.get("GOOGLE_AI_STUDIO_MODEL", "gemini-3.1-flash-lite")} if has_provider_key(env.get("GOOGLE_AI_STUDIO_API_KEY")) else None,
        "openrouter": {"model": env.get("OPENROUTER_MODEL", "openrouter/free")} if has_provider_key(env.get("OPENROUTER_API_KEY")) else None,
        "llm7": {"model": env.get("LLM7_MODEL", "gpt-4o-mini-2024-07-18")} if has_provider_key(env.get("LLM7_API_KEY")) else None,
        "bytez": {"model": env.get("BYTEZ_MODEL", "Qwen/Qwen3-4B")} if env.get("BYTEZ_ENABLED", "false").lower() in {"1", "true", "yes", "on"} and has_provider_key(env.get("BYTEZ_API_KEY")) else None,
        "ollama": {"model": env.get("OLLAMA_MODEL", "qwen3:4b")},
        "omniroute": {"model": "quick"} if env.get("OMNIROUTE_URL") or env.get("AI_PROVIDER_OMNIROUTE_ENABLED") else None,
        "freellmapi": {"model": "auto"} if has_provider_key(env.get("FREELLMAPI_API_KEY")) else None,
    }
    for provider, suffix in PROVIDER_ENV_NAMES.items():
        if env.get(f"AI_PROVIDER_{suffix}_ENABLED", "true").strip().lower() in {"0", "false", "no", "off"}:
            configured[provider] = None
    return configured


def run_smoke_tests(env: dict[str, str] | None = None, provider_filter: str | None = None,
                    timeout: float = 12.0, output=print) -> list[dict]:
    """Run one small, non-personal completion per configured provider."""
    env = dict(os.environ if env is None else env)
    configuration = _provider_configuration(env)
    targets = [provider_filter] if provider_filter else list(PROVIDERS)
    reset_gateway_state()
    rows = []
    null_logger = logging.getLogger("liveyours.ai.smoke")
    null_logger.handlers = [logging.NullHandler()]
    null_logger.propagate = False
    null_logger.setLevel(logging.CRITICAL)
    for name in targets:
        config = configuration.get(name)
        if config is None:
            row = {"provider": name, "model": "not configured", "status": "SKIPPED",
                   "latency_ms": None, "http_status": None, "error_category": "missing_configuration"}
            rows.append(row)
            continue
        model = config["model"]
        if name == "ollama":
            from liveyours.ai.providers import _ollama_is_available
            if not _ollama_is_available(env.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434"), model):
                rows.append({"provider": name, "model": model, "status": "SKIPPED",
                             "latency_ms": None, "http_status": None, "error_category": "local_model_unavailable"})
                continue
        # Nemotron emits reasoning tokens before the final text completion, so
        # give that model a larger but still bounded synthetic output budget.
        max_tokens = 512 if name == "nvidia_nim" else 64
        payload = {
            # Reasoning-capable models may spend several tokens before producing
            # the short synthetic completion. Keep this bounded but not trivially
            # small, so smoke checks measure connectivity rather than token budget.
            "model": model, "max_tokens": max_tokens, "temperature": 0,
            "messages": [{"role": "user", "content": "Return READY only. Do not explain or show reasoning."}],
        }
        kwargs = {
            "hosted": False, "cloud_fallback": True,
            "omni_url": env.get("OMNIROUTE_URL", "http://127.0.0.1:20128/v1/chat/completions"),
            "omni_headers": {"Authorization": f"Bearer {env.get('OMNIROUTE_API_KEY', 'omniroute-no-auth')}", "Content-Type": "application/json"},
            "freellmapi_key": env.get("FREELLMAPI_API_KEY", ""),
            "freellmapi_url": env.get("FREELLMAPI_URL", "http://127.0.0.1:3001/v1/chat/completions"),
            "openrouter_key": env.get("OPENROUTER_API_KEY", ""),
            "openrouter_url": "https://openrouter.ai/api/v1/chat/completions",
            "openrouter_headers": {"Authorization": f"Bearer {env.get('OPENROUTER_API_KEY', '')}", "Content-Type": "application/json"},
            "openrouter_model": env.get("OPENROUTER_MODEL", "openrouter/free"),
            "bytez_key": env.get("BYTEZ_API_KEY", "") if env.get("BYTEZ_ENABLED", "false").lower() in {"1", "true", "yes", "on"} else "",
            "bytez_url": "https://api.bytez.com/models/v2/openai/v1/chat/completions",
            "bytez_model": env.get("BYTEZ_MODEL", "Qwen/Qwen3-4B"),
            "llm7_key": env.get("LLM7_API_KEY", ""),
            "llm7_url": "https://api.llm7.io/v1/chat/completions",
            "llm7_model": env.get("LLM7_MODEL", "gpt-4o-mini-2024-07-18"),
            "google_ai_studio_key": env.get("GOOGLE_AI_STUDIO_API_KEY", ""),
            "google_ai_studio_url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
            "google_ai_studio_model": env.get("GOOGLE_AI_STUDIO_MODEL", "gemini-3.1-flash-lite"),
            "cloudflare_api_token": env.get("CLOUDFLARE_API_TOKEN", ""),
            "cloudflare_account_id": env.get("CLOUDFLARE_ACCOUNT_ID", ""),
            "cloudflare_model": env.get("CLOUDFLARE_MODEL", ""),
            "cloudflare_ai_gateway_id": env.get("CLOUDFLARE_AI_GATEWAY_ID", ""),
            "sambanova_api_key": env.get("SAMBANOVA_API_KEY", ""),
            "sambanova_model": env.get("SAMBANOVA_MODEL", ""),
            "sambanova_base_url": env.get("SAMBANOVA_BASE_URL", "https://api.sambanova.ai/v1"),
            "groq_api_key": env.get("GROQ_API_KEY", ""),
            "groq_model": env.get("GROQ_MODEL", "openai/gpt-oss-20b"),
            "mistral_api_key": env.get("MISTRAL_API_KEY", ""),
            "mistral_model": env.get("MISTRAL_MODEL", "mistral-small-latest"),
            "mistral_base_url": env.get("MISTRAL_BASE_URL", "https://api.mistral.ai/v1"),
            "nvidia_api_key": env.get("NVIDIA_NIM_API_KEY", ""),
            "nvidia_model": env.get("NVIDIA_NIM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b"),
            "ollama_base_url": env.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
            "ollama_model": env.get("OLLAMA_MODEL", "qwen3:4b"),
            "task": "general_chat",
            "task_priorities": {"general_chat": [name]},
            "provider_enabled": {name: True},
            "max_retries": 0,
            "logger": null_logger,
        }
        started = time.monotonic()
        try:
            result = request_completion(payload, timeout=timeout, **kwargs)
            metadata = result.get("liveyours", {}) if isinstance(result, dict) else {}
            row = {
                "provider": name, "model": metadata.get("model", model), "status": "PASS",
                "latency_ms": metadata.get("latency_ms", round((time.monotonic() - started) * 1000)),
                "http_status": metadata.get("http_status", 200), "error_category": None,
            }
        except Exception:
            health = get_provider_health().get(name, {})
            row = {
                "provider": name, "model": model, "status": "FAIL",
                "latency_ms": round((time.monotonic() - started) * 1000),
                "http_status": health.get("last_http_status"),
                "error_category": health.get("last_error_category", "request_failed"),
            }
        rows.append(row)
    for row in rows:
        output(" ".join(f"{key}={value if value is not None else '-'}" for key, value in row.items()))
    return rows


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = argparse.ArgumentParser(description="Check configured LiveYours AI providers with a bounded synthetic prompt.")
    parser.add_argument("--provider", choices=PROVIDERS, help="Check only one provider.")
    parser.add_argument("--timeout", type=float, default=12.0, help="Per-provider overall timeout in seconds (default: 12).")
    args = parser.parse_args(argv)
    rows = run_smoke_tests(provider_filter=args.provider, timeout=min(30.0, max(1.0, args.timeout)))
    return 1 if any(row["status"] == "FAIL" for row in rows) else 0


if __name__ == "__main__":
    raise SystemExit(main())
