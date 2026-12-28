from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import (
    Application,
    ApplicationEvent,
    Document,
    Job,
    QAEntry,
    SystemSetting,
)
from app.schemas.dto import (
    ApplicationDenyRequest,
    ApplicationDetailRead,
    ApplicationRead,
    ApplicationReadyForApprovalRequest,
    ApplicationStageUpdateRequest,
    ApplicationSubmittedRequest,
    ApplicationUnknownQuestionsRequest,
    DocumentRead,
    PipelineSettingsUpdate,
)
from app.services.crm_outbox import queue_application_upsert, queue_milestone_note
from app.services.status_sync import (
    get_pipeline_settings,
    save_pipeline_settings,
    sync_job_status_from_application,
)
from app.services.task_queue import complete_task, enqueue_task, pause_task
from app.services.url_dedup import normalize_question

router = APIRouter(prefix="/api/applications", tags=["applications"])


@router.get("/settings")
async def read_pipeline_settings(db: AsyncSession = Depends(get_db)) -> dict[str, object]:
    """Read pipeline settings: auto_apply_without_approval and min_qualified_percent."""
    return await get_pipeline_settings(db)


@router.put("/settings")
async def update_pipeline_settings(
    payload: PipelineSettingsUpdate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    """Persist pipeline settings (per environment database)."""
    return await save_pipeline_settings(
        db,
        auto_apply_without_approval=payload.auto_apply_without_approval,
        min_qualified_percent=payload.min_qualified_percent,
    )


@router.get("", response_model=list[ApplicationDetailRead])
async def list_applications(
    status: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[ApplicationDetailRead]:
    stmt = select(Application).order_by(Application.updated_at.desc())
    if status:
        stmt = stmt.where(Application.status == status)
    apps = (await db.execute(stmt)).scalars().all()

    results: list[ApplicationDetailRead] = []
    for app_row in apps:
        job = await db.get(Job, app_row.job_id)
        docs = (
            await db.execute(
                select(Document)
                .where(Document.application_id == app_row.id)
                .order_by(Document.created_at.desc())
            )
        ).scalars().all()
        pending_q = (
            await db.scalar(
                select(func.count(QAEntry.id)).where(
                    QAEntry.source_application_id == app_row.id,
                    QAEntry.status == "pending_review",
                )
            )
            or 0
        )
        results.append(
            ApplicationDetailRead(
                id=app_row.id,
                job_id=app_row.job_id,
                job_title=job.title if job else None,
                company_name=job.company_name if job else None,
                canonical_url=job.canonical_url if job else None,
                status=app_row.status,
                approval_granted=app_row.approval_granted,
                notes=app_row.notes,
                form_snapshot=app_row.form_snapshot or {},
                resume_doc_id=app_row.resume_doc_id,
                cover_letter_doc_id=app_row.cover_letter_doc_id,
                documents=[DocumentRead.model_validate(d) for d in docs],
                pending_questions_count=pending_q,
                submitted_at=app_row.submitted_at,
                created_at=app_row.created_at,
                updated_at=app_row.updated_at,
            )
        )
    return results


@router.post("/{application_id}/unknown-questions", response_model=ApplicationRead)
async def report_unknown_questions(
    application_id: uuid.UUID,
    payload: ApplicationUnknownQuestionsRequest,
    db: AsyncSession = Depends(get_db),
) -> ApplicationRead:
    """Pause application when OpenBot encounters unclear/unknown questions and log them to Knowledge Base."""
    app_row = await db.get(Application, application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    logged_ids: list[str] = []
    for raw_q in payload.questions:
        cleaned = raw_q.strip()
        if not cleaned:
            continue
        norm = normalize_question(cleaned)
        existing = await db.scalar(select(QAEntry).where(QAEntry.question_normalized == norm))
        if existing is None:
            entry = QAEntry(
                question_normalized=norm,
                question_raw=cleaned,
                status="pending_review",
                source_application_id=app_row.id,
            )
            db.add(entry)
            await db.flush()
            logged_ids.append(str(entry.id))
        else:
            if existing.status != "verified":
                existing.source_application_id = app_row.id
            logged_ids.append(str(existing.id))

    app_row.status = "needs_answers"
    await sync_job_status_from_application(db, app_row)
    await queue_application_upsert(db, app_row)
    if payload.questions:
        await queue_milestone_note(
            db,
            title="Paused: Needs Answers",
            body="Unknown questions: " + " | ".join(payload.questions[:5]),
            target_entity_type="application",
            target_entity_id=app_row.id,
            target_crm_id=app_row.twenty_crm_id,
        )
    if payload.form_snapshot:
        app_row.form_snapshot = payload.form_snapshot

    if payload.task_id:
        await pause_task(
            db,
            task_id=payload.task_id,
            reason="unknown_questions",
            details={"application_id": str(app_row.id), "question_ids": logged_ids},
        )
    else:
        await db.commit()

    await db.refresh(app_row)
    return ApplicationRead.model_validate(app_row)


@router.post("/{application_id}/ready-for-approval", response_model=ApplicationRead)
async def mark_ready_for_approval(
    application_id: uuid.UUID,
    payload: ApplicationReadyForApprovalRequest,
    db: AsyncSession = Depends(get_db),
) -> ApplicationRead:
    """OpenBot reports a filled form snapshot. Pauses for approval unless Aggressive mode is ON."""
    app_row = await db.get(Application, application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    app_row.form_snapshot = payload.form_snapshot
    if payload.notes:
        app_row.notes = payload.notes

    pipeline_cfg = await get_pipeline_settings(db)
    if pipeline_cfg["auto_apply_without_approval"]:
        app_row.approval_granted = True
        app_row.status = "submitting"
        await sync_job_status_from_application(db, app_row)
        await enqueue_task(
            db,
            skill_name="application",
            task_type="submit_application",
            payload={
                "application_id": str(app_row.id),
                "job_id": str(app_row.job_id),
                "auto_approved": True,
            },
            priority=20,
        )
        db.add(
            ApplicationEvent(
                application_id=app_row.id,
                event_type="status_change",
                summary="Auto-approved (Aggressive Apply mode ON); queued for immediate submission.",
                occurred_at=datetime.now(timezone.utc),
            )
        )
        if payload.task_id:
            await complete_task(
                db,
                task_id=payload.task_id,
                result_payload={
                    "application_id": str(app_row.id),
                    "auto_approved": True,
                    "status": "submitting",
                },
            )
        else:
            await db.commit()
    else:
        app_row.status = "awaiting_approval"
        await sync_job_status_from_application(db, app_row)
        if payload.task_id:
            await pause_task(
                db,
                task_id=payload.task_id,
                reason="awaiting_final_approval",
                details={"application_id": str(app_row.id)},
            )
        else:
            await db.commit()

    await db.refresh(app_row)
    return ApplicationRead.model_validate(app_row)


@router.post("/{application_id}/approve", response_model=ApplicationRead)
async def approve_application(
    application_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> ApplicationRead:
    """User grants final submission approval in the Portal -> enqueues submit_application for OpenBot."""
    app_row = await db.get(Application, application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")
    app_row.approval_granted = True
    app_row.status = "submitting"
    await sync_job_status_from_application(db, app_row)
    await queue_application_upsert(db, app_row)
    await enqueue_task(
        db,
        skill_name="application",
        task_type="submit_application",
        payload={"application_id": str(app_row.id), "job_id": str(app_row.job_id)},
        priority=20,
    )
    await db.commit()
    await db.refresh(app_row)
    return ApplicationRead.model_validate(app_row)


@router.post("/{application_id}/deny", response_model=ApplicationRead)
async def deny_application(
    application_id: uuid.UUID,
    payload: ApplicationDenyRequest | None = None,
    db: AsyncSession = Depends(get_db),
) -> ApplicationRead:
    """User denies/cancels an application in the Portal -> marks rejected and prevents submission."""
    app_row = await db.get(Application, application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    reason = (payload.reason if payload else "Denied by user in Portal").strip()
    app_row.approval_granted = False
    app_row.status = "rejected"
    app_row.notes = reason
    await sync_job_status_from_application(db, app_row)

    db.add(
        ApplicationEvent(
            application_id=app_row.id,
            event_type="rejection",
            summary=f"Application denied in Portal: {reason}",
            occurred_at=datetime.now(timezone.utc),
        )
    )
    await db.commit()
    await db.refresh(app_row)
    return ApplicationRead.model_validate(app_row)


@router.patch("/{application_id}/stage", response_model=ApplicationRead)
async def update_application_stage(
    application_id: uuid.UUID,
    payload: ApplicationStageUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> ApplicationRead:
    """Move an application to a new pipeline stage and keep Job.status synchronized."""
    app_row = await db.get(Application, application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    prev_status = app_row.status
    app_row.status = payload.status
    if payload.status == "submitted" and app_row.submitted_at is None:
        app_row.submitted_at = datetime.now(timezone.utc)
    if payload.notes is not None:
        app_row.notes = payload.notes

    await sync_job_status_from_application(db, app_row)
    await queue_application_upsert(db, app_row)
    db.add(
        ApplicationEvent(
            application_id=app_row.id,
            event_type="offer"
            if payload.status == "offer"
            else "interview"
            if payload.status == "interview"
            else "assessment"
            if payload.status == "assessment"
            else "rejection"
            if payload.status == "rejected"
            else "status_change",
            summary=f"Stage updated: {prev_status} -> {payload.status}"
            + (f" ({payload.notes})" if payload.notes else ""),
            occurred_at=datetime.now(timezone.utc),
        )
    )
    await queue_milestone_note(
        db,
        title=f"Stage: {prev_status} → {payload.status}",
        body=payload.notes or f"Application moved from {prev_status} to {payload.status}.",
        target_entity_type="application",
        target_entity_id=app_row.id,
        target_crm_id=app_row.twenty_crm_id,
    )
    await db.commit()
    await db.refresh(app_row)
    return ApplicationRead.model_validate(app_row)


@router.post("/{application_id}/submitted", response_model=ApplicationRead)
async def mark_application_submitted(
    application_id: uuid.UUID,
    payload: ApplicationSubmittedRequest,
    db: AsyncSession = Depends(get_db),
) -> ApplicationRead:
    """OpenBot confirms final form submission -> updates Application, Job, and logs ApplicationEvent."""
    app_row = await db.get(Application, application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    now = datetime.now(timezone.utc)
    app_row.status = "submitted"
    app_row.submitted_at = now
    if payload.notes:
        app_row.notes = payload.notes

    job = await db.get(Job, app_row.job_id)
    if job is not None:
        job.status = "applied"

    summary = "Application submitted via OpenBot."
    if payload.confirmation_id:
        summary += f" Confirmation ID: {payload.confirmation_id}"
    db.add(
        ApplicationEvent(
            application_id=app_row.id,
            event_type="status_change",
            summary=summary,
            occurred_at=now,
        )
    )
    await queue_application_upsert(db, app_row, job=job)
    await queue_milestone_note(
        db,
        title="Application Submitted",
        body=summary,
        target_entity_type="application",
        target_entity_id=app_row.id,
        target_crm_id=app_row.twenty_crm_id,
    )

    # Auto-queue Contact Discovery right after submission (prioritizing LinkedIn "Meet the hiring team" for LinkedIn jobs)
    if job is not None:
        is_linkedin_job = (job.source_portal or "").lower() == "linkedin" or (
            "linkedin.com" in (job.canonical_url or "").lower()
        )
        disc_setting = await db.get(SystemSetting, "discovery_settings")
        disc_cfg = (
            disc_setting.value
            if disc_setting and isinstance(disc_setting.value, dict)
            else {
                "max_contacts_per_company": 15,
                "hiring_managers_target": 5,
                "recruiters_target": 5,
                "employees_target": 5,
                "discovery_instructions": (
                    "For LinkedIn jobs, first capture contacts from the 'Meet the hiring team' section "
                    "on the job posting and tag them accurately (hiring_manager, recruiter, employee). "
                    "Then search company contacts in regular style up to the target limits."
                ),
            }
        )
        await enqueue_task(
            db,
            skill_name="contact-discovery",
            task_type="discover_contacts",
            payload={
                "application_id": str(app_row.id),
                "job_id": str(job.id),
                "company_id": str(job.company_id) if job.company_id else None,
                "company_name": job.company_name,
                "job_title": job.title,
                "source_portal": job.source_portal,
                "canonical_url": job.canonical_url,
                "is_linkedin_job": is_linkedin_job,
                "priority_source": "linkedin_hiring_team" if is_linkedin_job else "company_search",
                "discovery_limits": {
                    "max_contacts_per_company": disc_cfg.get("max_contacts_per_company", 15),
                    "hiring_managers_target": disc_cfg.get("hiring_managers_target", 5),
                    "recruiters_target": disc_cfg.get("recruiters_target", 5),
                    "employees_target": disc_cfg.get("employees_target", 5),
                },
                "discovery_instructions": disc_cfg.get("discovery_instructions", ""),
            },
            priority=40,
        )

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={
                "application_id": str(app_row.id),
                "confirmation_id": payload.confirmation_id,
                "submitted_at": now.isoformat(),
            },
        )
    else:
        await db.commit()

    await db.refresh(app_row)
    return ApplicationRead.model_validate(app_row)
