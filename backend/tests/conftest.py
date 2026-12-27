from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
from datetime import datetime, time as dtime, timedelta, timezone
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import pytest

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres@127.0.0.1:5433/davra_test"
)
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["SESSION_SECRET"] = "test-session-secret"
os.environ["ALLOW_DEV_AUTH"] = "1"
os.environ["ADMIN_TELEGRAM_IDS"] = "9000000099"
os.environ["DAVRA_BOT_TOKEN"] = "123456:TEST-BOT-TOKEN"
os.environ["RATE_LIMIT_PER_MINUTE"] = "100000"
os.environ["APP_TIMEZONE"] = "Asia/Tashkent"
os.environ.pop("WEB_APP_URL", None)
os.environ.pop("BOT_USERNAME", None)

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app import db as db_module  # noqa: E402
from app import main as main_module  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.models import Attempt, Challenge, Crew, Membership, Question  # noqa: E402
from app.ratelimit import rate_limiter  # noqa: E402
from app.routers import attempts as attempts_router  # noqa: E402
from app.routers import challenges as challenges_router  # noqa: E402
from app.timeutil import local_today  # noqa: E402

ADMIN_DEV_ID = 99  # -> telegram_id 9000000099, matches ADMIN_TELEGRAM_IDS
BOT_TOKEN = os.environ["DAVRA_BOT_TOKEN"]


@pytest.fixture()
def client():
    get_settings.cache_clear()
    db_module.reset_engine()
    from app.models import Base

    Base.metadata.drop_all(db_module.get_engine())
    rate_limiter.reset()
    with TestClient(main_module.app) as test_client:
        yield test_client
    rate_limiter.reset()


@pytest.fixture()
def db(client):
    session = db_module.get_session_factory()()
    try:
        yield session
    finally:
        session.close()


def dev_login(client: TestClient, dev_id: int, name: str | None = None) -> dict:
    payload = {"dev_user": {"id": dev_id, **({"name": name} if name else {})}}
    response = client.post("/api/auth/telegram", json=payload)
    assert response.status_code == 200, response.text
    data = response.json()
    data["headers"] = {"Authorization": f"Bearer {data['token']}"}
    return data


def make_init_data(bot_token: str, user: dict, auth_date: int | None = None) -> str:
    pairs = {
        "auth_date": str(int(time.time()) if auth_date is None else auth_date),
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps(user, separators=(",", ":"), ensure_ascii=False),
    }
    check_string = "\n".join(f"{key}={pairs[key]}" for key in sorted(pairs))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    pairs["hash"] = hmac.new(secret_key, check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(pairs)


def today_challenge(db, kind: str) -> Challenge:
    today = local_today(get_settings().timezone)
    challenge = db.scalar(
        select(Challenge).where(Challenge.type == kind, Challenge.date == today)
    )
    assert challenge is not None, f"no {kind} challenge seeded for today"
    return challenge


def challenge_questions(db, challenge_id: int) -> list[Question]:
    return list(
        db.scalars(
            select(Question)
            .where(Question.challenge_id == challenge_id)
            .order_by(Question.position.asc(), Question.id.asc())
        ).all()
    )


def create_crew(client: TestClient, headers: dict, name: str) -> dict:
    response = client.post("/api/crews", json={"name": name}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()["crew"]


class TimeMachine:
    def __init__(self, start: datetime) -> None:
        self.current = start

    def __call__(self) -> datetime:
        return self.current

    def advance(self, seconds: float) -> None:
        self.current = self.current + timedelta(seconds=seconds)


@pytest.fixture()
def clock(monkeypatch):
    settings = get_settings()
    today = local_today(settings.timezone)
    noon_local = datetime.combine(today, dtime(12, 0), tzinfo=ZoneInfo(settings.timezone))
    machine = TimeMachine(noon_local.astimezone(timezone.utc))
    monkeypatch.setattr(attempts_router, "now_utc", machine)
    monkeypatch.setattr(challenges_router, "now_utc", machine)
    return machine


def insert_attempt_xp(
    db,
    *,
    user_id: int,
    crew_id: int,
    challenge_id: int,
    xp: int,
    answered_count: int = 5,
) -> Attempt:
    attempt = Attempt(
        user_id=user_id,
        challenge_id=challenge_id,
        crew_id=crew_id,
        xp=xp,
        answered_count=answered_count,
        started_at=datetime.now(timezone.utc),
        next_question_at=datetime.now(timezone.utc),
    )
    db.add(attempt)
    db.flush()
    return attempt


def crew_by_name(db, name: str) -> Crew:
    crew = db.scalar(select(Crew).where(Crew.name == name))
    assert crew is not None
    return crew


def user_id(db, dev_id: int) -> int:
    from app.models import User

    user = db.scalar(select(User).where(User.telegram_id == 9_000_000_000 + dev_id))
    assert user is not None
    return user.id


def active_members(db, crew_id: int) -> list[Membership]:
    return list(
        db.scalars(
            select(Membership).where(
                Membership.crew_id == crew_id, Membership.left_at.is_(None)
            )
        ).all()
    )
