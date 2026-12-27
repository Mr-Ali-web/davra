from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.models import Attempt, Crew, Report, User

from conftest import (
    ADMIN_DEV_ID,
    challenge_questions,
    create_crew,
    dev_login,
    today_challenge,
    user_id,
)


def test_reports_and_admin_flow(client: TestClient, db, clock):
    reporter = dev_login(client, 601, "Shikoyatchi")
    target_user = dev_login(client, 602, "Qoidabuzar")
    admin = dev_login(client, ADMIN_DEV_ID, "Admin")
    assert admin["user"]["is_admin"] is True
    assert reporter["user"]["is_admin"] is False

    crew = create_crew(client, target_user["headers"], "Shubhali Jamoa")

    # user cannot report themselves
    self_report = client.post(
        "/api/reports",
        json={"target_type": "user", "target_id": reporter["user"]["id"], "reason": "Test sabab"},
        headers=reporter["headers"],
    )
    assert self_report.status_code == 400
    assert self_report.json()["detail"]["code"] == "report_self"
    own_crew_report = client.post(
        "/api/reports",
        json={"target_type": "crew", "target_id": crew["id"], "reason": "Test sabab"},
        headers=target_user["headers"],
    )
    assert own_crew_report.status_code == 400
    assert own_crew_report.json()["detail"]["code"] == "report_self"

    # short reason and missing target
    short = client.post(
        "/api/reports",
        json={"target_type": "crew", "target_id": crew["id"], "reason": " "},
        headers=reporter["headers"],
    )
    assert short.status_code == 400
    assert short.json()["detail"]["code"] == "reason_too_short"

    missing = client.post(
        "/api/reports",
        json={"target_type": "crew", "target_id": 999999, "reason": "Noma'lum jamoa"},
        headers=reporter["headers"],
    )
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "target_not_found"

    created = client.post(
        "/api/reports",
        json={"target_type": "crew", "target_id": crew["id"], "reason": "  Nomaqbul   nom  "},
        headers=reporter["headers"],
    )
    assert created.status_code == 201, created.text
    report_id = created.json()["id"]

    duplicate = client.post(
        "/api/reports",
        json={"target_type": "crew", "target_id": crew["id"], "reason": "Yana shikoyat"},
        headers=reporter["headers"],
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"]["code"] == "already_reported"

    report_user = client.post(
        "/api/reports",
        json={"target_type": "user", "target_id": target_user["user"]["id"], "reason": "Haqoratli ism"},
        headers=reporter["headers"],
    )
    assert report_user.status_code == 201

    # non-admin is refused
    forbidden = client.get("/api/admin/reports", headers=reporter["headers"])
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"]["code"] == "forbidden"
    assert client.get("/api/admin/summary", headers=reporter["headers"]).status_code == 403

    # admin sees open reports with target and reporter details
    open_reports = client.get("/api/admin/reports", headers=admin["headers"])
    assert open_reports.status_code == 200
    reports = open_reports.json()["reports"]
    assert len(reports) == 2
    crew_report = next(r for r in reports if r["id"] == report_id)
    assert crew_report["reason"] == "Nomaqbul nom"
    assert crew_report["status"] == "open"
    assert crew_report["target"]["type"] == "crew"
    assert crew_report["target"]["name"] == "Shubhali Jamoa"
    assert crew_report["reporter"]["name"] == "Shikoyatchi"

    # admin resolves one, dismisses the other
    resolved = client.post(
        f"/api/admin/reports/{report_id}",
        json={"status": "resolved"},
        headers=admin["headers"],
    )
    assert resolved.status_code == 200
    other_id = next(r["id"] for r in reports if r["id"] != report_id)
    dismissed = client.post(
        f"/api/admin/reports/{other_id}",
        json={"status": "dismissed"},
        headers=admin["headers"],
    )
    assert dismissed.status_code == 200

    assert client.get("/api/admin/reports?status=open", headers=admin["headers"]).json()["reports"] == []
    all_reports = client.get("/api/admin/reports?status=all", headers=admin["headers"]).json()["reports"]
    statuses = {r["id"]: r["status"] for r in all_reports}
    assert statuses == {report_id: "resolved", other_id: "dismissed"}
    assert all(r["resolved_at"] for r in all_reports)

    # the resolved reporter may report again (no open duplicate)
    again = client.post(
        "/api/reports",
        json={"target_type": "crew", "target_id": crew["id"], "reason": "Qayta shikoyat"},
        headers=reporter["headers"],
    )
    assert again.status_code == 201

    invalid_status = client.get("/api/admin/reports?status=bogus", headers=admin["headers"])
    assert invalid_status.status_code == 400

    # flagged attempts show up for admin
    brain = today_challenge(db, "brain")
    questions = challenge_questions(db, brain.id)
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=reporter["headers"])
    attempt_id = started.json()["attempt_id"]
    for question in questions:
        clock.advance(0.3)
        client.post(
            f"/api/attempts/{attempt_id}/answers",
            json={"question_id": question.id, "option": int(question.correct_option)},
            headers=reporter["headers"],
        )
    flagged = client.get("/api/admin/flagged", headers=admin["headers"]).json()["attempts"]
    assert len(flagged) == 1
    assert flagged[0]["attempt_id"] == attempt_id
    assert flagged[0]["reason"] == "too_fast"
    assert flagged[0]["user"]["name"] == "Shikoyatchi"

    summary = client.get("/api/admin/summary", headers=admin["headers"]).json()
    assert summary["users"] == 3
    assert summary["active_crews"] == 1
    assert summary["open_reports"] == 1
    assert summary["flagged_attempts"] == 1
    assert summary["attempts_today"] == 1


def test_delete_account_transfers_crew_and_clears_data(client: TestClient, db, clock):
    owner = dev_login(client, 611, "Egasi")
    member = dev_login(client, 612, "A'zo")
    crew = create_crew(client, owner["headers"], "Barqaror")
    client.post("/api/crews/join", json={"invite_code": crew["invite_code"]}, headers=member["headers"])

    brain = today_challenge(db, "brain")
    question = challenge_questions(db, brain.id)[0]
    started = client.post("/api/attempts", json={"challenge_id": brain.id}, headers=owner["headers"]).json()
    client.post(
        f"/api/attempts/{started['attempt_id']}/answers",
        json={"question_id": question.id, "option": 0},
        headers=owner["headers"],
    )
    client.post(
        "/api/reports",
        json={"target_type": "user", "target_id": member["user"]["id"], "reason": "Sinov shikoyati"},
        headers=owner["headers"],
    )

    # member reports the owner; deleting the owner should remove that report as well
    client.post(
        "/api/reports",
        json={"target_type": "user", "target_id": owner["user"]["id"], "reason": "Egasiga shikoyat"},
        headers=member["headers"],
    )

    deleted = client.delete("/api/me", headers=owner["headers"])
    assert deleted.status_code == 200
    assert deleted.json() == {"ok": True}

    # old token no longer works
    assert client.get("/api/me", headers=owner["headers"]).status_code == 401

    db.expire_all()
    assert db.get(User, owner["user"]["id"]) is None
    assert db.scalars(select(Attempt).where(Attempt.user_id == owner["user"]["id"])).all() == []
    assert db.scalars(select(Report)).all() == []

    # crew stays alive with ownership handed to the member
    remaining = db.get(Crew, crew["id"])
    assert remaining.is_active is True
    assert remaining.owner_id == member["user"]["id"]
    crew_view = client.get("/api/crews/me", headers=member["headers"]).json()["crew"]
    assert crew_view["member_count"] == 1
    assert crew_view["members"][0]["role"] == "owner"

    # last member deletes the account -> crew is deactivated
    assert client.delete("/api/me", headers=member["headers"]).status_code == 200
    db.expire_all()
    gone = db.get(Crew, crew["id"])
    assert gone.is_active is False
    assert gone.owner_id is None


def test_telegram_webhook_accepts_update_without_bot_token_reply(client: TestClient):
    # Empty update: no message, nothing to send
    response = client.post("/api/telegram/webhook", json={})
    assert response.status_code == 200
    assert response.json() == {"ok": True}
