from __future__ import annotations

from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.models import Challenge
from app.timeutil import local_today

from conftest import (
    challenge_questions,
    create_crew,
    dev_login,
    insert_attempt_xp,
    today_challenge,
    user_id,
)


def _play(client: TestClient, db, headers: dict, clock, correct: int) -> int:
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=headers)
    assert started.status_code == 201, started.text
    attempt_id = started.json()["attempt_id"]
    total = 0
    for idx, q in enumerate(questions):
        clock.advance(1.0)
        option = int(q.correct_option) if idx < correct else (int(q.correct_option) + 1) % 4
        res = client.post(
            f"/api/attempts/{attempt_id}/answers",
            json={"question_id": q.id, "option": option},
            headers=headers,
        )
        assert res.status_code == 200, res.text
        total = res.json()["total_xp"]
    return total


def test_current_season_board_and_rank_delta(client: TestClient, db, clock):
    owner_a = dev_login(client, 401, "Aziza")
    member_a = dev_login(client, 402, "Bahodir")
    owner_b = dev_login(client, 403, "Charos")
    crew_a = create_crew(client, owner_a["headers"], "Yulduzlar")
    crew_b = create_crew(client, owner_b["headers"], "Chaqmoq")
    # join crew_a
    invite = crew_a["invite_code"]
    joined = client.post("/api/crews/join", json={"invite_code": invite}, headers=member_a["headers"])
    assert joined.status_code == 200, joined.text

    today = local_today("Asia/Tashkent")
    # previous month: crew_b led
    prev_day = date(today.year, today.month, 1) - timedelta(days=2)
    prev_challenge = Challenge(type="brain", date=prev_day, theme="O'tgan oy")
    db.add(prev_challenge)
    db.flush()
    insert_attempt_xp(
        db, user_id=user_id(db, 403), crew_id=crew_b["id"], challenge_id=prev_challenge.id, xp=500
    )
    db.commit()

    # this month: crew_a scores today (two members), crew_b scores today
    xp_a1 = _play(client, db, owner_a["headers"], clock, 3)
    xp_a2 = _play(client, db, member_a["headers"], clock, 2)
    xp_b1 = _play(client, db, owner_b["headers"], clock, 1)
    assert xp_a1 > 0 and xp_a2 > 0 and xp_b1 > 0

    res = client.get("/api/seasons/current", headers=member_a["headers"])
    assert res.status_code == 200, res.text
    body = res.json()
    season = body["season"]
    assert season["name"].endswith("mavsumi")
    assert season["start"] == date(today.year, today.month, 1).isoformat()
    assert season["days_left"] >= 1
    crews = {c["crew_id"]: c for c in body["crews"]}
    assert crews[crew_a["id"]]["rank"] == 1
    assert crews[crew_a["id"]]["season_xp"] == xp_a1 + xp_a2
    assert crews[crew_a["id"]]["is_mine"] is True
    assert crews[crew_a["id"]]["prev_rank"] is None
    assert crews[crew_a["id"]]["rank_delta"] is None
    assert crews[crew_b["id"]]["rank"] == 2
    assert crews[crew_b["id"]]["prev_rank"] == 1
    assert crews[crew_b["id"]]["rank_delta"] == -1
    assert body["my_crew"]["crew_id"] == crew_a["id"]
    assert crews[crew_a["id"]]["member_count"] == 2


def test_users_search_and_public_profile(client: TestClient, db, clock):
    alice = dev_login(client, 411, "Malika")
    bob = dev_login(client, 412, "Sardor")
    alice_id = user_id(db, 411)
    bob_id = user_id(db, 412)

    # too short query returns nothing
    assert client.get("/api/users/search?q=a", headers=bob["headers"]).json()["items"] == []
    # find by name fragment, excluding self
    found = client.get("/api/users/search?q=mal", headers=bob["headers"]).json()["items"]
    assert [item["id"] for item in found] == [alice_id]
    self_search = client.get("/api/users/search?q=mal", headers=alice["headers"]).json()["items"]
    assert self_search == []

    # unknown user -> 404
    missing = client.get("/api/users/999999", headers=bob["headers"])
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "user_not_found"

    # play one battle so stats and achievements are meaningful
    _play(client, db, alice["headers"], clock, 3)
    profile = client.get(f"/api/users/{alice_id}", headers=bob["headers"]).json()
    assert profile["name"] == "Malika"
    assert profile["stats"]["battles_played"] == 1
    assert profile["stats"]["correct_answers"] == 3
    assert profile["stats"]["active_days"] == 1
    assert profile["total_xp"] == 3 * 142
    assert profile["level"] == 3
    achievements = {a["key"]: a for a in profile["achievements"]}
    assert achievements["first_battle"]["unlocked"] is True
    assert achievements["sharpshooter"]["progress"] == 3
    assert achievements["sharpshooter"]["unlocked"] is False
    assert achievements["team_player"]["unlocked"] is False

    # my own profile carries the same stats and achievements
    me = client.get("/api/me", headers=alice["headers"]).json()
    assert me["stats"]["battles_played"] == 1
    assert len(me["achievements"]) == 8
    # bob has no battles
    bob_me = client.get("/api/me", headers=bob["headers"]).json()
    assert bob_me["stats"]["battles_played"] == 0
    assert bob_id != alice_id
