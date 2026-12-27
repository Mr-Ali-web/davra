from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_db
from ..deps import get_current_user
from ..errors import AppError
from ..models import User
from ..scoring import settle_due_social, weekly_board
from ..seasons import season_board
from ..serializers import active_membership
from ..timeutil import iso_week_key, local_today, parse_week, week_bounds

router = APIRouter()


@router.get("/leaderboard")
def leaderboard(
    week: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    if settle_due_social(db, today, settings.social_min_participants):
        db.commit()
    try:
        monday, sunday = parse_week(week, today)
    except ValueError as exc:
        raise AppError(
            400,
            "week_invalid",
            "Hafta formati noto'g'ri (masalan, 2026-W52 yoki 2026-12-21).",
        ) from exc

    board = weekly_board(db, monday)
    membership = active_membership(db, user.id)
    my_crew_id = membership.crew_id if membership is not None else None

    crews = []
    my_crew = None
    for item in board[:100]:
        row = {**item, "is_mine": item["crew_id"] == my_crew_id}
        crews.append(row)
    if my_crew_id is not None:
        mine = next((c for c in board if c["crew_id"] == my_crew_id), None)
        if mine is not None:
            my_crew = {**mine, "is_mine": True}

    current_monday, _ = week_bounds(today)
    return {
        "week": {
            "key": iso_week_key(monday),
            "start": monday.isoformat(),
            "end": sunday.isoformat(),
            "is_current": monday == current_monday,
            "is_past": monday < current_monday,
        },
        "crews": crews,
        "my_crew": my_crew,
    }


@router.get("/seasons/current")
def current_season(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    if settle_due_social(db, today, settings.social_min_participants):
        db.commit()
    membership = active_membership(db, user.id)
    my_crew_id = membership.crew_id if membership is not None else None
    board = season_board(db, today, my_crew_id)
    my_crew = next((c for c in board["crews"] if c["is_mine"]), None)
    return {
        "season": board["season"],
        "crews": board["crews"][:100],
        "my_crew": my_crew,
    }
