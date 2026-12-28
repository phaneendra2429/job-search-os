from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import Application, ApplicationEvent, Contact, Job, OutreachMessage
from app.schemas.dto import ApplicationEventRead, InboxSyncSubmit
from app.services.campaign_engine import pause_contact_campaigns_on_reply
from app.services.crm_outbox import queue_application_upsert, queue_milestone_note
from app.services.status_sync import sync_job_status_from_application
from app.services.task_queue import complete_task, enqueue_task

router = APIRouter(prefix="/api/inbox", tags=["inbox"])

EVENT_TO_APP_STATUS = {
    "assessment": "assessment",
    "interview": "interview",
    "offer": "offer",
    "rejection": "rejected",
}


@router.get("/events", response_model=list[ApplicationEventRead])
async def list_inbox_events(
    event_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
) -> list[ApplicationEventRead]:
    stmt = select(ApplicationEvent).order_by(ApplicationEvent.occurred_at.desc()).limit(limit)
    if event_type:
        stmt = stmt.where(ApplicationEvent.event_type == event_type)
    rows = (await db.execute(stmt)).scalars().all()

    enriched: list[ApplicationEventRead] = []
    for r in rows:
        company_name: str | None = None
        job_title: str | None = None
        app_status: str | None = None
        if r.application_id:
            app_row = await db.get(Application, r.application_id)
            if app_row:
                app_status = app_row.status
                job = await db.get(Job, app_row.job_id)
                if job:
                    company_name = job.company_name
                    job_title = job.title
        enriched.append(
            ApplicationEventRead(
                id=r.id,
                application_id=r.application_id,
                event_type=r.event_type,
                summary=r.summary,
                email_thread_id=r.email_thread_id,
                occurred_at=r.occurred_at,
                company_name=company_name,
                job_title=job_title,
                application_status=app_status,
            )
        )
    return enriched


@router.post("/sync/trigger")
async def trigger_inbox_sync(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    """Queue an immediate sync_inbox task for OpenBot Email Management skill."""
    task = await enqueue_task(
        db,
        skill_name="email-management",
        task_type="sync_inbox",
        payload={"triggered_at": datetime.now(timezone.utc).isoformat()},
        priority=25,
    )
    await db.commit()
    return {"task_id": str(task.id), "status": "queued"}


@router.post("/events", response_model=list[ApplicationEventRead])
async def ingest_inbox_events(
    payload: InboxSyncSubmit,
    db: AsyncSession = Depends(get_db),
) -> list[ApplicationEventRead]:
    """Ingest classified email replies, assessments, interviews, offers, and rejections from OpenBot."""
    created: list[ApplicationEvent] = []
    now = datetime.now(timezone.utc)

    for item in payload.events:
        # Deduplicate by email_thread_id + event_type if provided
        if item.email_thread_id:
            existing = await db.scalar(
                select(ApplicationEvent).where(
                    ApplicationEvent.email_thread_id == item.email_thread_id,
                    ApplicationEvent.event_type == item.event_type,
                )
            )
            if existing is not None:
                continue

        app_id: uuid.UUID | None = item.application_id
        if app_id is None and item.company_name:
            job = await db.scalar(
                select(Job)
                .where(Job.company_name.ilike(f"%{item.company_name.strip()}%"))
                .order_by(Job.updated_at.desc())
            )
            if job:
                app_row = await db.scalar(select(Application).where(Application.job_id == job.id))
                if app_row:
                    app_id = app_row.id

        ev = ApplicationEvent(
            application_id=app_id,
            event_type=item.event_type,
            summary=item.summary.strip(),
            email_thread_id=item.email_thread_id,
            occurred_at=now,
        )
        db.add(ev)
        await db.flush()
        created.append(ev)

        # Advance application pipeline stage automatically & keep Job.status synced
        if app_id and item.event_type in EVENT_TO_APP_STATUS:
            app_row = await db.get(Application, app_id)
            if app_row:
                app_row.status = EVENT_TO_APP_STATUS[item.event_type]
                await sync_job_status_from_application(db, app_row)
                await queue_application_upsert(db, app_row)
                await queue_milestone_note(
                    db,
                    title=f"Inbox Signal: {item.event_type}",
                    body=item.summary.strip()[:500],
                    target_entity_type="application",
                    target_entity_id=app_row.id,
                    target_crm_id=app_row.twenty_crm_id,
                )

        # If sender matches a known Contact, log inbound reply and halt automated follow-ups
        if item.sender_email:
            contact = await db.scalar(
                select(Contact).where(Contact.email == item.sender_email.strip().lower())
            )
            if contact:
                contact.outreach_status = "replied"
                await pause_contact_campaigns_on_reply(
                    db, contact.id, reason=f"Inbound email ({item.event_type})"
                )
                db.add(
                    OutreachMessage(
                        contact_id=contact.id,
                        channel="email",
                        direction="inbound",
                        sequence_step=0,
                        subject=item.subject,
                        body=item.summary.strip(),
                        status="replied",
                        sent_at=now,
                    )
                )

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={"events_ingested": len(created)},
        )
    else:
        await db.commit()

    for ev in created:
        await db.refresh(ev)
    return [ApplicationEventRead.model_validate(e) for e in created]
