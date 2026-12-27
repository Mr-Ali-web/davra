from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..db import get_db
from ..deps import get_admin_user
from ..errors import AppError
from ..models import Attempt, Challenge, Crew, Report, User
from ..schemas import AdminResolveIn
from ..serializers import iso
from ..timeutil import local_today, now_utc

router = APIRouter()


@router.get("/admin/summary")
def admin_summary(
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    today = local_today(settings.timezone)
    return {
        "date": today.isoformat(),
        "users": int(db.scalar(select(func.count(User.id))) or 0),
        "active_crews": int(
            db.scalar(select(func.count(Crew.id)).where(Crew.is_active.is_(True))) or 0
        ),
        "attempts_today": int(
            db.scalar(
                select(func.count(Attempt.id))
                .join(Challenge, Challenge.id == Attempt.challenge_id)
                .where(Challenge.date == today)
            )
            or 0
        ),
        "open_reports": int(
            db.scalar(select(func.count(Report.id)).where(Report.status == "open")) or 0
        ),
        "flagged_attempts": int(
            db.scalar(select(func.count(Attempt.id)).where(Attempt.flagged.is_(True))) or 0
        ),
    }


@router.get("/admin/reports")
def admin_reports(
    status: str = Query(default="open"),
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
) -> dict:
    if status not in ("open", "resolved", "dismissed", "all"):
        raise AppError(400, "status_invalid", "Holat noto'g'ri.")
    stmt = select(Report, User).join(User, User.id == Report.user_id)
    if status != "all":
        stmt = stmt.where(Report.status == status)
    rows = db.execute(stmt.order_by(Report.created_at.desc()).limit(100)).all()
    crew_ids = {r.target_id for r, _ in rows if r.target_type == "crew"}
    user_ids = {r.target_id for r, _ in rows if r.target_type == "user"}
    crews = (
        {c.id: c for c in db.scalars(select(Crew).where(Crew.id.in_(crew_ids))).all()}
        if crew_ids
        else {}
    )
    users = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()}
        if user_ids
        else {}
    )
    items = []
    for report, reporter in rows:
        target = None
        if report.target_type == "crew" and report.target_id in crews:
            crew = crews[report.target_id]
            target = {
                "type": "crew",
                "id": crew.id,
                "name": crew.name,
                "is_active": crew.is_active,
            }
        elif report.target_type == "user" and report.target_id in users:
            target_user = users[report.target_id]
            target = {
                "type": "user",
                "id": target_user.id,
                "name": target_user.name,
                "telegram_id": target_user.telegram_id,
            }
        items.append(
            {
                "id": report.id,
                "target_type": report.target_type,
                "target_id": report.target_id,
                "target": target,
                "reason": report.reason,
                "status": report.status,
                "created_at": iso(report.created_at),
                "resolved_at": iso(report.resolved_at),
                "reporter": {
                    "id": reporter.id,
                    "name": reporter.name,
                    "telegram_id": reporter.telegram_id,
                },
            }
        )
    return {"reports": items}


@router.post("/admin/reports/{report_id}")
def resolve_report(
    report_id: int,
    body: AdminResolveIn,
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
) -> dict:
    report = db.get(Report, report_id)
    if report is None:
        raise AppError(404, "report_not_found", "Shikoyat topilmadi.")
    report.status = body.status
    report.resolved_at = now_utc()
    db.commit()
    return {"ok": True}


@router.get("/admin/flagged")
def admin_flagged(
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
) -> dict:
    rows = db.execute(
        select(Attempt, User, Challenge)
        .join(User, User.id == Attempt.user_id)
        .join(Challenge, Challenge.id == Attempt.challenge_id)
        .where(Attempt.flagged.is_(True))
        .order_by(Attempt.started_at.desc())
        .limit(50)
    ).all()
    return {
        "attempts": [
            {
                "attempt_id": attempt.id,
                "user": {
                    "id": user.id,
                    "name": user.name,
                    "telegram_id": user.telegram_id,
                },
                "challenge_id": challenge.id,
                "type": challenge.type,
                "date": challenge.date.isoformat(),
                "xp": attempt.xp,
                "reason": attempt.flag_reason,
                "started_at": iso(attempt.started_at),
                "finished_at": iso(attempt.finished_at),
            }
            for attempt, user, challenge in rows
        ]
    }
