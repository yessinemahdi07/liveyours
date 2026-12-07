import json
import logging
import unittest

from liveyours.structured_logging import JsonEventFormatter, redact_log_text


class StructuredLoggingTests(unittest.TestCase):
    def test_redacts_bearer_tokens_database_passwords_and_email(self):
        text = (
            "Bearer super-secret-token api_key=private-value "
            "postgresql://person:db-password@db.example/liveyours "
            "yassine@example.com 123456789:telegramsecretvalue-123456789"
        )

        redacted = redact_log_text(text)

        self.assertNotIn("super-secret-token", redacted)
        self.assertNotIn("private-value", redacted)
        self.assertNotIn("db-password", redacted)
        self.assertNotIn("yassine@example.com", redacted)
        self.assertNotIn("123456789:telegramsecretvalue-123456789", redacted)

    def test_emits_small_json_record_without_exception_payload(self):
        record = logging.LogRecord(
            "liveyours.test", logging.INFO, "test.py", 1,
            "request completed for %s", ("owner@example.com",), None,
        )

        result = JsonEventFormatter().format(record)
        parsed = json.loads(result)

        self.assertEqual(parsed["logger"], "liveyours.test")
        self.assertEqual(parsed["message"], "request completed for [redacted-email]")
        self.assertEqual(set(parsed), {"timestamp", "level", "logger", "message"})


if __name__ == "__main__":
    unittest.main()
