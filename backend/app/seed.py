from __future__ import annotations

import json
import logging
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Challenge, Question
from .timeutil import local_today

logger = logging.getLogger("davra.seed")

CONTENT_DIR = Path(__file__).resolve().parent.parent / "content"
BRAIN_FILE = CONTENT_DIR / "brain_14d.json"
SOCIAL_FILE = CONTENT_DIR / "social_14d.json"
PACK_DAYS = 14


def load_brain_days() -> list[dict]:
    with BRAIN_FILE.open(encoding="utf-8") as fh:
        return json.load(fh)


def load_social_days() -> list[dict]:
    with SOCIAL_FILE.open(encoding="utf-8") as fh:
        return json.load(fh)


def _upsert_challenge(db: Session, kind: str, day: date, theme: str | None) -> Challenge | None:
    existing = db.scalar(
        select(Challenge).where(Challenge.type == kind, Challenge.date == day)
    )
    if existing is not None:
        return None
    challenge = Challenge(type=kind, date=day, status="active", theme=theme)
    db.add(challenge)
    db.flush()
    return challenge


def seed_content(db: Session, start: date, days: int = PACK_DAYS) -> dict:
    """Insert missing challenges/questions for `days` days starting at `start` (idempotent)."""
    brain_days = load_brain_days()
    social_days = load_social_days()
    created = {"brain": 0, "social": 0, "questions": 0}
    for index in range(min(days, PACK_DAYS)):
        day = start + timedelta(days=index)
        brain_day = brain_days[index]
        challenge = _upsert_challenge(db, "brain", day, brain_day.get("theme"))
        if challenge is not None:
            for position, item in enumerate(brain_day["questions"], start=1):
                db.add(
                    Question(
                        challenge_id=challenge.id,
                        text=item["text"],
                        options=list(item["options"]),
                        correct_option=int(item["correct"]),
                        position=position,
                    )
                )
                created["questions"] += 1
            created["brain"] += 1
        social_day = social_days[index]
        challenge = _upsert_challenge(db, "social", day, social_day.get("theme"))
        if challenge is not None:
            db.add(
                Question(
                    challenge_id=challenge.id,
                    text=social_day["text"],
                    options=list(social_day["options"]),
                    correct_option=None,
                    position=1,
                )
            )
            created["questions"] += 1
            created["social"] += 1
    db.commit()
    return created


def ensure_seed(db: Session, tz_name: str, start: date | None = None) -> dict:
    """Seed today's 14-day pack on a fresh database so the app opens with content."""
    count = int(db.scalar(select(func.count(Challenge.id))) or 0)
    if count > 0:
        return {"brain": 0, "social": 0, "questions": 0}
    seed_start = start or local_today(tz_name)
    created = seed_content(db, seed_start)
    logger.info("Seeded fresh database from %s: %s", seed_start, created)
    return created
