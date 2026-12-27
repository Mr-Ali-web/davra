from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache

BOT_TOKEN_ENV_NAMES = (
    "DAVRA_BOT_TOKEN",
    "DAVRA_API",
    "DAVAR_API",
    "DAVRA_API_TOKEN",
    "DAVAR_BOT_TOKEN",
    "DAVAR_API_TOKEN",
    "BOT_API_TOKEN",
)

DEV_SESSION_SECRET = "davra-dev-session-secret-change-me"
LOCAL_DEFAULT_DATABASE_URL = "postgresql+psycopg://postgres@127.0.0.1:5433/davra"


def resolve_bot_token() -> tuple[str | None, str | None]:
    for name in BOT_TOKEN_ENV_NAMES:
        value = os.getenv(name, "").strip()
        if value:
            return value, name
    return None, None


def normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    app_env: str
    database_url: str
    bot_token: str | None
    bot_token_env: str | None
    bot_username: str | None
    web_app_url: str | None
    webhook_secret: str | None
    session_secret: str
    session_ttl_seconds: int
    allow_dev_auth: bool
    admin_telegram_ids: frozenset[int]
    cors_origins: tuple[str, ...]
    rate_limit_per_minute: int
    init_data_max_age_seconds: int
    timezone: str
    brain_question_seconds: int
    brain_questions_per_day: int
    social_min_participants: int
    crew_max_members: int
    invite_share_base: str


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    app_env = os.getenv("APP_ENV", "development").strip().lower()
    bot_token, bot_token_env = resolve_bot_token()
    raw_db = os.getenv("DATABASE_URL", "").strip() or LOCAL_DEFAULT_DATABASE_URL
    admin_ids: set[int] = set()
    for chunk in os.getenv("ADMIN_TELEGRAM_IDS", "").replace(";", ",").split(","):
        chunk = chunk.strip()
        if chunk.isdigit():
            admin_ids.add(int(chunk))
    origins_raw = os.getenv("CORS_ORIGINS", "").strip()
    if origins_raw in ("", "*"):
        origins = ("*",)
    else:
        origins = tuple(o.strip() for o in origins_raw.split(",") if o.strip())
    session_secret = os.getenv("SESSION_SECRET", "").strip()
    if not session_secret:
        session_secret = DEV_SESSION_SECRET
    return Settings(
        app_env=app_env,
        database_url=normalize_database_url(raw_db),
        bot_token=bot_token,
        bot_token_env=bot_token_env,
        bot_username=os.getenv("BOT_USERNAME", "").strip().lstrip("@") or None,
        web_app_url=os.getenv("WEB_APP_URL", "").strip().rstrip("/") or None,
        webhook_secret=os.getenv("TELEGRAM_WEBHOOK_SECRET", "").strip() or None,
        session_secret=session_secret,
        session_ttl_seconds=_env_int("SESSION_TTL_DAYS", 14) * 86400,
        allow_dev_auth=_env_bool("ALLOW_DEV_AUTH", app_env != "production"),
        admin_telegram_ids=frozenset(admin_ids),
        cors_origins=origins,
        rate_limit_per_minute=_env_int("RATE_LIMIT_PER_MINUTE", 120),
        init_data_max_age_seconds=_env_int("INIT_DATA_MAX_AGE_SECONDS", 86400),
        timezone=os.getenv("APP_TIMEZONE", "Asia/Tashkent").strip() or "Asia/Tashkent",
        brain_question_seconds=_env_int("BRAIN_QUESTION_SECONDS", 15),
        brain_questions_per_day=_env_int("BRAIN_QUESTIONS_PER_DAY", 5),
        social_min_participants=_env_int("SOCIAL_MIN_PARTICIPANTS", 3),
        crew_max_members=_env_int("CREW_MAX_MEMBERS", 10),
        invite_share_base=(
            os.getenv("INVITE_SHARE_BASE", "").strip().rstrip("/")
            or "https://t.me"
        ),
    )
