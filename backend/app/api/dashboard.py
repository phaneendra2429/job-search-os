from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import (
    AgentTask,
    Application,
    ApplicationEvent,
    Contact,
    Job,
    QAEntry,
)
from app.schemas.dto import DashboardOverviewResponse

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("/overview", response_model=DashboardOverviewResponse)
async def get_dashboard_overview(db: AsyncSession = Depends(get_db)) -> DashboardOverviewResponse:
    total_jobs = await db.scalar(select(func.count(Job.id))) or 0
    qualified_jobs = await db.scalar(
        select(func.count(Job.id)).where(Job.status.in_(["qualified", "selected"]))
    ) or 0
    active_applications = await db.scalar(select(func.count(Application.id))) or 0
    awaiting_approval = await db.scalar(
        select(func.count(Application.id)).where(Application.status == "awaiting_approval")
    ) or 0
    pending_questions = await db.scalar(
        select(func.count(QAEntry.id)).where(QAEntry.status == "pending_review")
    ) or 0
    discovered_contacts = await db.scalar(select(func.count(Contact.id))) or 0
    replied_contacts = await db.scalar(
        select(func.count(Contact.id)).where(Contact.outreach_status == "replied")
    ) or 0
    recruiter_replies_count = await db.scalar(
        select(func.count(ApplicationEvent.id)).where(
            ApplicationEvent.event_type == "recruiter_reply"
        )
    ) or 0
    assessments_count = await db.scalar(
        select(func.count(ApplicationEvent.id)).where(
            ApplicationEvent.event_type == "assessment"
        )
    ) or 0
    interviews_count = await db.scalar(
        select(func.count(ApplicationEvent.id)).where(
            ApplicationEvent.event_type == "interview"
        )
    ) or 0
    pending_tasks = await db.scalar(
        select(func.count(AgentTask.id)).where(AgentTask.status == "pending")
    ) or 0
    running_tasks = await db.scalar(
        select(func.count(AgentTask.id)).where(AgentTask.status.in_(["claimed", "running"]))
    ) or 0
    failed_tasks = await db.scalar(
        select(func.count(AgentTask.id)).where(AgentTask.status.in_(["failed", "dead_letter"]))
    ) or 0

    return DashboardOverviewResponse(
        total_jobs=total_jobs,
        qualified_jobs=qualified_jobs,
        active_applications=active_applications,
        awaiting_approval=awaiting_approval,
        pending_questions=pending_questions,
        discovered_contacts=discovered_contacts,
        replied_contacts=replied_contacts,
        recruiter_replies_count=recruiter_replies_count,
        assessments_count=assessments_count,
        interviews_count=interviews_count,
        pending_tasks=pending_tasks,
        running_tasks=running_tasks,
        failed_tasks=failed_tasks,
    )
