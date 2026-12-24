from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db, get_storage_dir
from app.models.entities import Application, Document, ProfileEntry
from app.schemas.dto import (
    CoverLetterRenderRequest,
    DocumentRead,
    ResumeRenderRequest,
    ResumeRenderResponse,
)
from app.services.document_renderer import (
    build_storage_paths,
    render_cover_letter_pdf,
    render_resume_docx,
    render_resume_pdf,
    validate_resume_truthfulness,
)
from app.services.task_queue import complete_task, enqueue_task

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.post("/render-resume", response_model=ResumeRenderResponse)
async def render_resume_endpoint(
    payload: ResumeRenderRequest,
    storage_dir: Path = Depends(get_storage_dir),
    db: AsyncSession = Depends(get_db),
) -> ResumeRenderResponse:
    """Validate tailored resume JSON against Master Profile, render PDF + DOCX, and advance pipeline."""
    app_row = await db.get(Application, payload.application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    verified_rows = (
        await db.execute(select(ProfileEntry).where(ProfileEntry.verified.is_(True)))
    ).scalars().all()
    verified_entries = [
        {"section": r.section, "title": r.title, "content": r.content_json}
        for r in verified_rows
    ]

    resume_dict = payload.resume_data.model_dump()
    truth_report = validate_resume_truthfulness(resume_dict, verified_entries)

    pdf_path, docx_path = build_storage_paths(storage_dir, app_row.id, "resume")
    page_count = render_resume_pdf(resume_dict, pdf_path)
    render_resume_docx(resume_dict, docx_path)

    page_ok = page_count <= payload.max_pages
    validation_passed = bool(truth_report["truthfulness_passed"] and page_ok)
    report = {
        **truth_report,
        "page_count": page_count,
        "max_pages": payload.max_pages,
        "page_limit_passed": page_ok,
    }

    pdf_doc = Document(
        application_id=app_row.id,
        doc_type="resume",
        file_format="pdf",
        storage_path=str(pdf_path),
        page_count=page_count,
        validation_passed=validation_passed,
        validation_report=report,
    )
    docx_doc = Document(
        application_id=app_row.id,
        doc_type="resume",
        file_format="docx",
        storage_path=str(docx_path),
        page_count=page_count,
        validation_passed=validation_passed,
        validation_report=report,
    )
    db.add(pdf_doc)
    db.add(docx_doc)
    await db.flush()

    app_row.resume_doc_id = pdf_doc.id
    app_row.status = "filling_form" if validation_passed else "preparing_docs"

    if validation_passed and payload.auto_queue_application:
        await enqueue_task(
            db,
            skill_name="application",
            task_type="fill_application",
            payload={
                "application_id": str(app_row.id),
                "job_id": str(app_row.job_id),
                "resume_doc_id": str(pdf_doc.id),
                "resume_pdf_path": str(pdf_path),
            },
            priority=35,
        )

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={
                "application_id": str(app_row.id),
                "pdf_doc_id": str(pdf_doc.id),
                "docx_doc_id": str(docx_doc.id),
                "validation_passed": validation_passed,
                "page_count": page_count,
            },
        )
    else:
        await db.commit()

    await db.refresh(pdf_doc)
    await db.refresh(docx_doc)
    return ResumeRenderResponse(
        pdf_document=DocumentRead.model_validate(pdf_doc),
        docx_document=DocumentRead.model_validate(docx_doc),
        validation_passed=validation_passed,
        validation_report=report,
    )


@router.post("/render-cover-letter", response_model=DocumentRead)
async def render_cover_letter_endpoint(
    payload: CoverLetterRenderRequest,
    storage_dir: Path = Depends(get_storage_dir),
    db: AsyncSession = Depends(get_db),
) -> DocumentRead:
    app_row = await db.get(Application, payload.application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="Application not found")

    pdf_path, _ = build_storage_paths(storage_dir, app_row.id, "cover_letter")
    page_count = render_cover_letter_pdf(payload.model_dump(), pdf_path)

    doc = Document(
        application_id=app_row.id,
        doc_type="cover_letter",
        file_format="pdf",
        storage_path=str(pdf_path),
        page_count=page_count,
        validation_passed=page_count <= 1,
        validation_report={"page_count": page_count, "max_pages": 1},
    )
    db.add(doc)
    await db.flush()
    app_row.cover_letter_doc_id = doc.id

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={"cover_letter_doc_id": str(doc.id), "page_count": page_count},
        )
    else:
        await db.commit()

    await db.refresh(doc)
    return DocumentRead.model_validate(doc)


@router.get("/{doc_id}/download")
async def download_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> FileResponse:
    doc = await db.get(Document, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    path = Path(doc.storage_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Document file missing on disk")
    media_type = (
        "application/pdf"
        if doc.file_format == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    return FileResponse(
        path=path,
        media_type=media_type,
        filename=f"{doc.doc_type}_{doc.application_id}.{doc.file_format}",
    )


@router.get("/{doc_id}/preview")
async def preview_document(doc_id: uuid.UUID, db: AsyncSession = Depends(get_db)) -> FileResponse:
    """Serve a PDF inline for in-browser preview without triggering a file download."""
    doc = await db.get(Document, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    path = Path(doc.storage_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Document file missing on disk")
    media_type = (
        "application/pdf"
        if doc.file_format == "pdf"
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    return FileResponse(
        path=path,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{doc.doc_type}_{doc.application_id}.{doc.file_format}"'},
    )
