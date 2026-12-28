from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import Application, Company, Contact, Job
from app.services.task_queue import enqueue_task

STATUS_TO_CRM_STAGE: dict[str, str] = {
    "imported": "NEW",
    "processing": "NEW",
    "qualified": "QUALIFIED",
    "selected": "PREPARING_RESUME",
    "queued": "PREPARING_RESUME",
    "preparing_docs": "PREPARING_RESUME",
    "filling_form": "FILLING_FORM",
    "needs_answers": "FILLING_FORM",
    "blocked": "FILLING_FORM",
    "awaiting_approval": "FILLING_FORM",
    "submitting": "SUBMITTED",
    "submitted": "SUBMITTED",
    "applied": "SUBMITTED",
    "assessment": "INTERVIEW",
    "interview": "INTERVIEW",
    "offer": "OFFER",
    "filtered_out": "ARCHIVED",
    "rejected": "ARCHIVED",
    "archived": "ARCHIVED",
}


def map_crm_stage(status: str | None) -> str:
    if not status:
        return "NEW"
    return STATUS_TO_CRM_STAGE.get(status, "NEW")


async def enqueue_crm_sync(
    db: AsyncSession,
    *,
    entity_type: str,
    entity_id: uuid.UUID | str | None,
    action: str,
    data: dict[str, Any],
    twenty_crm_id: str | None = None,
    priority: int = 60,
    env_name: str | None = None,
) -> None:
    """Queue a deterministic crm_sync outbox task without committing the caller's transaction."""
    resolved_env = (env_name or str(db.info.get("env") or "prod")).lower()
    is_test = resolved_env == "test"
    payload = {
        "entity_type": entity_type,
        "entity_id": str(entity_id) if entity_id else None,
        "twenty_crm_id": twenty_crm_id,
        "action": action,
        "is_test": is_test,
        "name_prefix": "[TEST] " if is_test else "",
        "data": data,
    }
    await enqueue_task(
        db,
        skill_name="crm-sync",
        task_type="crm_sync",
        payload=payload,
        priority=priority,
    )


async def queue_company_upsert(
    db: AsyncSession, company: Company, *, env_name: str | None = None
) -> None:
    await enqueue_crm_sync(
        db,
        entity_type="company",
        entity_id=company.id,
        action="upsert",
        twenty_crm_id=company.twenty_crm_id,
        env_name=env_name,
        data={
            "name": company.name,
            "domain": company.domain,
            "is_target_company": company.is_target_company,
        },
    )


async def queue_job_upsert(
    db: AsyncSession,
    job: Job,
    *,
    app_status: str | None = None,
    company_crm_id: str | None = None,
    env_name: str | None = None,
) -> None:
    effective_status = app_status or job.status
    await enqueue_crm_sync(
        db,
        entity_type="job",
        entity_id=job.id,
        action="upsert",
        twenty_crm_id=job.twenty_crm_id,
        env_name=env_name,
        data={
            "title": job.title or job.canonical_url,
            "company_id": str(job.company_id) if job.company_id else None,
            "company_name": job.company_name,
            "company_crm_id": company_crm_id,
            "canonical_url": job.canonical_url,
            "source_portal": job.source_portal,
            "location": job.location,
            "salary_range": job.salary_range,
            "match_score": job.match_score,
            "status": effective_status,
            "stage": map_crm_stage(effective_status),
        },
    )


async def queue_job_archive(
    db: AsyncSession,
    job: Job,
    *,
    reason: str = "Not Found / Deleted in OS",
    env_name: str | None = None,
) -> None:
    await enqueue_crm_sync(
        db,
        entity_type="job",
        entity_id=job.id,
        action="archive",
        twenty_crm_id=job.twenty_crm_id,
        env_name=env_name,
        data={
            "title": job.title or job.canonical_url,
            "company_name": job.company_name,
            "canonical_url": job.canonical_url,
            "stage": "ARCHIVED",
            "note": reason,
        },
    )


async def queue_application_upsert(
    db: AsyncSession,
    app_row: Application,
    job: Job | None = None,
    *,
    env_name: str | None = None,
) -> None:
    target_job = job or await db.get(Job, app_row.job_id)
    company_crm_id = None
    if target_job and target_job.company_id:
        comp = await db.get(Company, target_job.company_id)
        company_crm_id = comp.twenty_crm_id if comp else None
    await enqueue_crm_sync(
        db,
        entity_type="application",
        entity_id=app_row.id,
        action="upsert",
        twenty_crm_id=app_row.twenty_crm_id or (target_job.twenty_crm_id if target_job else None),
        env_name=env_name,
        data={
            "job_id": str(app_row.job_id),
            "title": (target_job.title if target_job else None) or "Job Application",
            "company_name": target_job.company_name if target_job else None,
            "company_crm_id": company_crm_id,
            "canonical_url": target_job.canonical_url if target_job else None,
            "salary_range": target_job.salary_range if target_job else None,
            "match_score": target_job.match_score if target_job else None,
            "status": app_row.status,
            "stage": map_crm_stage(app_row.status),
            "submitted_at": app_row.submitted_at.isoformat() if app_row.submitted_at else None,
            "notes": app_row.notes,
        },
    )


async def queue_contact_upsert(
    db: AsyncSession,
    contact: Contact,
    *,
    company_crm_id: str | None = None,
    env_name: str | None = None,
) -> None:
    if company_crm_id is None and contact.company_id:
        comp = await db.get(Company, contact.company_id)
        company_crm_id = comp.twenty_crm_id if comp else None
    await enqueue_crm_sync(
        db,
        entity_type="contact",
        entity_id=contact.id,
        action="upsert",
        twenty_crm_id=contact.twenty_crm_id,
        env_name=env_name,
        data={
            "full_name": contact.full_name,
            "role_category": contact.role_category,
            "title": contact.title,
            "linkedin_url": contact.linkedin_url,
            "email": contact.email,
            "outreach_status": contact.outreach_status,
            "company_crm_id": company_crm_id,
        },
    )


async def queue_contact_archive(
    db: AsyncSession,
    contact: Contact,
    *,
    reason: str = "Deleted in OS",
    env_name: str | None = None,
) -> None:
    await enqueue_crm_sync(
        db,
        entity_type="contact",
        entity_id=contact.id,
        action="archive",
        twenty_crm_id=contact.twenty_crm_id,
        env_name=env_name,
        data={
            "full_name": contact.full_name,
            "note": reason,
        },
    )


async def queue_milestone_note(
    db: AsyncSession,
    *,
    title: str,
    body: str,
    target_entity_type: str,
    target_entity_id: uuid.UUID | str,
    target_crm_id: str | None = None,
    env_name: str | None = None,
) -> None:
    await enqueue_crm_sync(
        db,
        entity_type="note",
        entity_id=target_entity_id,
        action="create_note",
        twenty_crm_id=target_crm_id,
        env_name=env_name,
        priority=70,
        data={
            "title": title,
            "body": body,
            "target_entity_type": target_entity_type,
            "target_entity_id": str(target_entity_id),
            "target_crm_id": target_crm_id,
        },
    )
