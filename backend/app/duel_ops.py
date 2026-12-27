from __future__ import annotations

from datetime import date

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .models import Attempt, Challenge, Duel, XpLedger
from .timeutil import now_utc

DUEL_PARTICIPATE_XP = 3
DUEL_WIN_XP = 8


def award_xp(db: Session, user_id: int, amount: int, reason: str, ref_type: str, ref_id: int) -> bool:
    """Add an XP ledger entry once; returns False when it already existed."""
    existing = db.scalar(
        select(XpLedger.id).where(
            XpLedger.user_id == user_id,
            XpLedger.reason == reason,
            XpLedger.ref_type == ref_type,
            XpLedger.ref_id == ref_id,
        )
    )
    if existing is not None:
        return False
    db.add(XpLedger(user_id=user_id, amount=amount, reason=reason, ref_type=ref_type, ref_id=ref_id))
    db.flush()
    return True


def _finished_attempt(db: Session, user_id: int, challenge_id: int) -> Attempt | None:
    attempt = db.scalar(
        select(Attempt).where(Attempt.user_id == user_id, Attempt.challenge_id == challenge_id)
    )
    if attempt is None or attempt.finished_at is None:
        return None
    return attempt


def resolve_duel(db: Session, duel: Duel, today: date) -> bool:
    """Settle an accepted duel once both players finished, or expire it after its day."""
    if duel.status not in ("pending", "accepted"):
        return False
    challenge = db.get(Challenge, duel.challenge_id)
    if challenge is None:
        duel.status = "expired"
        duel.finished_at = now_utc()
        return True
    creator = _finished_attempt(db, duel.creator_id, duel.challenge_id)
    opponent = _finished_attempt(db, duel.opponent_id, duel.challenge_id)
    if duel.status == "accepted" and creator is not None and opponent is not None:
        duel.status = "completed"
        duel.finished_at = now_utc()
        if creator.xp != opponent.xp:
            duel.winner_id = duel.creator_id if creator.xp > opponent.xp else duel.opponent_id
        award_xp(db, duel.creator_id, DUEL_PARTICIPATE_XP, "duel_played", "duel", duel.id)
        award_xp(db, duel.opponent_id, DUEL_PARTICIPATE_XP, "duel_played", "duel", duel.id)
        if duel.winner_id is not None:
            award_xp(db, duel.winner_id, DUEL_WIN_XP, "duel_win", "duel", duel.id)
        return True
    if challenge.date < today:
        duel.status = "expired"
        duel.finished_at = now_utc()
        if creator is not None:
            award_xp(db, duel.creator_id, DUEL_PARTICIPATE_XP, "duel_played", "duel", duel.id)
        if opponent is not None:
            award_xp(db, duel.opponent_id, DUEL_PARTICIPATE_XP, "duel_played", "duel", duel.id)
        return True
    return False


def resolve_due_duels(db: Session, today: date, user_id: int | None = None) -> int:
    stmt = select(Duel).where(Duel.status.in_(("pending", "accepted")))
    if user_id is not None:
        stmt = stmt.where(or_(Duel.creator_id == user_id, Duel.opponent_id == user_id))
    changed = 0
    for duel in db.scalars(stmt).all():
        if resolve_duel(db, duel, today):
            changed += 1
    return changed
