from __future__ import annotations

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from .config import Settings, get_settings
from .db import get_db
from .errors import AppError
from .models import User
from .ratelimit import rate_limiter
from .security import parse_session_token
from .timeutil import local_today


def get_current_user(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError(401, "unauthorized", "Avval tizimga kiring.")
    token = authorization.split(" ", 1)[1].strip()
    payload = parse_session_token(token, settings.session_secret)
    if not payload:
        raise AppError(401, "invalid_token", "Sessiya muddati tugagan. Ilovani qayta oching.")
    user = db.get(User, int(payload["uid"]))
    if user is None:
        raise AppError(401, "invalid_token", "Foydalanuvchi topilmadi. Ilovani qayta oching.")
    if not rate_limiter.hit(f"user:{user.id}", settings.rate_limit_per_minute, 60):
        raise AppError(429, "rate_limited", "Juda ko'p so'rov yubordingiz. Bir oz kuting.")
    return user


def get_admin_user(
    user: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> User:
    if user.telegram_id not in settings.admin_telegram_ids:
        raise AppError(403, "forbidden", "Bu bo'limga ruxsat yo'q.")
    return user


def get_today(settings: Settings = Depends(get_settings)):
    return local_today(settings.timezone)
