from __future__ import annotations

from fastapi import HTTPException


class AppError(HTTPException):
    """HTTP error with a machine-readable code and an Uzbek user-facing message."""

    def __init__(self, status_code: int, code: str, message: str, **extra) -> None:
        detail = {"code": code, "message": message}
        detail.update(extra)
        super().__init__(status_code=status_code, detail=detail)
