from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Answer, Attempt, Challenge, Duel, Membership
from .scoring import level_for_xp, user_total_xp

ACHIEVEMENTS = (
    {"key": "first_battle", "title": "Birinchi qadam", "description": "Birinchi bellashuvni yakunlang", "icon": "flag", "target": 1},
    {"key": "sharpshooter", "title": "Aniq nishon", "description": "10 ta to'g'ri javob bering", "icon": "target", "target": 10},
    {"key": "brainiac", "title": "Aql ustasi", "description": "50 ta to'g'ri javob bering", "icon": "brain", "target": 50},
    {"key": "duelist", "title": "Duelchi", "description": "Birinchi duelni yakunlang", "icon": "swords", "target": 1},
    {"key": "champion", "title": "Chempion", "description": "Duelda g'alaba qozoning", "icon": "crown", "target": 1},
    {"key": "team_player", "title": "Jamoa a'zosi", "description": "Crew'ga qo'shiling", "icon": "users", "target": 1},
    {"key": "veteran", "title": "Veteran", "description": "7 kun bellashuvlarda qatnashing", "icon": "flame", "target": 7},
    {"key": "rising_star", "title": "Yulduz", "description": "5-darajaga yeting", "icon": "star", "target": 5},
)


def user_stats(db: Session, user_id: int) -> dict:
    battles = db.scalar(
        select(func.count(Attempt.id)).where(
            Attempt.user_id == user_id, Attempt.finished_at.is_not(None)
        )
    )
    correct = db.scalar(
        select(func.count(Answer.id))
        .join(Attempt, Attempt.id == Answer.attempt_id)
        .where(
            Attempt.user_id == user_id,
            Answer.is_correct.is_(True),
            Answer.timed_out.is_(False),
        )
    )
    active_days = db.scalar(
        select(func.count(func.distinct(Challenge.date)))
        .join(Attempt, Attempt.challenge_id == Challenge.id)
        .where(Attempt.user_id == user_id, Attempt.finished_at.is_not(None))
    )
    participant = (Duel.creator_id == user_id) | (Duel.opponent_id == user_id)
    duels_played = db.scalar(
        select(func.count(Duel.id)).where(Duel.status == "completed", participant)
    )
    duels_won = db.scalar(
        select(func.count(Duel.id)).where(Duel.status == "completed", Duel.winner_id == user_id)
    )
    duels_drawn = db.scalar(
        select(func.count(Duel.id)).where(
            Duel.status == "completed", Duel.winner_id.is_(None), participant
        )
    )
    in_crew = (
        db.scalar(
            select(Membership.id).where(
                Membership.user_id == user_id, Membership.left_at.is_(None)
            )
        )
        is not None
    )
    total_xp = user_total_xp(db, user_id)
    level = level_for_xp(total_xp).level
    return {
        "battles_played": int(battles or 0),
        "correct_answers": int(correct or 0),
        "active_days": int(active_days or 0),
        "duels_played": int(duels_played or 0),
        "duels_won": int(duels_won or 0),
        "duels_lost": int(duels_played or 0) - int(duels_won or 0) - int(duels_drawn or 0),
        "duels_drawn": int(duels_drawn or 0),
        "in_crew": in_crew,
        "level": level,
    }


def build_achievements(stats: dict) -> list[dict]:
    progress = {
        "first_battle": stats["battles_played"],
        "sharpshooter": stats["correct_answers"],
        "brainiac": stats["correct_answers"],
        "duelist": stats["duels_played"],
        "champion": stats["duels_won"],
        "team_player": 1 if stats["in_crew"] else 0,
        "veteran": stats["active_days"],
        "rising_star": stats["level"],
    }
    result = []
    for item in ACHIEVEMENTS:
        current = min(progress[item["key"]], item["target"])
        result.append(
            {
                "key": item["key"],
                "title": item["title"],
                "description": item["description"],
                "icon": item["icon"],
                "target": item["target"],
                "progress": current,
                "unlocked": current >= item["target"],
            }
        )
    return result
