from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import and_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import AgentTask


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


async def enqueue_task(
    db: AsyncSession,
    *,
    skill_name: str,
    task_type: str,
    payload: dict[str, Any],
    priority: int = 50,
    max_attempts: int = 3,
) -> AgentTask:
    task = AgentTask(
        skill_name=skill_name,
        task_type=task_type,
        status="pending",
        priority=priority,
        payload=payload,
        max_attempts=max_attempts,
        available_at=utcnow(),
    )
    db.add(task)
    await db.flush()
    return task


async def reclaim_expired_leases(db: AsyncSession) -> int:
    """Reset claimed/running tasks whose leases have expired back to pending (or dead_letter)."""
    now = utcnow()
    stmt = select(AgentTask).where(
        and_(
            AgentTask.status.in_(["claimed", "running"]),
            AgentTask.lease_expires_at.is_not(None),
            AgentTask.lease_expires_at < now,
        )
    )
    result = await db.execute(stmt)
    expired_tasks = list(result.scalars().all())
    reclaimed = 0
    for task in expired_tasks:
        if task.attempts >= task.max_attempts:
            task.status = "dead_letter"
            task.error_message = task.error_message or "Lease expired after max attempts"
        else:
            task.status = "pending"
            task.claimed_by = None
            task.lease_expires_at = None
            task.available_at = now
        reclaimed += 1
    if reclaimed:
        await db.flush()
    return reclaimed


async def claim_next_task(
    db: AsyncSession,
    *,
    worker_id: str,
    skills: list[str] | None = None,
    lease_seconds: int = 300,
) -> AgentTask | None:
    """Atomically claim the highest-priority pending task for OpenBot."""
    await reclaim_expired_leases(db)
    now = utcnow()

    conditions = [
        AgentTask.status == "pending",
        AgentTask.available_at <= now,
    ]
    if skills:
        conditions.append(AgentTask.skill_name.in_(skills))

    stmt = (
        select(AgentTask)
        .where(and_(*conditions))
        .order_by(AgentTask.priority.asc(), AgentTask.created_at.asc())
        .limit(1)
    )

    dialect_name = db.bind.dialect.name if db.bind is not None else ""
    if dialect_name == "postgresql":
        stmt = stmt.with_for_update(skip_locked=True)

    result = await db.execute(stmt)
    task = result.scalar_one_or_none()
    if task is None:
        return None

    task.status = "claimed"
    task.claimed_by = worker_id
    task.attempts += 1
    task.lease_expires_at = now + timedelta(seconds=lease_seconds)
    task.updated_at = now
    await db.commit()
    await db.refresh(task)
    return task


async def heartbeat_task(
    db: AsyncSession,
    *,
    task_id: uuid.UUID,
    worker_id: str,
    lease_seconds: int = 300,
) -> AgentTask | None:
    task = await db.get(AgentTask, task_id)
    if task is None:
        return None
    now = utcnow()
    task.status = "running"
    task.claimed_by = worker_id
    task.lease_expires_at = now + timedelta(seconds=lease_seconds)
    task.updated_at = now
    await db.commit()
    await db.refresh(task)
    return task


async def complete_task(
    db: AsyncSession,
    *,
    task_id: uuid.UUID,
    result_payload: dict[str, Any],
) -> AgentTask | None:
    task = await db.get(AgentTask, task_id)
    if task is None:
        return None
    task.status = "completed"
    task.result = result_payload
    task.error_message = None
    task.lease_expires_at = None
    task.updated_at = utcnow()
    await db.commit()
    await db.refresh(task)
    return task


async def pause_task(
    db: AsyncSession,
    *,
    task_id: uuid.UUID,
    reason: str,
    details: dict[str, Any] | None = None,
) -> AgentTask | None:
    task = await db.get(AgentTask, task_id)
    if task is None:
        return None
    task.status = "waiting_user"
    task.lease_expires_at = None
    task.result = {"pause_reason": reason, **(details or {})}
    task.updated_at = utcnow()
    await db.commit()
    await db.refresh(task)
    return task


async def fail_task(
    db: AsyncSession,
    *,
    task_id: uuid.UUID,
    error_message: str,
    retryable: bool = True,
) -> AgentTask | None:
    task = await db.get(AgentTask, task_id)
    if task is None:
        return None
    now = utcnow()
    task.error_message = error_message
    task.lease_expires_at = None
    task.updated_at = now

    if retryable and task.attempts < task.max_attempts:
        backoff_seconds = min(30 * (2 ** max(task.attempts - 1, 0)), 600)
        task.status = "pending"
        task.claimed_by = None
        task.available_at = now + timedelta(seconds=backoff_seconds)
    else:
        task.status = "dead_letter" if task.attempts >= task.max_attempts else "failed"

    await db.commit()
    await db.refresh(task)
    return task


async def retry_task(db: AsyncSession, *, task_id: uuid.UUID) -> AgentTask | None:
    task = await db.get(AgentTask, task_id)
    if task is None:
        return None
    now = utcnow()
    task.status = "pending"
    task.claimed_by = None
    task.lease_expires_at = None
    task.error_message = None
    task.attempts = 0
    task.available_at = now
    task.updated_at = now
    await db.commit()
    await db.refresh(task)
    return task
