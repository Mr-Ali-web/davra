from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_db
from ..deps import get_current_user
from ..models import Answer, Attempt, Challenge, Question, User
from ..scoring import settle_due_social
from ..serializers import iso
from ..timeutil import local_today, now_utc

router = APIRouter()


def question_public(question: Question) -> dict:
    return {
        "id": question.id,
        "position": question.position,
        "text": question.text,
        "options": list(question.options),
    }


def brain_questions(db: Session, challenge_id: int) -> list[Question]:
    return list(
        db.scalars(
            select(Question)
            .where(Question.challenge_id == challenge_id)
            .order_by(Question.position.asc(), Question.id.asc())
        ).all()
    )


def brain_expires_at(attempt: Attempt, settings: Settings):
    total_seconds = settings.brain_question_seconds * settings.brain_questions_per_day
    return attempt.started_at + timedelta(seconds=total_seconds)


def social_participants(db: Session, challenge_id: int, crew_id: int | None) -> int:
    if crew_id is None:
        return 0
    count = db.scalar(
        select(func.count(Answer.id))
        .select_from(Answer)
        .join(Attempt, Attempt.id == Answer.attempt_id)
        .where(Attempt.challenge_id == challenge_id, Attempt.crew_id == crew_id)
    )
    return int(count or 0)


def _brain_attempt_summary(db: Session, attempt: Attempt, total: int, settings: Settings) -> dict:
    expires_at = brain_expires_at(attempt, settings)
    now = now_utc()
    finished = attempt.finished_at is not None
    if not finished and now > expires_at:
        status = "expired"
        remaining = 0
    elif finished:
        status = "finished"
        remaining = 0
    else:
        status = "in_progress"
        remaining = max(0, int((expires_at - now).total_seconds()))
    correct = int(
        db.scalar(
            select(func.count(Answer.id)).where(
                Answer.attempt_id == attempt.id,
                Answer.is_correct.is_(True),
                Answer.timed_out.is_(False),
            )
        )
        or 0
    )
    return {
        "id": attempt.id,
        "status": status,
        "xp": attempt.xp,
        "answered_count": attempt.answered_count,
        "correct_count": correct,
        "total_questions": total,
        "remaining_seconds": remaining,
        "expires_at": iso(expires_at),
    }


@router.get("/challenges/today")
def today_challenges(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    if settle_due_social(db, today, settings.social_min_participants):
        db.commit()

    brain = db.scalar(
        select(Challenge).where(Challenge.type == "brain", Challenge.date == today)
    )
    social = db.scalar(
        select(Challenge).where(Challenge.type == "social", Challenge.date == today)
    )

    brain_payload = None
    if brain is not None:
        questions = brain_questions(db, brain.id)
        attempt = db.scalar(
            select(Attempt).where(
                Attempt.user_id == user.id, Attempt.challenge_id == brain.id
            )
        )
        brain_payload = {
            "challenge_id": brain.id,
            "theme": brain.theme,
            "total_questions": len(questions),
            "questions": [question_public(q) for q in questions],
            "attempt": (
                _brain_attempt_summary(db, attempt, len(questions), settings)
                if attempt is not None
                else None
            ),
        }

    social_payload = None
    if social is not None:
        questions = brain_questions(db, social.id)
        question = questions[0] if questions else None
        attempt = db.scalar(
            select(Attempt).where(
                Attempt.user_id == user.id, Attempt.challenge_id == social.id
            )
        )
        attempt_payload = None
        if attempt is not None and question is not None:
            answer = db.scalar(
                select(Answer).where(
                    Answer.attempt_id == attempt.id, Answer.question_id == question.id
                )
            )
            participants = social_participants(db, social.id, attempt.crew_id)
            attempt_payload = {
                "id": attempt.id,
                "answered": answer is not None,
                "option": answer.option if answer is not None else None,
                "xp": attempt.xp,
                "revealed": False,
                "participants": participants,
                "needed": settings.social_min_participants,
            }
        social_payload = {
            "challenge_id": social.id,
            "theme": social.theme,
            "question": question_public(question) if question is not None else None,
            "attempt": attempt_payload,
        }

    return {
        "date": today.isoformat(),
        "server_time": now_utc().isoformat(),
        "brain": brain_payload,
        "social": social_payload,
    }
