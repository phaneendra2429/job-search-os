from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import AgentTask, Application, Job


@pytest.mark.asyncio
async def test_pipeline_settings_and_qualified_threshold(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    # Default settings
    res = await client.get("/api/applications/settings")
    assert res.status_code == 200
    assert res.json() == {
        "auto_apply_without_approval": False,
        "min_qualified_percent": 70,
    }

    # Update threshold to 80 and aggressive mode ON
    upd = await client.put(
        "/api/applications/settings",
        json={"auto_apply_without_approval": True, "min_qualified_percent": 80},
    )
    assert upd.status_code == 200
    assert upd.json()["min_qualified_percent"] == 80
    assert upd.json()["auto_apply_without_approval"] is True

    # Import a job and evaluate with score 75 (< 80 -> stays filtered_out)
    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/example/jobs/75"], "source_portal": "greenhouse"},
    )
    job_id = imp.json()["imported_jobs"][0]["id"]
    eval_res = await client.post(
        f"/api/jobs/{job_id}/evaluation",
        json={"match_score": 75, "decision": "filtered_out", "summary": "Slightly below 80%."},
    )
    assert eval_res.status_code == 200
    assert eval_res.json()["status"] == "filtered_out"

    # Evaluate another job with score 85 (>= 80 -> auto-qualified)
    imp2 = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/example/jobs/85"], "source_portal": "greenhouse"},
    )
    job2_id = imp2.json()["imported_jobs"][0]["id"]
    eval_res2 = await client.post(
        f"/api/jobs/{job2_id}/evaluation",
        json={"match_score": 85, "decision": "filtered_out", "summary": "Meets 80% threshold."},
    )
    assert eval_res2.status_code == 200
    assert eval_res2.json()["status"] == "qualified"


@pytest.mark.asyncio
async def test_status_sync_across_stage_move_and_inbox(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://jobs.ashbyhq.com/acme/backend-1"], "source_portal": "startups"},
    )
    job_id = imp.json()["imported_jobs"][0]["id"]
    await client.post(
        f"/api/jobs/{job_id}/extracted",
        json={
            "title": "Senior Backend Engineer",
            "company_name": "Acme Sync",
            "jd_text": "Build resilient Python APIs and PostgreSQL pipelines.",
        },
    )
    await client.post("/api/jobs/select-batch", json={"job_ids": [job_id]})

    apps = (await client.get("/api/applications")).json()
    app_id = next(a["id"] for a in apps if a["job_id"] == job_id)

    # Move manually to offer -> Job Board effective_status and status must sync to "offer"
    patch_res = await client.patch(
        f"/api/applications/{app_id}/stage",
        json={"status": "offer", "notes": "Verbal offer received"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["status"] == "offer"

    jobs_res = await client.get("/api/jobs?status=offer")
    assert jobs_res.status_code == 200
    matched = [j for j in jobs_res.json() if j["id"] == job_id]
    assert len(matched) == 1
    assert matched[0]["application_status"] == "offer"
    assert matched[0]["effective_status"] == "offer"
    assert matched[0]["status"] == "offer"

    # Inbox event moves application to interview -> Job.status syncs to interview
    await client.post(
        "/api/inbox/events",
        json={
            "events": [
                {
                    "event_type": "interview",
                    "summary": "Final panel scheduled",
                    "application_id": app_id,
                    "email_thread_id": "thread-sync-1",
                }
            ]
        },
    )
    await db_session.rollback()
    job_after = (await client.get("/api/jobs")).json()
    j_row = next(j for j in job_after if j["id"] == job_id)
    assert j_row["status"] == "interview"
    assert j_row["effective_status"] == "interview"


@pytest.mark.asyncio
async def test_aggressive_apply_auto_submits_but_pauses_on_unknown_questions(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await client.put(
        "/api/applications/settings",
        json={"auto_apply_without_approval": True, "min_qualified_percent": 70},
    )

    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://jobs.lever.co/fastco/eng-1"], "source_portal": "linkedin"},
    )
    job_id = imp.json()["imported_jobs"][0]["id"]
    await client.post("/api/jobs/select-batch", json={"job_ids": [job_id]})

    apps = (await client.get("/api/applications")).json()
    app_id = next(a["id"] for a in apps if a["job_id"] == job_id)

    # 1. Unknown questions MUST still pause in needs_answers
    uq_res = await client.post(
        f"/api/applications/{app_id}/unknown-questions",
        json={"questions": ["What is your expected equity range?"]},
    )
    assert uq_res.status_code == 200
    assert uq_res.json()["status"] == "needs_answers"

    # 2. Once all fields are ready, ready-for-approval auto-submits when Aggressive mode is ON
    rfa_res = await client.post(
        f"/api/applications/{app_id}/ready-for-approval",
        json={"form_snapshot": {"full_name": "Test User"}},
    )
    assert rfa_res.status_code == 200
    assert rfa_res.json()["status"] == "submitting"
    assert rfa_res.json()["approval_granted"] is True

    submit_tasks = (
        await db_session.execute(
            select(AgentTask).where(AgentTask.task_type == "submit_application")
        )
    ).scalars().all()
    assert len(submit_tasks) >= 1
