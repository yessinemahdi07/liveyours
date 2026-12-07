"""Gateway regression tests use synthetic keys and mocked HTTP responses only."""

import io
import json
import logging
import unittest
from unittest.mock import patch

import requests

from liveyours.ai.providers import (
    CloudflareWorkersAIAdapter,
    NoEligibleProviderError,
    ProviderCapabilities,
    SambaNovaAdapter,
    classify_provider_error,
    model_capabilities,
    request_completion,
    reset_gateway_state,
)
from liveyours.ai.smoke_test import run_smoke_tests


def _completion(content="OK", usage=None):
    body = {"choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}]}
    if usage is not None:
        body["usage"] = usage
    return body


def _kwargs(**overrides):
    values = {
        "hosted": True,
        "cloud_fallback": True,
        "omni_url": "http://127.0.0.1:20128/v1/chat/completions",
        "omni_headers": {},
        "freellmapi_key": "",
        "freellmapi_url": "http://127.0.0.1:3001/v1/chat/completions",
        "openrouter_key": "",
        "openrouter_url": "https://openrouter.ai/api/v1/chat/completions",
        "openrouter_headers": {},
        "openrouter_model": "openrouter/free",
        "bytez_key": "",
        "bytez_url": "https://api.bytez.com/models/v2/openai/v1/chat/completions",
        "bytez_model": "Qwen/Qwen3-4B",
        "llm7_key": "",
        "llm7_url": "https://api.llm7.io/v1/chat/completions",
        "llm7_model": "gpt-4o-mini-2024-07-18",
        "google_ai_studio_key": "",
        "google_ai_studio_url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "google_ai_studio_model": "gemini-3.1-flash-lite",
        "nvidia_api_key": "",
        "nvidia_model": "nvidia/nemotron-3.5-lightning-30b-a3b",
        "logger": logging.getLogger("gateway-test"),
    }
    values.update(overrides)
    return values


class ProviderAdapterTests(unittest.TestCase):
    def test_cloudflare_uses_documented_openai_compatible_endpoint_and_bearer_auth(self):
        adapter = CloudflareWorkersAIAdapter("synthetic-token", "account-123", "@cf/meta/llama-3.3-70b-instruct-fp8-fast")
        self.assertEqual(
            adapter.url,
            "https://api.cloudflare.com/client/v4/accounts/account-123/ai/v1/chat/completions",
        )
        self.assertEqual(adapter.headers["Authorization"], "Bearer synthetic-token")
        self.assertEqual(adapter.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast")

    def test_cloudflare_gateway_id_is_optional_and_only_added_as_header(self):
        adapter = CloudflareWorkersAIAdapter("synthetic-token", "account-123", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "my-gateway")
        self.assertEqual(adapter.headers["cf-aig-gateway-id"], "my-gateway")
        self.assertTrue(adapter.url.startswith("https://api.cloudflare.com/client/v4/accounts/"))

    def test_cloudflare_normalizes_rest_envelope_and_preserves_usage(self):
        adapter = CloudflareWorkersAIAdapter("synthetic-token", "account-123", "@cf/meta/llama-3.3-70b-instruct-fp8-fast")
        response = adapter.normalize_response({"success": True, "errors": [], "result": _completion("Cloudflare reply", {"prompt_tokens": 8, "completion_tokens": 2})})
        self.assertEqual(response["choices"][0]["message"]["content"], "Cloudflare reply")
        self.assertEqual(response["usage"]["prompt_tokens"], 8)
        self.assertEqual(response["usage"]["completion_tokens"], 2)

    def test_sambanova_uses_configured_model_and_openai_compatible_payload(self):
        adapter = SambaNovaAdapter("synthetic-token", "verified-model", "https://api.sambanova.ai/v1/")
        self.assertEqual(adapter.url, "https://api.sambanova.ai/v1/chat/completions")
        self.assertEqual(adapter.headers["Authorization"], "Bearer synthetic-token")
        self.assertEqual(adapter.build_request({"messages": [{"role": "user", "content": "hello"}], "max_tokens": 8})["model"], "verified-model")

    def test_sambanova_model_catalog_exposes_ids_and_limits_without_guessing_features(self):
        models = SambaNovaAdapter.parse_model_catalog({"data": [{"id": "Catalog-Model", "context_length": 32768, "max_completion_tokens": 4096}]})
        self.assertEqual(models[0]["id"], "Catalog-Model")
        self.assertEqual(models[0]["context_length"], 32768)
        self.assertIsNone(models[0]["capabilities"].json_schema)

    def test_capability_registry_keeps_unverified_features_unknown(self):
        capabilities = model_capabilities("sambanova", "unknown-model")
        self.assertIs(capabilities.chat_completion, True)
        self.assertIsNone(capabilities.json_schema)
        self.assertIsNone(capabilities.tool_calling)
        self.assertFalse(capabilities.supports({"json_schema"}))

    def test_cloudflare_json_schema_support_is_model_specific(self):
        known = model_capabilities("cloudflare_workers_ai", "@cf/meta/llama-3.3-70b-instruct-fp8-fast")
        unknown = model_capabilities("cloudflare_workers_ai", "@cf/meta/new-model")
        self.assertIs(known.json_schema, True)
        self.assertIs(known.chat_completion, True)
        self.assertIsNone(known.streaming)
        self.assertIsNone(unknown.chat_completion)
        self.assertIsNone(unknown.streaming)
        self.assertIsNone(unknown.json_schema)
        self.assertFalse(unknown.supports({"json_schema"}))

    def test_provider_errors_are_classified_without_raw_body(self):
        self.assertEqual(classify_provider_error(401, {"error": {"message": "bad key"}}), "authentication")
        self.assertEqual(classify_provider_error(404, {"error": {"message": "model missing"}}), "invalid_model")
        self.assertEqual(classify_provider_error(429, {"error": {"code": "quota_exceeded"}}), "quota_exhausted")
        self.assertEqual(classify_provider_error(429, {"error": {"code": "rate_limit"}}), "rate_limited")
        self.assertEqual(classify_provider_error(403, {"error": "Workers AI requires a Paid plan"}), "billing_required")
        self.assertEqual(classify_provider_error(402, {"error": {"code": "insufficient_credits"}}), "billing_required")


class GatewayRoutingTests(unittest.TestCase):
    def setUp(self):
        reset_gateway_state()

    def tearDown(self):
        reset_gateway_state()

    def test_cloudflare_executes_a_real_http_adapter_request_and_normalizes_result(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("Cloudflare OK", {"prompt_tokens": 4, "completion_tokens": 2})})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic ping"}], "max_tokens": 8},
                cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123",
                cloudflare_model="@cf/meta/llama-3.3-70b-instruct-fp8-fast", **_kwargs(),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "Cloudflare OK")
        self.assertIn("/accounts/account-123/ai/v1/chat/completions", post.call_args.args[0])
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer synthetic-token")

    def test_sambanova_executes_configured_completion(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("Samba OK")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic ping"}]},
                sambanova_api_key="synthetic-token", sambanova_model="verified-model", **_kwargs(),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "Samba OK")
        self.assertEqual(post.call_args.args[0], "https://api.sambanova.ai/v1/chat/completions")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "verified-model")

    def test_groq_executes_openai_compatible_completion(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("Groq OK")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic ping"}]},
                groq_api_key="synthetic-token", **_kwargs(),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "Groq OK")
        self.assertEqual(post.call_args.args[0], "https://api.groq.com/openai/v1/chat/completions")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "openai/gpt-oss-20b")

    def test_mistral_executes_configured_model_and_json_schema_capability_is_model_scoped(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("Mistral OK")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic ping"}]},
                mistral_api_key="synthetic-token", **_kwargs(),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "Mistral OK")
        self.assertEqual(post.call_args.args[0], "https://api.mistral.ai/v1/chat/completions")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "mistral-small-latest")
        self.assertIs(model_capabilities("mistral", "unknown-model").json_schema, None)

    def test_groq_model_capability_is_limited_to_documented_json_schema_model(self):
        self.assertIs(model_capabilities("groq", "openai/gpt-oss-20b").json_schema, True)
        self.assertIsNone(model_capabilities("groq", "unknown-groq-model").json_schema)

    def test_nvidia_nim_executes_openai_compatible_completion(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("NVIDIA OK")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic ping"}]},
                **_kwargs(nvidia_api_key="synthetic-nvidia-token"),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "NVIDIA OK")
        self.assertEqual(post.call_args.args[0], "https://integrate.api.nvidia.com/v1/chat/completions")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer synthetic-nvidia-token")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "nvidia/nemotron-3.5-lightning-30b-a3b")

    def test_nvidia_structured_output_capability_is_model_specific(self):
        self.assertTrue(model_capabilities("nvidia_nim", "nvidia/nemotron-3.5-lightning-30b-a3b").json_schema)
        self.assertIsNone(model_capabilities("nvidia_nim", "unknown-model").json_schema)

    def test_task_priority_is_configurable_and_only_available_providers_are_tried(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("Samba first")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic ping"}]},
                task="writing", task_priorities={"writing": ["sambanova", "cloudflare_workers_ai"]},
                sambanova_api_key="synthetic-token", sambanova_model="verified-model",
                cloudflare_api_token="", cloudflare_account_id="account-123", **_kwargs(),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "Samba first")
        self.assertEqual(post.call_count, 1)
        self.assertEqual(post.call_args.args[0], "https://api.sambanova.ai/v1/chat/completions")

    def test_opportunity_extraction_prefers_verified_google_then_groq(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("{}")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            request_completion(
                {"messages": [{"role": "user", "content": "synthetic extraction"}]},
                task="opportunity_extraction",
                groq_api_key="synthetic-groq-token",
                cloudflare_api_token="synthetic-cloudflare-token", cloudflare_account_id="account-123",
                cloudflare_model="@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                **_kwargs(google_ai_studio_key="synthetic-google-token"),
            )
        self.assertEqual(post.call_count, 1)
        self.assertEqual(post.call_args.args[0], "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions")

    def test_hosted_routing_never_attempts_loopback_providers(self):
        with patch("liveyours.ai.providers.requests.post") as post:
            with self.assertRaises(RuntimeError):
                request_completion(
                    {"messages": [{"role": "user", "content": "synthetic"}]},
                    **{**_kwargs(cloud_fallback=False), "freellmapi_key": "synthetic-key",
                       "cloudflare_api_token": "", "sambanova_api_key": ""},
                )
        post.assert_not_called()

    def test_cloudflare_auth_error_does_not_retry_or_log_secret(self):
        response = requests.Response()
        response.status_code = 401
        response._content = json.dumps({"error": {"message": "Authorization: Bearer synthetic-token rejected"}}).encode()
        error = requests.HTTPError("401 Client Error", response=response)
        log_output = io.StringIO()
        logger = logging.getLogger("gateway-secret-redaction")
        handler = logging.StreamHandler(log_output)
        logger.addHandler(handler)
        try:
            with patch("liveyours.ai.providers.requests.post", side_effect=error) as post:
                with self.assertRaises(RuntimeError):
                    request_completion(
                        {"messages": [{"role": "user", "content": "synthetic"}]},
                        cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123",
                        cloudflare_model="@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                        logger=logger, **{k: v for k, v in _kwargs().items() if k != "logger"},
                    )
            self.assertEqual(post.call_count, 1)
            self.assertNotIn("synthetic-token", log_output.getvalue())
        finally:
            logger.removeHandler(handler)

    def test_rate_limit_retry_is_bounded_and_uses_short_retry_after(self):
        limited = requests.Response()
        limited.status_code = 429
        limited.headers["Retry-After"] = "0"
        limited._content = b'{"error":{"code":"rate_limit"}}'
        retry_error = requests.HTTPError("429 rate limited", response=limited)
        good = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("recovered")})()
        with patch("liveyours.ai.providers.requests.post", side_effect=[retry_error, good]) as post:
            result = request_completion(
                {"messages": [{"role": "user", "content": "synthetic"}]},
                cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123",
                cloudflare_model="@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                max_retries=1, **_kwargs(),
            )
        self.assertEqual(result["choices"][0]["message"]["content"], "recovered")
        self.assertEqual(post.call_count, 2)

    def test_daily_request_quota_skips_provider_without_network_call(self):
        with patch("liveyours.ai.providers.requests.post") as post:
            with self.assertRaises(RuntimeError):
                request_completion(
                    {"messages": [{"role": "user", "content": "synthetic"}]},
                    cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123",
                    cloudflare_model="@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                    quota_limits={"cloudflare_workers_ai": {"requests_per_day": 0}}, **_kwargs(),
                )
        post.assert_not_called()

    def test_structured_output_skips_models_where_capability_is_unknown(self):
        with patch("liveyours.ai.providers.requests.post") as post:
            with self.assertRaises(NoEligibleProviderError):
                request_completion(
                    {"messages": [{"role": "user", "content": "synthetic"}], "response_format": {"type": "json_schema", "json_schema": {"type": "object"}}},
                    cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123",
                    cloudflare_model="@cf/meta/new-model",
                    sambanova_api_key="synthetic-key", sambanova_model="unknown-model", **_kwargs(),
                )
        post.assert_not_called()

    def test_quota_failure_is_not_misreported_as_missing_capability(self):
        with patch("liveyours.ai.providers.requests.post") as post:
            with self.assertRaises(RuntimeError) as raised:
                request_completion(
                    {"messages": [{"role": "user", "content": "synthetic"}], "response_format": {"type": "json_schema", "json_schema": {"type": "object"}}},
                    cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123",
                    cloudflare_model="@cf/meta/llama-3.3-70b-instruct-fp8-fast",
                    quota_limits={"cloudflare_workers_ai": {"requests_per_day": 0}}, **_kwargs(),
                )
        self.assertNotIsInstance(raised.exception, NoEligibleProviderError)
        post.assert_not_called()

    def test_enabled_and_disabled_provider_policy_is_independent(self):
        response = type("Response", (), {"raise_for_status": lambda self: None, "json": lambda self: _completion("enabled")})()
        with patch("liveyours.ai.providers.requests.post", return_value=response) as post:
            request_completion(
                {"messages": [{"role": "user", "content": "synthetic"}]},
                provider_enabled={"cloudflare_workers_ai": False, "sambanova": True},
                sambanova_api_key="synthetic-key", sambanova_model="verified-model",
                cloudflare_api_token="synthetic-token", cloudflare_account_id="account-123", **_kwargs(),
            )
        self.assertEqual(post.call_count, 1)
        self.assertEqual(post.call_args.args[0], "https://api.sambanova.ai/v1/chat/completions")

    def test_smoke_command_skips_unconfigured_providers_without_network_calls(self):
        output = []
        rows = run_smoke_tests(env={}, provider_filter="cloudflare_workers_ai", output=output.append)
        self.assertEqual(rows[0]["status"], "SKIPPED")
        self.assertEqual(rows[0]["error_category"], "missing_configuration")
        self.assertNotIn("api_token", output[0].lower())

    def test_smoke_command_reports_provider_model_latency_and_http_status_without_secrets(self):
        output = []
        env = {
            "CLOUDFLARE_API_TOKEN": "synthetic-private-token",
            "CLOUDFLARE_ACCOUNT_ID": "account-123",
            "CLOUDFLARE_MODEL": "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        }
        with patch("liveyours.ai.smoke_test.request_completion", return_value={
            "liveyours": {"model": env["CLOUDFLARE_MODEL"], "latency_ms": 7, "http_status": 200}
        }):
            rows = run_smoke_tests(env=env, provider_filter="cloudflare_workers_ai", output=output.append)
        self.assertEqual(rows[0]["status"], "PASS")
        self.assertIn("http_status=200", output[0])
        self.assertIn("latency_ms=7", output[0])
        self.assertNotIn("synthetic-private-token", output[0])

    def test_groq_and_mistral_smoke_configuration_reports_models_without_keys(self):
        from liveyours.ai.smoke_test import _provider_configuration
        config = _provider_configuration({"GROQ_API_KEY": "synthetic-groq-key", "MISTRAL_API_KEY": "synthetic-mistral-key"})
        self.assertEqual(config["groq"]["model"], "openai/gpt-oss-20b")
        self.assertEqual(config["mistral"]["model"], "mistral-small-latest")
        self.assertNotIn("synthetic", repr(config))

    def test_mistral_smoke_check_respects_default_disabled_setting(self):
        from liveyours.ai.smoke_test import _provider_configuration
        config = _provider_configuration({"MISTRAL_API_KEY": "synthetic-mistral-key", "AI_PROVIDER_MISTRAL_ENABLED": "false"})
        self.assertIsNone(config["mistral"])

    def test_nvidia_smoke_configuration_uses_selected_model_without_exposing_key(self):
        from liveyours.ai.smoke_test import _provider_configuration
        secret = "synthetic-nvidia-private-token"
        config = _provider_configuration({"NVIDIA_NIM_API_KEY": secret})
        self.assertEqual(config["nvidia_nim"]["model"], "nvidia/nemotron-3.5-lightning-30b-a3b")
        self.assertNotIn(secret, repr(config))

    def test_smoke_test_reserves_enough_output_for_reasoning_capable_models(self):
        captured = {}
        def fake_request(payload, **kwargs):
            captured["payload"] = payload
            return {"liveyours": {"model": "synthetic", "latency_ms": 1, "http_status": 200}}
        with patch("liveyours.ai.smoke_test.request_completion", side_effect=fake_request):
            run_smoke_tests(env={"GROQ_API_KEY": "synthetic-key"}, provider_filter="groq", output=lambda _line: None)
        self.assertGreaterEqual(captured["payload"]["max_tokens"], 64)
        self.assertIn("READY only", captured["payload"]["messages"][0]["content"])

    def test_nvidia_smoke_test_allows_reasoning_tokens_before_completion(self):
        captured = {}

        def fake_request(payload, **kwargs):
            captured["payload"] = payload
            return {"liveyours": {"model": "synthetic", "latency_ms": 1, "http_status": 200}}

        with patch("liveyours.ai.smoke_test.request_completion", side_effect=fake_request):
            run_smoke_tests(env={"NVIDIA_NIM_API_KEY": "synthetic-key"}, provider_filter="nvidia_nim", output=lambda _line: None)
        self.assertEqual(captured["payload"]["max_tokens"], 512)


if __name__ == "__main__":
    unittest.main()
