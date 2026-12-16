from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_phase2_full_job_extraction_evaluation_filtering_and_batch_select(
    client: AsyncClient,
):
    # 1. Import 2 job URLs
    imp = await client.post(
        "/api/jobs/import",
        json={
            "urls": [
                "https://boards.greenhouse.io/acme/jobs/501?utm_source=jobright",
                "https://builtin.com/job/junior-php/502",
            ],
            "source_portal": "jobright",
        },
    )
    assert imp.status_code == 200
    jobs = imp.json()["imported_jobs"]
    assert len(jobs) == 2

    # 2. OpenBot claims first extract_jd task and submits extracted JD
    claim1 = await client.post(
        "/api/tasks/claim",
        json={"worker_id": "openbot-p2", "skills": ["job-processing"]},
    )
    assert claim1.status_code == 200
    t1 = claim1.json()
    job1_id = t1["payload"]["job_id"]

    ext1 = await client.post(
        f"/api/jobs/{job1_id}/extracted",
        json={
            "title": "Senior Backend Engineer (Python/FastAPI)",
            "company_name": "Acme AI",
            "company_domain": "acme.ai",
            "location": "Remote (US)",
            "salary_range": "$180k - $210k",
            "jd_text": "Build high-throughput FastAPI services, PostgreSQL pipelines, and Docker workflows.",
            "task_id": t1["id"],
        },
    )
    assert ext1.status_code == 200
    assert ext1.json()["status"] == "processing"
    assert ext1.json()["company_name"] == "Acme AI"

    # 3. Verify company was upserted and can be starred as target company
    companies = (await client.get("/api/jobs/companies/list")).json()
    assert len(companies) == 1
    star_res = await client.patch(
        f"/api/jobs/companies/{companies[0]['id']}",
        json={"is_target_company": True},
    )
    assert star_res.status_code == 200
    assert star_res.json()["is_target_company"] is True

    # 4. Verify evaluate_job task was auto-enqueued and claim it
    eval_claim = await client.post(
        "/api/tasks/claim",
        json={"worker_id": "openbot-p2", "skills": ["job-evaluation"]},
    )
    assert eval_claim.status_code == 200
    eval_task = eval_claim.json()
    assert eval_task["task_type"] == "evaluate_job"
    assert eval_task["payload"]["job_id"] == job1_id

    # 5. OpenBot submits AI evaluation score
    ev_res = await client.post(
        f"/api/jobs/{job1_id}/evaluation",
        json={
            "match_score": 88,
            "decision": "qualified",
            "summary": "Strong match on Python, FastAPI, PostgreSQL, and Docker.",
            "strengths": ["FastAPI microservices", "PostgreSQL optimization"],
            "gaps": ["Kubernetes experience preferred"],
            "keywords_matched": ["Python", "FastAPI", "PostgreSQL", "Docker"],
            "provider_model": "openbot-default-llm",
            "task_id": eval_task["id"],
        },
    )
    assert ev_res.status_code == 200
    assert ev_res.json()["match_score"] == 88
    assert ev_res.json()["status"] == "qualified"

    # 6. Test Job Board filtering (min_score, status, search, sort_by)
    filtered = await client.get("/api/jobs?status=qualified&min_score=80&search=Acme&sort_by=match_score")
    assert filtered.status_code == 200
    assert len(filtered.json()) == 1
    assert filtered.json()[0]["id"] == job1_id

    # 7. Select qualified job in batch -> creates Application & queues generate_resume
    sel = await client.post("/api/jobs/select-batch", json={"job_ids": [job1_id]})
    assert sel.status_code == 200
    assert sel.json()["queued_applications"] == 1

    resume_tasks = (await client.get("/api/tasks?skill_name=resume-building&status=pending")).json()
    assert len(resume_tasks) == 1
    assert resume_tasks[0]["task_type"] == "generate_resume"
