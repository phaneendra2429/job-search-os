from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_phase5_closed_loop_inbox_sync_and_failure_recovery(client: AsyncClient):
    # 1. Import job -> extract JD -> evaluate -> select batch -> submit application
    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/nebula/jobs/9001"]},
    )
    job_id = imp.json()["imported_jobs"][0]["id"]

    t_ext = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-e2e", "skills": ["job-processing"]},
        )
    ).json()
    await client.post(
        f"/api/jobs/{job_id}/extracted",
        json={
            "title": "Staff Platform Engineer",
            "company_name": "Nebula Labs",
            "jd_text": "Python, FastAPI, PostgreSQL, Docker, distributed task queues.",
            "task_id": t_ext["id"],
        },
    )

    t_eval = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-e2e", "skills": ["job-evaluation"]},
        )
    ).json()
    await client.post(
        f"/api/jobs/{job_id}/evaluation",
        json={
            "match_score": 92,
            "decision": "qualified",
            "summary": "Excellent match.",
            "task_id": t_eval["id"],
        },
    )

    await client.post("/api/jobs/select-batch", json={"job_ids": [job_id]})
    app_id = (await client.get("/api/applications")).json()[0]["id"]
    await client.post(f"/api/applications/{app_id}/approve")
    t_sub = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-e2e", "skills": ["application"]},
        )
    ).json()
    await client.post(
        f"/api/applications/{app_id}/submitted",
        json={"confirmation_id": "NEB-42", "task_id": t_sub["id"]},
    )

    # 2. Save a recruiter contact at Nebula Labs
    await client.post(
        "/api/outreach/contacts/batch",
        json={
            "job_id": job_id,
            "contacts": [
                {
                    "full_name": "Alex Rivera",
                    "role_category": "recruiter",
                    "email": "alex@nebulalabs.ai",
                    "linkedin_url": "https://linkedin.com/in/alexrivera-nebula",
                }
            ],
        },
    )

    # 3. Trigger inbox sync -> OpenBot claims sync_inbox & reports assessment + interview + recruiter reply
    sync_trig = await client.post("/api/inbox/sync/trigger")
    assert sync_trig.status_code == 200
    t_sync = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-e2e", "skills": ["email-management"]},
        )
    ).json()
    assert t_sync["task_type"] == "sync_inbox"

    events_res = await client.post(
        "/api/inbox/events",
        json={
            "task_id": t_sync["id"],
            "events": [
                {
                    "event_type": "recruiter_reply",
                    "summary": "Alex Rivera replied asking for availability.",
                    "company_name": "Nebula Labs",
                    "sender_email": "alex@nebulalabs.ai",
                    "subject": "Re: Staff Platform Engineer",
                    "email_thread_id": "thr-001",
                },
                {
                    "event_type": "assessment",
                    "summary": "Received HackerRank backend assessment (due in 5 days).",
                    "company_name": "Nebula Labs",
                    "email_thread_id": "thr-002",
                },
                {
                    "event_type": "interview",
                    "summary": "Technical phone screen scheduled for Friday 10 AM.",
                    "company_name": "Nebula Labs",
                    "email_thread_id": "thr-003",
                },
            ],
        },
    )
    assert events_res.status_code == 200
    assert len(events_res.json()) == 3

    # Re-ingesting same thread IDs should deduplicate cleanly (0 new)
    dup_res = await client.post(
        "/api/inbox/events",
        json={
            "events": [
                {
                    "event_type": "interview",
                    "summary": "Duplicate sync",
                    "email_thread_id": "thr-003",
                }
            ]
        },
    )
    assert dup_res.status_code == 200
    assert len(dup_res.json()) == 0

    # Verify Application auto-advanced to "interview" and Contact auto-marked "replied"
    app_after = (await client.get("/api/applications")).json()[0]
    assert app_after["status"] == "interview"

    contact_after = (await client.get("/api/outreach/contacts")).json()[0]
    assert contact_after["outreach_status"] == "replied"

    # Verify Overview closed-loop KPIs
    overview = (await client.get("/api/dashboard/overview")).json()
    assert overview["recruiter_replies_count"] == 1
    assert overview["assessments_count"] == 1
    assert overview["interviews_count"] == 1
    assert overview["replied_contacts"] == 1

    # 4. Verify Failure Recovery (fail -> dead_letter -> retry-all-failed)
    t_fail = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-e2e", "skills": ["resume-building"]},
        )
    ).json()
    fail_res = await client.post(
        f"/api/tasks/{t_fail['id']}/fail",
        json={"error_message": "Simulated crash", "retryable": False},
    )
    assert fail_res.status_code == 200
    assert fail_res.json()["status"] == "failed"

    recover = await client.post("/api/tasks/retry-all-failed")
    assert recover.status_code == 200
    assert recover.json()["retried"] == 1
