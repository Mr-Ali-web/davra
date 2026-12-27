from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Answer, Attempt, Challenge, Crew, Membership, XpLedger

BRAIN_CORRECT_XP = 100
BRAIN_SPEED_BONUS_PER_SECOND = 3
SOCIAL_MAJORITY_XP = 100
CREW_DAILY_TOP_N = 5


@dataclass(frozen=True)
class Level:
    level: int
    current: int
    span: int
    next_threshold: int


def level_for_xp(total_xp: int) -> Level:
    level = 1
    while total_xp >= 100 * level * level:
        level += 1
    start = 100 * (level - 1) ** 2
    end = 100 * level * level
    return Level(level=level, current=total_xp - start, span=end - start, next_threshold=end)


def _daily_entries(
    db: Session, start: date, end: date, exclude_attempt_id: int | None = None
) -> dict[tuple[int, date], dict]:
    stmt = (
        select(
            Attempt.crew_id,
            Challenge.date,
            Attempt.user_id,
            func.coalesce(func.sum(Attempt.xp), 0),
            func.max(Attempt.answered_count),
        )
        .join(Challenge, Challenge.id == Attempt.challenge_id)
        .where(
            Challenge.date >= start,
            Challenge.date <= end,
            Attempt.crew_id.is_not(None),
        )
        .group_by(Attempt.crew_id, Challenge.date, Attempt.user_id)
    )
    if exclude_attempt_id is not None:
        stmt = stmt.where(Attempt.id != exclude_attempt_id)
    entries: dict[tuple[int, date], dict] = {}
    for crew_id, day, user_id, xp, answered in db.execute(stmt).all():
        entry = entries.setdefault((crew_id, day), {"user_xp": {}, "active": False})
        entry["user_xp"][user_id] = int(xp or 0)
        if answered and answered > 0:
            entry["active"] = True
    return entries


def crew_daily_score(entry: dict) -> int:
    """Daily crew score = sum of the best CREW_DAILY_TOP_N members' XP."""
    return sum(sorted(entry["user_xp"].values(), reverse=True)[:CREW_DAILY_TOP_N])


def crew_day_entry(db: Session, crew_id: int, day: date) -> dict | None:
    return _daily_entries(db, day, day).get((crew_id, day))


def member_contributes_today(entry: dict | None, user_id: int) -> bool:
    if not entry:
        return False
    user_xp = entry["user_xp"].get(user_id, 0)
    if user_xp <= 0:
        return False
    ranked = sorted(entry["user_xp"].items(), key=lambda item: (-item[1], item[0]))[:CREW_DAILY_TOP_N]
    return any(uid == user_id and xp > 0 for uid, xp in ranked)


def crew_today_xp(db: Session, crew_id: int, today: date) -> int:
    entries = _daily_entries(db, today, today)
    entry = entries.get((crew_id, today))
    return crew_daily_score(entry) if entry else 0


def weekly_board(
    db: Session,
    monday: date,
    exclude_attempt_id: int | None = None,
) -> list[dict]:
    return range_board(db, monday, monday + timedelta(days=6), exclude_attempt_id=exclude_attempt_id)


def range_board(
    db: Session,
    start: date,
    end: date,
    exclude_attempt_id: int | None = None,
) -> list[dict]:
    entries = _daily_entries(db, start, end, exclude_attempt_id=exclude_attempt_id)
    crews: dict[int, dict] = {}
    for (crew_id, _day), entry in entries.items():
        item = crews.setdefault(
            crew_id,
            {
                "crew_id": crew_id,
                "weekly_xp": 0,
                "days_participated": 0,
            },
        )
        item["weekly_xp"] += crew_daily_score(entry)
        if entry["active"]:
            item["days_participated"] += 1
    if not crews:
        return []
    ids = list(crews)
    crew_rows = {
        row.id: row
        for row in db.execute(
            select(Crew.id, Crew.name, Crew.created_at).where(Crew.id.in_(ids))
        ).all()
    }
    member_counts = dict(
        db.execute(
            select(Membership.crew_id, func.count(Membership.id))
            .where(Membership.crew_id.in_(ids), Membership.left_at.is_(None))
            .group_by(Membership.crew_id)
        ).all()
    )
    board: list[dict] = []
    for crew_id, item in crews.items():
        row = crew_rows.get(crew_id)
        if row is None:
            continue
        board.append(
            {
                "crew_id": crew_id,
                "name": row.name,
                "weekly_xp": item["weekly_xp"],
                "days_participated": item["days_participated"],
                "member_count": int(member_counts.get(crew_id, 0)),
                "created_at": row.created_at,
            }
        )
    board.sort(
        key=lambda c: (-c["weekly_xp"], -c["days_participated"], c["created_at"], c["crew_id"])
    )
    for index, item in enumerate(board, start=1):
        item["rank"] = index
        item.pop("created_at", None)
    return board


def crew_rank(db: Session, crew_id: int, monday: date, exclude_attempt_id: int | None = None) -> int | None:
    for item in weekly_board(db, monday, exclude_attempt_id=exclude_attempt_id):
        if item["crew_id"] == crew_id:
            return item["rank"]
    return None


def user_total_xp(db: Session, user_id: int) -> int:
    attempt_xp = db.scalar(
        select(func.coalesce(func.sum(Attempt.xp), 0)).where(Attempt.user_id == user_id)
    )
    bonus_xp = db.scalar(
        select(func.coalesce(func.sum(XpLedger.amount), 0)).where(XpLedger.user_id == user_id)
    )
    return int(attempt_xp or 0) + int(bonus_xp or 0)


def settle_social_challenge(db: Session, challenge: Challenge, min_participants: int) -> None:
    attempts = db.scalars(select(Attempt).where(Attempt.challenge_id == challenge.id)).all()
    attempt_ids = [a.id for a in attempts]
    answers = {}
    if attempt_ids:
        for ans in db.scalars(select(Answer).where(Answer.attempt_id.in_(attempt_ids))).all():
            answers[ans.attempt_id] = ans
    by_crew: dict[int, list[tuple[Attempt, int]]] = {}
    for attempt in attempts:
        answer = answers.get(attempt.id)
        if answer is None or attempt.crew_id is None:
            attempt.xp = 0
            continue
        by_crew.setdefault(attempt.crew_id, []).append((attempt, answer.option))
    for items in by_crew.values():
        if len(items) < min_participants:
            for attempt, _option in items:
                attempt.xp = 0
            continue
        counts = Counter(option for _attempt, option in items).most_common()
        majority: int | None = counts[0][0]
        if len(counts) > 1 and counts[0][1] == counts[1][1]:
            majority = None
        for attempt, option in items:
            attempt.xp = SOCIAL_MAJORITY_XP if (majority is not None and option == majority) else 0
    challenge.status = "settled"


def settle_due_social(db: Session, today: date, min_participants: int) -> int:
    """Settle Social Battles whose day has ended. Returns number settled."""
    due = db.scalars(
        select(Challenge).where(
            Challenge.type == "social",
            Challenge.date < today,
            Challenge.status != "settled",
        )
    ).all()
    for challenge in due:
        settle_social_challenge(db, challenge, min_participants)
    if due:
        db.flush()
    return len(due)
