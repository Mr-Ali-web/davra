from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..crew_ops import leave_membership
from ..db import get_db
from ..deps import get_current_user
from ..models import Answer, Attempt, Challenge, Membership, Question, Report, User
from ..schemas import MeUpdateIn
from ..scoring import settle_due_social
from ..serializers import active_membership, serialize_profile
from ..text_filter import validate_avatar, validate_user_name
from ..timeutil import local_today, now_utc

router = APIRouter()


@router.get("/me")
def get_me(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    if settle_due_social(db, today, settings.social_min_participants):
        db.commit()
    return serialize_profile(db, user, settings)


@router.patch("/me")
def update_me(
    body: MeUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    if body.name is not None:
        user.name = validate_user_name(body.name)
    if body.avatar is not None:
        user.avatar = validate_avatar(body.avatar)
    if body.onboarded is not None:
        user.onboarded = body.onboarded
    db.commit()
    db.refresh(user)
    return serialize_profile(db, user, settings)


@router.delete("/me")
def delete_me(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    now = now_utc()
    memberships = db.scalars(
        select(Membership).where(Membership.user_id == user.id, Membership.left_at.is_(None))
    ).all()
    for membership in memberships:
        leave_membership(db, membership, now)
    attempt_ids = [
        row for row in db.scalars(select(Attempt.id).where(Attempt.user_id == user.id)).all()
    ]
    if attempt_ids:
        db.execute(delete(Answer).where(Answer.attempt_id.in_(attempt_ids)))
    db.execute(delete(Attempt).where(Attempt.user_id == user.id))
    db.execute(delete(Report).where(Report.user_id == user.id))
    db.execute(
        delete(Report).where(Report.target_type == "user", Report.target_id == user.id)
    )
    db.delete(user)
    db.commit()
    return {"ok": True}


@router.get("/me/history")
def my_history(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    if settle_due_social(db, today, settings.social_min_participants):
        db.commit()
    rows = db.execute(
        select(Attempt, Challenge)
        .join(Challenge, Challenge.id == Attempt.challenge_id)
        .where(Attempt.user_id == user.id)
        .order_by(Challenge.date.desc(), Attempt.id.desc())
        .limit(30)
    ).all()
    attempt_ids = [attempt.id for attempt, _ in rows]
    challenge_ids = sorted({challenge.id for _, challenge in rows})
    correct_counts = {}
    if attempt_ids:
        correct_counts = dict(
            db.execute(
                select(Answer.attempt_id, func.count(Answer.id))
                .where(
                    Answer.attempt_id.in_(attempt_ids),
                    Answer.is_correct.is_(True),
                    Answer.timed_out.is_(False),
                )
                .group_by(Answer.attempt_id)
            ).all()
        )
    totals = {}
    if challenge_ids:
        totals = dict(
            db.execute(
                select(Question.challenge_id, func.count(Question.id))
                .where(Question.challenge_id.in_(challenge_ids))
                .group_by(Question.challenge_id)
            ).all()
        )
    items = []
    for attempt, challenge in rows:
        if challenge.type == "brain":
            pending = False
            finished = attempt.finished_at is not None
        else:
            pending = challenge.status != "settled"
            finished = not pending
        items.append(
            {
                "attempt_id": attempt.id,
                "challenge_id": challenge.id,
                "type": challenge.type,
                "date": challenge.date.isoformat(),
                "xp": attempt.xp,
                "correct_count": int(correct_counts.get(attempt.id, 0)),
                "total_questions": int(totals.get(challenge.id, 0)),
                "answered_count": attempt.answered_count,
                "finished": finished,
                "pending": pending,
            }
        )
    return {"items": items}
