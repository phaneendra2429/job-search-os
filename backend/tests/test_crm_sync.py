from __future__ import annotations

import importlib.util
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import AgentTask, Contact, Job


def _load_worker_module():
    worker_path = Path(__file__).resolve().parents[2] / "openbot" / "client" / "crm_sync_worker.py"
    spec = importlib.util.spec_from_file_location("crm_sync_worker", worker_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.mark.asyncio
async def test_import_enqueues_crm_sync_and_sync_complete_is_idempotent(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/twenty/eng-1"], "source_portal": "greenhouse"},
    )
    assert imp.status_code == 200
    job_id = imp.json()["imported_jobs"][0]["id"]

    tasks = (
        await db_session.execute(
            select(AgentTask).where(AgentTask.task_type == "crm_sync")
        )
    ).scalars().all()
    assert len(tasks) == 1
    assert tasks[0].payload["entity_type"] == "job"
    assert tasks[0].payload["entity_id"] == job_id
    assert tasks[0].payload["action"] == "upsert"
    assert tasks[0].payload["name_prefix"] == ""

    # Complete sync with a fake Twenty CRM ID
    comp = await client.post(
        "/api/crm/sync-complete",
        json={
            "entity_type": "job",
            "entity_id": job_id,
            "twenty_crm_id": "opp-twenty-123",
            "task_id": str(tasks[0].id),
        },
    )
    assert comp.status_code == 200
    assert comp.json()["twenty_crm_id"] == "opp-twenty-123"

    # Check status endpoint counts it as synced
    status_res = await client.get("/api/crm/status")
    assert status_res.status_code == 200
    assert status_res.json()["jobs"]["synced"] == 1
    assert status_res.json()["jobs"]["unsynced"] == 0


@pytest.mark.asyncio
async def test_delete_and_not_found_enqueue_archive_and_backfill(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    # Import a job & create a contact directly with no CRM ID
    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/twenty/404-job"]},
    )
    job_id = imp.json()["imported_jobs"][0]["id"]
    await client.post(
        f"/api/jobs/{job_id}/not-found",
        json={"reason": "HTTP 404 expired"},
    )

    archive_tasks = (
        await db_session.execute(
            select(AgentTask).where(AgentTask.task_type == "crm_sync")
        )
    ).scalars().all()
    actions = [t.payload["action"] for t in archive_tasks]
    assert "archive" in actions

    # Contact backfill via /api/crm/sync-all
    c = Contact(full_name="Sam CRM", role_category="recruiter")
    db_session.add(c)
    await db_session.commit()

    bf = await client.post("/api/crm/sync-all")
    assert bf.status_code == 200
    assert bf.json()["contacts"] == 1

    # Delete contact enqueues archive note
    del_c = await client.delete(f"/api/outreach/contacts/{c.id}")
    assert del_c.status_code == 200

    all_crm = (
        await db_session.execute(
            select(AgentTask).where(AgentTask.task_type == "crm_sync")
        )
    ).scalars().all()
    contact_archives = [
        t for t in all_crm if t.payload["entity_type"] == "contact" and t.payload["action"] == "archive"
    ]
    assert len(contact_archives) == 1


@pytest.mark.asyncio
async def test_test_env_sets_test_prefix_on_crm_sync(
    db_session: AsyncSession,
) -> None:
    from app.services.crm_outbox import queue_job_upsert

    j = Job(
        raw_url="https://example.com/test-job",
        canonical_url="https://example.com/test-job",
        title="Test Role",
        status="imported",
    )
    db_session.add(j)
    await db_session.flush()
    db_session.info["env"] = "test"
    await queue_job_upsert(db_session, j)
    await db_session.commit()

    t = (
        await db_session.execute(
            select(AgentTask).where(AgentTask.task_type == "crm_sync")
        )
    ).scalar_one()
    assert t.payload["is_test"] is True
    assert t.payload["name_prefix"] == "[TEST] "


def test_deterministic_worker_handles_upsert_prefix_archive_and_retry(monkeypatch) -> None:
    worker = _load_worker_module()

    tasks_queue = [
        {
            "id": "task-1",
            "payload": {
                "entity_type": "job",
                "entity_id": "job-1",
                "twenty_crm_id": None,
                "action": "upsert",
                "name_prefix": "[TEST] ",
                "data": {"title": "Staff Eng", "company_name": "Stripe", "stage": "QUALIFIED"},
            },
        },
        {
            "id": "task-2",
            "payload": {
                "entity_type": "company",
                "entity_id": "comp-1",
                "twenty_crm_id": None,
                "action": "upsert",
                "name_prefix": "",
                "data": {"name": "RateLimitedCo"},
            },
        },
    ]
    calls: list[tuple[str, str, Any]] = []

    def fake_http(url: str, method: str = "GET", body: Any = None, headers: Any = None, timeout: int = 30):
        calls.append((method, url, body))
        if url.endswith("/api/tasks/claim"):
            if tasks_queue:
                return 200, tasks_queue.pop(0)
            return 204, None
        if url.endswith("/rest/opportunities"):
            assert body["name"].startswith("[TEST] ")
            return 201, {"data": {"createOpportunity": {"id": "opp-999"}}}
        if url.endswith("/rest/companies"):
            return 429, {"error": "rate limit"}
        if url.endswith("/api/crm/sync-complete"):
            return 200, {"updated": True}
        if url.endswith("/fail"):
            return 200, {"failed": True}
        return 200, {}

    monkeypatch.setattr(worker, "_http_json", fake_http)
    summary = worker.process_pending_crm_tasks(
        crm_url="https://api.twenty.com",
        crm_key="fake-key",
        jobsearch_url="http://127.0.0.1:8000",
        env_name="test",
    )
    assert summary == {"synced": 1, "archived": 0, "failed": 1}
    complete_calls = [c for c in calls if c[1].endswith("/api/crm/sync-complete")]
    assert complete_calls[0][2]["twenty_crm_id"] == "opp-999"
    fail_calls = [c for c in calls if c[1].endswith("/fail")]
    assert fail_calls[0][2]["retryable"] is True
