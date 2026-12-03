import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class RenderConfigurationTests(unittest.TestCase):
    def test_blueprint_declares_pc_independent_verified_cloud_routes(self):
        blueprint = (ROOT / "render.yaml").read_text(encoding="utf-8")
        for name in (
            "CLOUD_AI_FALLBACK",
            "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_MODEL",
            "AI_PROVIDER_CLOUDFLARE_WORKERS_AI_ENABLED",
            "GROQ_API_KEY", "GROQ_MODEL", "AI_PROVIDER_GROQ_ENABLED",
            "NVIDIA_NIM_API_KEY", "NVIDIA_NIM_MODEL", "AI_PROVIDER_NVIDIA_NIM_ENABLED",
            "GOOGLE_AI_STUDIO_API_KEY", "GOOGLE_AI_STUDIO_MODEL", "AI_PROVIDER_GOOGLE_AI_STUDIO_ENABLED",
            "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "AI_PROVIDER_OPENROUTER_ENABLED",
        ):
            with self.subTest(variable=name):
                self.assertIn(f"key: {name}", blueprint)

    def test_blueprint_keeps_unverified_or_local_routes_off_cloud(self):
        blueprint = (ROOT / "render.yaml").read_text(encoding="utf-8")
        self.assertIn('key: BYTEZ_ENABLED\n        value: "false"', blueprint)
        self.assertNotIn("FREELLMAPI_URL", blueprint)
        self.assertNotIn("OLLAMA_BASE_URL", blueprint)
        self.assertNotIn("OMNIROUTE_BASE_URL", blueprint)

    def test_container_startup_validates_configuration_without_running_schema_migrations(self):
        dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
        app_source = (ROOT / "app.py").read_text(encoding="utf-8")
        validate = dockerfile.index("python -m liveyours.env_check --hosted")
        gunicorn = dockerfile.index("gunicorn")
        self.assertLess(validate, gunicorn)
        self.assertNotIn("run_migrations", dockerfile)
        self.assertNotIn("run_migrations()", app_source)


if __name__ == "__main__":
    unittest.main()
