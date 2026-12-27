from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..crew_ops import generate_invite_code, leave_membership, normalize_invite_code
from ..db import get_db
from ..deps import get_current_user
from ..errors import AppError
from ..models import Crew, Membership, User
from ..schemas import CrewCreateIn, CrewJoinIn
from ..serializers import active_membership, serialize_crew
from ..text_filter import validate_crew_name
from ..timeutil import local_today, now_utc

router = APIRouter()


def _crew_response(db: Session, crew: Crew, settings: Settings) -> dict:
    return {"crew": serialize_crew(db, crew, settings, local_today(settings.timezone))}


@router.get("/crews/me")
def my_crew(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    membership = active_membership(db, user.id)
    if membership is None:
        return {"crew": None}
    crew = db.get(Crew, membership.crew_id)
    if crew is None:
        return {"crew": None}
    return _crew_response(db, crew, settings)


@router.post("/crews", status_code=201)
def create_crew(
    body: CrewCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    name = validate_crew_name(body.name)
    now = now_utc()
    current = active_membership(db, user.id)
    if current is not None:
        leave_membership(db, current, now)
    crew = Crew(
        name=name,
        owner_id=user.id,
        invite_code=generate_invite_code(db),
        is_active=True,
        created_at=now,
    )
    db.add(crew)
    db.flush()
    db.add(Membership(user_id=user.id, crew_id=crew.id, joined_at=now))
    db.commit()
    return _crew_response(db, crew, settings)


@router.post("/crews/join")
def join_crew(
    body: CrewJoinIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    code = normalize_invite_code(body.invite_code)
    if len(code) < 4:
        raise AppError(400, "invite_code_invalid", "Taklif kodi noto'g'ri.")
    crew = db.scalar(
        select(Crew).where(Crew.invite_code == code, Crew.is_active.is_(True))
    )
    if crew is None:
        raise AppError(404, "crew_not_found", "Bunday taklif kodi topilmadi.")
    current = active_membership(db, user.id)
    if current is not None and current.crew_id == crew.id:
        return {**_crew_response(db, crew, settings), "joined": False}
    member_count = int(
        db.scalar(
            select(func.count(Membership.id)).where(
                Membership.crew_id == crew.id, Membership.left_at.is_(None)
            )
        )
        or 0
    )
    if member_count >= settings.crew_max_members:
        raise AppError(
            409,
            "crew_full",
            f"Jamoa to'lgan (maksimum {settings.crew_max_members} kishi). Boshqa jamoaga qo'shiling.",
        )
    now = now_utc()
    if current is not None:
        leave_membership(db, current, now)
    db.add(Membership(user_id=user.id, crew_id=crew.id, joined_at=now))
    db.commit()
    return {**_crew_response(db, crew, settings), "joined": True}


@router.post("/crews/leave")
def leave_crew(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    current = active_membership(db, user.id)
    if current is None:
        raise AppError(404, "no_crew", "Siz hech qanday crew'da emassiz.")
    leave_membership(db, current, now_utc())
    db.commit()
    return {"ok": True}
