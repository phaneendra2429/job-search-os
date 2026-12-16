from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import Application, ProfileEntry, QAEntry
from app.schemas.dto import (
    ProfileEntryCreate,
    ProfileEntryRead,
    ProfileEntryUpdate,
    QAEntryCreate,
    QAEntryRead,
    QAEntryUpdate,
)
from app.services.task_queue import enqueue_task
from app.services.url_dedup import normalize_question

router = APIRouter(prefix="/api/knowledge-base", tags=["knowledge-base"])


@router.get("/profile", response_model=list[ProfileEntryRead])
async def list_profile_entries(db: AsyncSession = Depends(get_db)) -> list[ProfileEntryRead]:
    result = await db.execute(select(ProfileEntry).order_by(ProfileEntry.section.asc()))
    return [ProfileEntryRead.model_validate(row) for row in result.scalars().all()]


@router.post("/profile", response_model=ProfileEntryRead)
async def create_profile_entry(
    payload: ProfileEntryCreate,
    db: AsyncSession = Depends(get_db),
) -> ProfileEntryRead:
    entry = ProfileEntry(
        section=payload.section,
        title=payload.title,
        content_json=payload.content_json,
        verified=payload.verified,
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return ProfileEntryRead.model_validate(entry)


@router.put("/profile/{entry_id}", response_model=ProfileEntryRead)
async def update_profile_entry(
    entry_id: uuid.UUID,
    payload: ProfileEntryUpdate,
    db: AsyncSession = Depends(get_db),
) -> ProfileEntryRead:
    entry = await db.get(ProfileEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Profile entry not found")
    if payload.section is not None:
        entry.section = payload.section
    if payload.title is not None:
        entry.title = payload.title
    if payload.content_json is not None:
        entry.content_json = payload.content_json
    if payload.verified is not None:
        entry.verified = payload.verified
    await db.commit()
    await db.refresh(entry)
    return ProfileEntryRead.model_validate(entry)


@router.delete("/profile/{entry_id}")
async def delete_profile_entry(
    entry_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    entry = await db.get(ProfileEntry, entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Profile entry not found")
    await db.delete(entry)
    await db.commit()
    return {"deleted": True}


@router.get("/qa", response_model=list[QAEntryRead])
async def list_qa_entries(
    status: str | None = Query(default=None),
    q: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[QAEntryRead]:
    stmt = select(QAEntry).order_by(QAEntry.updated_at.desc())
    if status:
        stmt = stmt.where(QAEntry.status == status)
    if q:
        stmt = stmt.where(QAEntry.question_normalized.contains(normalize_question(q)))
    result = await db.execute(stmt)
    return [QAEntryRead.model_validate(row) for row in result.scalars().all()]


@router.post("/qa", response_model=QAEntryRead)
async def upsert_qa_entry(
    payload: QAEntryCreate,
    db: AsyncSession = Depends(get_db),
) -> QAEntryRead:
    normalized = normalize_question(payload.question_raw)
    existing = await db.scalar(select(QAEntry).where(QAEntry.question_normalized == normalized))
    if existing:
        if payload.answer_text is not None:
            existing.answer_text = payload.answer_text
            existing.status = payload.status
        await db.commit()
        await db.refresh(existing)
        return QAEntryRead.model_validate(existing)

    entry = QAEntry(
        question_normalized=normalized,
        question_raw=payload.question_raw.strip(),
        answer_text=payload.answer_text,
        status=payload.status,
        source_application_id=payload.source_application_id,
    )
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return QAEntryRead.model_validate(entry)


@router.patch("/qa/{qa_id}", response_model=QAEntryRead)
async def approve_qa_entry(
    qa_id: uuid.UUID,
    payload: QAEntryUpdate,
    db: AsyncSession = Depends(get_db),
) -> QAEntryRead:
    """Verify an unknown question answer; auto-resumes paused application when all questions are resolved."""
    entry = await db.get(QAEntry, qa_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Q&A entry not found")
    entry.answer_text = payload.answer_text
    entry.status = payload.status
    await db.flush()

    if entry.source_application_id and payload.status == "verified":
        remaining = (
            await db.scalar(
                select(func.count(QAEntry.id)).where(
                    QAEntry.source_application_id == entry.source_application_id,
                    QAEntry.status == "pending_review",
                )
            )
            or 0
        )
        if remaining == 0:
            app_row = await db.get(Application, entry.source_application_id)
            if app_row and app_row.status == "needs_answers":
                app_row.status = "filling_form"
                await enqueue_task(
                    db,
                    skill_name="application",
                    task_type="fill_application",
                    payload={
                        "application_id": str(app_row.id),
                        "job_id": str(app_row.job_id),
                        "resumed_after_qa": True,
                    },
                    priority=25,
                )

    await db.commit()
    await db.refresh(entry)
    return QAEntryRead.model_validate(entry)
