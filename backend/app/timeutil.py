from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def tzinfo(tz_name: str) -> ZoneInfo:
    return ZoneInfo(tz_name)


def local_today(tz_name: str, now: datetime | None = None) -> date:
    moment = now or now_utc()
    return moment.astimezone(ZoneInfo(tz_name)).date()


def week_bounds(day: date) -> tuple[date, date]:
    monday = day - timedelta(days=day.weekday())
    return monday, monday + timedelta(days=6)


def iso_week_key(monday: date) -> str:
    year, week, _ = monday.isocalendar()
    return f"{year}-W{week:02d}"


def parse_week(week: str | None, today: date) -> tuple[date, date]:
    """Resolve a `week` query value into (monday, sunday).

    Accepts: None/"current", "last", an ISO week "2026-W52", or any date
    "YYYY-MM-DD" (the week containing that date).
    """
    raw = (week or "").strip()
    if raw in ("", "current"):
        return week_bounds(today)
    if raw == "last":
        return week_bounds(today - timedelta(days=7))
    if "-W" in raw.upper():
        try:
            year_part, week_part = raw.upper().split("-W", 1)
            monday = date.fromisocalendar(int(year_part), int(week_part), 1)
        except ValueError as exc:
            raise ValueError("invalid week") from exc
        return monday, monday + timedelta(days=6)
    try:
        day = date.fromisoformat(raw)
    except ValueError as exc:
        raise ValueError("invalid week") from exc
    return week_bounds(day)
