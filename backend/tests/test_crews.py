from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Crew, User

from conftest import active_members, create_crew, crew_by_name, dev_login


def test_crew_name_validation(client: TestClient):
    user = dev_login(client, 21, "Nodir")
    h = user["headers"]

    for bad_name, code in [
        ("ab", "name_too_short"),
        ("A" * 25, "name_too_long"),
        ("Crew!!!", "name_invalid_chars"),
        ("123456", "name_invalid_chars"),
        ("Blyat Team", "name_not_allowed"),
        ("DAVRA Admin", "name_not_allowed"),
        ("Telegram Crew", "name_not_allowed"),
    ]:
        response = client.post("/api/crews", json={"name": bad_name}, headers=h)
        assert response.status_code == 400, (bad_name, response.text)
        assert response.json()["detail"]["code"] == code, bad_name

    ok = client.post("/api/crews", json={"name": "  Temir   Qalqon  "}, headers=h)
    assert ok.status_code == 201
    assert ok.json()["crew"]["name"] == "Temir Qalqon"


def test_create_join_leave_and_owner_transfer(client: TestClient, db):
    owner = dev_login(client, 31, "Ali")
    bob = dev_login(client, 32, "Bobur")
    sana = dev_login(client, 33, "Sana")

    crew = create_crew(client, owner["headers"], "Yulduzlar")
    assert crew["name"] == "Yulduzlar"
    assert len(crew["invite_code"]) == 8
    assert crew["owner_id"] == owner["user"]["id"]
    assert crew["member_count"] == 1
    assert crew["members"][0]["role"] == "owner"
    assert crew["invite_link"] is None or crew["invite_code"] in crew["invite_link"]
    assert crew["max_members"] == 10
    assert crew["daily_top_n"] == 5

    # Bobur joins with a lowercase / padded code
    code = crew["invite_code"]
    joined = client.post(
        "/api/crews/join", json={"invite_code": f"  {code.lower()} "}, headers=bob["headers"]
    )
    assert joined.status_code == 200, joined.text
    assert joined.json()["joined"] is True
    assert joined.json()["crew"]["member_count"] == 2

    # Idempotent re-join of the same crew
    again = client.post("/api/crews/join", json={"invite_code": code}, headers=bob["headers"])
    assert again.status_code == 200
    assert again.json()["joined"] is False
    assert again.json()["crew"]["member_count"] == 2

    # Unknown code
    missing = client.post("/api/crews/join", json={"invite_code": "ZZZZ9999"}, headers=sana["headers"])
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "crew_not_found"

    detail = client.get("/api/crews/me", headers=bob["headers"]).json()["crew"]
    assert detail["member_count"] == 2
    assert {m["name"] for m in detail["members"]} == {"Ali", "Bobur"}
    assert detail["members"][0]["role"] == "owner"

    # Owner leaves -> ownership moves to Bobur, crew stays active
    left = client.post("/api/crews/leave", headers=owner["headers"])
    assert left.status_code == 200
    assert client.get("/api/crews/me", headers=owner["headers"]).json()["crew"] is None

    bob_crew = client.get("/api/crews/me", headers=bob["headers"]).json()["crew"]
    assert bob_crew["owner_id"] == bob["user"]["id"]
    assert bob_crew["member_count"] == 1
    assert bob_crew["members"][0]["role"] == "owner"

    # Last member leaves -> crew is deactivated and its code no longer works
    assert client.post("/api/crews/leave", headers=bob["headers"]).status_code == 200
    db.expire_all()
    deactivated = db.get(Crew, crew["id"])
    assert deactivated.is_active is False
    assert deactivated.owner_id is None
    late = client.post("/api/crews/join", json={"invite_code": code}, headers=sana["headers"])
    assert late.status_code == 404
    assert late.json()["detail"]["code"] == "crew_not_found"

    # Leaving without a crew
    nobody = client.post("/api/crews/leave", headers=owner["headers"])
    assert nobody.status_code == 404
    assert nobody.json()["detail"]["code"] == "no_crew"


def test_crew_max_members_and_switching(client: TestClient, db):
    accounts = [dev_login(client, 100 + i, f"A'zo{i}") for i in range(11)]
    owner = accounts[0]
    crew = create_crew(client, owner["headers"], "To'liq Jamoa")
    code = crew["invite_code"]

    for member in accounts[1:10]:
        response = client.post("/api/crews/join", json={"invite_code": code}, headers=member["headers"])
        assert response.status_code == 200, response.text
    assert client.get("/api/crews/me", headers=owner["headers"]).json()["crew"]["member_count"] == 10

    eleventh = client.post("/api/crews/join", json={"invite_code": code}, headers=accounts[10]["headers"])
    assert eleventh.status_code == 409
    assert eleventh.json()["detail"]["code"] == "crew_full"

    # A member switches to another crew: old crew loses them, new crew gains them
    other = create_crew(client, accounts[10]["headers"], "Ikkinchi Jamoa")
    moved = client.post(
        "/api/crews/join", json={"invite_code": other["invite_code"]}, headers=accounts[1]["headers"]
    )
    assert moved.status_code == 200
    assert moved.json()["joined"] is True
    assert moved.json()["crew"]["member_count"] == 2
    assert client.get("/api/crews/me", headers=owner["headers"]).json()["crew"]["member_count"] == 9

    # Creating a new crew also leaves the previous one
    switched = client.post("/api/crews", json={"name": "Uchinchi Jamoa"}, headers=accounts[2]["headers"])
    assert switched.status_code == 201
    me = client.get("/api/crews/me", headers=accounts[2]["headers"]).json()["crew"]
    assert me["name"] == "Uchinchi Jamoa"
    assert me["member_count"] == 1

    # Only one active membership per user survives
    db.expire_all()
    user = db.scalar(select(User).where(User.telegram_id == 9_000_000_102))
    active = active_members(db, me["id"])
    assert [m.user_id for m in active] == [user.id]
