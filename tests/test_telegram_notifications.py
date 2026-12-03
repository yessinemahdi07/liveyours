import unittest
from unittest.mock import Mock, patch
import requests

from liveyours.telegram import TelegramDeliveryError, send_telegram_message


class TelegramAdapterTests(unittest.TestCase):
    def test_sends_a_bounded_message_and_returns_only_the_provider_message_id(self):
        response = Mock(status_code=200)
        response.json.return_value = {"ok": True, "result": {"message_id": 812}}
        token = "123456:synthetic-token-value-for-tests"

        with patch("liveyours.telegram.requests.post", return_value=response) as post:
            result = send_telegram_message(token, "123456789", "A deadline reminder")

        self.assertEqual(result, {"message_id": 812})
        args, kwargs = post.call_args
        self.assertEqual(args[0], f"https://api.telegram.org/bot{token}/sendMessage")
        self.assertEqual(kwargs["json"]["chat_id"], "123456789")
        self.assertEqual(kwargs["json"]["text"], "A deadline reminder")
        self.assertEqual(kwargs["timeout"], (3, 10))

    def test_rejects_invalid_configuration_and_message_without_network_access(self):
        with patch("liveyours.telegram.requests.post") as post:
            for token, chat_id, text in (
                ("", "123456789", "Hello"),
                ("not-a-token", "123456789", "Hello"),
                ("123456:synthetic-token-value-for-tests", "https://bad", "Hello"),
                ("123456:synthetic-token-value-for-tests", "123456789", "x" * 4097),
            ):
                with self.subTest(token=bool(token), chat_id=chat_id, text_length=len(text)):
                    with self.assertRaises(TelegramDeliveryError) as raised:
                        send_telegram_message(token, chat_id, text)
                    self.assertFalse(raised.exception.retryable)
            post.assert_not_called()

    def test_rate_limit_is_retryable_and_preserves_a_bounded_retry_after(self):
        response = Mock(status_code=429, headers={})
        response.json.return_value = {
            "ok": False, "description": "private provider detail", "parameters": {"retry_after": 17},
        }
        with patch("liveyours.telegram.requests.post", return_value=response):
            with self.assertRaises(TelegramDeliveryError) as raised:
                send_telegram_message("123456:synthetic-token-value-for-tests", "123456789", "Hello")

        self.assertEqual(raised.exception.category, "telegram_rate_limited")
        self.assertTrue(raised.exception.retryable)
        self.assertEqual(raised.exception.retry_after_seconds, 17)
        self.assertNotIn("private provider detail", str(raised.exception))

    def test_authentication_and_bad_request_errors_are_not_retryable_or_disclosed(self):
        for status, category in ((400, "telegram_request_rejected"), (401, "telegram_auth_rejected")):
            response = Mock(status_code=status)
            response.json.return_value = {"ok": False, "description": "sensitive provider detail"}
            with patch("liveyours.telegram.requests.post", return_value=response):
                with self.subTest(status=status), self.assertRaises(TelegramDeliveryError) as raised:
                    send_telegram_message("123456:synthetic-token-value-for-tests", "123456789", "Hello")
            self.assertEqual(raised.exception.category, category)
            self.assertFalse(raised.exception.retryable)
            self.assertNotIn("sensitive provider detail", str(raised.exception))

    def test_network_timeout_is_not_retried_to_avoid_ambiguous_duplicate_delivery(self):
        token = "123456:synthetic-token-value-for-tests"
        with patch(
            "liveyours.telegram.requests.post",
            side_effect=requests.Timeout(f"https://api.telegram.org/bot{token}/sendMessage timed out"),
        ):
            with self.assertRaises(TelegramDeliveryError) as raised:
                send_telegram_message(token, "123456789", "Hello")

        self.assertEqual(raised.exception.category, "telegram_delivery_unknown")
        self.assertFalse(raised.exception.retryable)
        self.assertNotIn(token, str(raised.exception))

    def test_provider_5xx_is_not_retried_when_delivery_outcome_is_ambiguous(self):
        response = Mock(status_code=500, headers={})
        with patch("liveyours.telegram.requests.post", return_value=response):
            with self.assertRaises(TelegramDeliveryError) as raised:
                send_telegram_message("123456:synthetic-token-value-for-tests", "123456789", "Hello")
        self.assertEqual(raised.exception.category, "telegram_delivery_unknown")
        self.assertFalse(raised.exception.retryable)

    def test_malformed_success_response_is_not_retried_when_delivery_may_have_succeeded(self):
        response = Mock(status_code=200, headers={})
        response.json.return_value = {"ok": True}
        with patch("liveyours.telegram.requests.post", return_value=response):
            with self.assertRaises(TelegramDeliveryError) as raised:
                send_telegram_message("123456:synthetic-token-value-for-tests", "123456789", "Hello")
        self.assertEqual(raised.exception.category, "telegram_delivery_unknown")
        self.assertFalse(raised.exception.retryable)


if __name__ == "__main__":
    unittest.main()
