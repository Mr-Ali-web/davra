from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import get_settings
from .db import get_engine, get_session_factory
from .models import Base
from .routers import admin, attempts, auth, bot_webhook, challenges, crews, duels, leaderboard, me, reports, users
from .seed import ensure_seed

logger = logging.getLogger("davra")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    Base.metadata.create_all(get_engine())
    session = get_session_factory()()
    try:
        ensure_seed(session, settings.timezone)
    except Exception:  # pragma: no cover - startup must not crash on seed issues
        logger.exception("Auto-seed failed")
        session.rollback()
    finally:
        session.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="DAVRA API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(_request: Request, exc: StarletteHTTPException):
        if isinstance(exc.detail, dict) and "code" in exc.detail:
            return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": {"code": "http_error", "message": str(exc.detail)}},
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, _exc: RequestValidationError):
        return JSONResponse(
            status_code=422,
            content={
                "detail": {
                    "code": "validation_error",
                    "message": "Yuborilgan ma'lumot noto'g'ri.",
                }
            },
        )

    @app.get("/health")
    def health() -> dict:
        return {"status": "ok"}

    for router in (
        auth.router,
        me.router,
        crews.router,
        challenges.router,
        attempts.router,
        leaderboard.router,
        duels.router,
        users.router,
        reports.router,
        admin.router,
        bot_webhook.router,
    ):
        app.include_router(router, prefix="/api")
    return app


app = create_app()
