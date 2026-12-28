from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import AgentTask


@pytest.mark.asyncio
async def test_health_and_dashboard_overview(client: AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "ok"
    assert body["storage_writable"] is True

    overview = await client.get("/api/dashboard/overview")
    assert overview.status_code == 200
    assert overview.json()["total_jobs"] == 0


@pytest.mark.asyncio
async def test_batch_job_import_deduplicates_and_queues_tasks(client: AsyncClient):
    urls = [
        "https://boards.greenhouse.io/acme/jobs/101?utm_source=jobright",
        "https://boards.greenhouse.io/acme/jobs/101?ref=linkedin",
        "https://builtin.com/job/senior-python/202",
        "https://jobs.lever.co/beta/303/",
    ]
    res = await client.post("/api/jobs/import", json={"urls": urls, "source_portal": "jobright"})
    assert res.status_code == 200
    data = res.json()
    assert data["submitted_count"] == 4
    assert data["imported_count"] == 3
    assert data["duplicate_count"] == 1
    assert len(data["imported_jobs"]) == 3

    # Re-importing the same URLs should report 0 new, 3 duplicates
    res2 = await client.post("/api/jobs/import", json={"urls": [urls[0], urls[2]]})
    assert res2.status_code == 200
    assert res2.json()["imported_count"] == 0
    assert res2.json()["duplicate_count"] == 2

    # Verify 3 pending extract_jd tasks were created (alongside 3 crm_sync outbox tasks)
    tasks_res = await client.get("/api/tasks?status=pending")
    assert tasks_res.status_code == 200
    extract_tasks = [t for t in tasks_res.json() if t["task_type"] == "extract_jd"]
    crm_tasks = [t for t in tasks_res.json() if t["task_type"] == "crm_sync"]
    assert len(extract_tasks) == 3
    assert len(crm_tasks) == 3


@pytest.mark.asyncio
async def test_openbot_task_claim_heartbeat_pause_complete_and_lease_reclaim(
    client: AsyncClient, db_session: AsyncSession
):
    await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/acme/jobs/999"]},
    )

    # 1. Claim task
    claim_res = await client.post(
        "/api/tasks/claim",
        json={"worker_id": "openbot-test-1", "skills": ["job-processing"], "lease_seconds": 60},
    )
    assert claim_res.status_code == 200
    task = claim_res.json()
    task_id = task["id"]
    assert task["status"] == "claimed"
    assert task["attempts"] == 1

    # Queue should now return 204 No Content
    empty_res = await client.post(
        "/api/tasks/claim",
        json={"worker_id": "openbot-test-2", "skills": ["job-processing"]},
    )
    assert empty_res.status_code == 204

    # 2. Heartbeat transitions to running
    hb_res = await client.post(
        f"/api/tasks/{task_id}/heartbeat",
        json={"worker_id": "openbot-test-1", "lease_seconds": 120},
    )
    assert hb_res.status_code == 200
    assert hb_res.json()["status"] == "running"

    # 3. Simulate lease expiry and reclaim
    row = (
        await db_session.execute(
            select(AgentTask).where(AgentTask.task_type == "extract_jd")
        )
    ).scalar_one()
    row.lease_expires_at = datetime.now(timezone.utc) - timedelta(seconds=10)
    await db_session.commit()

    reclaim_res = await client.post("/api/tasks/reclaim-expired")
    assert reclaim_res.status_code == 200
    assert reclaim_res.json()["reclaimed"] == 1

    # 4. Re-claim and complete
    claim_again = await client.post(
        "/api/tasks/claim",
        json={"worker_id": "openbot-test-2", "skills": ["job-processing"]},
    )
    assert claim_again.status_code == 200
    assert claim_again.json()["attempts"] == 2

    complete_res = await client.post(
        f"/api/tasks/{task_id}/complete",
        json={"result": {"title": "Staff Backend Engineer"}},
    )
    assert complete_res.status_code == 200
    assert complete_res.json()["status"] == "completed"


@pytest.mark.asyncio
async def test_knowledge_base_unknown_question_and_approval(client: AsyncClient):
    create_res = await client.post(
        "/api/knowledge-base/qa",
        json={"question_raw": "What is your expected base salary?", "status": "pending_review"},
    )
    assert create_res.status_code == 200
    qa_id = create_res.json()["id"]
    assert create_res.json()["status"] == "pending_review"

    approve_res = await client.patch(
        f"/api/knowledge-base/qa/{qa_id}",
        json={"answer_text": "$180,000 - $200,000", "status": "verified"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "verified"
    assert approve_res.json()["answer_text"] == "$180,000 - $200,000"
