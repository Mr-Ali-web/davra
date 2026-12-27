from __future__ import annotations

import re

from .errors import AppError

AVATARS = ("🦊", "🐺", "🐯", "🦁", "🐼", "🐸", "🦄", "🐙", "🦅", "👾", "🔥", "⚡")

_NAME_CHARS = re.compile(r"^[0-9A-Za-zА-Яа-яЁёʻ'’\- ]+$")

_BLOCKED_STEMS = (
    # uzbek / kazakh
    "jalap",
    "qotoq",
    "kotak",
    "sikish",
    "sikam",
    "qunon",
    "gandon",
    "amcik",
    # russian
    "хуй",
    "хуя",
    "хуе",
    "пизд",
    "блят",
    "бляд",
    "бля",
    "ебал",
    "ебат",
    "еби",
    "ебу",
    "сука",
    "сучк",
    "мудак",
    "мудил",
    "залуп",
    "гандон",
    "долбо",
    "мраз",
    "пидор",
    "педик",
    "шлюх",
    "говно",
    "говн",
    "нацист",
    "гитлер",
    # latin
    "blyat",
    "blat",
    "pizd",
    "pizdec",
    "suka",
    "huy",
    "huilo",
    "fuck",
    "fuking",
    "sh1t",
    "shit",
    "bitch",
    "cunt",
    "dick",
    "cock",
    "pussy",
    "asshole",
    "whore",
    "slut",
    "porn",
    "sex",
    "hitler",
    "nazi",
    # impersonation
    "admin",
    "telegram",
    "support",
    "moderator",
    "davra_official",
)


def validate_crew_name(raw: str | None) -> str:
    name = " ".join((raw or "").split())
    if len(name) < 3:
        raise AppError(400, "name_too_short", "Crew nomi kamida 3 ta belgidan iborat bo'lsin.")
    if len(name) > 24:
        raise AppError(400, "name_too_long", "Crew nomi 24 ta belgidan oshmasin.")
    if not _NAME_CHARS.match(name):
        raise AppError(
            400,
            "name_invalid_chars",
            "Nomda faqat harflar, raqamlar, bo'sh joy va chiziqcha bo'lsin.",
        )
    if sum(1 for ch in name if ch.isalpha()) < 2:
        raise AppError(400, "name_invalid_chars", "Crew nomida kamida 2 ta harf bo'lsin.")
    flat = re.sub(r"[^0-9a-zа-яё]+", "", name.lower().replace("ё", "е").replace("ʻ", "").replace("'", ""))
    for stem in _BLOCKED_STEMS:
        if stem in flat:
            raise AppError(400, "name_not_allowed", "Bu nom qoidalarga mos emas. Boshqa nom tanlang.")
    return name


def validate_user_name(raw: str | None) -> str:
    name = " ".join((raw or "").split())
    if not name:
        raise AppError(400, "name_required", "Ismingizni kiriting.")
    if len(name) > 40:
        raise AppError(400, "name_too_long", "Ism 40 ta belgidan oshmasin.")
    if any(ord(ch) < 32 for ch in name):
        raise AppError(400, "name_invalid_chars", "Ismda noto'g'ri belgilar bor.")
    return name


def validate_avatar(raw: str | None) -> str:
    avatar = (raw or "").strip()
    if avatar not in AVATARS:
        raise AppError(400, "avatar_invalid", "Avatar ro'yxatdan tanlansin.")
    return avatar


def validate_report_reason(raw: str | None) -> str:
    reason = " ".join((raw or "").split())
    if len(reason) < 3:
        raise AppError(400, "reason_too_short", "Sababni batafsilroq yozing.")
    if len(reason) > 300:
        raise AppError(400, "reason_too_long", "Sabab 300 ta belgidan oshmasin.")
    return reason
