from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import AgentTask, Application, Company, Contact, Job
from app.schemas.dto import CRMSyncCompleteRequest
from app.services.crm_outbox import (
    queue_application_upsert,
    queue_company_upsert,
    queue_contact_upsert,
    queue_job_upsert,
)
from app.services.task_queue import complete_task

router = APIRouter(prefix="/api/crm", tags=["crm"])


@router.get("/status")
async def get_crm_status(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    """Return synced vs unsynced counts and pending/failed crm_sync task counts."""
    async def _counts(model: type[Any]) -> dict[str, int]:
        total = await db.scalar(select(func.count(model.id))) or 0
        synced = (
            await db.scalar(select(func.count(model.id)).where(model.twenty_crm_id.is_not(None)))
            or 0
        )
        return {"total": total, "synced": synced, "unsynced": max(0, total - synced)}

    pending_tasks = (
        await db.scalar(
            select(func.count(AgentTask.id)).where(
                AgentTask.task_type == "crm_sync",
                AgentTask.status.in_(["pending", "claimed", "running"]),
            )
        )
        or 0
    )
    failed_tasks = (
        await db.scalar(
            select(func.count(AgentTask.id)).where(
                AgentTask.task_type == "crm_sync",
                AgentTask.status.in_(["failed", "dead_letter"]),
            )
        )
        or 0
    )

    return {
        "companies": await _counts(Company),
        "jobs": await _counts(Job),
        "applications": await _counts(Application),
        "contacts": await _counts(Contact),
        "pending_tasks": pending_tasks,
        "failed_tasks": failed_tasks,
    }


@router.post("/sync-all")
async def sync_all_missing_to_crm(db: AsyncSession = Depends(get_db)) -> dict[str, int]:
    """Backfill crm_sync upsert tasks for every record missing a twenty_crm_id."""
    queued = 0

    companies = (
        await db.execute(select(Company).where(Company.twenty_crm_id.is_(None)))
    ).scalars().all()
    for c in companies:
        await queue_company_upsert(db, c)
        queued += 1

    jobs = (await db.execute(select(Job).where(Job.twenty_crm_id.is_(None)))).scalars().all()
    for j in jobs:
        app_row = await db.scalar(select(Application).where(Application.job_id == j.id))
        await queue_job_upsert(db, j, app_status=app_row.status if app_row else None)
        queued += 1

    apps = (
        await db.execute(select(Application).where(Application.twenty_crm_id.is_(None)))
    ).scalars().all()
    for a in apps:
        await queue_application_upsert(db, a)
        queued += 1

    contacts = (
        await db.execute(select(Contact).where(Contact.twenty_crm_id.is_(None)))
    ).scalars().all()
    for ct in contacts:
        await queue_contact_upsert(db, ct)
        queued += 1

    await db.commit()
    return {
        "queued": queued,
        "companies": len(companies),
        "jobs": len(jobs),
        "applications": len(apps),
        "contacts": len(contacts),
    }


@router.post("/sync-complete")
async def complete_crm_sync(
    payload: CRMSyncCompleteRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Record the returned twenty_crm_id & timestamp from the deterministic crm_sync_worker."""
    now = datetime.now(timezone.utc)
    updated = False

    if payload.entity_id and payload.entity_type != "note":
        model_map = {
            "company": Company,
            "job": Job,
            "application": Application,
            "contact": Contact,
        }
        model = model_map.get(payload.entity_type)
        if model is None:
            raise HTTPException(status_code=400, detail=f"Unsupported entity_type: {payload.entity_type}")
        row = await db.get(model, payload.entity_id)
        if row is not None:
            if payload.twenty_crm_id:
                row.twenty_crm_id = payload.twenty_crm_id
            row.crm_synced_at = now
            updated = True
            # Keep Job and Application twenty_crm_id mirrored when an Opportunity is created/updated
            if payload.entity_type == "application" and payload.twenty_crm_id:
                job = await db.get(Job, row.job_id)
                if job is not None and not job.twenty_crm_id:
                    job.twenty_crm_id = payload.twenty_crm_id
                    job.crm_synced_at = now
            elif payload.entity_type == "job" and payload.twenty_crm_id:
                app_row = await db.scalar(select(Application).where(Application.job_id == row.id))
                if app_row is not None and not app_row.twenty_crm_id:
                    app_row.twenty_crm_id = payload.twenty_crm_id
                    app_row.crm_synced_at = now

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={
                "entity_type": payload.entity_type,
                "entity_id": str(payload.entity_id) if payload.entity_id else None,
                "twenty_crm_id": payload.twenty_crm_id,
                "synced_at": now.isoformat(),
            },
        )
    else:
        await db.commit()

    return {
        "updated": updated,
        "entity_type": payload.entity_type,
        "twenty_crm_id": payload.twenty_crm_id,
        "crm_synced_at": now.isoformat(),
    }
