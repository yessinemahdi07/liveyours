import io
import unittest

from liveyours.env_check import format_report, validate_environment


def ready_environment():
    return {
        "APP_USERNAME": "owner",
        "APP_PASSWORD": "synthetic-password-for-test",
        "SESSION_SECRET_KEY": "synthetic-session-secret-that-is-long-enough-for-tests",
        "DATABASE_URL": "postgresql://synthetic-user:synthetic-password@db.example.supabase.co:5432/postgres",
        "CLOUD_AI_FALLBACK": "true",
        "CLOUDFLARE_API_TOKEN": "synthetic-cloudflare-token",
        "CLOUDFLARE_ACCOUNT_ID": "synthetic-account-id",
        "CLOUDFLARE_MODEL": "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
        "AI_PROVIDER_CLOUDFLARE_WORKERS_AI_ENABLED": "true",
    }


class EnvironmentCheckTests(unittest.TestCase):
    def test_hosted_configuration_passes_without_network_access(self):
        checks = validate_environment(ready_environment(), hosted=True)
        self.assertTrue(all(checks.values()))

    def test_missing_security_or_database_configuration_fails(self):
        checks = validate_environment({"APP_USERNAME": "owner"}, hosted=True)
        self.assertFalse(checks["APP_PASSWORD"])
        self.assertFalse(checks["SESSION_SECRET_KEY"])
        self.assertFalse(checks["DATABASE_URL"])

    def test_database_url_requires_postgres_scheme_host_credentials_and_port(self):
        for invalid in (
            "https://db.example.invalid",
            "postgresql://db.example.invalid/postgres",
            "postgresql://user:pass@db.example.invalid/postgres",
            "postgresql://user:pass@db.example.invalid:99999/postgres",
        ):
            with self.subTest(url=invalid):
                env = ready_environment()
                env["DATABASE_URL"] = invalid
                self.assertFalse(validate_environment(env, hosted=True)["DATABASE_URL"])

    def test_session_secret_must_meet_minimum_length(self):
        env = ready_environment()
        env["SESSION_SECRET_KEY"] = "short"
        checks = validate_environment(env, hosted=True)
        self.assertFalse(checks["SESSION_SECRET_KEY"])

    def test_no_cloud_route_fails_when_cloud_fallback_is_enabled(self):
        env = ready_environment()
        env.pop("CLOUDFLARE_API_TOKEN")
        env.pop("CLOUDFLARE_ACCOUNT_ID")
        checks = validate_environment(env, hosted=True)
        self.assertFalse(checks["HOSTED_AI_PROVIDER"])

    def test_untrusted_forwarding_or_local_endpoints_do_not_satisfy_cloud_route(self):
        env = ready_environment()
        env.pop("CLOUDFLARE_API_TOKEN")
        env.pop("CLOUDFLARE_ACCOUNT_ID")
        env["FREELLMAPI_API_KEY"] = "synthetic-local-key"
        env["FREELLMAPI_URL"] = "http://127.0.0.1:31415/v1"
        checks = validate_environment(env, hosted=True)
        self.assertFalse(checks["HOSTED_AI_PROVIDER"])

    def test_report_never_contains_secret_values_or_connection_details(self):
        env = ready_environment()
        checks = validate_environment(env, hosted=True)
        output = io.StringIO()
        format_report(checks, output.write)
        report = output.getvalue()
        for secret in (env["APP_PASSWORD"], env["SESSION_SECRET_KEY"], env["DATABASE_URL"], env["CLOUDFLARE_API_TOKEN"]):
            self.assertNotIn(secret, report)
        self.assertNotIn("db.example.supabase.co", report)


if __name__ == "__main__":
    unittest.main()
