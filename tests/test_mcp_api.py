import os
import unittest
from unittest.mock import MagicMock, patch

# Unit tests must not import a developer's real provider secrets from .env.
os.environ["PYTHON_DOTENV_DISABLED"] = "1"
import app as live


class McpApiTests(unittest.TestCase):
    def setUp(self):
        self.original_token = live.LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN
        self.original_password = live.APP_PASSWORD
        live.LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN = "mcp-test-token-" + "x" * 40
        live.APP_PASSWORD = "mcp-test-dashboard-password"
        live.app.config["TESTING"] = True
        self.client = live.app.test_client()

    def tearDown(self):
        live.LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN = self.original_token
        live.APP_PASSWORD = self.original_password

    def _headers(self, token=None):
        return {"Authorization": f"Bearer {token or live.LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN}"}

    def test_scoped_token_can_read_category_catalog(self):
        response = self.client.get("/api/mcp/v1/opportunity-types", headers=self._headers())

        self.assertEqual(response.status_code, 200)
        self.assertIn({"id": "phd", "label": "PhD"}, response.get_json()["categories"])

    def test_missing_or_invalid_scoped_token_is_rejected(self):
        self.assertEqual(self.client.get("/api/mcp/v1/opportunities").status_code, 401)
        self.assertEqual(self.client.get(
            "/api/mcp/v1/opportunities", headers=self._headers("wrong-token")
        ).status_code, 401)

    def test_opportunity_scope_does_not_authorize_dashboard_profile(self):
        response = self.client.get("/api/candidate/profile", headers=self._headers())

        self.assertEqual(response.status_code, 401)

    def test_read_only_token_cannot_mutate_mcp_resources(self):
        response = self.client.post("/api/mcp/v1/opportunities", headers=self._headers())

        self.assertEqual(response.status_code, 401)

    def test_search_validates_category_country_length_and_limit(self):
        for query in (
            "?category=not-a-category",
            "?limit=0",
            "?limit=21",
            "?limit=one",
            "?offset=-1",
            "?offset=1001",
            "?offset=one",
            "?country=" + "x" * 101,
            "?q=" + "x" * 121,
        ):
            with self.subTest(query=query[:32]):
                response = self.client.get(
                    f"/api/mcp/v1/opportunities{query}", headers=self._headers()
                )
                self.assertEqual(response.status_code, 400)

    def test_search_uses_bound_filters_and_a_hard_limit(self):
        connection = MagicMock()
        cursor = MagicMock()
        connection.__enter__.return_value = connection
        connection.cursor.return_value.__enter__.return_value = cursor
        cursor.fetchall.return_value = [{"id": 3, "title": "Security MSc"}]

        with patch.object(live, "get_db", return_value=connection):
            response = self.client.get(
                "/api/mcp/v1/opportunities?category=masters&country=France&q=security&limit=5",
                headers=self._headers(),
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["count"], 1)
        sql, params = cursor.execute.call_args.args
        self.assertIn("LIMIT %s", sql)
        self.assertEqual(params[-2:], (6, 0))
        self.assertEqual(params[0:2], ("masters", "masters"))
        self.assertEqual(params[-4:-2], ("security", "security"))

    def test_unconfigured_token_returns_service_unavailable(self):
        live.LIVEYOURS_MCP_OPPORTUNITIES_READ_TOKEN = ""

        response = self.client.get("/api/mcp/v1/opportunities")

        self.assertEqual(response.status_code, 503)
        self.assertNotIn("token", response.get_data(as_text=True).lower())


if __name__ == "__main__":
    unittest.main()
