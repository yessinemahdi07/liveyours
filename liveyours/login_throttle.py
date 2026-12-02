"""Bounded, process-local failed-login throttling for the single-owner app."""

from collections import OrderedDict, deque
from dataclasses import dataclass
import math
import os
import threading
import time
from collections.abc import Callable, Mapping


@dataclass(frozen=True)
class LoginThrottleSettings:
    limit: int = 10
    window_seconds: int = 300
    max_clients: int = 2048


_LIMITS = {
    "LOGIN_FAILURE_LIMIT": (10, 1, 100),
    "LOGIN_FAILURE_WINDOW_SECONDS": (300, 30, 86_400),
    "LOGIN_FAILURE_MAX_CLIENTS": (2048, 16, 8192),
}


def settings_from_environment(environ: Mapping[str, str] | None = None) -> tuple[LoginThrottleSettings, tuple[str, ...]]:
    source = os.environ if environ is None else environ
    values: dict[str, int] = {}
    errors: list[str] = []
    for name, (default, minimum, maximum) in _LIMITS.items():
        raw = source.get(name)
        if raw is None or not str(raw).strip():
            values[name] = default
            continue
        try:
            parsed = int(str(raw).strip())
        except (TypeError, ValueError):
            values[name] = default
            errors.append(name)
            continue
        bounded = min(maximum, max(minimum, parsed))
        if bounded != parsed:
            errors.append(name)
        values[name] = bounded
    return LoginThrottleSettings(
        limit=values["LOGIN_FAILURE_LIMIT"],
        window_seconds=values["LOGIN_FAILURE_WINDOW_SECONDS"],
        max_clients=values["LOGIN_FAILURE_MAX_CLIENTS"],
    ), tuple(errors)


class LoginAttemptLimiter:
    """Keep only recent failures for a bounded number of opaque client keys."""

    def __init__(
        self,
        settings: LoginThrottleSettings = LoginThrottleSettings(),
        *,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.settings = settings
        self._clock = clock
        self._lock = threading.Lock()
        self._attempts: OrderedDict[str, deque[float]] = OrderedDict()

    @property
    def client_count(self) -> int:
        with self._lock:
            self._prune(self._clock())
            return len(self._attempts)

    def _prune(self, now: float) -> None:
        cutoff = now - self.settings.window_seconds
        for key, attempts in list(self._attempts.items()):
            while attempts and attempts[0] <= cutoff:
                attempts.popleft()
            if not attempts:
                del self._attempts[key]

    def retry_after(self, client_key: str) -> int | None:
        now = self._clock()
        with self._lock:
            self._prune(now)
            attempts = self._attempts.get(client_key)
            if not attempts:
                return None
            self._attempts.move_to_end(client_key)
            if len(attempts) < self.settings.limit:
                return None
            return max(1, math.ceil(attempts[0] + self.settings.window_seconds - now))

    def record_failure(self, client_key: str) -> None:
        now = self._clock()
        with self._lock:
            self._prune(now)
            attempts = self._attempts.get(client_key)
            if attempts is None:
                if len(self._attempts) >= self.settings.max_clients:
                    self._attempts.popitem(last=False)
                attempts = deque(maxlen=self.settings.limit)
                self._attempts[client_key] = attempts
            else:
                self._attempts.move_to_end(client_key)
            attempts.append(now)

    def clear(self, client_key: str | None = None) -> None:
        with self._lock:
            if client_key is None:
                self._attempts.clear()
            else:
                self._attempts.pop(client_key, None)
