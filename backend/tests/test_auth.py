from __future__ import annotations

import time

from fastapi.testclient import TestClient

from app.main import app  # noqa: F401
from app.security import make_session_token, parse_session_token, validate_init_data
from app.security import InitDataError

from conftest import BOT_TOKEN, dev_login, make_init_data

import pytest


def test_config_and_health(client: TestClient):
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    config = client.get("/api/app/config")
    assert config.status_code == 200
    body = config.json()
    assert body["dev_auth"] is True
    assert body["brain_question_seconds"] == 15
    assert body["brain_questions_per_day"] == 5
    assert body["social_min_participants"] == 3
    assert body["crew_max_members"] == 10
    assert len(body["avatars"]) == 12


def test_dev_auth_creates_user_and_profile(client: TestClient):
    first = dev_login(client, 1, "Aziz")
    assert first["is_new"] is True
    assert first["user"]["name"] == "Aziz"
    assert first["user"]["onboarded"] is False
    assert first["user"]["level"] == 1
    assert first["user"]["total_xp"] == 0
    assert first["user"]["is_admin"] is False
    assert isinstance(first["token"], str) and first["token"]

    me = client.get("/api/me", headers=first["headers"])
    assert me.status_code == 200
    assert me.json()["telegram_id"] == 9_000_000_001
    assert me.json()["crew"] is None

    updated = client.patch(
        "/api/me",
        json={"name": "  Aziz   Karimov ", "avatar": "🐼", "onboarded": True},
        headers=first["headers"],
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Aziz Karimov"
    assert updated.json()["avatar"] == "🐼"
    assert updated.json()["onboarded"] is True

    bad_avatar = client.patch("/api/me", json={"avatar": "💩"}, headers=first["headers"])
    assert bad_avatar.status_code == 400
    assert bad_avatar.json()["detail"]["code"] == "avatar_invalid"

    empty_name = client.patch("/api/me", json={"name": "   "}, headers=first["headers"])
    assert empty_name.status_code == 400
    assert empty_name.json()["detail"]["code"] == "name_required"

    again = dev_login(client, 1, "Boshqa ism")
    assert again["is_new"] is False
    assert again["user"]["name"] == "Aziz Karimov"


def test_auth_requires_valid_token(client: TestClient):
    response = client.get("/api/me")
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "unauthorized"

    response = client.get("/api/me", headers={"Authorization": "Bearer nonsense.token"})
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "invalid_token"


def test_telegram_init_data_valid_and_invalid(client: TestClient):
    init_data = make_init_data(
        BOT_TOKEN,
        {"id": 555001, "first_name": "Dilnoza", "last_name": "Aliyeva", "username": "dilnoza"},
    )
    response = client.post("/api/auth/telegram", json={"init_data": init_data})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["is_new"] is True
    assert body["user"]["telegram_id"] == 555001
    assert body["user"]["name"] == "Dilnoza Aliyeva"
    assert body["user"]["username"] == "dilnoza"

    # tampered payload -> rejected
    tampered = init_data.replace("555001", "555002")
    response = client.post("/api/auth/telegram", json={"init_data": tampered})
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "init_data_invalid"

    # expired auth_date -> rejected
    expired = make_init_data(
        BOT_TOKEN, {"id": 555003, "first_name": "Eski"}, auth_date=int(time.time()) - 3 * 86400
    )
    response = client.post("/api/auth/telegram", json={"init_data": expired})
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "init_data_expired"

    # signed with a different bot token -> rejected
    wrong_bot = make_init_data("999:OTHER-BOT", {"id": 555004, "first_name": "Yolgon"})
    response = client.post("/api/auth/telegram", json={"init_data": wrong_bot})
    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "init_data_invalid"

    response = client.post("/api/auth/telegram", json={})
    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "init_data_missing"


def test_init_data_validation_unit():
    user = {"id": 42, "first_name": "Test"}
    raw = make_init_data(BOT_TOKEN, user)
    parsed = validate_init_data(raw, BOT_TOKEN, max_age_seconds=60)
    assert parsed["id"] == 42
    with pytest.raises(InitDataError) as err:
        validate_init_data(raw, "other:token", max_age_seconds=60)
    assert err.value.code == "init_data_invalid"


def test_session_token_roundtrip():
    token = make_session_token(7, "secret", ttl_seconds=60, now=1_000_000)
    payload = parse_session_token(token, "secret", now=1_000_010)
    assert payload and payload["uid"] == 7
    assert parse_session_token(token, "other-secret", now=1_000_010) is None
    assert parse_session_token(token, "secret", now=1_000_100) is None
    assert parse_session_token("garbage", "secret") is None
