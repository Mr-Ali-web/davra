from __future__ import annotations

from datetime import timedelta

from fastapi.testclient import TestClient

from app.timeutil import local_today

from conftest import (
    challenge_questions,
    create_crew,
    dev_login,
    today_challenge,
)


def _correct(q) -> int:
    return int(q.correct_option)


def test_brain_full_attempt_scoring_and_anti_cheat(client: TestClient, db, clock):
    user = dev_login(client, 201, "Jasur")
    h = user["headers"]
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)
    assert len(questions) == 5

    today = client.get("/api/challenges/today", headers=h)
    assert today.status_code == 200
    payload = today.json()
    assert payload["date"] == local_today("Asia/Tashkent").isoformat()
    assert payload["brain"]["challenge_id"] == brain.id
    assert payload["brain"]["total_questions"] == 5
    assert len(payload["brain"]["questions"]) == 5
    for q in payload["brain"]["questions"]:
        assert "correct_option" not in q
        assert len(q["options"]) == 4
    assert payload["brain"]["attempt"] is None
    assert payload["social"] is not None and payload["social"]["question"] is not None

    # start attempt
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=h)
    assert started.status_code == 201, started.text
    start_body = started.json()
    attempt_id = start_body["attempt_id"]
    assert start_body["type"] == "brain"
    assert start_body["question"]["id"] == questions[0].id
    assert start_body["total_questions"] == 5

    # one attempt per challenge
    second = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=h)
    assert second.status_code == 409
    assert second.json()["detail"]["code"] == "already_attempted"
    assert second.json()["detail"]["attempt_id"] == attempt_id

    # someone else cannot answer my attempt
    other = dev_login(client, 202, "Boshqa")
    foreign = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[0].id, "option": _correct(questions[0])},
        headers=other["headers"],
    )
    assert foreign.status_code == 404
    assert foreign.json()["detail"]["code"] == "attempt_not_found"

    # wrong question (not the first) -> wrong_sequence
    out_of_order = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[2].id, "option": 0},
        headers=h,
    )
    assert out_of_order.status_code == 409
    assert out_of_order.json()["detail"]["code"] == "wrong_sequence"

    # question from another challenge -> invalid
    other_q = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": 999999, "option": 0},
        headers=h,
    )
    assert other_q.status_code == 400
    assert other_q.json()["detail"]["code"] == "question_invalid"

    # Q1 correct after 2.5s: 100 + 3 * floor(12.5) = 136
    clock.advance(2.5)
    q1 = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[0].id, "option": _correct(questions[0])},
        headers=h,
    )
    assert q1.status_code == 200, q1.text
    b1 = q1.json()
    assert b1["correct"] is True and b1["is_correct"] is True and b1["timed_out"] is False
    assert b1["bonus_seconds"] == 12
    assert b1["xp"] == 100 + 3 * 12 == 136
    assert b1["correct_option"] == _correct(questions[0])
    assert b1["next_question"]["id"] == questions[1].id
    assert b1["finished"] is False
    assert b1["total_xp"] == 136

    # same question again -> rejected
    dup = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[0].id, "option": _correct(questions[0])},
        headers=h,
    )
    assert dup.status_code == 409
    assert dup.json()["detail"]["code"] == "already_answered"

    # Q2 correct but after 15.5s -> timed out, no XP
    clock.advance(15.5)
    q2 = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[1].id, "option": _correct(questions[1])},
        headers=h,
    )
    assert q2.status_code == 200, q2.text
    assert q2.json()["timed_out"] is True
    assert q2.json()["correct"] is False
    assert q2.json()["is_correct"] is True
    assert q2.json()["xp"] == 0
    assert q2.json()["total_xp"] == 136
    # next question window starts at q_start + 15s, so 0.5s has passed already
    assert q2.json()["next_question"]["id"] == questions[2].id

    # Q3 wrong, immediate -> 0 XP
    wrong_option = (_correct(questions[2]) + 1) % 4
    q3 = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[2].id, "option": wrong_option},
        headers=h,
    )
    assert q3.status_code == 200
    assert q3.json()["is_correct"] is False
    assert q3.json()["xp"] == 0
    assert q3.json()["next_question"]["id"] == questions[3].id

    # Q4 correct after 0.5s (0.5 + 0.5 = 1.0s since window start): remaining 14.0 -> 14 * 3 = 42
    clock.advance(0.5)
    q4 = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[3].id, "option": _correct(questions[3])},
        headers=h,
    )
    assert q4.status_code == 200, q4.text
    assert q4.json()["bonus_seconds"] == 14
    assert q4.json()["xp"] == 142

    # Q5 correct after 1.0s: remaining 14.0 -> 14 * 3 = 42
    clock.advance(1.0)
    q5 = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[4].id, "option": _correct(questions[4])},
        headers=h,
    )
    assert q5.status_code == 200, q5.text
    b5 = q5.json()
    assert b5["finished"] is True
    assert b5["next_question"] is None
    assert b5["xp"] == 142
    assert b5["total_xp"] == 136 + 0 + 0 + 142 + 142 == 420

    # attempt is closed
    after = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[4].id, "option": _correct(questions[4])},
        headers=h,
    )
    assert after.status_code == 409
    assert after.json()["detail"]["code"] == "attempt_finished"

    # result screen
    result = client.get(f"/api/attempts/{attempt_id}", headers=h)
    assert result.status_code == 200
    res = result.json()
    assert res["type"] == "brain"
    assert res["xp"] == 420
    assert res["finished"] is True
    assert res["correct_count"] == 3  # q1, q4, q5 (q2 timed out)
    assert res["flagged"] is False
    assert res["crew"] is None  # played solo
    assert len(res["answers"]) == 5
    assert res["answers"][1]["timed_out"] is True
    assert res["answers"][2]["is_correct"] is False

    # today's summary reflects the finished attempt
    summary = client.get("/api/challenges/today", headers=h).json()["brain"]["attempt"]
    assert summary["status"] == "finished"
    assert summary["xp"] == 420
    assert summary["answered_count"] == 5
    assert summary["correct_count"] == 3

    # profile XP and history
    me = client.get("/api/me", headers=h).json()
    assert me["total_xp"] == 420
    assert me["level"] == 3  # levels: 100 XP -> 2, 400 XP -> 3
    history = client.get("/api/me/history", headers=h).json()["items"]
    assert history[0]["attempt_id"] == attempt_id
    assert history[0]["xp"] == 420
    assert history[0]["correct_count"] == 3
    assert history[0]["total_questions"] == 5
    assert history[0]["finished"] is True


def test_brain_fast_finish_flagged_and_crew_attribution(client: TestClient, db, clock):
    owner = dev_login(client, 211, "Kamola")
    crew = create_crew(client, owner["headers"], "Chaqmoq")
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)

    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=owner["headers"])
    assert started.status_code == 201
    attempt_id = started.json()["attempt_id"]

    last = None
    for question in questions:
        clock.advance(0.4)
        response = client.post(
            f"/api/attempts/{attempt_id}/answers",
            json={"question_id": question.id, "option": _correct(question)},
            headers=owner["headers"],
        )
        assert response.status_code == 200, response.text
        last = response.json()
    assert last["finished"] is True
    total_seconds = 5 * 0.4
    assert total_seconds < 6.0
    expected_xp = 5 * (100 + 3 * int(15 - 0.4))  # each: remaining 14.6 -> 14 -> 142
    assert last["total_xp"] == expected_xp == 710

    result = client.get(f"/api/attempts/{attempt_id}", headers=owner["headers"]).json()
    assert result["flagged"] is True
    assert result["crew"]["id"] == crew["id"]
    assert result["crew"]["rank"] == 1
    assert result["crew"]["rank_delta"] == 0  # first crew on the board
    assert result["crew"]["weekly_xp"] == 710
    assert result["crew"]["is_current_crew"] is True

    # crew card shows the member's contribution
    crew_detail = client.get("/api/crews/me", headers=owner["headers"]).json()["crew"]
    assert crew_detail["today_xp"] == 710
    assert crew_detail["members"][0]["today_xp"] == 710
    assert crew_detail["members"][0]["counted_today"] is True


def test_brain_attempt_expires_after_total_window(client: TestClient, db, clock):
    user = dev_login(client, 221, "Zafar")
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=user["headers"])
    attempt_id = started.json()["attempt_id"]

    clock.advance(75 + 6)  # beyond 75s budget + 5s grace
    late = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[0].id, "option": _correct(questions[0])},
        headers=user["headers"],
    )
    assert late.status_code == 409
    assert late.json()["detail"]["code"] == "attempt_expired"

    result = client.get(f"/api/attempts/{attempt_id}", headers=user["headers"]).json()
    assert result["finished"] is True
    assert result["in_progress"] is False
    assert result["xp"] == 0

    summary = client.get("/api/challenges/today", headers=user["headers"]).json()["brain"]["attempt"]
    assert summary["status"] == "finished"


def test_brain_resume_hides_upcoming_answers_and_accepts_timeout(client: TestClient, db, clock):
    user = dev_login(client, 241, "Davomchi")
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=user["headers"]).json()
    attempt_id = started["attempt_id"]

    clock.advance(1.0)
    first = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[0].id, "option": _correct(questions[0])},
        headers=user["headers"],
    )
    assert first.status_code == 200
    assert first.json()["xp"] == 100 + 3 * 14 == 142

    # resume view mid-attempt: only answered questions reveal the correct option
    mid = client.get(f"/api/attempts/{attempt_id}", headers=user["headers"]).json()
    assert mid["in_progress"] is True
    assert mid["finished"] is False
    assert mid["next_question_id"] == questions[1].id
    assert mid["answers"][0]["correct_option"] == _correct(questions[0])
    assert all(item["correct_option"] is None for item in mid["answers"][1:])
    assert 13 <= mid["remaining_question_seconds"] <= 15
    assert mid["question_seconds"] == 15

    # client timer ran out: submit option=None -> recorded as unanswered timeout
    timeout = client.post(
        f"/api/attempts/{attempt_id}/answers",
        json={"question_id": questions[1].id, "option": None},
        headers=user["headers"],
    )
    assert timeout.status_code == 200, timeout.text
    body = timeout.json()
    assert body["timed_out"] is True
    assert body["is_correct"] is False
    assert body["chosen_option"] is None
    assert body["xp"] == 0
    assert body["next_question"]["id"] == questions[2].id
    assert body["total_xp"] == 142

    result = client.get(f"/api/attempts/{attempt_id}", headers=user["headers"]).json()
    assert result["answers"][1]["timed_out"] is True
    assert result["answers"][1]["chosen_option"] is None


def test_challenge_only_playable_on_its_day(client: TestClient, db, clock):
    user = dev_login(client, 231, "Sardor")
    brain = today_challenge(db, "brain")
    brain.date = brain.date - timedelta(days=1)
    db.commit()

    response = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=user["headers"])
    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "challenge_not_today"

    missing = client.post("/api/attempts", json={"challenge_id": 999999}, headers=user["headers"])
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "challenge_not_found"
