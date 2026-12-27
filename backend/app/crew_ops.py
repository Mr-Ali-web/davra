from __future__ import annotations

import secrets
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Crew, Membership

INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
INVITE_LENGTH = 8


def generate_invite_code(db: Session) -> str:
    for _ in range(20):
        code = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(INVITE_LENGTH))
        exists = db.scalar(select(Crew.id).where(Crew.invite_code == code))
        if exists is None:
            return code
    raise RuntimeError("could not generate unique invite code")


def leave_membership(db: Session, membership: Membership, now: datetime) -> Crew | None:
    """Mark a membership as left and hand over ownership / deactivate the crew if needed."""
    crew = db.get(Crew, membership.crew_id)
    membership.left_at = now
    db.flush()
    if crew is not None and crew.owner_id == membership.user_id:
        successor = db.scalar(
            select(Membership)
            .where(Membership.crew_id == crew.id, Membership.left_at.is_(None))
            .order_by(Membership.joined_at.asc(), Membership.id.asc())
            .limit(1)
        )
        if successor is not None:
            crew.owner_id = successor.user_id
        else:
            crew.owner_id = None
            crew.is_active = False
    return crew


def normalize_invite_code(raw: str) -> str:
    return "".join(ch for ch in (raw or "").upper() if ch.isalnum())
