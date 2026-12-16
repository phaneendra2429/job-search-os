from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_phase3_resume_validation_rendering_unknown_questions_and_submission(
    client: AsyncClient,
):
    # 1. Import & select a job to create an Application + generate_resume task
    imp = await client.post(
        "/api/jobs/import",
        json={"urls": ["https://boards.greenhouse.io/acme/jobs/777"]},
    )
    job_id = imp.json()["imported_jobs"][0]["id"]

    sel = await client.post("/api/jobs/select-batch", json={"job_ids": [job_id]})
    assert sel.status_code == 200
    assert sel.json()["queued_applications"] == 1

    apps = (await client.get("/api/applications")).json()
    assert len(apps) == 1
    app_id = apps[0]["id"]

    # 2. Fabricated company fails truthfulness validation (does NOT queue fill_application)
    bad_render = await client.post(
        "/api/documents/render-resume",
        json={
            "application_id": app_id,
            "resume_data": {
                "full_name": "Your Name",
                "skills": ["Python", "FastAPI"],
                "experience": [
                    {
                        "company": "Fake Hallucinated Corp",
                        "role": "CTO",
                        "highlights": ["Invented everything"],
                    }
                ],
            },
        },
    )
    assert bad_render.status_code == 200
    assert bad_render.json()["validation_passed"] is False
    assert "Fake Hallucinated Corp" in bad_render.json()["validation_report"]["unverified_companies"]

    # 3. Verified experience from seeded Master Profile ("Example Corp") passes & generates PDF + DOCX
    resume_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-p3", "skills": ["resume-building"]},
        )
    ).json()

    good_render = await client.post(
        "/api/documents/render-resume",
        json={
            "application_id": app_id,
            "task_id": resume_task["id"],
            "resume_data": {
                "full_name": "Your Name",
                "email": "you@example.com",
                "location": "San Francisco, CA",
                "summary": "Backend engineer specializing in Python and FastAPI.",
                "skills": ["Python", "FastAPI", "PostgreSQL", "Docker"],
                "experience": [
                    {
                        "company": "Example Corp",
                        "role": "Senior Software Engineer",
                        "start_date": "2023-01",
                        "end_date": "Present",
                        "highlights": ["Operated FastAPI microservices at 50M+ requests/mo."],
                    }
                ],
            },
        },
    )
    assert good_render.status_code == 200
    body = good_render.json()
    assert body["validation_passed"] is True
    assert body["pdf_document"]["page_count"] == 1

    # Verify PDF & DOCX download endpoints return valid binary files
    pdf_dl = await client.get(f"/api/documents/{body['pdf_document']['id']}/download")
    assert pdf_dl.status_code == 200
    assert pdf_dl.content.startswith(b"%PDF")

    docx_dl = await client.get(f"/api/documents/{body['docx_document']['id']}/download")
    assert docx_dl.status_code == 200
    assert docx_dl.content[:2] == b"PK"  # DOCX is a zip archive

    # 4. OpenBot claims auto-enqueued fill_application and hits an unknown question
    fill_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-p3", "skills": ["application"]},
        )
    ).json()
    assert fill_task["task_type"] == "fill_application"

    pause_res = await client.post(
        f"/api/applications/{app_id}/unknown-questions",
        json={
            "questions": ["What is your earliest start date?"],
            "form_snapshot": {"email": "you@example.com"},
            "task_id": fill_task["id"],
        },
    )
    assert pause_res.status_code == 200
    assert pause_res.json()["status"] == "needs_answers"

    # 5. User approves the unknown question -> application auto-resumes fill_application!
    pending_qs = (await client.get("/api/knowledge-base/qa?status=pending_review")).json()
    assert len(pending_qs) == 1
    qa_approve = await client.patch(
        f"/api/knowledge-base/qa/{pending_qs[0]['id']}",
        json={"answer_text": "2 weeks notice", "status": "verified"},
    )
    assert qa_approve.status_code == 200

    resumed_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-p3", "skills": ["application"]},
        )
    ).json()
    assert resumed_task["task_type"] == "fill_application"
    assert resumed_task["payload"]["resumed_after_qa"] is True

    # 6. OpenBot marks ready-for-approval -> User approves -> OpenBot submits!
    ready_res = await client.post(
        f"/api/applications/{app_id}/ready-for-approval",
        json={
            "form_snapshot": {
                "email": "you@example.com",
                "earliest_start_date": "2 weeks notice",
            },
            "task_id": resumed_task["id"],
        },
    )
    assert ready_res.status_code == 200
    assert ready_res.json()["status"] == "awaiting_approval"

    approve_res = await client.post(f"/api/applications/{app_id}/approve")
    assert approve_res.status_code == 200
    assert approve_res.json()["approval_granted"] is True
    assert approve_res.json()["status"] == "submitting"

    submit_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-p3", "skills": ["application"]},
        )
    ).json()
    assert submit_task["task_type"] == "submit_application"

    submitted = await client.post(
        f"/api/applications/{app_id}/submitted",
        json={"confirmation_id": "GH-987654", "task_id": submit_task["id"]},
    )
    assert submitted.status_code == 200
    assert submitted.json()["status"] == "submitted"

    job_after = (await client.get(f"/api/jobs/{job_id}")).json()
    assert job_after["status"] == "applied"
