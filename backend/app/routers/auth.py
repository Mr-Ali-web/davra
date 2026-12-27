from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..bot import resolve_bot_username
from ..config import Settings, get_settings
from ..db import get_db
from ..errors import AppError
from ..models import User
from ..ratelimit import rate_limiter
from ..schemas import AuthIn
from ..security import InitDataError, make_session_token, validate_init_data
from ..serializers import serialize_profile
from ..text_filter import AVATARS

router = APIRouter()


@router.get("/app/config")
def app_config(settings: Settings = Depends(get_settings)) -> dict:
    return {
        "bot_username": resolve_bot_username(settings),
        "dev_auth": settings.allow_dev_auth,
        "brain_question_seconds": settings.brain_question_seconds,
        "brain_questions_per_day": settings.brain_questions_per_day,
        "social_min_participants": settings.social_min_participants,
        "crew_max_members": settings.crew_max_members,
        "avatars": list(AVATARS),
        "timezone": settings.timezone,
    }


@router.post("/auth/telegram")
def auth_telegram(
    body: AuthIn,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    client_host = request.client.host if request.client else "unknown"
    if not rate_limiter.hit(f"auth:{client_host}", 60, 60):
        raise AppError(429, "rate_limited", "Juda ko'p urinish. Bir oz kuting.")

    if body.init_data:
        if not settings.bot_token:
            raise AppError(503, "bot_not_configured", "Bot hali sozlanmagan. Keyinroq urinib ko'ring.")
        try:
            tg_user = validate_init_data(
                body.init_data, settings.bot_token, settings.init_data_max_age_seconds
            )
        except InitDataError as exc:
            raise AppError(401, exc.code, exc.message) from exc
        telegram_id = int(tg_user["id"])
        first = str(tg_user.get("first_name") or "").strip()
        last = str(tg_user.get("last_name") or "").strip()
        name = " ".join(part for part in (first, last) if part).strip()
        if not name:
            name = str(tg_user.get("username") or "").strip() or "O'yinchi"
        name = name[:40]
        username = str(tg_user.get("username") or "").strip()[:64] or None
    elif body.dev_user is not None:
        if not settings.allow_dev_auth:
            raise AppError(403, "dev_auth_disabled", "Test kirishi o'chirilgan.")
        telegram_id = 9_000_000_000 + body.dev_user.id
        name = " ".join((body.dev_user.name or "").split())[:40] or f"Mehmon {body.dev_user.id}"
        username = None
    else:
        raise AppError(400, "init_data_missing", "Telegram ma'lumotlari topilmadi.")

    user = db.scalar(select(User).where(User.telegram_id == telegram_id))
    is_new = False
    if user is None:
        is_new = True
        user = User(
            telegram_id=telegram_id,
            name=name,
            avatar=AVATARS[telegram_id % len(AVATARS)],
            username=username,
            onboarded=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    elif username != user.username:
        user.username = username
        db.commit()

    token = make_session_token(user.id, settings.session_secret, settings.session_ttl_seconds)
    return {
        "token": token,
        "is_new": is_new,
        "user": serialize_profile(db, user, settings),
    }
