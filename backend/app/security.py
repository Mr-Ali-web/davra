from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl


class InitDataError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def validate_init_data(
    init_data: str,
    bot_token: str,
    max_age_seconds: int,
    now: float | None = None,
) -> dict:
    """Validate Telegram WebApp initData and return its `user` dict.

    https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
    """
    if not init_data or not init_data.strip():
        raise InitDataError("init_data_missing", "Telegram ma'lumotlari topilmadi.")
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise InitDataError("init_data_invalid", "Telegram ma'lumotlari noto'g'ri.")
    check_string = "\n".join(f"{key}={pairs[key]}" for key in sorted(pairs))
    secret_key = hmac.new(b"WebAppData", bot_token.encode("utf-8"), hashlib.sha256).digest()
    expected_hash = hmac.new(secret_key, check_string.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, received_hash):
        raise InitDataError("init_data_invalid", "Telegram ma'lumotlari tasdiqlanmadi.")
    current = time.time() if now is None else now
    try:
        auth_date = int(pairs.get("auth_date", "0"))
    except ValueError:
        auth_date = 0
    if auth_date <= 0:
        raise InitDataError("init_data_invalid", "Telegram ma'lumotlari noto'g'ri.")
    if current - auth_date > max_age_seconds:
        raise InitDataError("init_data_expired", "Sessiya eskirdi. Ilovani qayta oching.")
    try:
        user = json.loads(pairs.get("user", "{}"))
    except json.JSONDecodeError as exc:
        raise InitDataError("init_data_invalid", "Telegram ma'lumotlari noto'g'ri.") from exc
    if not isinstance(user, dict) or not user.get("id"):
        raise InitDataError("init_data_invalid", "Telegram foydalanuvchisi topilmadi.")
    return user


def make_session_token(user_id: int, secret: str, ttl_seconds: int, now: float | None = None) -> str:
    issued = int(time.time() if now is None else now)
    payload = {"uid": user_id, "iat": issued, "exp": issued + ttl_seconds}
    payload_b64 = _b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signature = hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64encode(signature)}"


def parse_session_token(token: str, secret: str, now: float | None = None) -> dict | None:
    try:
        payload_b64, signature_b64 = token.split(".", 1)
        expected = hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(expected, _b64decode(signature_b64)):
            return None
        payload = json.loads(_b64decode(payload_b64))
    except Exception:
        return None
    current = time.time() if now is None else now
    if not isinstance(payload, dict) or not payload.get("uid") or not payload.get("exp"):
        return None
    if payload["exp"] < current:
        return None
    return payload
