from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_db
from ..deps import get_current_user
from ..errors import AppError
from ..models import User
from ..serializers import serialize_public_profile
from ..timeutil import local_today

router = APIRouter()


@router.get("/users/search")
def search_users(
    q: str = Query(default="", max_length=40),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    needle = q.strip()
    if len(needle) < 2:
        return {"items": []}
    pattern = f"%{needle}%"
    rows = db.scalars(
        select(User)
        .where(
            User.id != user.id,
            User.name.is_not(None),
            or_(User.name.ilike(pattern), User.username.ilike(pattern)),
        )
        .order_by(User.id.asc())
        .limit(12)
    ).all()
    return {
        "items": [
            {
                "id": row.id,
                "name": row.name,
                "avatar": row.avatar,
                "username": row.username,
            }
            for row in rows
        ]
    }


@router.get("/users/{user_id}")
def get_user_profile(
    user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    target = db.get(User, user_id)
    if target is None:
        raise AppError(404, "user_not_found", "Foydalanuvchi topilmadi.")
    from ..duel_ops import resolve_due_duels

    if resolve_due_duels(db, local_today(settings.timezone), target.id):
        db.commit()
    return serialize_public_profile(db, target, settings)
