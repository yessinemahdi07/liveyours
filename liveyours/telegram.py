"""Small, secret-safe Telegram Bot API adapter for opt-in notifications."""

from __future__ import annotations

import re

import requests

MAX_TELEGRAM_MESSAGE_CHARS = 4096
_BOT_TOKEN = re.compile(r"^[0-9]{5,}:[A-Za-z0-9_-]{20,}$")
_CHAT_ID = re.compile(r"^(?:-?[0-9]{1,24}|@[A-Za-z][A-Za-z0-9_]{4,31})$")


class TelegramDeliveryError(RuntimeError):
    """A provider error with a safe category and bounded retry metadata."""

    def __init__(self, category: str, *, retryable: bool, retry_after_seconds: int | None = None):
        super().__init__(category)
        self.category = category
        self.retryable = retryable
        self.retry_after_seconds = retry_after_seconds


def telegram_configuration_is_valid(token: str | None, chat_id: str | None) -> bool:
    return bool(
        isinstance(token, str) and _BOT_TOKEN.fullmatch(token)
        and isinstance(chat_id, str) and _CHAT_ID.fullmatch(chat_id)
    )


def send_telegram_message(token: str, chat_id: str, text: str) -> dict[str, int]:
    if not telegram_configuration_is_valid(token, chat_id) or (
        not isinstance(text, str) or not text.strip() or len(text) > MAX_TELEGRAM_MESSAGE_CHARS
    ):
        raise TelegramDeliveryError("telegram_configuration_invalid", retryable=False)

    try:
        response = requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": text, "disable_web_page_preview": True},
            timeout=(3, 10),
        )
    except requests.RequestException:
        # Telegram does not accept an idempotency key. A timeout can occur after
        # the service accepted the message, so retrying could send a duplicate.
        raise TelegramDeliveryError("telegram_delivery_unknown", retryable=False) from None

    if response.status_code == 429:
        try:
            payload = response.json()
            parameters = payload.get("parameters") if isinstance(payload, dict) else None
            provider_delay = parameters.get("retry_after") if isinstance(parameters, dict) else None
            retry_after = int(provider_delay or response.headers.get("Retry-After", "60"))
        except (TypeError, ValueError):
            retry_after = 60
        raise TelegramDeliveryError(
            "telegram_rate_limited", retryable=True,
            retry_after_seconds=min(max(retry_after, 1), 3600),
        )
    if response.status_code == 401:
        raise TelegramDeliveryError("telegram_auth_rejected", retryable=False)
    if response.status_code == 400:
        raise TelegramDeliveryError("telegram_request_rejected", retryable=False)
    if response.status_code >= 500:
        raise TelegramDeliveryError("telegram_delivery_unknown", retryable=False)
    if not 200 <= response.status_code < 300:
        raise TelegramDeliveryError("telegram_provider_rejected", retryable=False)

    try:
        payload = response.json()
        message_id = payload["result"]["message_id"]
    except (ValueError, KeyError, TypeError):
        raise TelegramDeliveryError("telegram_delivery_unknown", retryable=False) from None
    if payload.get("ok") is not True or isinstance(message_id, bool) or not isinstance(message_id, int) or message_id <= 0:
        raise TelegramDeliveryError("telegram_delivery_unknown", retryable=False)
    return {"message_id": message_id}
