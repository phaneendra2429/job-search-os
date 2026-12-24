from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import EnvName, get_db, get_env
from app.models.entities import AgentTask
from app.schemas.dto import (
    TaskClaimRequest,
    TaskCompleteRequest,
    TaskFailRequest,
    TaskHeartbeatRequest,
    TaskPauseRequest,
    TaskRead,
)
from app.services.task_queue import (
    claim_next_task,
    complete_task,
    fail_task,
    heartbeat_task,
    pause_task,
    reclaim_expired_leases,
    retry_task,
)

router = APIRouter(prefix="/api/tasks", tags=["agent-tasks"])


@router.get("", response_model=list[TaskRead])
async def list_tasks(
    status_filter: str | None = Query(default=None, alias="status"),
    skill_name: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> list[TaskRead]:
    stmt = select(AgentTask).order_by(AgentTask.created_at.desc()).limit(limit)
    if status_filter:
        if status_filter == "failed":
            stmt = stmt.where(AgentTask.status.in_(["failed", "dead_letter"]))
        else:
            stmt = stmt.where(AgentTask.status == status_filter)
    if skill_name:
        stmt = stmt.where(AgentTask.skill_name == skill_name)
    result = await db.execute(stmt)
    return [TaskRead.model_validate(t) for t in result.scalars().all()]


@router.post("/claim", response_model=TaskRead | None)
async def claim_task_endpoint(
    payload: TaskClaimRequest,
    response: Response,
    active_env: EnvName = Depends(get_env),
    db: AsyncSession = Depends(get_db),
) -> TaskRead | None:
    task = await claim_next_task(
        db,
        worker_id=payload.worker_id,
        skills=payload.skills,
        lease_seconds=payload.lease_seconds,
    )
    if task is None:
        response.status_code = status.HTTP_204_NO_CONTENT
        return None
    task_read = TaskRead.model_validate(task)
    if active_env == "test":
        task_read.payload = {**task_read.payload, "env": "test", "dry_run": True}
    return task_read


@router.post("/reclaim-expired")
async def reclaim_expired_endpoint(db: AsyncSession = Depends(get_db)) -> dict[str, int]:
    count = await reclaim_expired_leases(db)
    await db.commit()
    return {"reclaimed": count}


@router.post("/retry-all-failed")
async def retry_all_failed_endpoint(db: AsyncSession = Depends(get_db)) -> dict[str, int]:
    """Bulk-recover all failed and dead_letter tasks back to pending."""
    rows = (
        await db.execute(
            select(AgentTask).where(AgentTask.status.in_(["failed", "dead_letter"]))
        )
    ).scalars().all()
    count = 0
    for task in rows:
        await retry_task(db, task_id=task.id)
        count += 1
    return {"retried": count}


@router.post("/{task_id}/heartbeat", response_model=TaskRead)
async def heartbeat_endpoint(
    task_id: uuid.UUID,
    payload: TaskHeartbeatRequest,
    db: AsyncSession = Depends(get_db),
) -> TaskRead:
    task = await heartbeat_task(
        db,
        task_id=task_id,
        worker_id=payload.worker_id,
        lease_seconds=payload.lease_seconds,
    )
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return TaskRead.model_validate(task)


@router.post("/{task_id}/complete", response_model=TaskRead)
async def complete_endpoint(
    task_id: uuid.UUID,
    payload: TaskCompleteRequest,
    db: AsyncSession = Depends(get_db),
) -> TaskRead:
    task = await complete_task(db, task_id=task_id, result_payload=payload.result)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return TaskRead.model_validate(task)


@router.post("/{task_id}/pause", response_model=TaskRead)
async def pause_endpoint(
    task_id: uuid.UUID,
    payload: TaskPauseRequest,
    db: AsyncSession = Depends(get_db),
) -> TaskRead:
    task = await pause_task(db, task_id=task_id, reason=payload.reason, details=payload.details)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return TaskRead.model_validate(task)


@router.post("/{task_id}/fail", response_model=TaskRead)
async def fail_endpoint(
    task_id: uuid.UUID,
    payload: TaskFailRequest,
    db: AsyncSession = Depends(get_db),
) -> TaskRead:
    task = await fail_task(
        db,
        task_id=task_id,
        error_message=payload.error_message,
        retryable=payload.retryable,
    )
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return TaskRead.model_validate(task)


@router.post("/{task_id}/retry", response_model=TaskRead)
async def retry_endpoint(
    task_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> TaskRead:
    task = await retry_task(db, task_id=task_id)
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found")
    return TaskRead.model_validate(task)
