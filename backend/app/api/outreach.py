from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.entities import (
    AgentTask,
    Campaign,
    CampaignEnrollment,
    CampaignStepEvent,
    Company,
    Contact,
    Job,
    LinkedInActionLog,
    OutreachMessage,
    SystemSetting,
)
from app.schemas.dto import (
    ContactDetailRead,
    ContactDiscoverySubmit,
    ContactDiscoveryTrigger,
    ContactRead,
    ContactReplyRequest,
    DiscoveryQueueItem,
    DiscoverySettingsUpdate,
    OutreachLimitsUpdate,
    OutreachMessageCreate,
    OutreachMessageRead,
    OutreachMessageSentRequest,
)
from app.services.campaign_engine import (
    enroll_contact_in_role_campaign,
    pause_contact_campaigns_on_reply,
    seed_default_campaigns,
)
from app.services.crm_outbox import (
    queue_contact_archive,
    queue_contact_upsert,
    queue_milestone_note,
)
from app.services.task_queue import complete_task, enqueue_task

router = APIRouter(prefix="/api/outreach", tags=["outreach"])


def _utc_day_start() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


async def _get_limits_dict(db: AsyncSession) -> dict[str, Any]:
    defaults = {
        "linkedin_daily_connection_cap": 12,
        "linkedin_daily_message_cap": 25,
        "linkedin_daily_visit_cap": 30,
        "linkedin_daily_like_cap": 20,
        "linkedin_daily_endorse_cap": 15,
        "email_daily_send_cap": 20,
        "work_hours_start": "09:00",
        "work_hours_end": "18:00",
        "outreach_paused": False,
    }
    setting = await db.get(SystemSetting, "outreach_limits")
    if setting is None:
        return defaults
    return {**defaults, **setting.value}


async def _today_usage(db: AsyncSession) -> dict[str, int]:
    day_start = _utc_day_start()
    li_connects_msgs = (
        await db.scalar(
            select(func.count(OutreachMessage.id)).where(
                and_(
                    OutreachMessage.channel == "linkedin",
                    OutreachMessage.direction == "outbound",
                    OutreachMessage.sequence_step == 1,
                    OutreachMessage.status == "sent",
                    OutreachMessage.sent_at >= day_start,
                )
            )
        )
        or 0
    )
    li_connects_logs = (
        await db.scalar(
            select(func.count(LinkedInActionLog.id)).where(
                and_(
                    LinkedInActionLog.action_type == "connection_request",
                    LinkedInActionLog.executed_at >= day_start,
                )
            )
        )
        or 0
    )
    li_messages_msgs = (
        await db.scalar(
            select(func.count(OutreachMessage.id)).where(
                and_(
                    OutreachMessage.channel == "linkedin",
                    OutreachMessage.direction == "outbound",
                    OutreachMessage.sequence_step > 1,
                    OutreachMessage.status == "sent",
                    OutreachMessage.sent_at >= day_start,
                )
            )
        )
        or 0
    )
    li_messages_logs = (
        await db.scalar(
            select(func.count(LinkedInActionLog.id)).where(
                and_(
                    LinkedInActionLog.action_type == "message",
                    LinkedInActionLog.executed_at >= day_start,
                )
            )
        )
        or 0
    )
    li_visits = (
        await db.scalar(
            select(func.count(LinkedInActionLog.id)).where(
                and_(
                    LinkedInActionLog.action_type == "visit_profile",
                    LinkedInActionLog.executed_at >= day_start,
                )
            )
        )
        or 0
    )
    li_likes = (
        await db.scalar(
            select(func.count(LinkedInActionLog.id)).where(
                and_(
                    LinkedInActionLog.action_type == "like_post",
                    LinkedInActionLog.executed_at >= day_start,
                )
            )
        )
        or 0
    )
    li_endorsements = (
        await db.scalar(
            select(func.count(LinkedInActionLog.id)).where(
                and_(
                    LinkedInActionLog.action_type == "endorse_skill",
                    LinkedInActionLog.executed_at >= day_start,
                )
            )
        )
        or 0
    )
    emails_sent = (
        await db.scalar(
            select(func.count(OutreachMessage.id)).where(
                and_(
                    OutreachMessage.channel == "email",
                    OutreachMessage.direction == "outbound",
                    OutreachMessage.status == "sent",
                    OutreachMessage.sent_at >= day_start,
                )
            )
        )
        or 0
    )
    return {
        "linkedin_connections_sent_today": max(li_connects_msgs, li_connects_logs),
        "linkedin_messages_sent_today": max(li_messages_msgs, li_messages_logs),
        "linkedin_visits_today": li_visits,
        "linkedin_likes_today": li_likes,
        "linkedin_endorsements_today": li_endorsements,
        "emails_sent_today": emails_sent,
    }


@router.get("/contacts", response_model=list[ContactDetailRead])
async def list_contacts(
    role_category: str | None = Query(default=None),
    outreach_status: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[ContactDetailRead]:
    stmt = select(Contact).order_by(Contact.updated_at.desc())
    if role_category:
        stmt = stmt.where(Contact.role_category == role_category)
    if outreach_status:
        stmt = stmt.where(Contact.outreach_status == outreach_status)
    contacts = (await db.execute(stmt)).scalars().all()

    results: list[ContactDetailRead] = []
    for c in contacts:
        company = await db.get(Company, c.company_id) if c.company_id else None
        msgs = (
            await db.execute(
                select(OutreachMessage)
                .where(OutreachMessage.contact_id == c.id)
                .order_by(OutreachMessage.created_at.asc())
            )
        ).scalars().all()
        enr = await db.scalar(
            select(CampaignEnrollment)
            .where(CampaignEnrollment.contact_id == c.id)
            .order_by(CampaignEnrollment.enrolled_at.desc())
            .limit(1)
        )
        enr_info: dict[str, Any] | None = None
        if enr is not None:
            camp = await db.get(Campaign, enr.campaign_id)
            wf = (camp.workflow_json if camp else None) or {}
            nodes = wf.get("nodes", [])
            edges = wf.get("edges", [])
            first_after_start = next(
                (e.get("target") for e in edges if e.get("source") == "start"),
                None,
            )
            node_map = {n.get("id"): n for n in nodes}
            cur_node = node_map.get(enr.current_node_id) or {}
            cur_label = (cur_node.get("data") or {}).get("label", enr.current_node_id)
            in_first_stage = enr.current_node_id in {"start", first_after_start}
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
            enr_info = {
                "enrollment_id": str(enr.id),
                "campaign_id": str(enr.campaign_id),
                "campaign_name": camp.name if camp else "Campaign",
                "status": enr.status,
                "current_node_id": enr.current_node_id,
                "current_stage_label": cur_label,
                "can_unenroll": bool(in_first_stage and completed_non_start == 0),
            }
        results.append(
            ContactDetailRead(
                id=c.id,
                company_id=c.company_id,
                job_id=c.job_id,
                full_name=c.full_name,
                role_category=c.role_category,
                title=c.title,
                linkedin_url=c.linkedin_url,
                email=c.email,
                outreach_status=c.outreach_status,
                created_at=c.created_at,
                company_name=company.name if company else None,
                messages=[OutreachMessageRead.model_validate(m) for m in msgs],
                active_enrollment=enr_info,
            )
        )
    return results


@router.delete("/contacts/{contact_id}")
async def delete_contact(
    contact_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    """Hard-delete a contact along with its enrollments, events, action logs, and messages."""
    contact = await db.get(Contact, contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found")

    await queue_contact_archive(db, contact, reason="Deleted in Portal")
    await db.execute(delete(CampaignStepEvent).where(CampaignStepEvent.contact_id == contact_id))
    await db.execute(delete(CampaignEnrollment).where(CampaignEnrollment.contact_id == contact_id))
    await db.execute(delete(LinkedInActionLog).where(LinkedInActionLog.contact_id == contact_id))
    await db.execute(delete(OutreachMessage).where(OutreachMessage.contact_id == contact_id))
    await db.execute(delete(Contact).where(Contact.id == contact_id))
    await db.commit()
    return {"deleted": True}


DEFAULT_DISCOVERY_SETTINGS: dict[str, Any] = {
    "max_contacts_per_company": 15,
    "hiring_managers_target": 5,
    "recruiters_target": 5,
    "employees_target": 5,
    "discovery_instructions": (
        "Find up to 15 relevant contacts per company: 5 Hiring Managers / Team Leaders, "
        "5 Recruiters / TA, and 5 Employees on the target team. Prioritize active LinkedIn "
        "profiles matching the role domain and location, and avoid duplicates."
    ),
}


async def _get_discovery_settings_dict(db: AsyncSession) -> dict[str, Any]:
    setting = await db.get(SystemSetting, "discovery_settings")
    if setting is None:
        return dict(DEFAULT_DISCOVERY_SETTINGS)
    return {**DEFAULT_DISCOVERY_SETTINGS, **setting.value}


@router.get("/discovery-settings")
async def get_discovery_settings(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    return await _get_discovery_settings_dict(db)


@router.put("/discovery-settings")
async def update_discovery_settings(
    payload: DiscoverySettingsUpdate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    setting = await db.get(SystemSetting, "discovery_settings")
    data = payload.model_dump()
    if setting is None:
        setting = SystemSetting(key="discovery_settings", value=data)
        db.add(setting)
    else:
        setting.value = data
    await db.commit()
    return await _get_discovery_settings_dict(db)


@router.get("/discovery-queue", response_model=list[DiscoveryQueueItem])
async def list_discovery_queue(
    limit: int = Query(default=30, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> list[DiscoveryQueueItem]:
    rows = (
        await db.execute(
            select(AgentTask)
            .where(AgentTask.task_type == "discover_contacts")
            .order_by(AgentTask.created_at.desc())
            .limit(limit)
        )
    ).scalars().all()
    items: list[DiscoveryQueueItem] = []
    for t in rows:
        payload = t.payload or {}
        res = t.result or {}
        items.append(
            DiscoveryQueueItem(
                task_id=t.id,
                company_name=str(payload.get("company_name") or "Unknown Company"),
                status=t.status,
                contacts_saved=res.get("contacts_saved") if isinstance(res, dict) else None,
                error_message=t.error_message,
                created_at=t.created_at,
                updated_at=t.updated_at,
            )
        )
    return items


@router.post("/contacts/discover")
async def trigger_contact_discovery(
    payload: ContactDiscoveryTrigger,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Queue a discover_contacts task for OpenBot with configured per-company limits & instructions."""
    company_name = payload.company_name
    company_id: str | None = None
    if payload.job_id:
        job = await db.get(Job, payload.job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Job not found")
        company_name = company_name or job.company_name
        company_id = str(job.company_id) if job.company_id else None

    discovery_cfg = await _get_discovery_settings_dict(db)

    task = await enqueue_task(
        db,
        skill_name="contact-discovery",
        task_type="discover_contacts",
        payload={
            "job_id": str(payload.job_id) if payload.job_id else None,
            "company_id": company_id,
            "company_name": company_name,
            "discovery_limits": {
                "max_contacts_per_company": discovery_cfg["max_contacts_per_company"],
                "hiring_managers_target": discovery_cfg["hiring_managers_target"],
                "recruiters_target": discovery_cfg["recruiters_target"],
                "employees_target": discovery_cfg["employees_target"],
            },
            "discovery_instructions": discovery_cfg["discovery_instructions"],
        },
        priority=45,
    )
    await db.commit()
    return {"task_id": str(task.id), "company_name": company_name, "status": "queued"}


@router.post("/contacts/batch", response_model=list[ContactRead])
async def save_discovered_contacts(
    payload: ContactDiscoverySubmit,
    db: AsyncSession = Depends(get_db),
) -> list[ContactRead]:
    """Save contacts discovered by OpenBot across Hiring Managers, Recruiters/TA, and Employees."""
    await seed_default_campaigns(db)
    company_id = payload.company_id
    if payload.job_id and company_id is None:
        job = await db.get(Job, payload.job_id)
        if job:
            company_id = job.company_id

    saved: list[Contact] = []
    for item in payload.contacts:
        existing: Contact | None = None
        if item.linkedin_url:
            existing = await db.scalar(
                select(Contact).where(Contact.linkedin_url == item.linkedin_url.strip())
            )
        if existing is None:
            contact = Contact(
                company_id=company_id,
                job_id=payload.job_id,
                full_name=item.full_name.strip(),
                role_category=item.role_category,
                title=item.title.strip() if item.title else None,
                linkedin_url=item.linkedin_url.strip() if item.linkedin_url else None,
                email=item.email.strip().lower() if item.email else None,
                outreach_status="discovered",
            )
            db.add(contact)
            await db.flush()
            await enroll_contact_in_role_campaign(db, contact)
            await queue_contact_upsert(db, contact)
            saved.append(contact)
        else:
            if item.email and not existing.email:
                existing.email = item.email.strip().lower()
            if item.title and not existing.title:
                existing.title = item.title.strip()
            saved.append(existing)

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={"contacts_saved": len(saved)},
        )
    else:
        await db.commit()

    for c in saved:
        await db.refresh(c)
    return [ContactRead.model_validate(c) for c in saved]


@router.post("/messages", response_model=OutreachMessageRead)
async def create_outreach_message(
    payload: OutreachMessageCreate,
    db: AsyncSession = Depends(get_db),
) -> OutreachMessageRead:
    """Create a drafted or approved outbound LinkedIn/Email message."""
    contact = await db.get(Contact, payload.contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found")
    if contact.outreach_status == "replied":
        raise HTTPException(
            status_code=400,
            detail="Contact already replied; automated follow-up is blocked.",
        )

    msg = OutreachMessage(
        contact_id=contact.id,
        channel=payload.channel,
        direction="outbound",
        sequence_step=payload.sequence_step,
        subject=payload.subject,
        body=payload.body.strip(),
        status="queued" if payload.auto_approve else "draft",
    )
    db.add(msg)
    await db.flush()

    if payload.auto_approve:
        await _enqueue_message_task(db, contact, msg)

    await db.commit()
    await db.refresh(msg)
    return OutreachMessageRead.model_validate(msg)


async def _enqueue_message_task(
    db: AsyncSession, contact: Contact, msg: OutreachMessage
) -> None:
    if msg.channel == "linkedin":
        task_type = "linkedin_connect" if msg.sequence_step == 1 else "linkedin_followup"
        skill = "linkedin-outreach"
    else:
        task_type = "send_outreach_email"
        skill = "email-management"

    await enqueue_task(
        db,
        skill_name=skill,
        task_type=task_type,
        payload={
            "message_id": str(msg.id),
            "contact_id": str(contact.id),
            "full_name": contact.full_name,
            "linkedin_url": contact.linkedin_url,
            "email": contact.email,
            "channel": msg.channel,
            "sequence_step": msg.sequence_step,
            "subject": msg.subject,
            "body": msg.body,
        },
        priority=50,
    )


@router.post("/messages/{message_id}/approve", response_model=OutreachMessageRead)
async def approve_outreach_message(
    message_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
) -> OutreachMessageRead:
    """Approve a drafted LinkedIn or Email message in the Portal -> queues it for OpenBot."""
    msg = await db.get(OutreachMessage, message_id)
    if msg is None:
        raise HTTPException(status_code=404, detail="Outreach message not found")
    contact = await db.get(Contact, msg.contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found")

    msg.status = "queued"
    await _enqueue_message_task(db, contact, msg)
    await db.commit()
    await db.refresh(msg)
    return OutreachMessageRead.model_validate(msg)


@router.post("/messages/{message_id}/sent", response_model=OutreachMessageRead)
async def mark_message_sent(
    message_id: uuid.UUID,
    payload: OutreachMessageSentRequest,
    db: AsyncSession = Depends(get_db),
) -> OutreachMessageRead:
    """OpenBot confirms a LinkedIn or Email outreach message was sent (enforcing daily limits)."""
    msg = await db.get(OutreachMessage, message_id)
    if msg is None:
        raise HTTPException(status_code=404, detail="Outreach message not found")

    limits = await _get_limits_dict(db)
    usage = await _today_usage(db)
    if limits.get("outreach_paused"):
        raise HTTPException(status_code=429, detail="Outreach is currently paused in Portal.")
    if msg.channel == "linkedin" and msg.sequence_step == 1:
        if usage["linkedin_connections_sent_today"] >= limits["linkedin_daily_connection_cap"]:
            raise HTTPException(status_code=429, detail="Daily LinkedIn connection cap reached.")
    elif msg.channel == "linkedin":
        if usage["linkedin_messages_sent_today"] >= limits["linkedin_daily_message_cap"]:
            raise HTTPException(status_code=429, detail="Daily LinkedIn message cap reached.")
    elif msg.channel == "email":
        if usage["emails_sent_today"] >= limits["email_daily_send_cap"]:
            raise HTTPException(status_code=429, detail="Daily outbound email cap reached.")

    now = datetime.now(timezone.utc)
    msg.status = "sent"
    msg.sent_at = now

    contact = await db.get(Contact, msg.contact_id)
    if contact and contact.outreach_status != "replied":
        contact.outreach_status = (
            "connection_sent"
            if msg.channel == "linkedin" and msg.sequence_step == 1
            else "messaged"
        )
        await queue_milestone_note(
            db,
            title=f"Outreach Sent ({msg.channel} Step {msg.sequence_step})",
            body=(msg.body or "")[:500],
            target_entity_type="contact",
            target_entity_id=contact.id,
            target_crm_id=contact.twenty_crm_id,
        )

    if payload.task_id:
        await complete_task(
            db,
            task_id=payload.task_id,
            result_payload={"message_id": str(msg.id), "sent_at": now.isoformat()},
        )
    else:
        await db.commit()

    await db.refresh(msg)
    return OutreachMessageRead.model_validate(msg)


@router.post("/contacts/{contact_id}/reply", response_model=OutreachMessageRead)
async def log_contact_reply(
    contact_id: uuid.UUID,
    payload: ContactReplyRequest,
    db: AsyncSession = Depends(get_db),
) -> OutreachMessageRead:
    """Log an inbound reply from a contact -> marks contact replied and stops automated follow-ups."""
    contact = await db.get(Contact, contact_id)
    if contact is None:
        raise HTTPException(status_code=404, detail="Contact not found")

    now = datetime.now(timezone.utc)
    inbound = OutreachMessage(
        contact_id=contact.id,
        channel=payload.channel,
        direction="inbound",
        sequence_step=0,
        subject=payload.subject,
        body=payload.body.strip(),
        status="replied",
        sent_at=now,
    )
    db.add(inbound)
    contact.outreach_status = "replied"
    await pause_contact_campaigns_on_reply(
        db, contact.id, reason=f"Inbound {payload.channel} reply"
    )
    await queue_contact_upsert(db, contact)
    await queue_milestone_note(
        db,
        title=f"Reply Received ({payload.channel})",
        body=payload.body.strip()[:500],
        target_entity_type="contact",
        target_entity_id=contact.id,
        target_crm_id=contact.twenty_crm_id,
    )
    await db.commit()
    await db.refresh(inbound)
    return OutreachMessageRead.model_validate(inbound)


@router.get("/limits")
async def get_outreach_limits(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    limits = await _get_limits_dict(db)
    usage = await _today_usage(db)
    paused = bool(limits.get("outreach_paused", False))
    return {
        **limits,
        **usage,
        "can_send_linkedin_connection": (
            not paused
            and usage["linkedin_connections_sent_today"]
            < limits["linkedin_daily_connection_cap"]
        ),
        "can_send_linkedin_message": (
            not paused
            and usage["linkedin_messages_sent_today"] < limits["linkedin_daily_message_cap"]
        ),
        "can_visit_linkedin_profile": (
            not paused and usage["linkedin_visits_today"] < limits["linkedin_daily_visit_cap"]
        ),
        "can_like_linkedin_post": (
            not paused and usage["linkedin_likes_today"] < limits["linkedin_daily_like_cap"]
        ),
        "can_endorse_linkedin_skill": (
            not paused
            and usage["linkedin_endorsements_today"] < limits["linkedin_daily_endorse_cap"]
        ),
        "can_send_email": (
            not paused and usage["emails_sent_today"] < limits["email_daily_send_cap"]
        ),
    }


@router.put("/limits")
async def update_outreach_limits(
    payload: OutreachLimitsUpdate,
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    setting = await db.get(SystemSetting, "outreach_limits")
    data = payload.model_dump()
    if setting is None:
        setting = SystemSetting(key="outreach_limits", value=data)
        db.add(setting)
    else:
        setting.value = data
    await db.commit()
    return await get_outreach_limits(db)
