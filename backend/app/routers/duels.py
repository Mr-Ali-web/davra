from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..achievements import user_stats
from ..config import Settings, get_settings
from ..db import get_db
from ..deps import get_current_user
from ..duel_ops import resolve_due_duels, resolve_duel
from ..errors import AppError
from ..models import Attempt, Challenge, Duel, Question, User, XpLedger
from ..schemas import DuelCreateIn
from ..scoring import level_for_xp, user_total_xp
from ..serializers import iso
from ..timeutil import local_today, now_utc

router = APIRouter()

MAX_PENDING_DUELS_PER_DAY = 10


def _user_brief(db: Session, user: User) -> dict:
    total = user_total_xp(db, user.id)
    return {
        "id": user.id,
        "name": user.name,
        "avatar": user.avatar,
        "username": user.username,
        "level": level_for_xp(total).level,
    }


def _attempt_for(db: Session, user_id: int, challenge_id: int) -> Attempt | None:
    return db.scalar(
        select(Attempt).where(Attempt.user_id == user_id, Attempt.challenge_id == challenge_id)
    )


def serialize_duel(db: Session, duel: Duel, user_id: int, today) -> dict:
    challenge = db.get(Challenge, duel.challenge_id)
    creator = db.get(User, duel.creator_id)
    opponent = db.get(User, duel.opponent_id)
    creator_attempt = _attempt_for(db, duel.creator_id, duel.challenge_id)
    opponent_attempt = _attempt_for(db, duel.opponent_id, duel.challenge_id)
    my_role = "creator" if user_id == duel.creator_id else "opponent"
    creator_finished = bool(creator_attempt and creator_attempt.finished_at is not None)
    opponent_finished = bool(opponent_attempt and opponent_attempt.finished_at is not None)
    my_finished = creator_finished if my_role == "creator" else opponent_finished
    their_finished = opponent_finished if my_role == "creator" else creator_finished
    my_xp = (creator_attempt.xp if my_role == "creator" else opponent_attempt.xp) if my_finished else None
    their_xp = None
    if duel.status in ("completed", "expired") and their_finished:
        their_xp = opponent_attempt.xp if my_role == "creator" else creator_attempt.xp
    result = None
    if duel.status == "completed":
        if duel.winner_id is None:
            result = "draw"
        elif duel.winner_id == user_id:
            result = "win"
        else:
            result = "loss"
    my_bonus = db.scalar(
        select(func.coalesce(func.sum(XpLedger.amount), 0)).where(
            XpLedger.user_id == user_id,
            XpLedger.ref_type == "duel",
            XpLedger.ref_id == duel.id,
        )
    )
    can_respond = duel.status == "pending" and user_id == duel.opponent_id
    same_day = challenge is not None and challenge.date == today
    return {
        "id": duel.id,
        "status": duel.status,
        "challenge_id": duel.challenge_id,
        "date": challenge.date.isoformat() if challenge else None,
        "theme": challenge.theme if challenge else None,
        "my_role": my_role,
        "creator": _user_brief(db, creator) if creator else None,
        "opponent": _user_brief(db, opponent) if opponent else None,
        "my_finished": my_finished,
        "opponent_finished": their_finished,
        "my_xp": my_xp,
        "opponent_xp": their_xp,
        "winner_id": duel.winner_id,
        "result": result,
        "xp_bonus": int(my_bonus or 0),
        "can_accept": can_respond and same_day,
        "can_decline": can_respond,
        "created_at": iso(duel.created_at),
        "accepted_at": iso(duel.accepted_at),
        "finished_at": iso(duel.finished_at),
    }


@router.post("/duels", status_code=201)
def create_duel(
    body: DuelCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    resolve_due_duels(db, today)
    opponent = db.get(User, body.opponent_id)
    if opponent is None:
        raise AppError(404, "user_not_found", "Foydalanuvchi topilmadi.")
    if opponent.id == user.id:
        raise AppError(400, "duel_self", "O'zingiz bilan duel o'ynay olmaysiz.")
    challenge = db.scalar(
        select(Challenge).where(Challenge.type == "brain", Challenge.date == today)
    )
    if challenge is None:
        raise AppError(404, "challenge_not_found", "Bugungi Brain Battle hali tayyor emas.")
    existing = db.scalar(
        select(Duel).where(
            Duel.challenge_id == challenge.id,
            Duel.status.in_(("pending", "accepted")),
            or_(
                (Duel.creator_id == user.id) & (Duel.opponent_id == opponent.id),
                (Duel.creator_id == opponent.id) & (Duel.opponent_id == user.id),
            ),
        )
    )
    if existing is not None:
        raise AppError(
            409,
            "duel_exists",
            "Bu raqib bilan bugun allaqachon duel bor.",
            duel_id=existing.id,
        )
    pending_today = db.scalar(
        select(func.count(Duel.id))
        .join(Challenge, Challenge.id == Duel.challenge_id)
        .where(
            Duel.creator_id == user.id,
            Duel.status == "pending",
            Challenge.date == today,
        )
    )
    if int(pending_today or 0) >= MAX_PENDING_DUELS_PER_DAY:
        raise AppError(409, "duel_limit", "Bugun uchun duel chaqiriqlari chegarasiga yetdingiz.")
    duel = Duel(challenge_id=challenge.id, creator_id=user.id, opponent_id=opponent.id, status="pending")
    db.add(duel)
    db.commit()
    db.refresh(duel)
    return serialize_duel(db, duel, user.id, today)


@router.get("/duels")
def list_duels(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    if resolve_due_duels(db, today, user.id):
        db.commit()
    duels = db.scalars(
        select(Duel)
        .where(or_(Duel.creator_id == user.id, Duel.opponent_id == user.id))
        .order_by(Duel.id.desc())
        .limit(60)
    ).all()
    incoming: list[dict] = []
    outgoing: list[dict] = []
    active: list[dict] = []
    history: list[dict] = []
    for duel in duels:
        item = serialize_duel(db, duel, user.id, today)
        if duel.status == "pending" and item["date"] == today.isoformat():
            (incoming if duel.opponent_id == user.id else outgoing).append(item)
        elif duel.status == "accepted":
            active.append(item)
        else:
            history.append(item)
    challenge = db.scalar(
        select(Challenge).where(Challenge.type == "brain", Challenge.date == today)
    )
    today_info = None
    if challenge is not None:
        attempt = _attempt_for(db, user.id, challenge.id)
        question_count = db.scalar(
            select(func.count(Question.id)).where(Question.challenge_id == challenge.id)
        )
        today_info = {
            "challenge_id": challenge.id,
            "theme": challenge.theme,
            "question_count": int(question_count or 0),
            "my_attempt": (
                {
                    "finished": attempt.finished_at is not None,
                    "xp": attempt.xp if attempt.finished_at is not None else None,
                }
                if attempt is not None
                else None
            ),
        }
    stats = user_stats(db, user.id)
    return {
        "today": today_info,
        "incoming": incoming,
        "outgoing": outgoing,
        "active": active,
        "history": history,
        "stats": {
            "duels_played": stats["duels_played"],
            "duels_won": stats["duels_won"],
            "duels_lost": stats["duels_lost"],
            "duels_drawn": stats["duels_drawn"],
        },
    }


def _get_participant_duel(db: Session, duel_id: int, user_id: int) -> Duel:
    duel = db.get(Duel, duel_id)
    if duel is None or user_id not in (duel.creator_id, duel.opponent_id):
        raise AppError(404, "duel_not_found", "Duel topilmadi.")
    return duel


@router.get("/duels/{duel_id}")
def get_duel(
    duel_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    duel = _get_participant_duel(db, duel_id, user.id)
    if resolve_duel(db, duel, today):
        db.commit()
    return serialize_duel(db, duel, user.id, today)


@router.post("/duels/{duel_id}/accept")
def accept_duel(
    duel_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    duel = _get_participant_duel(db, duel_id, user.id)
    if duel.opponent_id != user.id:
        raise AppError(403, "duel_not_opponent", "Bu duelni faqat chaqirilgan raqib qabul qiladi.")
    if duel.status != "pending":
        raise AppError(409, "duel_not_pending", "Bu duel allaqachon javob olgan.")
    challenge = db.get(Challenge, duel.challenge_id)
    if challenge is None or challenge.date != today:
        resolve_duel(db, duel, today)
        db.commit()
        raise AppError(409, "duel_expired", "Duel muddati tugagan.")
    duel.status = "accepted"
    duel.accepted_at = now_utc()
    resolve_duel(db, duel, today)
    db.commit()
    db.refresh(duel)
    return serialize_duel(db, duel, user.id, today)


@router.post("/duels/{duel_id}/decline")
def decline_duel(
    duel_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    today = local_today(get_settings().timezone)
    duel = _get_participant_duel(db, duel_id, user.id)
    if duel.opponent_id != user.id:
        raise AppError(403, "duel_not_opponent", "Bu duelni faqat chaqirilgan raqib rad etadi.")
    if duel.status != "pending":
        raise AppError(409, "duel_not_pending", "Bu duel allaqachon javob olgan.")
    duel.status = "declined"
    duel.finished_at = now_utc()
    db.commit()
    db.refresh(duel)
    return serialize_duel(db, duel, user.id, today)
