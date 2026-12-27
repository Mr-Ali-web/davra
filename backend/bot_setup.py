"""Configure the DAVRA Telegram bot (commands, menu button, webhook).

The bot token is read from the environment/Vault — never pass it on the command line.
Recognised variable names: DAVRA_API, DAVRA_BOT_TOKEN, DAVAR_API, DAVRA_API_TOKEN, ...

Usage:
    uv run python bot_setup.py me
    uv run python bot_setup.py setup --web-app-url https://davra.vercel.app
    uv run python bot_setup.py setup --web-app-url https://davra.vercel.app \
        --webhook-url https://davra-api.onrender.com/api/telegram/webhook
    uv run python bot_setup.py profile
    uv run python bot_setup.py delete-webhook
"""

from __future__ import annotations

import argparse
import json
import secrets
import sys
from pathlib import Path

from app.bot import BotApiError, call_bot_api
from app.config import get_settings

COMMANDS = [
    {"command": "start", "description": "DAVRA'ni ochish"},
    {"command": "app", "description": "Ilovani qayta ochish"},
    {"command": "help", "description": "Yordam"},
]

MENU_TEXT = "DAVRA — har kuni o'yna, jamoa bo'lib g'alaba qozon!"

DESCRIPTION = (
    "DAVRA — do'stlaringiz bilan har kuni o'ynaydigan bellashuv o'yini.\n\n"
    "🎯 Har kuni yangi savollar va vazifalar\n"
    "⚡ Brain Battle — mantiq va tezlik bellashuvi\n"
    "🤝 Social Battle — do'stlar bilan jonli duel\n"
    "👥 Jamoa tuzib, birgalikda XP to'plang\n"
    "🏆 Reytingda birinchi bo'ling\n\n"
    "Ilovani ochish uchun «DAVRA'ni ochish» tugmasini bosing yoki /app yuboring."
)

PHOTO_PATH = Path(__file__).resolve().parent.parent / "public" / "generated" / "davra-bot.jpg"


def _token() -> tuple[str, str]:
    settings = get_settings()
    if not settings.bot_token:
        print(
            "Bot tokeni topilmadi. Vault'da DAVRA_API (yoki DAVRA_BOT_TOKEN) nomi bilan saqlang.",
            file=sys.stderr,
        )
        sys.exit(2)
    return settings.bot_token, settings.bot_token_env or "?"


def cmd_me(_args: argparse.Namespace) -> None:
    token, env_name = _token()
    me = call_bot_api(token, "getMe")
    print(
        json.dumps(
            {
                "id": me.get("id"),
                "username": me.get("username"),
                "first_name": me.get("first_name"),
                "can_join_groups": me.get("can_join_groups"),
                "env": env_name,
            },
            ensure_ascii=False,
        )
    )


def apply_profile(token: str, photo_path: Path | None = None) -> dict:
    call_bot_api(token, "setMyDescription", {"description": DESCRIPTION})
    call_bot_api(token, "setMyShortDescription", {"short_description": MENU_TEXT})
    result: dict = {"description": "set", "short_description": "set"}
    path = photo_path or PHOTO_PATH
    if path.is_file():
        call_bot_api(
            token,
            "setMyProfilePhoto",
            {"photo": {"type": "static", "photo": "attach://profile_photo"}},
            files={"profile_photo": (path.name, path.read_bytes(), "image/jpeg")},
            timeout=30.0,
        )
        result["photo"] = path.name
    else:
        result["photo"] = f"skipped (not found: {path})"
    return result


def cmd_profile(args: argparse.Namespace) -> None:
    token, env_name = _token()
    photo_path = Path(args.photo) if args.photo else None
    result = {"env": env_name, **apply_profile(token, photo_path)}
    print(json.dumps(result, ensure_ascii=False, indent=2))


def cmd_setup(args: argparse.Namespace) -> None:
    token, env_name = _token()
    me = call_bot_api(token, "getMe")
    username = me.get("username")
    web_app_url = (args.web_app_url or get_settings().web_app_url or "").strip().rstrip("/")
    result: dict = {"bot": username, "env": env_name}

    call_bot_api(token, "setMyCommands", {"commands": COMMANDS})
    result["commands"] = [c["command"] for c in COMMANDS]

    result.update(apply_profile(token, Path(args.photo) if args.photo else None))

    if web_app_url:
        call_bot_api(
            token,
            "setChatMenuButton",
            {"menu_button": {"type": "web_app", "text": "DAVRA'ni ochish", "web_app": {"url": web_app_url}}},
        )
        result["menu_button"] = web_app_url
    else:
        result["menu_button"] = "skipped (no --web-app-url / WEB_APP_URL)"

    if args.webhook_url:
        secret = args.webhook_secret or secrets.token_hex(24)
        call_bot_api(
            token,
            "setWebhook",
            {
                "url": args.webhook_url,
                "secret_token": secret,
                "allowed_updates": ["message"],
            },
        )
        result["webhook"] = args.webhook_url
        result["webhook_secret"] = secret
        print("WEBHOOK_SECRET=%s (set TELEGRAM_WEBHOOK_SECRET on the server)" % secret, file=sys.stderr)
    print(json.dumps(result, ensure_ascii=False, indent=2))


def cmd_delete_webhook(_args: argparse.Namespace) -> None:
    token, _ = _token()
    call_bot_api(token, "deleteWebhook", {"drop_pending_updates": True})
    print("Webhook o'chirildi.")


def main() -> None:
    parser = argparse.ArgumentParser(description="DAVRA bot setup")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("me", help="Bot ma'lumotlarini ko'rsatish").set_defaults(func=cmd_me)
    setup = sub.add_parser("setup", help="Buyruqlar, menyu tugmasi va webhookni sozlash")
    setup.add_argument("--web-app-url", default=None, help="Mini App URL (masalan https://davra.vercel.app)")
    setup.add_argument("--webhook-url", default=None, help="Webhook URL (masalan https://davra-api.onrender.com/api/telegram/webhook)")
    setup.add_argument("--webhook-secret", default=None)
    setup.add_argument("--photo", default=None, help="Profil rasmi (JPEG) yo'li")
    setup.set_defaults(func=cmd_setup)
    profile = sub.add_parser("profile", help="Bot tavsifi, qisqa tavsif va profil rasmini o'rnatish")
    profile.add_argument("--photo", default=None, help="Profil rasmi (JPEG) yo'li")
    profile.set_defaults(func=cmd_profile)
    sub.add_parser("delete-webhook", help="Webhookni o'chirish").set_defaults(func=cmd_delete_webhook)
    args = parser.parse_args()
    try:
        args.func(args)
    except BotApiError as exc:
        print(f"Telegram xatosi: {exc.method}: {exc.description}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
