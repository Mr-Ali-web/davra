from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_db
from ..deps import get_current_user
from ..duel_ops import resolve_due_duels
from ..errors import AppError
from ..models import Answer, Attempt, Challenge, Crew, Question, User
from ..schemas import AnswerIn, AttemptCreateIn
from ..scoring import (
    BRAIN_CORRECT_XP,
    BRAIN_SPEED_BONUS_PER_SECOND,
    crew_today_xp,
    settle_due_social,
    weekly_board,
)
from ..serializers import active_membership, iso
from ..timeutil import local_today, now_utc, week_bounds
from .challenges import (
    brain_expires_at,
    brain_questions,
    question_public,
    social_participants,
)

router = APIRouter()

OVERALL_GRACE_SECONDS = 5  # network grace on the whole 75-second attempt
SUSPICIOUS_FINISH_SECONDS = 6.0


def _crew_result(
    db: Session, attempt: Attempt, settings: Settings, today, current_crew_id: int | None
) -> dict | None:
    if attempt.crew_id is None:
        return None
    crew = db.get(Crew, attempt.crew_id)
    if crew is None:
        return None
    monday, _ = week_bounds(today)
    board = weekly_board(db, monday)
    mine = next((c for c in board if c["crew_id"] == crew.id), None)
    rank = mine["rank"] if mine else None
    before_board = weekly_board(db, monday, exclude_attempt_id=attempt.id)
    before = next((c for c in before_board if c["crew_id"] == crew.id), None)
    if rank is None:
        prev_rank = None
    elif before is not None:
        prev_rank = before["rank"]
    else:
        prev_rank = len(before_board) + 1
    rank_delta = (prev_rank - rank) if (prev_rank is not None and rank is not None) else 0
    return {
        "id": crew.id,
        "name": crew.name,
        "rank": rank,
        "prev_rank": prev_rank,
        "rank_delta": rank_delta,
        "weekly_xp": mine["weekly_xp"] if mine else 0,
        "days_participated": mine["days_participated"] if mine else 0,
        "today_xp": crew_today_xp(db, crew.id, today),
        "is_current_crew": crew.id == current_crew_id,
    }


@router.post("/attempts", status_code=201)
def create_attempt(
    body: AttemptCreateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    now = now_utc()
    today = local_today(settings.timezone, now)
    challenge = db.get(Challenge, body.challenge_id)
    if challenge is None:
        raise AppError(404, "challenge_not_found", "Challenge topilmadi.")
    if challenge.date != today:
        raise AppError(409, "challenge_not_today", "Bu challenge faqat o'z kunida o'ynaladi.")
    existing = db.scalar(
        select(Attempt).where(
            Attempt.user_id == user.id, Attempt.challenge_id == challenge.id
        )
    )
    if existing is not None:
        raise AppError(
            409,
            "already_attempted",
            "Siz bu challenge'da allaqachon qatnashgansiz.",
            attempt_id=existing.id,
        )
    membership = active_membership(db, user.id)
    crew_id = membership.crew_id if membership is not None else None
    if challenge.type == "social" and crew_id is None:
        raise AppError(
            400,
            "crew_required",
            "Social Battle uchun avval crew tuzing yoki jamoaga qo'shiling.",
        )
    questions = brain_questions(db, challenge.id)
    if not questions:
        raise AppError(404, "challenge_empty", "Bu challenge uchun savollar hali qo'shilmagan.")

    attempt = Attempt(
        user_id=user.id,
        challenge_id=challenge.id,
        crew_id=crew_id,
        started_at=now,
        next_question_at=now,
        xp=0,
        answered_count=0,
    )
    db.add(attempt)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.scalar(
            select(Attempt).where(
                Attempt.user_id == user.id, Attempt.challenge_id == challenge.id
            )
        )
        if existing is None:
            raise
        raise AppError(
            409,
            "already_attempted",
            "Siz bu challenge'da allaqachon qatnashgansiz.",
            attempt_id=existing.id,
        )
    db.refresh(attempt)

    if challenge.type == "brain":
        return {
            "attempt_id": attempt.id,
            "challenge_id": challenge.id,
            "type": "brain",
            "started_at": iso(attempt.started_at),
            "expires_at": iso(brain_expires_at(attempt, settings)),
            "question_seconds": settings.brain_question_seconds,
            "total_questions": len(questions),
            "question": question_public(questions[0]),
        }
    return {
        "attempt_id": attempt.id,
        "challenge_id": challenge.id,
        "type": "social",
        "total_questions": 1,
        "question": question_public(questions[0]),
    }


@router.post("/attempts/{attempt_id}/answers")
def submit_answer(
    attempt_id: int,
    body: AnswerIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    now = now_utc()
    attempt = db.get(Attempt, attempt_id)
    if attempt is None or attempt.user_id != user.id:
        raise AppError(404, "attempt_not_found", "Urinish topilmadi.")
    challenge = db.get(Challenge, attempt.challenge_id)
    question = db.get(Question, body.question_id)
    if challenge is None or question is None or question.challenge_id != challenge.id:
        raise AppError(400, "question_invalid", "Savol topilmadi.")
    if challenge.type == "social":
        return _answer_social(db, attempt, challenge, question, body.option, settings, now)
    return _answer_brain(db, attempt, challenge, question, body.option, settings, now)


def _answer_brain(
    db: Session,
    attempt: Attempt,
    challenge: Challenge,
    question: Question,
    option: int | None,
    settings: Settings,
    now,
) -> dict:
    if attempt.finished_at is not None:
        raise AppError(
            409, "attempt_finished", "Bu urinish allaqachon yakunlangan.", attempt_id=attempt.id
        )
    questions = brain_questions(db, challenge.id)
    total = len(questions)
    expires_at = brain_expires_at(attempt, settings)

    already = db.scalar(
        select(Answer.id).where(
            Answer.attempt_id == attempt.id, Answer.question_id == question.id
        )
    )
    if already is not None:
        raise AppError(409, "already_answered", "Bu savolga allaqachon javob bergansiz.")
    if attempt.answered_count >= total:
        attempt.finished_at = now
        db.commit()
        raise AppError(
            409, "attempt_finished", "Bu urinish allaqachon yakunlangan.", attempt_id=attempt.id
        )
    expected = questions[attempt.answered_count]
    if expected.id != question.id:
        raise AppError(
            409,
            "wrong_sequence",
            "Savol tartibi noto'g'ri. Sahifani yangilab, qolgan savolni davom ettiring.",
            expected_question_id=expected.id,
        )
    if now > expires_at + timedelta(seconds=OVERALL_GRACE_SECONDS):
        attempt.finished_at = expires_at
        db.commit()
        raise AppError(
            409, "attempt_expired", "Vaqt tugadi. Urinish yakunlandi.", attempt_id=attempt.id
        )

    limit = float(settings.brain_question_seconds)
    q_start = attempt.next_question_at
    elapsed = max(0.0, (now - q_start).total_seconds())
    # option=None means the client timer ran out: recorded as a timed-out, unanswered question
    timed_out = option is None or elapsed > limit
    is_correct = (
        option is not None
        and question.correct_option is not None
        and option == question.correct_option
    )

    bonus_seconds = 0
    xp = 0
    if is_correct and not timed_out:
        bonus_seconds = int(limit - elapsed)  # remaining full seconds
        xp = BRAIN_CORRECT_XP + BRAIN_SPEED_BONUS_PER_SECOND * max(0, bonus_seconds)

    answer = Answer(
        attempt_id=attempt.id,
        question_id=question.id,
        option=option,
        is_correct=is_correct,
        xp=xp,
        elapsed_ms=int(elapsed * 1000),
        timed_out=timed_out,
        answered_at=now,
    )
    db.add(answer)
    attempt.xp += xp
    attempt.answered_count += 1
    if elapsed > limit:
        attempt.next_question_at = q_start + timedelta(seconds=limit)
    else:
        attempt.next_question_at = now

    finished = attempt.answered_count >= total
    if finished:
        attempt.finished_at = now
        duration = (now - attempt.started_at).total_seconds()
        if duration < SUSPICIOUS_FINISH_SECONDS:
            attempt.flagged = True
            attempt.flag_reason = "too_fast"
    db.commit()
    if finished:
        if resolve_due_duels(db, local_today(settings.timezone, now), attempt.user_id):
            db.commit()

    next_question = (
        question_public(questions[attempt.answered_count]) if not finished else None
    )
    return {
        "accepted": True,
        "correct": is_correct and not timed_out,
        "is_correct": is_correct,
        "timed_out": timed_out,
        "correct_option": question.correct_option,
        "chosen_option": option,
        "question_seconds": settings.brain_question_seconds,
        "xp": xp,
        "bonus_seconds": bonus_seconds,
        "elapsed_ms": answer.elapsed_ms,
        "question_id": question.id,
        "answered_count": attempt.answered_count,
        "total_questions": total,
        "next_question": next_question,
        "finished": finished,
        "total_xp": attempt.xp,
        "expires_at": iso(expires_at),
    }


def _answer_social(
    db: Session,
    attempt: Attempt,
    challenge: Challenge,
    question: Question,
    option: int | None,
    settings: Settings,
    now,
) -> dict:
    if option is None:
        raise AppError(400, "option_required", "Javob variantini tanlang.")
    today = local_today(settings.timezone, now)
    if challenge.date != today:
        raise AppError(409, "challenge_not_today", "Bu challenge faqat o'z kunida o'ynaladi.")
    if attempt.finished_at is not None or attempt.answered_count >= 1:
        raise AppError(
            409, "already_answered", "Siz bu savolga allaqachon javob bergansiz.", attempt_id=attempt.id
        )
    elapsed_ms = int(max(0.0, (now - attempt.started_at).total_seconds()) * 1000)
    db.add(
        Answer(
            attempt_id=attempt.id,
            question_id=question.id,
            option=option,
            is_correct=False,
            xp=0,
            elapsed_ms=elapsed_ms,
            timed_out=False,
            answered_at=now,
        )
    )
    attempt.answered_count = 1
    attempt.finished_at = now
    db.commit()
    participants = social_participants(db, challenge.id, attempt.crew_id)
    return {
        "accepted": True,
        "hidden": True,
        "finished": True,
        "total_xp": attempt.xp,
        "participants": participants,
        "needed": settings.social_min_participants,
        "crew_id": attempt.crew_id,
    }


@router.get("/attempts/{attempt_id}")
def get_attempt(
    attempt_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    attempt = db.get(Attempt, attempt_id)
    if attempt is None or attempt.user_id != user.id:
        raise AppError(404, "attempt_not_found", "Urinish topilmadi.")
    today = local_today(settings.timezone)
    if settle_due_social(db, today, settings.social_min_participants):
        db.commit()
        db.refresh(attempt)
    challenge = db.get(Challenge, attempt.challenge_id)
    membership = active_membership(db, user.id)
    current_crew_id = membership.crew_id if membership is not None else None
    crew_result = _crew_result(db, attempt, settings, today, current_crew_id)
    base = {
        "attempt_id": attempt.id,
        "challenge_id": challenge.id,
        "date": challenge.date.isoformat(),
        "xp": attempt.xp,
        "crew": crew_result,
    }

    if challenge.type == "brain":
        questions = brain_questions(db, challenge.id)
        answers = {
            a.question_id: a
            for a in db.scalars(select(Answer).where(Answer.attempt_id == attempt.id)).all()
        }
        now = now_utc()
        expires_at = brain_expires_at(attempt, settings)
        finished = attempt.finished_at is not None
        expired = not finished and now > expires_at
        in_progress = not finished and not expired
        question_seconds = settings.brain_question_seconds
        items = []
        for question in questions:
            answer = answers.get(question.id)
            # while the attempt is still running, never reveal answers for upcoming questions
            correct_option = question.correct_option
            if in_progress and answer is None:
                correct_option = None
            items.append(
                {
                    "question_id": question.id,
                    "position": question.position,
                    "text": question.text,
                    "options": list(question.options),
                    "correct_option": correct_option,
                    "answered": answer is not None,
                    "chosen_option": answer.option if answer is not None else None,
                    "is_correct": bool(answer and answer.is_correct),
                    "timed_out": bool(answer and answer.timed_out),
                    "xp": answer.xp if answer is not None else 0,
                    "elapsed_ms": answer.elapsed_ms if answer is not None else None,
                }
            )
        correct_count = sum(1 for it in items if it["is_correct"] and not it["timed_out"])
        next_question_id = None
        remaining_question_seconds = 0
        if in_progress and attempt.answered_count < len(questions):
            next_question_id = questions[attempt.answered_count].id
            window_end = attempt.next_question_at + timedelta(seconds=question_seconds)
            remaining_question_seconds = max(0, int((window_end - now).total_seconds()))
        return {
            **base,
            "type": "brain",
            "total_questions": len(questions),
            "correct_count": correct_count,
            "answered_count": attempt.answered_count,
            "finished": finished,
            "expired": expired,
            "in_progress": in_progress,
            "flagged": attempt.flagged,
            "finished_at": iso(attempt.finished_at),
            "expires_at": iso(expires_at),
            "question_seconds": question_seconds,
            "next_question_id": next_question_id,
            "remaining_question_seconds": remaining_question_seconds,
            "remaining_seconds": max(0, int((expires_at - now).total_seconds())),
            "answers": items,
        }

    questions = brain_questions(db, challenge.id)
    question = questions[0] if questions else None
    answer = None
    if question is not None:
        answer = db.scalar(
            select(Answer).where(
                Answer.attempt_id == attempt.id, Answer.question_id == question.id
            )
        )
    revealed = challenge.status == "settled"
    option_counts: list[dict] = []
    majority_option = None
    tie = False
    participants = 0
    if attempt.crew_id is not None:
        rows = db.execute(
            select(Answer.option, func.count(Answer.id))
            .select_from(Answer)
            .join(Attempt, Attempt.id == Answer.attempt_id)
            .where(
                Attempt.challenge_id == challenge.id, Attempt.crew_id == attempt.crew_id
            )
            .group_by(Answer.option)
        ).all()
        counts = sorted(((int(opt), int(cnt)) for opt, cnt in rows), key=lambda kv: -kv[1])
        participants = sum(cnt for _, cnt in counts)
        if counts:
            majority_option = counts[0][0]
            if len(counts) > 1 and counts[0][1] == counts[1][1]:
                tie = True
                majority_option = None
        if revealed:
            option_counts = [{"option": opt, "count": cnt} for opt, cnt in counts]
    return {
        **base,
        "type": "social",
        "question": question_public(question) if question is not None else None,
        "answered": answer is not None,
        "answer_option": answer.option if answer is not None else None,
        "revealed": revealed,
        "majority_option": majority_option if revealed else None,
        "tie": tie and revealed,
        "participants": participants,
        "needed": settings.social_min_participants,
        "option_counts": option_counts,
        "finished": revealed and answer is not None,
    }
