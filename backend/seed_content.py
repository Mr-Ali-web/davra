"""Seed 14 days of DAVRA challenges into the database.

Usage:
    uv run python seed_content.py                       # start today (Asia/Tashkent)
    uv run python seed_content.py --start 2026-12-27    # custom first day
    uv run python seed_content.py --days 14 --dry-run   # only validate the content pack
"""

from __future__ import annotations

import argparse
import json
from datetime import date

from app.config import get_settings
from app.db import get_engine, get_session_factory
from app.models import Base
from app.seed import PACK_DAYS, load_brain_days, load_social_days, seed_content
from app.timeutil import local_today


def validate_pack() -> None:
    brain = load_brain_days()
    social = load_social_days()
    assert len(brain) == PACK_DAYS, f"brain pack must have {PACK_DAYS} days"
    assert len(social) == PACK_DAYS, f"social pack must have {PACK_DAYS} days"
    questions = 0
    for day in brain:
        assert len(day["questions"]) == 5, f"day {day['day']}: expected 5 brain questions"
        for item in day["questions"]:
            assert len(item["options"]) == 4, f"day {day['day']}: options must be 4"
            assert 0 <= int(item["correct"]) <= 3, f"day {day['day']}: bad correct index"
            assert len(set(item["options"])) == 4, f"day {day['day']}: duplicate options"
            questions += 1
    for day in social:
        assert len(day["options"]) == 4, f"social day {day['day']}: options must be 4"
        assert len(set(day["options"])) == 4, f"social day {day['day']}: duplicate options"
        questions += 1
    print(
        json.dumps(
            {
                "brain_days": len(brain),
                "social_days": len(social),
                "brain_questions": len(brain) * 5,
                "social_questions": len(social),
                "total_questions": questions,
            },
            ensure_ascii=False,
        )
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed DAVRA daily challenges")
    parser.add_argument("--start", type=date.fromisoformat, default=None, help="first day (YYYY-MM-DD)")
    parser.add_argument("--days", type=int, default=PACK_DAYS)
    parser.add_argument("--dry-run", action="store_true", help="validate the content pack only")
    args = parser.parse_args()

    validate_pack()
    if args.dry_run:
        return

    settings = get_settings()
    start = args.start or local_today(settings.timezone)
    Base.metadata.create_all(get_engine())
    session = get_session_factory()()
    try:
        created = seed_content(session, start, args.days)
        print(f"Seeded from {start}: {created}")
    finally:
        session.close()


if __name__ == "__main__":
    main()
