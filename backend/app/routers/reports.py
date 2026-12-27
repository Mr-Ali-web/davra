from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import get_current_user
from ..errors import AppError
from ..models import Crew, Report, User
from ..schemas import ReportIn
from ..text_filter import validate_report_reason

router = APIRouter()


@router.post("/reports", status_code=201)
def create_report(
    body: ReportIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    reason = validate_report_reason(body.reason)
    if body.target_type == "crew":
        target = db.get(Crew, body.target_id)
        if target is None:
            raise AppError(404, "target_not_found", "Shikoyat qilingan jamoa topilmadi.")
        if target.owner_id == user.id:
            raise AppError(400, "report_self", "O'z jamoangiz ustidan shikoyat qila olmaysiz.")
    else:
        target = db.get(User, body.target_id)
        if target is None:
            raise AppError(404, "target_not_found", "Foydalanuvchi topilmadi.")
        if target.id == user.id:
            raise AppError(400, "report_self", "O'zingiz ustidan shikoyat qila olmaysiz.")
    duplicate = db.scalar(
        select(Report.id).where(
            Report.user_id == user.id,
            Report.target_type == body.target_type,
            Report.target_id == body.target_id,
            Report.status == "open",
        )
    )
    if duplicate is not None:
        raise AppError(
            409, "already_reported", "Siz bu haqda allaqachon shikoyat yuborgansiz. Tekshiramiz."
        )
    report = Report(
        user_id=user.id,
        target_type=body.target_type,
        target_id=body.target_id,
        reason=reason,
        status="open",
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {"ok": True, "id": report.id}
