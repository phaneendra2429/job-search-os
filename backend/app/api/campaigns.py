from __future__ import annotations

import copy
import uuid
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import (
    Campaign,
    CampaignEnrollment,
    CampaignStepEvent,
    Company,
    Contact,
)
from app.schemas.dto import (
    CampaignConnectionsSyncRequest,
    CampaignEnrollRequest,
    CampaignStepCompleteRequest,
    CampaignUpdateRequest,
)
from app.services.campaign_engine import (
    advance_campaign_tick,
    build_default_workflow,
    complete_campaign_step,
    enroll_contact_in_role_campaign,
    match_accepted_connections,
    seed_default_campaigns,
)
from app.services.task_queue import enqueue_task

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])


async def _campaign_summary(db: AsyncSession, campaign: Campaign) -> dict[str, Any]:
    total = (
        await db.scalar(
            select(func.count(CampaignEnrollment.id)).where(
                CampaignEnrollment.campaign_id == campaign.id
            )
        )
        or 0
    )
    active = (
        await db.scalar(
            select(func.count(CampaignEnrollment.id)).where(
                CampaignEnrollment.campaign_id == campaign.id,
                CampaignEnrollment.status.in_(["active", "waiting_delay", "waiting_connection"]),
            )
        )
        or 0
    )
    connected = (
        await db.scalar(
            select(func.count(CampaignEnrollment.id)).where(
                CampaignEnrollment.campaign_id == campaign.id,
                CampaignEnrollment.connected_at.is_not(None),
            )
        )
        or 0
    )
    paused_replied = (
        await db.scalar(
            select(func.count(CampaignEnrollment.id)).where(
                CampaignEnrollment.campaign_id == campaign.id,
                CampaignEnrollment.status == "paused_replied",
            )
        )
        or 0
    )
    completed = (
        await db.scalar(
            select(func.count(CampaignEnrollment.id)).where(
                CampaignEnrollment.campaign_id == campaign.id,
                CampaignEnrollment.status == "completed",
            )
        )
        or 0
    )
    return {
        "id": str(campaign.id),
        "role_category": campaign.role_category,
        "name": campaign.name,
        "description": campaign.description,
        "is_active": campaign.is_active,
        "auto_enroll": campaign.auto_enroll,
        "workflow_json": campaign.workflow_json,
        "stats": {
            "total_enrolled": total,
            "active": active,
            "connected": connected,
            "paused_replied": paused_replied,
            "completed": completed,
        },
        "updated_at": campaign.updated_at.isoformat(),
    }


@router.get("")
async def list_campaigns(db: AsyncSession = Depends(get_db)) -> list[dict[str, Any]]:
    await seed_default_campaigns(db)
    campaigns = (await db.execute(select(Campaign).order_by(Campaign.name.asc()))).scalars().all()
    order = {"hiring_manager": 0, "recruiter": 1, "employee": 2}
    campaigns_sorted = sorted(campaigns, key=lambda c: order.get(c.role_category, 9))
    return [await _campaign_summary(db, c) for c in campaigns_sorted]


@router.get("/analytics/overview")
async def campaigns_analytics_overview(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    await seed_default_campaigns(db)
    campaigns = (await db.execute(select(Campaign))).scalars().all()
    order = {"hiring_manager": 0, "recruiter": 1, "employee": 2}
    campaigns = sorted(campaigns, key=lambda c: order.get(c.role_category, 9))

    totals = {
        "total_enrolled": 0,
        "active": 0,
        "connected": 0,
        "paused_replied": 0,
        "completed": 0,
    }
    per_campaign: list[dict[str, Any]] = []

    for c in campaigns:
        summary = await _campaign_summary(db, c)
        for k in totals:
            totals[k] += summary["stats"][k]

        nodes = (c.workflow_json or {}).get("nodes", [])
        stages: list[dict[str, Any]] = []
        for node in nodes:
            node_id = node["id"]
            data = node.get("data", {})
            passed_through = (
                await db.scalar(
                    select(func.count(distinct(CampaignStepEvent.enrollment_id))).where(
                        CampaignStepEvent.campaign_id == c.id,
                        CampaignStepEvent.node_id == node_id,
                    )
                )
                or 0
            )
            currently_at = (
                await db.scalar(
                    select(func.count(CampaignEnrollment.id)).where(
                        CampaignEnrollment.campaign_id == c.id,
                        CampaignEnrollment.current_node_id == node_id,
                        CampaignEnrollment.status.in_(
                            ["active", "waiting_delay", "waiting_connection"]
                        ),
                    )
                )
                or 0
            )
            paused_here = (
                await db.scalar(
                    select(func.count(CampaignEnrollment.id)).where(
                        CampaignEnrollment.campaign_id == c.id,
                        CampaignEnrollment.current_node_id == node_id,
                        CampaignEnrollment.status.in_(["paused_replied", "paused_manual"]),
                    )
                )
                or 0
            )
            stages.append(
                {
                    "node_id": node_id,
                    "label": data.get("label", node_id),
                    "node_type": data.get("nodeType", "action"),
                    "passed_through": passed_through,
                    "currently_at": currently_at,
                    "paused_here": paused_here,
                }
            )

        per_campaign.append(
            {
                "id": str(c.id),
                "role_category": c.role_category,
                "name": c.name,
                "is_active": c.is_active,
                "auto_enroll": c.auto_enroll,
                "stats": summary["stats"],
                "stages": stages,
            }
        )

    return {"totals": totals, "campaigns": per_campaign}


@router.post("/tick")
async def trigger_campaign_tick(db: AsyncSession = Depends(get_db)) -> dict[str, int]:
    """Advance due delays/timeouts across all active campaigns and enqueue OpenBot tasks."""
    await seed_default_campaigns(db)
    return await advance_campaign_tick(db)


@router.post("/sync-connections/trigger")
async def trigger_sync_connections(db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    """Queue a single batch OpenBot task to scan LinkedIn's newly accepted connections."""
    task = await enqueue_task(
        db,
        skill_name="linkedin-outreach",
        task_type="sync_linkedin_connections",
        payload={"instruction": "Scan LinkedIn My Network -> Connections for newly accepted contacts."},
        priority=30,
    )
    await db.commit()
    return {"task_id": str(task.id), "status": "queued"}


@router.post("/sync-connections")
async def submit_accepted_connections(
    payload: CampaignConnectionsSyncRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    return await match_accepted_connections(
        db, payload.profile_urls, task_id=payload.task_id
    )


@router.post("/step-complete")
async def complete_step_endpoint(
    payload: CampaignStepCompleteRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    enr = await complete_campaign_step(
        db,
        enrollment_id=payload.enrollment_id,
        node_id=payload.node_id,
        action_type=payload.action_type,
        body_sent=payload.body_sent,
        task_id=payload.task_id,
    )
    if enr is None:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    return {
        "enrollment_id": str(enr.id),
        "status": enr.status,
        "current_node_id": enr.current_node_id,
    }


@router.post("/enroll")
async def enroll_contacts(
    payload: CampaignEnrollRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    await seed_default_campaigns(db)
    enrolled = 0
    for cid in payload.contact_ids:
        contact = await db.get(Contact, cid)
        if contact:
            enr = await enroll_contact_in_role_campaign(db, contact, force=True)
            if enr:
                enrolled += 1
    await db.commit()
    return {"enrolled": enrolled}


@router.post("/enrollments/{enrollment_id}/pause")
async def pause_enrollment(
    enrollment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    enr = await db.get(CampaignEnrollment, enrollment_id)
    if enr is None:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    enr.status = "paused_manual"
    await db.commit()
    return {"status": enr.status}


@router.post("/enrollments/{enrollment_id}/resume")
async def resume_enrollment(
    enrollment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    enr = await db.get(CampaignEnrollment, enrollment_id)
    if enr is None:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    enr.status = "active"
    await db.commit()
    return {"status": enr.status}


@router.delete("/enrollments/{enrollment_id}")
async def unenroll_contact(
    enrollment_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    """Unenroll a contact only while still at Start or the first action node with no completed steps."""
    enr = await db.get(CampaignEnrollment, enrollment_id)
    if enr is None:
        raise HTTPException(status_code=404, detail="Enrollment not found")
    camp = await db.get(Campaign, enr.campaign_id)
    wf = (camp.workflow_json if camp else None) or {}
    edges = wf.get("edges", [])
    first_after_start = next(
        (e.get("target") for e in edges if e.get("source") == "start"),
        None,
    )
    if enr.current_node_id not in {"start", first_after_start}:
        raise HTTPException(
            status_code=400,
            detail="Contact has already progressed past the first stage and cannot be unenrolled.",
        )
    completed_non_start = (
        await db.scalar(
            select(func.count(CampaignStepEvent.id)).where(
                CampaignStepEvent.enrollment_id == enr.id,
                CampaignStepEvent.node_id != "start",
                CampaignStepEvent.action_status == "completed",
            )
        )
        or 0
    )
    if completed_non_start > 0:
        raise HTTPException(
            status_code=400,
            detail="Contact has already completed a campaign step and cannot be unenrolled.",
        )
    await db.execute(delete(CampaignStepEvent).where(CampaignStepEvent.enrollment_id == enr.id))
    await db.execute(delete(CampaignEnrollment).where(CampaignEnrollment.id == enr.id))
    await db.commit()
    return {"unenrolled": True}


@router.get("/{campaign_id}")
async def get_campaign(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    c = await db.get(Campaign, campaign_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found")
    return await _campaign_summary(db, c)


@router.put("/{campaign_id}")
async def update_campaign(
    campaign_id: uuid.UUID,
    payload: CampaignUpdateRequest,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    c = await db.get(Campaign, campaign_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found")
    if payload.name is not None:
        c.name = payload.name.strip()
    if payload.description is not None:
        c.description = payload.description
    if payload.is_active is not None:
        c.is_active = payload.is_active
    if payload.auto_enroll is not None:
        c.auto_enroll = payload.auto_enroll
    if payload.workflow_json is not None:
        c.workflow_json = payload.workflow_json
    await db.commit()
    await db.refresh(c)
    return await _campaign_summary(db, c)


@router.post("/{campaign_id}/reset-workflow")
async def reset_campaign_workflow(
    campaign_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    c = await db.get(Campaign, campaign_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found")
    c.workflow_json = copy.deepcopy(build_default_workflow(c.role_category))
    await db.commit()
    await db.refresh(c)
    return await _campaign_summary(db, c)


@router.get("/{campaign_id}/stages/{node_id}/contacts")
async def get_stage_contacts(
    campaign_id: uuid.UUID,
    node_id: str,
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    """List contacts currently at OR who have passed through a specific flowchart node."""
    event_rows = (
        await db.execute(
            select(
                CampaignStepEvent.enrollment_id,
                func.max(CampaignStepEvent.occurred_at),
            )
            .where(
                CampaignStepEvent.campaign_id == campaign_id,
                CampaignStepEvent.node_id == node_id,
            )
            .group_by(CampaignStepEvent.enrollment_id)
        )
    ).all()
    passed_at_by_enr: dict[uuid.UUID, Any] = {row[0]: row[1] for row in event_rows}
    event_enr_ids = set(passed_at_by_enr.keys())
    current_rows = (
        await db.execute(
            select(CampaignEnrollment).where(
                CampaignEnrollment.campaign_id == campaign_id,
                CampaignEnrollment.current_node_id == node_id,
            )
        )
    ).scalars().all()
    current_ids = {e.id for e in current_rows}
    all_ids = event_enr_ids | current_ids
    if not all_ids:
        return []

    enrollments = (
        await db.execute(
            select(CampaignEnrollment).where(CampaignEnrollment.id.in_(all_ids))
        )
    ).scalars().all()

    results: list[dict[str, Any]] = []
    for enr in enrollments:
        contact = await db.get(Contact, enr.contact_id)
        if not contact:
            continue
        company = await db.get(Company, contact.company_id) if contact.company_id else None
        passed_dt = passed_at_by_enr.get(enr.id) or enr.updated_at
        results.append(
            {
                "enrollment_id": str(enr.id),
                "contact_id": str(contact.id),
                "full_name": contact.full_name,
                "title": contact.title,
                "company_name": company.name if company else None,
                "linkedin_url": contact.linkedin_url,
                "status": enr.status,
                "current_node_id": enr.current_node_id,
                "is_current_stage": enr.current_node_id == node_id,
                "connected_at": enr.connected_at.isoformat() if enr.connected_at else None,
                "next_action_at": enr.next_action_at.isoformat() if enr.next_action_at else None,
                "passed_at": passed_dt.isoformat() if passed_dt else None,
            }
        )
    results.sort(key=lambda r: r["passed_at"] or "", reverse=True)
    return results
