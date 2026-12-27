from __future__ import annotations

from calendar import monthrange
from datetime import date, timedelta

from sqlalchemy.orm import Session

from .scoring import range_board

MONTH_NAMES = (
    "Yanvar",
    "Fevral",
    "Mart",
    "Aprel",
    "May",
    "Iyun",
    "Iyul",
    "Avgust",
    "Sentabr",
    "Oktabr",
    "Noyabr",
    "Dekabr",
)


def season_bounds(day: date) -> tuple[date, date]:
    last_day = monthrange(day.year, day.month)[1]
    return date(day.year, day.month, 1), date(day.year, day.month, last_day)


def previous_season_bounds(day: date) -> tuple[date, date]:
    return season_bounds(date(day.year, day.month, 1) - timedelta(days=1))


def season_info(day: date) -> dict:
    start, end = season_bounds(day)
    return {
        "key": f"{day.year}-{day.month:02d}",
        "name": f"{MONTH_NAMES[day.month - 1]} {day.year} mavsumi",
        "start": start.isoformat(),
        "end": end.isoformat(),
        "days_total": (end - start).days + 1,
        "days_left": (end - day).days + 1,
    }


def season_board(db: Session, day: date, my_crew_id: int | None = None) -> dict:
    start, end = season_bounds(day)
    prev_start, prev_end = previous_season_bounds(day)
    previous_ranks = {
        item["crew_id"]: item["rank"] for item in range_board(db, prev_start, prev_end)
    }
    crews = []
    for item in range_board(db, start, end):
        prev_rank = previous_ranks.get(item["crew_id"])
        crews.append(
            {
                "crew_id": item["crew_id"],
                "name": item["name"],
                "season_xp": item["weekly_xp"],
                "days_participated": item["days_participated"],
                "member_count": item["member_count"],
                "rank": item["rank"],
                "prev_rank": prev_rank,
                "rank_delta": (prev_rank - item["rank"]) if prev_rank is not None else None,
                "is_mine": item["crew_id"] == my_crew_id,
            }
        )
    return {"season": season_info(day), "crews": crews}
