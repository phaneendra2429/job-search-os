from __future__ import annotations

import copy
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import urlparse

from sqlalchemy import and_, distinct, func, select
from sqlalchemy.ext.asyncio import AsyncSession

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
    ProfileEntry,
)
from app.services.task_queue import complete_task, enqueue_task

NODE_TO_TASK_TYPE: dict[str, str] = {
    "visit_profile": "linkedin_visit_profile",
    "like_post": "linkedin_like_post",
    "endorse_skill": "linkedin_endorse_skill",
    "connection_request": "linkedin_connect",
    "message": "linkedin_message",
    "withdraw_request": "linkedin_withdraw_request",
}

NODE_TO_ACTION_TYPE: dict[str, str] = {
    "visit_profile": "visit_profile",
    "like_post": "like_post",
    "endorse_skill": "endorse_skill",
    "connection_request": "connection_request",
    "message": "message",
    "withdraw_request": "withdraw_request",
}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def normalize_linkedin_url(url: str | None) -> str:
    if not url:
        return ""
    cleaned = url.strip().lower()
    if not cleaned.startswith("http"):
        cleaned = f"https://{cleaned}"
    parsed = urlparse(cleaned)
    host = parsed.netloc.replace("www.", "")
    path = re.sub(r"/{2,}", "/", parsed.path).rstrip("/")
    return f"https://{host}{path}"


def build_default_workflow(role_category: str) -> dict[str, Any]:
    templates = {
        "hiring_manager": {
            "connect_note": (
                "Hi {{first_name}}, I just applied for the {{job_title}} role at {{company}}. "
                "My background in {{top_skill}} aligns closely with your team—would love to connect!"
            ),
            "first_msg": (
                "Thanks for connecting, {{first_name}}! I recently submitted my application for "
                "{{job_title}} at {{company}}. I've built production systems with {{top_skill}} and "
                "would love to share a quick highlight if helpful. — {{my_name}}"
            ),
            "followup_1": (
                "Hi {{first_name}}, quick follow-up on my note about {{job_title}} at {{company}}. "
                "Happy to send over a brief summary of relevant work if you're currently reviewing candidates."
            ),
            "followup_2": (
                "Hi {{first_name}}, I know things get busy so I'll keep this brief—still very excited "
                "about {{company}} and happy to connect whenever timing makes sense. Thanks! — {{my_name}}"
            ),
        },
        "recruiter": {
            "connect_note": (
                "Hi {{first_name}}, I applied for {{job_title}} at {{company}} and would love to connect "
                "regarding the role!"
            ),
            "first_msg": (
                "Hi {{first_name}}, thanks for accepting! I just applied for {{job_title}} at {{company}}. "
                "With strong experience in {{top_skill}}, I'd love to connect for a quick intro call if my "
                "profile fits what the team is looking for. — {{my_name}}"
            ),
            "followup_1": (
                "Hi {{first_name}}, just checking in on my application for {{job_title}} at {{company}}. "
                "Let me know if you need any extra details or my tailored resume."
            ),
            "followup_2": (
                "Hi {{first_name}}, circling back one last time on {{job_title}} at {{company}}. "
                "Thanks for your time and hope to stay in touch for future roles! — {{my_name}}"
            ),
        },
        "employee": {
            "connect_note": (
                "Hi {{first_name}}, I'm exploring the {{job_title}} opening at {{company}} and admire "
                "your team's work with {{top_skill}}. Would love to connect!"
            ),
            "first_msg": (
                "Thanks for connecting, {{first_name}}! I recently applied for {{job_title}} at {{company}}. "
                "How has your experience been on the team so far? Would appreciate any perspective! — {{my_name}}"
            ),
            "followup_1": (
                "Hi {{first_name}}, hope your week is going well! No pressure at all, just wanted to "
                "follow up in case you had a minute to share thoughts on {{company}}'s engineering culture."
            ),
            "followup_2": (
                "Hi {{first_name}}, leaving my info here so I don't clutter your inbox—great to be "
                "connected and cheering on {{company}}! — {{my_name}}"
            ),
        },
    }
    t = templates.get(role_category, templates["recruiter"])

    nodes = [
        {
            "id": "start",
            "type": "campaignNode",
            "position": {"x": 280, "y": 0},
            "data": {"nodeType": "start", "label": "Start (Auto-Enroll)"},
        },
        {
            "id": "visit_profile",
            "type": "campaignNode",
            "position": {"x": 280, "y": 95},
            "data": {"nodeType": "visit_profile", "label": "Visit Profile"},
        },
        {
            "id": "delay_1",
            "type": "campaignNode",
            "position": {"x": 280, "y": 190},
            "data": {"nodeType": "delay", "label": "Delay", "delay_value": 1, "delay_unit": "days"},
        },
        {
            "id": "like_post",
            "type": "campaignNode",
            "position": {"x": 280, "y": 285},
            "data": {"nodeType": "like_post", "label": "Like Recent Post"},
        },
        {
            "id": "endorse_skill",
            "type": "campaignNode",
            "position": {"x": 280, "y": 380},
            "data": {"nodeType": "endorse_skill", "label": "Endorse Skill"},
        },
        {
            "id": "connection_request",
            "type": "campaignNode",
            "position": {"x": 280, "y": 475},
            "data": {
                "nodeType": "connection_request",
                "label": "Connection Request",
                "message_template": t["connect_note"],
            },
        },
        {
            "id": "if_connected",
            "type": "campaignNode",
            "position": {"x": 280, "y": 585},
            "data": {
                "nodeType": "if_connected",
                "label": "If Connected?",
                "timeout_days": 14,
            },
        },
        # YES branch
        {
            "id": "first_message",
            "type": "campaignNode",
            "position": {"x": 90, "y": 715},
            "data": {
                "nodeType": "message",
                "label": "First Message",
                "message_template": t["first_msg"],
            },
        },
        {
            "id": "delay_2",
            "type": "campaignNode",
            "position": {"x": 90, "y": 815},
            "data": {"nodeType": "delay", "label": "Delay", "delay_value": 3, "delay_unit": "days"},
        },
        {
            "id": "followup_1",
            "type": "campaignNode",
            "position": {"x": 90, "y": 910},
            "data": {
                "nodeType": "message",
                "label": "Follow-up 1",
                "message_template": t["followup_1"],
            },
        },
        {
            "id": "delay_3",
            "type": "campaignNode",
            "position": {"x": 90, "y": 1005},
            "data": {"nodeType": "delay", "label": "Delay", "delay_value": 5, "delay_unit": "days"},
        },
        {
            "id": "followup_2",
            "type": "campaignNode",
            "position": {"x": 90, "y": 1100},
            "data": {
                "nodeType": "message",
                "label": "Follow-up 2",
                "message_template": t["followup_2"],
            },
        },
        {
            "id": "end_yes",
            "type": "campaignNode",
            "position": {"x": 90, "y": 1200},
            "data": {"nodeType": "end", "label": "End of Campaign"},
        },
        # NO branch
        {
            "id": "delay_no",
            "type": "campaignNode",
            "position": {"x": 470, "y": 715},
            "data": {"nodeType": "delay", "label": "Delay", "delay_value": 7, "delay_unit": "days"},
        },
        {
            "id": "withdraw_request",
            "type": "campaignNode",
            "position": {"x": 470, "y": 815},
            "data": {"nodeType": "withdraw_request", "label": "Withdraw Request"},
        },
        {
            "id": "end_no",
            "type": "campaignNode",
            "position": {"x": 470, "y": 915},
            "data": {"nodeType": "end", "label": "End (Not Connected)"},
        },
    ]

    edges = [
        {"id": "e-start-visit", "source": "start", "target": "visit_profile"},
        {"id": "e-visit-d1", "source": "visit_profile", "target": "delay_1"},
        {"id": "e-d1-like", "source": "delay_1", "target": "like_post"},
        {"id": "e-like-endorse", "source": "like_post", "target": "endorse_skill"},
        {"id": "e-endorse-cr", "source": "endorse_skill", "target": "connection_request"},
        {"id": "e-cr-ic", "source": "connection_request", "target": "if_connected"},
        {
            "id": "e-ic-yes",
            "source": "if_connected",
            "target": "first_message",
            "sourceHandle": "yes",
            "label": "YES",
        },
        {"id": "e-m1-d2", "source": "first_message", "target": "delay_2"},
        {"id": "e-d2-f1", "source": "delay_2", "target": "followup_1"},
        {"id": "e-f1-d3", "source": "followup_1", "target": "delay_3"},
        {"id": "e-d3-f2", "source": "delay_3", "target": "followup_2"},
        {"id": "e-f2-end", "source": "followup_2", "target": "end_yes"},
        {
            "id": "e-ic-no",
            "source": "if_connected",
            "target": "delay_no",
            "sourceHandle": "no",
            "label": "NO",
        },
        {"id": "e-dno-withdraw", "source": "delay_no", "target": "withdraw_request"},
        {"id": "e-withdraw-end", "source": "withdraw_request", "target": "end_no"},
    ]

    return {"nodes": nodes, "edges": edges}


DEFAULT_CAMPAIGN_SPECS = [
    {
        "role_category": "hiring_manager",
        "name": "Hiring Managers Campaign",
        "description": "Constant LinkedIn warm-up & outreach campaign for Hiring Managers, Engineering Managers, and Team Leaders.",
    },
    {
        "role_category": "recruiter",
        "name": "Recruiters & TA Campaign",
        "description": "Constant LinkedIn outreach campaign for Technical Recruiters, Sourcers, and Talent Acquisition partners.",
    },
    {
        "role_category": "employee",
        "name": "Employees & Referrals Campaign",
        "description": "Constant LinkedIn networking campaign for peer engineers and team employees at target companies.",
    },
]


def _get_node(workflow: dict[str, Any], node_id: str) -> dict[str, Any] | None:
    for node in workflow.get("nodes", []):
        if node.get("id") == node_id:
            return node
    return None


def _get_next_node_id(
    workflow: dict[str, Any],
    node_id: str,
    branch: str | None = None,
) -> str | None:
    edges = workflow.get("edges", [])
    if branch:
        for edge in edges:
            if edge.get("source") == node_id and edge.get("sourceHandle") == branch:
                return edge.get("target")
            if (
                edge.get("source") == node_id
                and str(edge.get("label", "")).strip().lower() == branch.lower()
            ):
                return edge.get("target")
    for edge in edges:
        if edge.get("source") == node_id:
            return edge.get("target")
    return None


def _node_delay_delta(node: dict[str, Any]) -> timedelta:
    data = node.get("data", {})
    val = max(0, int(data.get("delay_value", 1)))
    unit = str(data.get("delay_unit", "days")).lower()
    if unit.startswith("hour"):
        return timedelta(hours=val)
    if unit.startswith("min"):
        return timedelta(minutes=val)
    return timedelta(days=val)


def render_template(
    template: str,
    *,
    contact: Contact,
    company_name: str | None = None,
    job_title: str | None = None,
    my_name: str = "Your Name",
    top_skill: str = "Python & Distributed Systems",
) -> str:
    first_name = (contact.full_name or "").strip().split(" ")[0] or "there"
    values = {
        "first_name": first_name,
        "full_name": contact.full_name or first_name,
        "company": company_name or "your team",
        "job_title": job_title or "the open role",
        "top_skill": top_skill,
        "my_name": my_name,
    }
    rendered = template
    for key, val in values.items():
        rendered = rendered.replace(f"{{{{{key}}}}}", val)
    return rendered


async def _get_profile_vars(db: AsyncSession) -> tuple[str, str]:
    my_name = "Your Name"
    top_skill = "Python & Distributed Systems"
    rows = (await db.execute(select(ProfileEntry))).scalars().all()
    for r in rows:
        content = r.content_json or {}
        if r.section == "summary" and isinstance(content.get("full_name"), str):
            my_name = content["full_name"]
        if r.section == "skills":
            langs = content.get("languages")
            if isinstance(langs, list) and langs:
                top_skill = ", ".join(str(x) for x in langs[:2])
    return my_name, top_skill


async def seed_default_campaigns(db: AsyncSession) -> int:
    created = 0
    for spec in DEFAULT_CAMPAIGN_SPECS:
        existing = await db.scalar(
            select(Campaign).where(Campaign.role_category == spec["role_category"])
        )
        if existing is None:
            db.add(
                Campaign(
                    role_category=spec["role_category"],
                    name=spec["name"],
                    description=spec["description"],
                    is_active=True,
                    auto_enroll=True,
                    workflow_json=copy.deepcopy(build_default_workflow(spec["role_category"])),
                )
            )
            created += 1
    if created:
        await db.commit()
    return created


async def enroll_contact_in_role_campaign(
    db: AsyncSession,
    contact: Contact,
    *,
    force: bool = False,
) -> CampaignEnrollment | None:
    campaign = await db.scalar(
        select(Campaign).where(Campaign.role_category == contact.role_category)
    )
    if campaign is None:
        return None
    if not force and not campaign.auto_enroll:
        return None

    existing = await db.scalar(
        select(CampaignEnrollment).where(
            CampaignEnrollment.campaign_id == campaign.id,
            CampaignEnrollment.contact_id == contact.id,
        )
    )
    if existing is not None:
        return existing

    workflow = campaign.workflow_json or build_default_workflow(campaign.role_category)
    first_node_id = _get_next_node_id(workflow, "start") or "start"
    first_node = _get_node(workflow, first_node_id)
    first_type = (first_node or {}).get("data", {}).get("nodeType", "start")

    now = utcnow()
    enrollment = CampaignEnrollment(
        campaign_id=campaign.id,
        contact_id=contact.id,
        status="waiting_delay" if first_type == "delay" else "active",
        current_node_id=first_node_id,
        next_action_at=(now + _node_delay_delta(first_node)) if first_type == "delay" and first_node else None,
        enrolled_at=now,
    )
    db.add(enrollment)
    await db.flush()

    db.add(
        CampaignStepEvent(
            enrollment_id=enrollment.id,
            campaign_id=campaign.id,
            contact_id=contact.id,
            node_id="start",
            node_type="start",
            action_status="completed",
            details_json={"auto_enrolled": not force},
            occurred_at=now,
        )
    )
    if first_node_id != "start":
        db.add(
            CampaignStepEvent(
                enrollment_id=enrollment.id,
                campaign_id=campaign.id,
                contact_id=contact.id,
                node_id=first_node_id,
                node_type=first_type,
                action_status="entered",
                details_json={},
                occurred_at=now,
            )
        )
    await db.flush()
    return enrollment


async def pause_contact_campaigns_on_reply(
    db: AsyncSession,
    contact_id: uuid.UUID,
    *,
    reason: str = "Inbound reply received",
) -> int:
    rows = (
        await db.execute(
            select(CampaignEnrollment).where(
                CampaignEnrollment.contact_id == contact_id,
                CampaignEnrollment.status.in_(["active", "waiting_connection", "waiting_delay"]),
            )
        )
    ).scalars().all()
    now = utcnow()
    count = 0
    for enr in rows:
        enr.status = "paused_replied"
        enr.next_action_at = None
        enr.connection_timeout_at = None
        enr.updated_at = now
        db.add(
            CampaignStepEvent(
                enrollment_id=enr.id,
                campaign_id=enr.campaign_id,
                contact_id=contact_id,
                node_id=enr.current_node_id,
                node_type="reply_pause",
                action_status="paused",
                details_json={"reason": reason},
                occurred_at=now,
            )
        )
        count += 1
    if count:
        await db.flush()
    return count


async def _move_enrollment_to_node(
    db: AsyncSession,
    enrollment: CampaignEnrollment,
    workflow: dict[str, Any],
    next_node_id: str | None,
    *,
    now: datetime,
) -> None:
    if not next_node_id:
        enrollment.status = "completed"
        enrollment.next_action_at = None
        enrollment.connection_timeout_at = None
        enrollment.updated_at = now
        return

    node = _get_node(workflow, next_node_id)
    node_type = (node or {}).get("data", {}).get("nodeType", "end")
    enrollment.current_node_id = next_node_id
    enrollment.updated_at = now

    if node_type == "end":
        enrollment.status = "completed"
        enrollment.next_action_at = None
        enrollment.connection_timeout_at = None
        db.add(
            CampaignStepEvent(
                enrollment_id=enrollment.id,
                campaign_id=enrollment.campaign_id,
                contact_id=enrollment.contact_id,
                node_id=next_node_id,
                node_type="end",
                action_status="completed",
                details_json={},
                occurred_at=now,
            )
        )
        return

    if node_type == "delay" and node is not None:
        enrollment.status = "waiting_delay"
        enrollment.next_action_at = now + _node_delay_delta(node)
        enrollment.connection_timeout_at = None
    elif node_type == "if_connected" and node is not None:
        timeout_days = max(1, int(node.get("data", {}).get("timeout_days", 14)))
        enrollment.status = "waiting_connection"
        enrollment.connection_timeout_at = now + timedelta(days=timeout_days)
        enrollment.next_action_at = None
    else:
        enrollment.status = "active"
        enrollment.next_action_at = None
        enrollment.connection_timeout_at = None

    db.add(
        CampaignStepEvent(
            enrollment_id=enrollment.id,
            campaign_id=enrollment.campaign_id,
            contact_id=enrollment.contact_id,
            node_id=next_node_id,
            node_type=node_type,
            action_status="entered",
            details_json={},
            occurred_at=now,
        )
    )


async def advance_campaign_tick(db: AsyncSession) -> dict[str, int]:
    """Advance due delays/timeouts across active campaigns and enqueue ready OpenBot tasks."""
    now = utcnow()
    my_name, top_skill = await _get_profile_vars(db)
    summary = {"delays_advanced": 0, "timeouts_routed_no": 0, "tasks_queued": 0}

    campaigns = (await db.execute(select(Campaign).where(Campaign.is_active.is_(True)))).scalars().all()
    for campaign in campaigns:
        workflow = campaign.workflow_json or build_default_workflow(campaign.role_category)
        enrollments = (
            await db.execute(
                select(CampaignEnrollment).where(
                    CampaignEnrollment.campaign_id == campaign.id,
                    CampaignEnrollment.status.in_(["active", "waiting_delay", "waiting_connection"]),
                )
            )
        ).scalars().all()

        for enr in enrollments:
            # 1. Advance due delays
            if enr.status == "waiting_delay" and enr.next_action_at and enr.next_action_at <= now:
                db.add(
                    CampaignStepEvent(
                        enrollment_id=enr.id,
                        campaign_id=campaign.id,
                        contact_id=enr.contact_id,
                        node_id=enr.current_node_id,
                        node_type="delay",
                        action_status="completed",
                        details_json={},
                        occurred_at=now,
                    )
                )
                nxt = _get_next_node_id(workflow, enr.current_node_id)
                await _move_enrollment_to_node(db, enr, workflow, nxt, now=now)
                summary["delays_advanced"] += 1

            # 2. Route expired if_connected nodes down the NO branch
            elif (
                enr.status == "waiting_connection"
                and enr.connection_timeout_at
                and enr.connection_timeout_at <= now
            ):
                db.add(
                    CampaignStepEvent(
                        enrollment_id=enr.id,
                        campaign_id=campaign.id,
                        contact_id=enr.contact_id,
                        node_id=enr.current_node_id,
                        node_type="if_connected",
                        action_status="completed",
                        details_json={"branch": "no", "reason": "connection_timeout"},
                        occurred_at=now,
                    )
                )
                no_next = _get_next_node_id(workflow, enr.current_node_id, branch="no")
                await _move_enrollment_to_node(db, enr, workflow, no_next, now=now)
                summary["timeouts_routed_no"] += 1

            # 3. Enqueue OpenBot tasks for active action nodes (avoiding duplicates)
            if enr.status == "active":
                node = _get_node(workflow, enr.current_node_id)
                if not node:
                    continue
                node_type = node.get("data", {}).get("nodeType", "")
                task_type = NODE_TO_TASK_TYPE.get(node_type)
                if not task_type:
                    continue

                already_queued = await db.scalar(
                    select(CampaignStepEvent.id).where(
                        CampaignStepEvent.enrollment_id == enr.id,
                        CampaignStepEvent.node_id == enr.current_node_id,
                        CampaignStepEvent.action_status == "queued",
                    )
                )
                if already_queued is not None:
                    continue

                contact = await db.get(Contact, enr.contact_id)
                if contact is None:
                    continue
                company = await db.get(Company, contact.company_id) if contact.company_id else None
                job = await db.get(Job, contact.job_id) if contact.job_id else None

                raw_tpl = str(node.get("data", {}).get("message_template") or "")
                rendered_body = (
                    render_template(
                        raw_tpl,
                        contact=contact,
                        company_name=company.name if company else None,
                        job_title=job.title if job else None,
                        my_name=my_name,
                        top_skill=top_skill,
                    )
                    if raw_tpl
                    else ""
                )

                await enqueue_task(
                    db,
                    skill_name="linkedin-outreach",
                    task_type=task_type,
                    payload={
                        "enrollment_id": str(enr.id),
                        "campaign_id": str(campaign.id),
                        "node_id": enr.current_node_id,
                        "action_type": NODE_TO_ACTION_TYPE[node_type],
                        "contact_id": str(contact.id),
                        "full_name": contact.full_name,
                        "linkedin_url": contact.linkedin_url,
                        "body": rendered_body,
                    },
                    priority=50,
                )
                db.add(
                    CampaignStepEvent(
                        enrollment_id=enr.id,
                        campaign_id=campaign.id,
                        contact_id=contact.id,
                        node_id=enr.current_node_id,
                        node_type=node_type,
                        action_status="queued",
                        details_json={"task_type": task_type},
                        occurred_at=now,
                    )
                )
                summary["tasks_queued"] += 1

    await db.commit()
    return summary


async def match_accepted_connections(
    db: AsyncSession,
    profile_urls: list[str],
    *,
    task_id: uuid.UUID | None = None,
) -> dict[str, int]:
    """Match LinkedIn accepted profile URLs in batch against enrollments waiting at if_connected."""
    normalized_set = {normalize_linkedin_url(u) for u in profile_urls if normalize_linkedin_url(u)}
    matched_count = 0
    now = utcnow()

    waiting = (
        await db.execute(
            select(CampaignEnrollment).where(
                CampaignEnrollment.status == "waiting_connection"
            )
        )
    ).scalars().all()

    for enr in waiting:
        contact = await db.get(Contact, enr.contact_id)
        if not contact or not contact.linkedin_url:
            continue
        if normalize_linkedin_url(contact.linkedin_url) in normalized_set:
            campaign = await db.get(Campaign, enr.campaign_id)
            if not campaign:
                continue
            workflow = campaign.workflow_json or build_default_workflow(campaign.role_category)
            enr.connected_at = now
            contact.outreach_status = "connected"
            db.add(
                CampaignStepEvent(
                    enrollment_id=enr.id,
                    campaign_id=campaign.id,
                    contact_id=contact.id,
                    node_id=enr.current_node_id,
                    node_type="if_connected",
                    action_status="completed",
                    details_json={"branch": "yes", "reason": "batch_sync_matched"},
                    occurred_at=now,
                )
            )
            yes_next = _get_next_node_id(workflow, enr.current_node_id, branch="yes")
            await _move_enrollment_to_node(db, enr, workflow, yes_next, now=now)
            matched_count += 1

    if task_id:
        await complete_task(
            db,
            task_id=task_id,
            result_payload={"urls_checked": len(normalized_set), "matched_connected": matched_count},
        )
    else:
        await db.commit()

    return {"urls_checked": len(normalized_set), "matched_connected": matched_count}


async def complete_campaign_step(
    db: AsyncSession,
    *,
    enrollment_id: uuid.UUID,
    node_id: str,
    action_type: str,
    body_sent: str | None = None,
    task_id: uuid.UUID | None = None,
) -> CampaignEnrollment | None:
    enr = await db.get(CampaignEnrollment, enrollment_id)
    if enr is None:
        return None
    campaign = await db.get(Campaign, enr.campaign_id)
    contact = await db.get(Contact, enr.contact_id)
    if campaign is None or contact is None:
        return None

    now = utcnow()
    db.add(
        LinkedInActionLog(
            contact_id=contact.id,
            enrollment_id=enr.id,
            action_type=action_type,
            executed_at=now,
        )
    )
    db.add(
        CampaignStepEvent(
            enrollment_id=enr.id,
            campaign_id=campaign.id,
            contact_id=contact.id,
            node_id=node_id,
            node_type=action_type,
            action_status="completed",
            details_json={"body_sent": body_sent} if body_sent else {},
            occurred_at=now,
        )
    )

    if action_type == "connection_request":
        contact.outreach_status = "connection_sent"
    elif action_type == "message":
        contact.outreach_status = "messaged"
        if body_sent:
            db.add(
                OutreachMessage(
                    contact_id=contact.id,
                    channel="linkedin",
                    direction="outbound",
                    sequence_step=1,
                    body=body_sent,
                    status="sent",
                    sent_at=now,
                )
            )
    elif action_type == "withdraw_request":
        enr.status = "withdrawn"

    workflow = campaign.workflow_json or build_default_workflow(campaign.role_category)
    nxt = _get_next_node_id(workflow, node_id)
    await _move_enrollment_to_node(db, enr, workflow, nxt, now=now)

    if task_id:
        await complete_task(
            db,
            task_id=task_id,
            result_payload={"enrollment_id": str(enr.id), "next_node_id": enr.current_node_id},
        )
    else:
        await db.commit()

    await db.refresh(enr)
    return enr
