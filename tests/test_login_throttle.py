import unittest
from unittest.mock import patch

from liveyours.login_throttle import LoginAttemptLimiter, LoginThrottleSettings, settings_from_environment


class LoginAttemptLimiterTests(unittest.TestCase):
    def test_threshold_and_retry_after_are_scoped_to_one_client(self):
        now = [100.0]
        limiter = LoginAttemptLimiter(LoginThrottleSettings(limit=3, window_seconds=60, max_clients=8), clock=lambda: now[0])
        for _ in range(3):
            limiter.record_failure("client-a")

        self.assertEqual(limiter.retry_after("client-a"), 60)
        self.assertIsNone(limiter.retry_after("client-b"))

    def test_cooldown_expires_and_old_attempts_are_removed(self):
        now = [10.0]
        limiter = LoginAttemptLimiter(LoginThrottleSettings(limit=2, window_seconds=30, max_clients=8), clock=lambda: now[0])
        limiter.record_failure("client-a")
        limiter.record_failure("client-a")
        now[0] = 40.1

        self.assertIsNone(limiter.retry_after("client-a"))
        self.assertEqual(limiter.client_count, 0)

    def test_storage_is_bounded_and_oldest_client_is_evicted(self):
        limiter = LoginAttemptLimiter(LoginThrottleSettings(limit=2, window_seconds=60, max_clients=2), clock=lambda: 1.0)
        limiter.record_failure("client-a")
        limiter.record_failure("client-a")
        limiter.record_failure("client-b")
        limiter.record_failure("client-c")

        self.assertEqual(limiter.client_count, 2)
        self.assertIsNone(limiter.retry_after("client-a"))
        self.assertIsNone(limiter.retry_after("client-c"))

    def test_new_limiter_starts_empty_after_process_restart(self):
        settings = LoginThrottleSettings(limit=1, window_seconds=60, max_clients=8)
        first_process = LoginAttemptLimiter(settings, clock=lambda: 1.0)
        first_process.record_failure("client-a")
        second_process = LoginAttemptLimiter(settings, clock=lambda: 1.0)

        self.assertEqual(first_process.retry_after("client-a"), 60)
        self.assertIsNone(second_process.retry_after("client-a"))

    def test_environment_controls_are_clamped_and_invalid_values_reported(self):
        settings, errors = settings_from_environment({
            "LOGIN_FAILURE_LIMIT": "7",
            "LOGIN_FAILURE_WINDOW_SECONDS": "120",
            "LOGIN_FAILURE_MAX_CLIENTS": "500",
        })
        self.assertEqual((settings.limit, settings.window_seconds, settings.max_clients), (7, 120, 500))
        self.assertEqual(errors, ())

        defaults, errors = settings_from_environment({"LOGIN_FAILURE_LIMIT": "not-a-number"})
        self.assertEqual(defaults.limit, LoginThrottleSettings().limit)
        self.assertIn("LOGIN_FAILURE_LIMIT", errors)

    def test_success_clears_only_the_matching_client(self):
        limiter = LoginAttemptLimiter(LoginThrottleSettings(limit=2, window_seconds=60, max_clients=8), clock=lambda: 1.0)
        for _ in range(2):
            limiter.record_failure("client-a")
            limiter.record_failure("client-b")

        limiter.clear("client-a")

        self.assertIsNone(limiter.retry_after("client-a"))
        self.assertEqual(limiter.retry_after("client-b"), 60)


if __name__ == "__main__":
    unittest.main()
