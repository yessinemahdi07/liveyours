"""Sanitized configuration validation; performs no network or database calls."""

import argparse
import os
from collections.abc import Callable, Mapping
from urllib.parse import urlparse

from dotenv import load_dotenv

from liveyours.ai.providers import account_id_is_valid, has_provider_key
from liveyours.login_throttle import settings_from_environment


SESSION_SECRET_MIN_LENGTH = 32


def session_secret_is_adequate(value: str | None) -> bool:
    return isinstance(value, str) and len(value) >= SESSION_SECRET_MIN_LENGTH


def _database_url_is_structurally_valid(value: str | None) -> bool:
    if not value or not value.strip():
        return False
    try:
        parsed = urlparse(value.strip())
        port = parsed.port
        return (
            parsed.scheme.lower() in {"postgres", "postgresql"}
            and bool(parsed.hostname)
            and bool(parsed.username)
            and bool(parsed.password)
            and port is not None
            and 1 <= port <= 65_535
        )
    except ValueError:
        return False


def _provider_ready(name: str, env: Mapping[str, str]) -> bool:
    enabled_name = f"AI_PROVIDER_{name}_ENABLED"
    enabled_default = name not in {"SAMBANOVA", "MISTRAL"}
    enabled = env.get(enabled_name, "true" if enabled_default else "false").strip().lower() in {"1", "true", "yes", "on"}
    if not enabled:
        return False
    if name == "CLOUDFLARE_WORKERS_AI":
        return (
            has_provider_key(env.get("CLOUDFLARE_API_TOKEN"))
            and account_id_is_valid(env.get("CLOUDFLARE_ACCOUNT_ID", ""))
            and bool(env.get("CLOUDFLARE_MODEL", "").strip())
        )
    if name == "SAMBANOVA":
        return has_provider_key(env.get("SAMBANOVA_API_KEY")) and bool(env.get("SAMBANOVA_MODEL", "").strip())
    if name == "MISTRAL":
        return has_provider_key(env.get("MISTRAL_API_KEY")) and bool(env.get("MISTRAL_MODEL", "").strip())
    if name == "GOOGLE_AI_STUDIO":
        return has_provider_key(env.get("GOOGLE_AI_STUDIO_API_KEY")) and bool(env.get("GOOGLE_AI_STUDIO_MODEL", "gemini-3.1-flash-lite").strip())
    if name == "BYTEZ":
        if env.get("BYTEZ_ENABLED", "false").strip().lower() not in {"1", "true", "yes", "on"}:
            return False
        return has_provider_key(env.get("BYTEZ_API_KEY")) and bool(env.get("BYTEZ_MODEL", "Qwen/Qwen3-4B").strip())
    key_names = {"GROQ": "GROQ_API_KEY", "NVIDIA_NIM": "NVIDIA_NIM_API_KEY", "OPENROUTER": "OPENROUTER_API_KEY", "LLM7": "LLM7_API_KEY"}
    model_names = {"GROQ": "GROQ_MODEL", "NVIDIA_NIM": "NVIDIA_NIM_MODEL", "OPENROUTER": "OPENROUTER_MODEL", "LLM7": "LLM7_MODEL"}
    defaults = {"GROQ": "openai/gpt-oss-20b", "NVIDIA_NIM": "nvidia/nemotron-3.5-lightning-30b-a3b", "OPENROUTER": "openrouter/free", "LLM7": "gpt-4o-mini-2024-07-18"}
    return name in key_names and has_provider_key(env.get(key_names[name])) and bool(env.get(model_names[name], defaults[name]).strip())


def validate_environment(environ: Mapping[str, str] | None = None, *, hosted: bool = False) -> dict[str, bool]:
    env = os.environ if environ is None else environ
    secret = env.get("SESSION_SECRET_KEY", "")
    fallback_value = env.get("CLOUD_AI_FALLBACK", "false").strip().lower()
    settings, throttle_errors = settings_from_environment(env)
    del settings
    valid_fallback = fallback_value in {"1", "0", "true", "false", "yes", "no", "on", "off"}
    fallback_enabled = fallback_value in {"1", "true", "yes", "on"}
    checks = {
        "DATABASE_URL": _database_url_is_structurally_valid(env.get("DATABASE_URL")),
        "APP_USERNAME": bool(env.get("APP_USERNAME", "liveyours").strip()),
        "APP_PASSWORD": bool(env.get("APP_PASSWORD", "").strip()),
        "SESSION_SECRET_KEY": session_secret_is_adequate(secret),
        "CLOUD_AI_FALLBACK": valid_fallback and (fallback_enabled or not hosted),
        "HOSTED_AI_PROVIDER": fallback_enabled and any(
            _provider_ready(name, env)
            for name in (
                "CLOUDFLARE_WORKERS_AI", "GROQ", "NVIDIA_NIM", "MISTRAL", "SAMBANOVA",
                "GOOGLE_AI_STUDIO", "OPENROUTER", "BYTEZ", "LLM7",
            )
        ),
        "LOGIN_THROTTLE_SETTINGS": not throttle_errors,
    }
    return checks


def format_report(checks: Mapping[str, bool], write: Callable[[str], object] = print) -> None:
    for name, passed in checks.items():
        write(f"{name}: {'PASS' if passed else 'FAIL'}")
    write(f"OVERALL: {'PASS' if all(checks.values()) else 'FAIL'}")
    write("Network and database connectivity were not tested.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check LiveYours configuration without displaying values or connecting to services.")
    parser.add_argument("--hosted", action="store_true", help="Require cloud AI fallback configuration as for a hosted service.")
    args = parser.parse_args(argv)
    load_dotenv()
    checks = validate_environment(hosted=args.hosted or os.environ.get("RENDER") == "true")
    format_report(checks)
    return 0 if all(checks.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
