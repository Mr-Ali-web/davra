from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Attempt, Challenge
from app.timeutil import iso_week_key, local_today, week_bounds

from conftest import (
    challenge_questions,
    create_crew,
    crew_by_name,
    dev_login,
    insert_attempt_xp,
    today_challenge,
    user_id,
)


def test_social_requires_crew_and_stays_hidden_until_settled(client: TestClient, db):
    solo = dev_login(client, 301, "Yakka")
    social = today_challenge(db, "social")
    question = challenge_questions(db, social.id)[0]

    blocked = client.post("/api/attempts", json={"challenge_id": social.id}, headers=solo["headers"])
    assert blocked.status_code == 400
    assert blocked.json()["detail"]["code"] == "crew_required"

    # crew of three
    a = dev_login(client, 311, "Aziza")
    b = dev_login(client, 312, "Bekzod")
    c = dev_login(client, 313, "Charos")
    crew = create_crew(client, a["headers"], "Uchlik")
    for member in (b, c):
        r = client.post(
            "/api/crews/join", json={"invite_code": crew["invite_code"]}, headers=member["headers"]
        )
        assert r.status_code == 200

    options = {"a": 1, "b": 1, "c": 2}
    attempt_ids = {}
    for key, person in (("a", a), ("b", b), ("c", c)):
        started = client.post("/api/attempts", json={"challenge_id": social.id}, headers=person["headers"])
        assert started.status_code == 201, started.text
        body = started.json()
        assert body["type"] == "social"
        assert body["question"]["id"] == question.id
        attempt_ids[key] = body["attempt_id"]
        if key == "a":
            no_option = client.post(
                f"/api/attempts/{body['attempt_id']}/answers",
                json={"question_id": question.id, "option": None},
                headers=person["headers"],
            )
            assert no_option.status_code == 400
            assert no_option.json()["detail"]["code"] == "option_required"
        answered = client.post(
            f"/api/attempts/{body['attempt_id']}/answers",
            json={"question_id": question.id, "option": options[key]},
            headers=person["headers"],
        )
        assert answered.status_code == 200, answered.text
        assert answered.json()["hidden"] is True

    # duplicate answer rejected
    dup = client.post(
        f"/api/attempts/{attempt_ids['a']}/answers",
        json={"question_id": question.id, "option": 0},
        headers=a["headers"],
    )
    assert dup.status_code == 409
    assert dup.json()["detail"]["code"] == "already_answered"
    # second attempt rejected
    again = client.post("/api/attempts", json={"challenge_id": social.id}, headers=a["headers"])
    assert again.status_code == 409
    assert again.json()["detail"]["code"] == "already_attempted"

    # before settlement: answers and XP stay hidden
    detail = client.get(f"/api/attempts/{attempt_ids['a']}", headers=a["headers"]).json()
    assert detail["revealed"] is False
    assert detail["majority_option"] is None
    assert detail["answer_option"] == 1
    assert detail["xp"] == 0
    assert detail["participants"] == 3
    assert detail["needed"] == 3
    assert detail["option_counts"] == []
    summary = client.get("/api/challenges/today", headers=a["headers"]).json()["social"]["attempt"]
    assert summary["answered"] is True
    assert summary["option"] == 1
    assert summary["revealed"] is False
    assert summary["participants"] == 3

    # the day ends: move the challenge to yesterday, any read settles it
    social.date = social.date - timedelta(days=1)
    db.commit()
    board = client.get("/api/leaderboard", headers=a["headers"])
    assert board.status_code == 200

    db.expire_all()
    xp_by_attempt = {
        at.id: at.xp
        for at in db.scalars(select(Attempt).where(Attempt.challenge_id == social.id)).all()
    }
    assert xp_by_attempt == {attempt_ids["a"]: 100, attempt_ids["b"]: 100, attempt_ids["c"]: 0}
    assert db.get(Challenge, social.id).status == "settled"

    # revealed result for a majority chooser and a minority chooser
    revealed_a = client.get(f"/api/attempts/{attempt_ids['a']}", headers=a["headers"]).json()
    assert revealed_a["revealed"] is True
    assert revealed_a["majority_option"] == 1
    assert revealed_a["xp"] == 100
    assert revealed_a["tie"] is False
    assert sorted(revealed_a["option_counts"], key=lambda x: x["option"]) == [
        {"option": 1, "count": 2},
        {"option": 2, "count": 1},
    ]
    revealed_c = client.get(f"/api/attempts/{attempt_ids['c']}", headers=c["headers"]).json()
    assert revealed_c["revealed"] is True
    assert revealed_c["majority_option"] == 1
    assert revealed_c["answer_option"] == 2
    assert revealed_c["xp"] == 0

    history = client.get("/api/me/history", headers=a["headers"]).json()["items"]
    assert history[0]["type"] == "social"
    assert history[0]["xp"] == 100
    assert history[0]["pending"] is False
    assert history[0]["finished"] is True


def test_social_tie_and_minimum_participants(client: TestClient, db):
    social = today_challenge(db, "social")
    question = challenge_questions(db, social.id)[0]

    # crew of 3 with a 3-way tie -> nobody gets XP
    tie_people = [dev_login(client, 320 + i, f"Durang{i}") for i in range(3)]
    tie_crew = create_crew(client, tie_people[0]["headers"], "Duranglar")
    for person in tie_people[1:]:
        client.post("/api/crews/join", json={"invite_code": tie_crew["invite_code"]}, headers=person["headers"])

    # crew of 2 with the same answer -> below the 3-participant minimum -> no XP
    pair = [dev_login(client, 330 + i, f"Juft{i}") for i in range(2)]
    pair_crew = create_crew(client, pair[0]["headers"], "Juftlik")
    client.post("/api/crews/join", json={"invite_code": pair_crew["invite_code"]}, headers=pair[1]["headers"])

    attempts = []
    for idx, person in enumerate(tie_people):
        started = client.post("/api/attempts", json={"challenge_id": social.id}, headers=person["headers"]).json()
        client.post(
            f"/api/attempts/{started['attempt_id']}/answers",
            json={"question_id": question.id, "option": idx},
            headers=person["headers"],
        )
        attempts.append(started["attempt_id"])
    for person in pair:
        started = client.post("/api/attempts", json={"challenge_id": social.id}, headers=person["headers"]).json()
        client.post(
            f"/api/attempts/{started['attempt_id']}/answers",
            json={"question_id": question.id, "option": 0},
            headers=person["headers"],
        )
        attempts.append(started["attempt_id"])

    social.date = social.date - timedelta(days=2)
    db.commit()
    client.get("/api/leaderboard", headers=tie_people[0]["headers"])

    db.expire_all()
    assert all(db.get(Attempt, attempt_id).xp == 0 for attempt_id in attempts)
    tie_detail = client.get(f"/api/attempts/{attempts[0]}", headers=tie_people[0]["headers"]).json()
    assert tie_detail["revealed"] is True
    assert tie_detail["tie"] is True
    assert tie_detail["majority_option"] is None
    assert tie_detail["participants"] == 3


def test_daily_top5_weekly_ranking_and_tiebreak(client: TestClient, db):
    today = local_today("Asia/Tashkent")
    monday, sunday = week_bounds(today)

    def day(offset: int):
        return monday + timedelta(days=offset)

    # brain challenges for each weekday (dates fixed inside one ISO week; reuse today's seeded one)
    day_challenges = []
    for offset in range(7):
        challenge = db.scalar(
            select(Challenge).where(Challenge.type == "brain", Challenge.date == day(offset))
        )
        if challenge is None:
            challenge = Challenge(type="brain", date=day(offset), status="active", theme="Test")
            db.add(challenge)
            db.flush()
        day_challenges.append(challenge)

    # Team Alpha: 6 members on Monday -> best 5 count (600+500+400+300+200=2000), 6th (100) dropped
    alpha_people = [dev_login(client, 400 + i, f"Alpha{i}") for i in range(6)]
    alpha = create_crew(client, alpha_people[0]["headers"], "Alpha")
    for person in alpha_people[1:]:
        client.post("/api/crews/join", json={"invite_code": alpha["invite_code"]}, headers=person["headers"])
    for person, xp in zip(alpha_people, [600, 500, 400, 300, 200, 100]):
        insert_attempt_xp(
            db, user_id=user_id(db, 400 + alpha_people.index(person)), crew_id=alpha["id"],
            challenge_id=day_challenges[0].id, xp=xp,
        )

    # Team Beta: 1000 on Monday + 1000 on Tuesday -> 2000 total, participated 2 days
    beta_people = [dev_login(client, 410 + i, f"Beta{i}") for i in range(5)]
    beta = create_crew(client, beta_people[0]["headers"], "Beta")
    for person in beta_people[1:]:
        client.post("/api/crews/join", json={"invite_code": beta["invite_code"]}, headers=person["headers"])
    for offset, xp in ((0, 200), (1, 200)):
        for i in range(5):
            insert_attempt_xp(
                db, user_id=user_id(db, 410 + i), crew_id=beta["id"],
                challenge_id=day_challenges[offset].id, xp=xp,
            )

    # Team Gamma: 1500 on Wednesday
    gamma_person = dev_login(client, 420, "Gamma0")
    gamma = create_crew(client, gamma_person["headers"], "Gamma")
    insert_attempt_xp(
        db, user_id=user_id(db, 420), crew_id=gamma["id"],
        challenge_id=day_challenges[2].id, xp=1500,
    )

    # Team Delta: only a zero-XP attempt on Thursday (participated but 0 points)
    delta_person = dev_login(client, 430, "Delta0")
    delta = create_crew(client, delta_person["headers"], "Delta")
    insert_attempt_xp(
        db, user_id=user_id(db, 430), crew_id=delta["id"],
        challenge_id=day_challenges[3].id, xp=0,
    )
    db.commit()

    week_key = iso_week_key(monday)
    response = client.get(
        f"/api/leaderboard?week={week_key}", headers=gamma_person["headers"]
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["week"]["key"] == week_key
    assert data["week"]["start"] == monday.isoformat()
    assert data["week"]["end"] == sunday.isoformat()

    names = [c["name"] for c in data["crews"]]
    # Beta and Alpha tie on 2000; Beta participated on more days so ranks higher
    assert names == ["Beta", "Alpha", "Gamma", "Delta"]
    beta_row, alpha_row, gamma_row, delta_row = data["crews"]
    assert beta_row["rank"] == 1 and beta_row["weekly_xp"] == 2000 and beta_row["days_participated"] == 2
    assert alpha_row["rank"] == 2 and alpha_row["weekly_xp"] == 2000 and alpha_row["days_participated"] == 1
    assert gamma_row["weekly_xp"] == 1500 and gamma_row["days_participated"] == 1
    assert delta_row["weekly_xp"] == 0 and delta_row["days_participated"] == 1
    assert alpha_row["member_count"] == 6 and beta_row["member_count"] == 5
    assert gamma_row["is_mine"] is True and beta_row["is_mine"] is False
    assert data["my_crew"]["crew_id"] == gamma["id"] and data["my_crew"]["rank"] == 3

    # Accepts a Monday date too
    by_date = client.get(f"/api/leaderboard?week={monday.isoformat()}", headers=gamma_person["headers"]).json()
    assert [c["name"] for c in by_date["crews"]] == names

    # Invalid week
    bad = client.get("/api/leaderboard?week=not-a-week", headers=gamma_person["headers"])
    assert bad.status_code == 400
    assert bad.json()["detail"]["code"] == "week_invalid"


def test_points_stay_with_old_crew_after_switching(client: TestClient, db):
    today = local_today("Asia/Tashkent")
    monday, sunday = week_bounds(today)
    brain_today = today_challenge(db, "brain")
    other_day = monday if today != monday else sunday  # another day of the same ISO week
    brain_other = Challenge(type="brain", date=other_day, status="active", theme="Test")
    db.add(brain_other)
    db.flush()

    a = dev_login(client, 501, "Ko'chuvchi")
    b = dev_login(client, 502, "Doimiy")
    c = dev_login(client, 503, "Yangi Egasi")
    old_crew = create_crew(client, a["headers"], "Eski Jamoa")
    new_crew = create_crew(client, c["headers"], "Yangi Jamoa")
    client.post("/api/crews/join", json={"invite_code": old_crew["invite_code"]}, headers=b["headers"])

    insert_attempt_xp(db, user_id=user_id(db, 501), crew_id=old_crew["id"], challenge_id=brain_today.id, xp=500)
    db.commit()

    # A switches to the new crew; later attempts count for the new crew
    switched = client.post(
        "/api/crews/join", json={"invite_code": new_crew["invite_code"]}, headers=a["headers"]
    )
    assert switched.status_code == 200
    insert_attempt_xp(db, user_id=user_id(db, 501), crew_id=new_crew["id"], challenge_id=brain_other.id, xp=120)
    db.commit()

    board = client.get(
        f"/api/leaderboard?week={iso_week_key(monday)}", headers=a["headers"]
    ).json()
    by_name = {c["name"]: c for c in board["crews"]}
    assert by_name["Eski Jamoa"]["weekly_xp"] == 500
    assert by_name["Yangi Jamoa"]["weekly_xp"] == 120
    assert by_name["Yangi Jamoa"]["member_count"] == 2
    assert by_name["Eski Jamoa"]["member_count"] == 1
    assert board["my_crew"]["name"] == "Yangi Jamoa"
