from __future__ import annotations

import hmac
import logging

from fastapi import APIRouter, Body, Depends, Header

from ..bot import BotApiError, handle_update
from ..config import Settings, get_settings
from ..errors import AppError

logger = logging.getLogger("davra.bot")
router = APIRouter()


@router.post("/telegram/webhook")
def telegram_webhook(
    update: dict = Body(...),
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> dict:
    if settings.webhook_secret:
        received = x_telegram_bot_api_secret_token or ""
        if not hmac.compare_digest(received, settings.webhook_secret):
            raise AppError(403, "forbidden", "Ruxsat yo'q.")
    if settings.bot_token:
        try:
            handle_update(update, settings)
        except BotApiError:
            logger.warning("Telegram webhook reply failed (method=%s)", "sendMessage")
    return {"ok": True}
