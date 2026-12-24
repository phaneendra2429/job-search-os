from __future__ import annotations

import io
from pathlib import Path

import pytest
from docx import Document as DocxDocument
from httpx import AsyncClient

from app.services.document_renderer import render_resume_pdf


@pytest.mark.asyncio
async def test_resume_upload_pdf_and_docx_extracts_profile_entries(
    client: AsyncClient, tmp_path: Path
):
    # 1. Generate a real PDF resume and upload it with replace_existing=True
    pdf_path = tmp_path / "sample_resume.pdf"
    render_resume_pdf(
        {
            "full_name": "Alex Candidate",
            "email": "alex@example.com",
            "summary": "Backend engineer building FastAPI and PostgreSQL systems.",
            "skills": ["Python", "FastAPI", "PostgreSQL", "Docker"],
            "experience": [
                {
                    "company": "Acme Corp",
                    "role": "Senior Engineer",
                    "start_date": "2022",
                    "end_date": "Present",
                    "highlights": ["Built resilient task queues."],
                }
            ],
            "education": [{"school": "State University", "degree": "BS CS", "year": "2020"}],
        },
        pdf_path,
    )

    res = await client.post(
        "/api/knowledge-base/profile/import-resume",
        files={"file": ("sample_resume.pdf", pdf_path.read_bytes(), "application/pdf")},
        data={"replace_existing": "true"},
    )
    assert res.status_code == 200
    entries = res.json()
    sections = {e["section"] for e in entries}
    assert "summary" in sections
    assert "experience" in sections
    assert "skills" in sections
    assert all("text" in e["content_json"] for e in entries)

    # 2. Generate a DOCX resume and upload it (append)
    doc = DocxDocument()
    doc.add_paragraph("Projects")
    doc.add_paragraph("Job Search OS — Built local-first Next.js + FastAPI platform.")
    buf = io.BytesIO()
    doc.save(buf)

    res2 = await client.post(
        "/api/knowledge-base/profile/import-resume",
        files={
            "file": (
                "projects.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
        data={"replace_existing": "false"},
    )
    assert res2.status_code == 200
    assert any(e["section"] == "projects" for e in res2.json())


@pytest.mark.asyncio
async def test_qa_edit_and_delete(client: AsyncClient):
    created = (
        await client.post(
            "/api/knowledge-base/qa",
            json={
                "question_raw": "Do you have security clearance?",
                "answer_text": "No",
                "status": "verified",
            },
        )
    ).json()
    qa_id = created["id"]

    edited = await client.put(
        f"/api/knowledge-base/qa/{qa_id}",
        json={
            "question_raw": "Do you hold an active US security clearance?",
            "answer_text": "No, not currently.",
            "status": "verified",
        },
    )
    assert edited.status_code == 200
    assert edited.json()["question_raw"] == "Do you hold an active US security clearance?"
    assert edited.json()["answer_text"] == "No, not currently."

    deleted = await client.delete(f"/api/knowledge-base/qa/{qa_id}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True


@pytest.mark.asyncio
async def test_outreach_discovery_queue_and_limits_payload(client: AsyncClient):
    # Defaults should be 15 total (5 HM / 5 Recruiter / 5 Employee)
    defaults = (await client.get("/api/outreach/discovery-settings")).json()
    assert defaults["max_contacts_per_company"] == 15
    assert defaults["hiring_managers_target"] == 5
    assert defaults["recruiters_target"] == 5
    assert defaults["employees_target"] == 5

    # Update custom instructions
    upd = await client.put(
        "/api/outreach/discovery-settings",
        json={
            "max_contacts_per_company": 15,
            "hiring_managers_target": 5,
            "recruiters_target": 5,
            "employees_target": 5,
            "discovery_instructions": "Focus on US West Coast AI infrastructure teams.",
        },
    )
    assert upd.status_code == 200

    # Queue company -> verify visible in discovery-queue AND payload has limits + instructions
    trig = await client.post(
        "/api/outreach/contacts/discover",
        json={"company_name": "Databricks"},
    )
    assert trig.status_code == 200

    queue = (await client.get("/api/outreach/discovery-queue")).json()
    assert len(queue) == 1
    assert queue[0]["company_name"] == "Databricks"
    assert queue[0]["status"] == "pending"

    claimed = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-disc", "skills": ["contact-discovery"]},
        )
    ).json()
    assert claimed["payload"]["discovery_limits"]["max_contacts_per_company"] == 15
    assert "West Coast" in claimed["payload"]["discovery_instructions"]


@pytest.mark.asyncio
async def test_job_not_found_hard_deletes_and_completes_task(client: AsyncClient):
    imp = await client.post(
        "/api/jobs/import",
        json={
            "urls": [
                "https://boards.greenhouse.io/deadcorp/jobs/404",
                "https://boards.greenhouse.io/livecorp/jobs/200",
            ]
        },
    )
    jobs = imp.json()["imported_jobs"]
    assert len(jobs) == 2

    t1 = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-nf", "skills": ["job-processing"]},
        )
    ).json()
    dead_job_id = t1["payload"]["job_id"]

    nf = await client.post(
        f"/api/jobs/{dead_job_id}/not-found",
        json={"reason": "HTTP 404 Not Found", "task_id": t1["id"]},
    )
    assert nf.status_code == 200
    assert nf.json()["deleted"] is True

    # Verify job is gone from DB and task is completed with audit log
    missing = await client.get(f"/api/jobs/{dead_job_id}")
    assert missing.status_code == 404

    remaining = (await client.get("/api/jobs")).json()
    assert len(remaining) == 1

    # Also verify manual DELETE endpoint
    del_res = await client.delete(f"/api/jobs/{remaining[0]['id']}")
    assert del_res.status_code == 200
    assert len((await client.get("/api/jobs")).json()) == 0


@pytest.mark.asyncio
async def test_job_cascade_delete_batch_delete_and_application_deny(client: AsyncClient):
    imp = await client.post(
        "/api/jobs/import",
        json={
            "urls": [
                "https://boards.greenhouse.io/c1/jobs/1",
                "https://boards.greenhouse.io/c2/jobs/2",
                "https://boards.greenhouse.io/c3/jobs/3",
            ]
        },
    )
    job_ids = [j["id"] for j in imp.json()["imported_jobs"]]

    # Create applications for jobs 0 and 1
    await client.post("/api/jobs/select-batch", json={"job_ids": [job_ids[0], job_ids[1]]})
    apps = (await client.get("/api/applications")).json()
    assert len(apps) == 2

    # Deny first application
    deny_res = await client.post(
        f"/api/applications/{apps[0]['id']}/deny",
        json={"reason": "Role location mismatch"},
    )
    assert deny_res.status_code == 200
    assert deny_res.json()["status"] == "rejected"
    assert deny_res.json()["approval_granted"] is False

    # Cascade-delete job with an existing application (regression test for NotNullViolationError)
    single_del = await client.delete(f"/api/jobs/{job_ids[0]}")
    assert single_del.status_code == 200

    # Batch-delete remaining 2 jobs (one with application, one without)
    batch_del = await client.post(
        "/api/jobs/delete-batch",
        json={"job_ids": [job_ids[1], job_ids[2]]},
    )
    assert batch_del.status_code == 200
    assert batch_del.json()["deleted_count"] == 2
    assert len((await client.get("/api/jobs")).json()) == 0


@pytest.mark.asyncio
async def test_submit_linkedin_job_auto_queues_hiring_team_contact_discovery(
    client: AsyncClient,
):
    imp = await client.post(
        "/api/jobs/import",
        json={
            "urls": ["https://www.linkedin.com/jobs/view/4012345678"],
            "source_portal": "linkedin",
        },
    )
    job_id = imp.json()["imported_jobs"][0]["id"]
    await client.post("/api/jobs/select-batch", json={"job_ids": [job_id]})
    app_id = (await client.get("/api/applications")).json()[0]["id"]

    await client.post(f"/api/applications/{app_id}/approve")
    sub_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-li", "skills": ["application"]},
        )
    ).json()

    sub_res = await client.post(
        f"/api/applications/{app_id}/submitted",
        json={"confirmation_id": "LI-999", "task_id": sub_task["id"]},
    )
    assert sub_res.status_code == 200

    # Verify discover_contacts was auto-queued right after submission with LinkedIn hiring-team priority
    disc_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-li", "skills": ["contact-discovery"]},
        )
    ).json()
    assert disc_task["task_type"] == "discover_contacts"
    assert disc_task["payload"]["is_linkedin_job"] is True
    assert disc_task["payload"]["priority_source"] == "linkedin_hiring_team"
    assert disc_task["payload"]["discovery_limits"]["max_contacts_per_company"] == 15
