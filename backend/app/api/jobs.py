from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import Application, Company, Job
from app.schemas.dto import (
    CompanyRead,
    CompanyTargetUpdate,
    JobBatchDeleteRequest,
    JobBatchSelectRequest,
    JobEvaluationSubmit,
    JobExtractionSubmit,
    JobImportRequest,
    JobImportResponse,
    JobNotFoundRequest,
    JobRead,
    JobStatusUpdate,
)
from app.services.crm_outbox import (
    queue_company_upsert,
    queue_job_archive,
    queue_job_upsert,
    queue_milestone_note,
)
from app.services.status_sync import derive_effective_job_status, get_pipeline_settings
from app.services.task_queue import complete_task, enqueue_task
from app.services.url_dedup import canonicalize_url, detect_portal

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


@router.get("", response_model=list[JobRead])
async def list_jobs(
    status: str | None = Query(default=None),
    source_portal: str | None = Query(default=None),
    min_score: int | None = Query(default=None, ge=0, le=100),
    search: str | None = Query(default=None),
    sort_by: str = Query(default="created_at", pattern="^(created_at|match_score)$"),
    limit: int = Query(default=100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> list[JobRead]:
    conditions = []
    if source_portal:
        conditions.append(Job.source_portal == source_portal)
    if min_score is not None:
        conditions.append(Job.match_score.is_not(None))
        conditions.append(Job.match_score >= min_score)
    if search:
        pattern = f"%{search.strip()}%"
        conditions.append(
            or_(
                Job.title.ilike(pattern),
                Job.company_name.ilike(pattern),
                Job.location.ilike(pattern),
                Job.canonical_url.ilike(pattern),
            )
        )

    stmt = select(Job)
    if conditions:
        stmt = stmt.where(and_(*conditions))

    if sort_by == "match_score":
        stmt = stmt.order_by(Job.match_score.desc().nulls_last(), Job.created_at.desc())
    else:
        stmt = stmt.order_by(Job.created_at.desc())

    stmt = stmt.limit(limit)
    jobs = (await db.execute(stmt)).scalars().all()
    if not jobs:
        return []

    job_ids = [j.id for j in jobs]
    app_rows = (
        await db.execute(select(Application).where(Application.job_id.in_(job_ids)))
    ).scalars().all()
    app_by_job = {a.job_id: a for a in app_rows}

    enriched: list[JobRead] = []
    for row in jobs:
        app_row = app_by_job.get(row.id)
        app_status = app_row.status if app_row else None
        effective = derive_effective_job_status(row.status, app_status)
        if status and effective != status and row.status != status:
            continue
        item = JobRead.model_validate(row)
        item.application_id = app_row.id if app_row else None
        item.application_status = app_status
        item.effective_status = effective
        enriched.append(item)
    return enriched


@router.post("/import", response_model=JobImportResponse)
async def import_job_urls(
    payload: JobImportRequest,
    db: AsyncSession = Depends(get_db),
) -> JobImportResponse:
    """Import a batch of job URLs, removing duplicates in backend and queueing OpenBot JD extraction."""
    seen_in_batch: set[str] = set()
    candidates: list[tuple[str, str]] = []
    duplicate_urls: list[str] = []
    invalid_count = 0

    for raw in payload.urls:
        canonical = canonicalize_url(raw)
        if not canonical or "." not in canonical:
            invalid_count += 1
            continue
        if canonical in seen_in_batch:
            duplicate_urls.append(raw.strip())
            continue
        seen_in_batch.add(canonical)
        candidates.append((raw.strip(), canonical))

    existing_urls: set[str] = set()
    if candidates:
        canonical_list = [c for _, c in candidates]
        existing_rows = await db.execute(
            select(Job.canonical_url).where(Job.canonical_url.in_(canonical_list))
        )
        existing_urls = set(existing_rows.scalars().all())

    imported_jobs: list[Job] = []
    for raw, canonical in candidates:
        if canonical in existing_urls:
            duplicate_urls.append(raw)
            continue

        job = Job(
            raw_url=raw,
            canonical_url=canonical,
            source_portal=detect_portal(canonical, fallback=payload.source_portal),
            status="imported",
        )
        db.add(job)
        await db.flush()

        await enqueue_task(
            db,
            skill_name="job-processing",
            task_type="extract_jd",
            payload={
                "job_id": str(job.id),
                "raw_url": job.raw_url,
                "canonical_url": job.canonical_url,
                "source_portal": job.source_portal,
            },
            priority=30,
        )
        await queue_job_upsert(db, job)
        imported_jobs.append(job)

    await db.commit()
    for job in imported_jobs:
        await db.refresh(job)

    return JobImportResponse(
        submitted_count=len(payload.urls),
        imported_count=len(imported_jobs),
        duplicate_count=len(duplicate_urls),
        invalid_count=invalid_count,
        imported_jobs=[JobRead.model_validate(j) for j in imported_jobs],
        duplicate_urls=duplicate_urls,
    )


@router.post("/{job_id}/extracted", response_model=JobRead)
async def submit_job_extraction(
    job_id: uuid.UUID,
    payload: JobExtractionSubmit,
    db: AsyncSession = Depends(get_db),
) -> JobRead:
    """Save extracted JD fields from OpenBot, upsert Company, and auto-enqueue AI evaluation."""
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")

    # Upsert company by normalized name or domain
    company = await db.scalar(
        select(Company).where(Company.name.ilike(payload.company_name.strip()))
    )
    if company is None:
        company = Company(
            name=payload.company_name.strip(),
            domain=payload.company_domain.strip().lower() if payload.company_domain else None,
        )
        db.add(company)
        await db.flush()

    job.company_id = company.id
    job.company_name = company.name
    job.title = payload.title.strip()
    job.location = payload.location.strip() if payload.location else None
    job.salary_range = payload.salary_range.strip() if payload.salary_range else None
    job.jd_text = payload.jd_text.strip()
    job.status = "processing"
    await queue_company_upsert(db, company)
    await queue_job_upsert(db, job, company_crm_id=company.twenty_crm_id)

    await enqueue_task(
        db,
        skill_name="job-evaluation",
        task_type="evaluate_job",
        payload={
            "job_id": str(job.id),
            "title": job.title,
            "company_name": job.company_name,
            "is_target_company": company.is_target_company,
            "location": job.location,
            "canonical_url": job.canonical_url,
        },
        priority=35,
    )

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={
                "job_id": str(job.id),
                "title": job.title,
                "company_name": job.company_name,
                "next_task": "evaluate_job",
            },
        )
    else:
        await db.commit()

    await db.refresh(job)
    return JobRead.model_validate(job)


@router.post("/{job_id}/evaluation", response_model=JobRead)
async def submit_job_evaluation(
    job_id: uuid.UUID,
    payload: JobEvaluationSubmit,
    db: AsyncSession = Depends(get_db),
) -> JobRead:
    """Save OpenBot's AI evaluation score, strengths/gaps, and qualification decision."""
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")

    pipeline_cfg = await get_pipeline_settings(db)
    threshold = pipeline_cfg["min_qualified_percent"]
    job.match_score = payload.match_score
    job.status = "qualified" if payload.match_score >= threshold else payload.decision
    job.evaluation_json = {
        "summary": payload.summary,
        "strengths": payload.strengths,
        "gaps": payload.gaps,
        "keywords_matched": payload.keywords_matched,
        "provider_model": payload.provider_model,
    }
    await queue_job_upsert(db, job)
    await queue_milestone_note(
        db,
        title=f"Job Evaluated ({job.match_score}% · {job.status})",
        body=payload.summary or f"Match score: {job.match_score}% — Decision: {job.status}",
        target_entity_type="job",
        target_entity_id=job.id,
        target_crm_id=job.twenty_crm_id,
    )

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={
                "job_id": str(job.id),
                "match_score": job.match_score,
                "decision": job.status,
            },
        )
    else:
        await db.commit()

    await db.refresh(job)
    return JobRead.model_validate(job)


@router.patch("/{job_id}/status", response_model=JobRead)
async def update_job_status(
    job_id: uuid.UUID,
    payload: JobStatusUpdate,
    db: AsyncSession = Depends(get_db),
) -> JobRead:
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    job.status = payload.status
    await db.commit()
    await db.refresh(job)
    return JobRead.model_validate(job)


@router.post("/select-batch")
async def select_jobs_for_application(
    payload: JobBatchSelectRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Mark selected jobs and queue application preparation tasks for OpenBot."""
    queued = 0
    for job_id in payload.job_ids:
        job = await db.get(Job, job_id)
        if job is None:
            continue
        job.status = "selected"

        existing_app = await db.scalar(select(Application).where(Application.job_id == job.id))
        if existing_app is None:
            app_row = Application(job_id=job.id, status="queued")
            db.add(app_row)
            await db.flush()
            await enqueue_task(
                db,
                skill_name="resume-building",
                task_type="generate_resume",
                payload={"job_id": str(job.id), "application_id": str(app_row.id)},
                priority=40,
            )
            await queue_job_upsert(db, job, app_status=app_row.status)
            queued += 1

    await db.commit()
    return {"queued_applications": queued}


@router.post("/apply-qualified")
async def apply_qualified_jobs(db: AsyncSession = Depends(get_db)) -> dict[str, int]:
    """Queue all unapplied jobs >= min_qualified_percent and archive those below as filtered_out."""
    cfg = await get_pipeline_settings(db)
    threshold = int(cfg["min_qualified_percent"])

    jobs = (await db.execute(select(Job))).scalars().all()
    existing_app_job_ids = set(
        (await db.execute(select(Application.job_id))).scalars().all()
    )

    queued = 0
    archived = 0
    for job in jobs:
        if job.id in existing_app_job_ids:
            continue
        if job.match_score is None:
            continue
        if job.match_score >= threshold:
            job.status = "selected"
            app_row = Application(job_id=job.id, status="queued")
            db.add(app_row)
            await db.flush()
            await enqueue_task(
                db,
                skill_name="resume-building",
                task_type="generate_resume",
                payload={"job_id": str(job.id), "application_id": str(app_row.id)},
                priority=40,
            )
            await queue_job_upsert(db, job, app_status=app_row.status)
            queued += 1
        elif job.status not in {"filtered_out", "rejected"}:
            job.status = "filtered_out"
            await queue_job_archive(db, job, reason=f"Below Min Qualified % threshold ({threshold}%)")
            archived += 1

    await db.commit()
    return {
        "queued_applications": queued,
        "archived_count": archived,
        "threshold": threshold,
    }


@router.get("/companies/list", response_model=list[CompanyRead])
async def list_companies(db: AsyncSession = Depends(get_db)) -> list[CompanyRead]:
    result = await db.execute(select(Company).order_by(Company.is_target_company.desc(), Company.name.asc()))
    return [CompanyRead.model_validate(c) for c in result.scalars().all()]


@router.patch("/companies/{company_id}", response_model=CompanyRead)
async def toggle_target_company(
    company_id: uuid.UUID,
    payload: CompanyTargetUpdate,
    db: AsyncSession = Depends(get_db),
) -> CompanyRead:
    company = await db.get(Company, company_id)
    if company is None:
        raise HTTPException(status_code=404, detail="Company not found")
    company.is_target_company = payload.is_target_company
    await db.commit()
    await db.refresh(company)
    return CompanyRead.model_validate(company)


@router.post("/delete-batch")
async def delete_jobs_batch(
    payload: JobBatchDeleteRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Hard-delete multiple jobs (and their cascaded applications/documents) in one request."""
    to_delete = (await db.execute(select(Job).where(Job.id.in_(payload.job_ids)))).scalars().all()
    for job in to_delete:
        await queue_job_archive(db, job, reason="Deleted in batch from Portal")
    res = await db.execute(delete(Job).where(Job.id.in_(payload.job_ids)))
    await db.commit()
    return {"deleted_count": res.rowcount or 0}


@router.post("/{job_id}/not-found")
async def mark_job_not_found(
    job_id: uuid.UUID,
    payload: JobNotFoundRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    """Hard-delete a verified not-found/expired/closed job and complete its OpenBot task with an audit log."""
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")

    canonical_url = job.canonical_url
    await queue_job_archive(db, job, reason=f"Not Found / Closed: {payload.reason}")
    await db.execute(delete(Job).where(Job.id == job_id))

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={
                "deleted": True,
                "job_id": str(job_id),
                "canonical_url": canonical_url,
                "reason": payload.reason,
            },
        )
    else:
        await db.commit()

    return {"deleted": True, "job_id": str(job_id), "reason": payload.reason}


@router.delete("/{job_id}")
async def delete_job(
    job_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    await queue_job_archive(db, job, reason="Deleted in Portal")
    await db.execute(delete(Job).where(Job.id == job_id))
    await db.commit()
    return {"deleted": True}


@router.get("/{job_id}", response_model=JobRead)
async def get_job(job_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> JobRead:
    job = await db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Job not found")
    return JobRead.model_validate(job)
