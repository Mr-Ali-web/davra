from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Challenge, XpLedger
from app.timeutil import local_today

from conftest import challenge_questions, dev_login, today_challenge, user_id


def play_brain(client: TestClient, db, headers: dict, clock, correct_positions: set[int]) -> tuple[int, int]:
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=headers)
    assert started.status_code == 201, started.text
    attempt_id = started.json()["attempt_id"]
    total_xp = 0
    for idx, q in enumerate(questions):
        clock.advance(1.0)
        option = int(q.correct_option) if idx in correct_positions else (int(q.correct_option) + 1) % 4
        res = client.post(
            f"/api/attempts/{attempt_id}/answers",
            json={"question_id": q.id, "option": option},
            headers=headers,
        )
        assert res.status_code == 200, res.text
        total_xp = res.json()["total_xp"]
    return attempt_id, total_xp


def test_duel_create_accept_play_and_win(client: TestClient, db, clock):
    alice = dev_login(client, 301, "Alisa")
    bob = dev_login(client, 302, "Bobur")
    alice_id = user_id(db, 301)
    bob_id = user_id(db, 302)

    # self duel rejected
    self_duel = client.post("/api/duels", json={"opponent_id": alice_id}, headers=alice["headers"])
    assert self_duel.status_code == 400
    assert self_duel.json()["detail"]["code"] == "duel_self"

    # unknown opponent
    missing = client.post("/api/duels", json={"opponent_id": 999999}, headers=alice["headers"])
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "user_not_found"

    created = client.post("/api/duels", json={"opponent_id": bob_id}, headers=alice["headers"])
    assert created.status_code == 201, created.text
    duel = created.json()
    duel_id = duel["id"]
    assert duel["status"] == "pending"
    assert duel["my_role"] == "creator"
    assert duel["can_accept"] is False
    assert duel["opponent"]["name"] == "Bobur"
    assert duel["date"] == local_today("Asia/Tashkent").isoformat()

    # duplicate pair on the same day rejected
    again = client.post("/api/duels", json={"opponent_id": bob_id}, headers=alice["headers"])
    assert again.status_code == 409
    assert again.json()["detail"]["code"] == "duel_exists"
    assert again.json()["detail"]["duel_id"] == duel_id

    # creator cannot accept or decline own duel
    bad_accept = client.post(f"/api/duels/{duel_id}/accept", headers=alice["headers"])
    assert bad_accept.status_code == 403
    assert bad_accept.json()["detail"]["code"] == "duel_not_opponent"

    # bob sees it as incoming
    bob_list = client.get("/api/duels", headers=bob["headers"]).json()
    assert [d["id"] for d in bob_list["incoming"]] == [duel_id]
    assert bob_list["incoming"][0]["can_accept"] is True
    assert bob_list["today"]["challenge_id"] == today_challenge(db, "brain").id

    accepted = client.post(f"/api/duels/{duel_id}/accept", headers=bob["headers"])
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"
    assert accepted.json()["can_accept"] is False

    # alice finishes with all 5 correct (5 * 142 = 710)
    _, alice_xp = play_brain(client, db, alice["headers"], clock, {0, 1, 2, 3, 4})
    assert alice_xp == 710
    # duel still active while bob has not played
    active = client.get("/api/duels", headers=alice["headers"]).json()
    assert [d["id"] for d in active["active"]] == [duel_id]
    assert active["active"][0]["my_xp"] == 710
    assert active["active"][0]["opponent_xp"] is None

    # bob finishes with 3 correct (3 * 142 = 426) -> duel completes on his last answer
    _, bob_xp = play_brain(client, db, bob["headers"], clock, {0, 1, 2})
    assert bob_xp == 426

    alice_history = client.get("/api/duels", headers=alice["headers"]).json()["history"]
    assert alice_history[0]["id"] == duel_id
    assert alice_history[0]["status"] == "completed"
    assert alice_history[0]["result"] == "win"
    assert alice_history[0]["my_xp"] == 710
    assert alice_history[0]["opponent_xp"] == 426
    assert alice_history[0]["xp_bonus"] == 11
    assert alice_history[0]["winner_id"] == alice_id

    bob_history = client.get("/api/duels", headers=bob["headers"]).json()["history"]
    assert bob_history[0]["result"] == "loss"
    assert bob_history[0]["xp_bonus"] == 3
    assert bob_history[0]["my_xp"] == 426

    # XP ledger adds duel bonus to totals, and repeated reads never duplicate it
    me_alice = client.get("/api/me", headers=alice["headers"]).json()
    me_bob = client.get("/api/me", headers=bob["headers"]).json()
    assert me_alice["total_xp"] == 710 + 11
    assert me_bob["total_xp"] == 426 + 3
    client.get("/api/duels", headers=alice["headers"])
    client.get("/api/duels", headers=bob["headers"])
    assert client.get("/api/me", headers=alice["headers"]).json()["total_xp"] == 721
    ledger = db.scalars(select(XpLedger).where(XpLedger.ref_type == "duel")).all()
    assert sorted((row.user_id, row.reason, row.amount) for row in ledger) == sorted(
        [
            (alice_id, "duel_played", 3),
            (alice_id, "duel_win", 8),
            (bob_id, "duel_played", 3),
        ]
    )

    # public profile shows duel stats and unlocked achievements
    public = client.get(f"/api/users/{alice_id}", headers=bob["headers"])
    assert public.status_code == 200
    profile = public.json()
    assert profile["name"] == "Alisa"
    assert profile["stats"]["duels_played"] == 1
    assert profile["stats"]["duels_won"] == 1
    assert profile["stats"]["duels_lost"] == 0
    unlocked = {a["key"] for a in profile["achievements"] if a["unlocked"]}
    assert {"first_battle", "duelist", "champion"} <= unlocked
    assert len(profile["achievements"]) == 8


def test_duel_draw_decline_and_expire(client: TestClient, db, clock):
    carol = dev_login(client, 303, "Carol")
    dave = dev_login(client, 304, "Dave")
    erin = dev_login(client, 305, "Erin")
    carol_id = user_id(db, 303)
    dave_id = user_id(db, 304)
    erin_id = user_id(db, 305)

    # decline
    d1 = client.post("/api/duels", json={"opponent_id": dave_id}, headers=carol["headers"]).json()
    declined = client.post(f"/api/duels/{d1['id']}/decline", headers=dave["headers"])
    assert declined.status_code == 200
    assert declined.json()["status"] == "declined"
    assert declined.json()["result"] is None
    assert client.get("/api/me", headers=carol["headers"]).json()["total_xp"] == 0

    # draw: both finish with the same XP
    d2 = client.post("/api/duels", json={"opponent_id": dave_id}, headers=carol["headers"]).json()
    client.post(f"/api/duels/{d2['id']}/accept", headers=dave["headers"])
    _, xp_a = play_brain(client, db, carol["headers"], clock, {0, 1, 2})
    _, xp_b = play_brain(client, db, dave["headers"], clock, {0, 1, 2})
    assert xp_a == xp_b == 426
    history = client.get("/api/duels", headers=carol["headers"]).json()["history"]
    draw = next(item for item in history if item["id"] == d2["id"])
    assert draw["status"] == "completed"
    assert draw["result"] == "draw"
    assert draw["winner_id"] is None
    assert draw["xp_bonus"] == 3

    # expired: accepted duel, only creator played, day moves on
    d3 = client.post("/api/duels", json={"opponent_id": erin_id}, headers=carol["headers"]).json()
    client.post(f"/api/duels/{d3['id']}/accept", headers=erin["headers"])
    # carol already played today's brain challenge, so she counts as finished
    brain = today_challenge(db, "brain")
    brain.date = local_today("Asia/Tashkent") - timedelta(days=1)
    db.commit()
    listing = client.get("/api/duels", headers=carol["headers"]).json()
    expired = next(item for item in listing["history"] if item["id"] == d3["id"])
    assert expired["status"] == "expired"
    assert expired["winner_id"] is None
    assert expired["my_xp"] == 426
    # carol earned +3 for the declined? no: 426 (attempt) + 3 (draw) + 3 (expired)
    assert client.get("/api/me", headers=carol["headers"]).json()["total_xp"] == 426 + 3 + 3
    assert client.get("/api/me", headers=erin["headers"]).json()["total_xp"] == 0

    # accepting an expired duel is rejected
    d4 = client.post("/api/duels", json={"opponent_id": dave_id}, headers=carol["headers"])
    # no today challenge anymore -> cannot create
    assert d4.status_code == 404
    assert d4.json()["detail"]["code"] == "challenge_not_found"
    _ = carol_id
