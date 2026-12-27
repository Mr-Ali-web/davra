from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .achievements import build_achievements, user_stats
from .bot import invite_link
from .config import Settings
from .models import Attempt, Challenge, Crew, Membership, User
from .scoring import (
    CREW_DAILY_TOP_N,
    crew_daily_score,
    crew_day_entry,
    level_for_xp,
    member_contributes_today,
    user_total_xp,
    weekly_board,
)
from .timeutil import local_today, week_bounds


def iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return dt.astimezone(timezone.utc).isoformat()


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "telegram_id": user.telegram_id,
        "name": user.name,
        "avatar": user.avatar,
        "username": user.username,
        "onboarded": user.onboarded,
        "created_at": iso(user.created_at),
    }


def active_membership(db: Session, user_id: int) -> Membership | None:
    return db.scalar(
        select(Membership).where(Membership.user_id == user_id, Membership.left_at.is_(None))
    )


def serialize_crew(db: Session, crew: Crew, settings: Settings, today: date) -> dict:
    monday, sunday = week_bounds(today)
    board = weekly_board(db, monday)
    mine = next((c for c in board if c["crew_id"] == crew.id), None)
    entry_today = crew_day_entry(db, crew.id, today)

    rows = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.crew_id == crew.id, Membership.left_at.is_(None))
        .order_by(Membership.joined_at.asc(), Membership.id.asc())
    ).all()
    today_xp_rows = dict(
        db.execute(
            select(Attempt.user_id, func.coalesce(func.sum(Attempt.xp), 0))
            .join(Challenge, Challenge.id == Attempt.challenge_id)
            .where(Attempt.crew_id == crew.id, Challenge.date == today)
            .group_by(Attempt.user_id)
        ).all()
    )
    week_xp_rows = dict(
        db.execute(
            select(Attempt.user_id, func.coalesce(func.sum(Attempt.xp), 0))
            .join(Challenge, Challenge.id == Attempt.challenge_id)
            .where(
                Attempt.crew_id == crew.id,
                Challenge.date >= monday,
                Challenge.date <= sunday,
            )
            .group_by(Attempt.user_id)
        ).all()
    )

    members = []
    for membership, user in rows:
        members.append(
            {
                "user_id": user.id,
                "name": user.name,
                "avatar": user.avatar,
                "role": "owner" if crew.owner_id == user.id else "member",
                "joined_at": iso(membership.joined_at),
                "today_xp": int(today_xp_rows.get(user.id, 0)),
                "week_xp": int(week_xp_rows.get(user.id, 0)),
                "counted_today": member_contributes_today(entry_today, user.id),
            }
        )
    members.sort(
        key=lambda m: (
            0 if m["role"] == "owner" else 1,
            -m["today_xp"],
            -m["week_xp"],
            m["joined_at"] or "",
        )
    )

    return {
        "id": crew.id,
        "name": crew.name,
        "owner_id": crew.owner_id,
        "invite_code": crew.invite_code,
        "invite_link": invite_link(settings, crew.invite_code),
        "member_count": len(members),
        "max_members": settings.crew_max_members,
        "created_at": iso(crew.created_at),
        "weekly": {
            "rank": mine["rank"] if mine else None,
            "xp": mine["weekly_xp"] if mine else 0,
            "days_participated": mine["days_participated"] if mine else 0,
            "week_start": monday.isoformat(),
            "week_end": sunday.isoformat(),
        },
        "today_xp": crew_daily_score(entry_today) if entry_today else 0,
        "daily_top_n": CREW_DAILY_TOP_N,
        "members": members,
    }


def serialize_profile(db: Session, user: User, settings: Settings) -> dict:
    total = user_total_xp(db, user.id)
    level = level_for_xp(total)
    membership = active_membership(db, user.id)
    crew_summary = None
    if membership is not None:
        crew = db.get(Crew, membership.crew_id)
        if crew is not None:
            today = local_today(settings.timezone)
            monday, _ = week_bounds(today)
            board = weekly_board(db, monday)
            mine = next((c for c in board if c["crew_id"] == crew.id), None)
            entry_today = crew_day_entry(db, crew.id, today)
            crew_summary = {
                "id": crew.id,
                "name": crew.name,
                "invite_code": crew.invite_code,
                "rank": mine["rank"] if mine else None,
                "weekly_xp": mine["weekly_xp"] if mine else 0,
                "days_participated": mine["days_participated"] if mine else 0,
                "today_xp": crew_daily_score(entry_today) if entry_today else 0,
                "member_count": int(
                    db.scalar(
                        select(func.count(Membership.id)).where(
                            Membership.crew_id == crew.id, Membership.left_at.is_(None)
                        )
                    )
                    or 0
                ),
            }
    stats = user_stats(db, user.id)
    return {
        **serialize_user(user),
        "is_admin": user.telegram_id in settings.admin_telegram_ids,
        "total_xp": total,
        "level": level.level,
        "level_xp": level.current,
        "level_span": level.span,
        "next_level_xp": level.next_threshold,
        "crew": crew_summary,
        "stats": stats,
        "achievements": build_achievements(stats),
    }


def serialize_public_profile(db: Session, user: User, settings: Settings) -> dict:
    total = user_total_xp(db, user.id)
    level = level_for_xp(total)
    membership = active_membership(db, user.id)
    crew_summary = None
    if membership is not None:
        crew = db.get(Crew, membership.crew_id)
        if crew is not None:
            crew_summary = {"id": crew.id, "name": crew.name}
    stats = user_stats(db, user.id)
    return {
        "id": user.id,
        "name": user.name,
        "avatar": user.avatar,
        "username": user.username,
        "total_xp": total,
        "level": level.level,
        "level_xp": level.current,
        "level_span": level.span,
        "next_level_xp": level.next_threshold,
        "crew": crew_summary,
        "stats": stats,
        "achievements": build_achievements(stats),
    }
