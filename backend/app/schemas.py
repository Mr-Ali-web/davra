from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class DevUserIn(BaseModel):
    id: int = Field(ge=1, le=2_000_000_000)
    name: str | None = Field(default=None, max_length=40)


class AuthIn(BaseModel):
    init_data: str | None = None
    dev_user: DevUserIn | None = None


class MeUpdateIn(BaseModel):
    name: str | None = Field(default=None, max_length=60)
    avatar: str | None = Field(default=None, max_length=16)
    onboarded: bool | None = None


class CrewCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class CrewJoinIn(BaseModel):
    invite_code: str = Field(min_length=3, max_length=20)


class AttemptCreateIn(BaseModel):
    challenge_id: int


class AnswerIn(BaseModel):
    question_id: int
    option: int | None = Field(default=None, ge=0, le=3)


class ReportIn(BaseModel):
    target_type: Literal["crew", "user"]
    target_id: int = Field(ge=1)
    reason: str = Field(min_length=1, max_length=400)


class AdminResolveIn(BaseModel):
    status: Literal["resolved", "dismissed"]


class DuelCreateIn(BaseModel):
    opponent_id: int = Field(ge=1)
