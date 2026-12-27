from __future__ import annotations

import json
import logging
import os
import time

import httpx

from .config import Settings

logger = logging.getLogger("davra.bot")

TELEGRAM_API = "https://api.telegram.org"
_USERNAME_CACHE: dict[str, tuple[float, str]] = {}


class BotApiError(RuntimeError):
    def __init__(self, method: str, description: str) -> None:
        super().__init__(f"Telegram {method} failed: {description}")
        self.method = method
        self.description = description


def _env_proxy() -> str | None:
    for name in ("HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
        value = os.getenv(name, "").strip()
        if value:
            return value
    return None


def call_bot_api(token: str, method: str, payload: dict | None = None, timeout: float = 15.0, files: dict | None = None):
    """Call a Telegram Bot API method. Never logs the token."""
    try:
        # Built explicitly so a bracketed IPv6 entry in NO_PROXY cannot break client creation.
        with httpx.Client(timeout=timeout, proxy=_env_proxy(), trust_env=False) as client:
            if files:
                data = {
                    key: json.dumps(value) if isinstance(value, (dict, list)) else str(value)
                    for key, value in (payload or {}).items()
                }
                response = client.post(
                    f"{TELEGRAM_API}/bot{token}/{method}",
                    data=data,
                    files=files,
                )
            else:
                response = client.post(
                    f"{TELEGRAM_API}/bot{token}/{method}",
                    json=payload or {},
                )
        data = response.json()
    except (httpx.HTTPError, httpx.InvalidURL, ValueError) as exc:
        raise BotApiError(method, "network error") from exc
    if not data.get("ok"):
        raise BotApiError(method, str(data.get("description", "request failed")))
    return data.get("result")


def resolve_bot_username(settings: Settings) -> str | None:
    if settings.bot_username:
        return settings.bot_username
    if not settings.bot_token:
        return None
    cached = _USERNAME_CACHE.get("me")
    if cached and cached[0] > time.time():
        return cached[1]
    try:
        me = call_bot_api(settings.bot_token, "getMe", timeout=8.0)
        username = (me or {}).get("username")
    except BotApiError:
        return None
    if username:
        _USERNAME_CACHE["me"] = (time.time() + 3600, username)
    return username


def invite_link(settings: Settings, code: str) -> str | None:
    username = resolve_bot_username(settings)
    if username:
        return f"https://t.me/{username}?startapp={code}"
    if settings.web_app_url:
        return f"{settings.web_app_url}?startapp={code}"
    return None


def _start_keyboard(settings: Settings, start_param: str | None = None) -> dict | None:
    if not settings.web_app_url:
        return None
    url = settings.web_app_url
    if start_param:
        url = f"{url}?startapp={start_param}"
    return {"inline_keyboard": [[{"text": "DAVRA'ni ochish", "web_app": {"url": url}}]]}


def _handle_message(message: dict, settings: Settings) -> None:
    if not settings.bot_token:
        return
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    if not chat_id:
        return
    text = (message.get("text") or "").strip()
    command, _, arg = text.partition(" ")
    command = command.split("@", 1)[0].lower()
    arg = arg.strip()

    if command == "/start":
        if arg:
            keyboard = _start_keyboard(settings, start_param=arg)
            body = (
                "Sizni DAVRA'da jamoaga taklif qilishdi!\n"
                "«DAVRA'ni ochish» tugmasini bosing — ilova sizni jamoaga qo'shadi."
            )
        else:
            keyboard = _start_keyboard(settings)
            body = (
                "DAVRA'ga xush kelibsiz!\n\n"
                "Har kuni 5 ta savolli Brain Battle va crew uchun Social Battle o'ynang, "
                "XP to'plang va jamoangizni reytingda yuqoriga olib chiqing.\n\n"
                "Boshlash uchun pastdagi tugmani bosing."
            )
        payload: dict = {"chat_id": chat_id, "text": body}
        if keyboard:
            payload["reply_markup"] = keyboard
        call_bot_api(settings.bot_token, "sendMessage", payload)
    elif command == "/help":
        call_bot_api(
            settings.bot_token,
            "sendMessage",
            {
                "chat_id": chat_id,
                "text": (
                    "Buyruqlar:\n"
                    "/start — ilovani ochish\n"
                    "/app — DAVRA'ni ochish\n"
                    "/help — yordam\n\n"
                    "Savol va takliflar uchun ilovadagi «Profil» bo'limiga o'ting."
                ),
            },
        )
    elif command in ("/app", "/play"):
        payload = {"chat_id": chat_id, "text": "DAVRA'ni ochish uchun tugmani bosing:"}
        keyboard = _start_keyboard(settings)
        if keyboard:
            payload["reply_markup"] = keyboard
        call_bot_api(settings.bot_token, "sendMessage", payload)


def handle_update(update: dict, settings: Settings) -> None:
    message = update.get("message")
    if isinstance(message, dict):
        _handle_message(message, settings)
