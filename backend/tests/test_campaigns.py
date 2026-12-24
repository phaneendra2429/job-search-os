from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import (
    Campaign,
    CampaignEnrollment,
    Contact,
    LinkedInActionLog,
)


@pytest.mark.asyncio
async def test_three_constant_campaigns_seeded(client: AsyncClient) -> None:
    res = await client.get("/api/campaigns")
    assert res.status_code == 200
    camps = res.json()
    assert len(camps) == 3
    roles = [c["role_category"] for c in camps]
    assert roles == ["hiring_manager", "recruiter", "employee"]
    for c in camps:
        assert c["is_active"] is True
        assert c["auto_enroll"] is True
        nodes = c["workflow_json"]["nodes"]
        node_types = {n["data"]["nodeType"] for n in nodes}
        assert "visit_profile" in node_types
        assert "like_post" in node_types
        assert "endorse_skill" in node_types
        assert "connection_request" in node_types
        assert "if_connected" in node_types
        assert "withdraw_request" in node_types
        assert "end" in node_types


@pytest.mark.asyncio
async def test_auto_enroll_and_tick_enqueues_warmup(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    res = await client.post(
        "/api/outreach/contacts/batch",
        json={
            "company_name": "Acme Corp",
            "contacts": [
                {
                    "full_name": "Maya Chen",
                    "role_category": "hiring_manager",
                    "title": "Engineering Manager",
                    "linkedin_url": "https://www.linkedin.com/in/maya-chen-acme/",
                },
                {
                    "full_name": "Alex Rivera",
                    "role_category": "recruiter",
                    "title": "Technical Recruiter",
                    "linkedin_url": "https://www.linkedin.com/in/alex-rivera-acme/",
                },
            ],
        },
    )
    assert res.status_code == 200
    assert len(res.json()) == 2

    enrs = (await db_session.execute(select(CampaignEnrollment))).scalars().all()
    assert len(enrs) == 2

    # Tick should enqueue warm-up visit_profile tasks
    tick_res = await client.post("/api/campaigns/tick")
    assert tick_res.status_code == 200
    data = tick_res.json()
    assert data["tasks_queued"] >= 2

    # Verify analytics overview reflects enrolled contacts
    an_res = await client.get("/api/campaigns/analytics/overview")
    assert an_res.status_code == 200
    an = an_res.json()
    assert an["totals"]["total_enrolled"] == 2
    assert an["totals"]["active"] == 2


@pytest.mark.asyncio
async def test_sync_connections_yes_branch_and_timeout_no_branch(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    # Create two hiring manager contacts
    await client.post(
        "/api/outreach/contacts/batch",
        json={
            "company_name": "Beta Inc",
            "contacts": [
                {
                    "full_name": "Accepted User",
                    "role_category": "hiring_manager",
                    "linkedin_url": "https://www.linkedin.com/in/accepted-user/",
                },
                {
                    "full_name": "Timed Out User",
                    "role_category": "hiring_manager",
                    "linkedin_url": "https://www.linkedin.com/in/timed-out-user/",
                },
            ],
        },
    )

    hm_camp = (
        await db_session.execute(
            select(Campaign).where(Campaign.role_category == "hiring_manager")
        )
    ).scalar_one()
    if_node = next(
        n for n in hm_camp.workflow_json["nodes"] if n["data"]["nodeType"] == "if_connected"
    )
    if_node_id = if_node["id"]

    enrs = (await db_session.execute(select(CampaignEnrollment))).scalars().all()
    assert len(enrs) == 2

    now = datetime.now(timezone.utc)
    for enr in enrs:
        contact = await db_session.get(Contact, enr.contact_id)
        enr.current_node_id = if_node_id
        enr.status = "waiting_connection"
        if contact and "accepted-user" in (contact.linkedin_url or ""):
            enr.connection_timeout_at = now + timedelta(days=10)
        else:
            enr.connection_timeout_at = now - timedelta(hours=1)
    await db_session.commit()

    # 1. Batch sync matches Accepted User -> advances down YES branch
    sync_res = await client.post(
        "/api/campaigns/sync-connections",
        json={"profile_urls": ["https://linkedin.com/in/accepted-user"]},
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["matched_connected"] == 1

    # 2. Campaign tick routes Timed Out User down NO branch
    tick_res = await client.post("/api/campaigns/tick")
    assert tick_res.status_code == 200
    assert tick_res.json()["timeouts_routed_no"] == 1

    # Verify both landed in distinct branches
    await db_session.rollback()
    updated = (await db_session.execute(select(CampaignEnrollment))).scalars().all()
    by_name = {}
    for e in updated:
        c = await db_session.get(Contact, e.contact_id)
        by_name[c.full_name] = e
    assert by_name["Accepted User"].connected_at is not None
    assert by_name["Accepted User"].current_node_id != if_node_id
    assert by_name["Timed Out User"].connected_at is None
    assert by_name["Timed Out User"].current_node_id != if_node_id


@pytest.mark.asyncio
async def test_reply_pauses_only_that_contact_and_caps_update(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await client.post(
        "/api/outreach/contacts/batch",
        json={
            "company_name": "Gamma Labs",
            "contacts": [
                {
                    "full_name": "Replier One",
                    "role_category": "employee",
                    "linkedin_url": "https://www.linkedin.com/in/replier-one/",
                },
                {
                    "full_name": "Silent Two",
                    "role_category": "employee",
                    "linkedin_url": "https://www.linkedin.com/in/silent-two/",
                },
            ],
        },
    )

    contacts = (await db_session.execute(select(Contact))).scalars().all()
    replier = next(c for c in contacts if c.full_name == "Replier One")

    # Record a reply for Replier One only
    rep_res = await client.post(
        f"/api/outreach/contacts/{replier.id}/reply",
        json={"channel": "linkedin", "body": "Happy to chat!"},
    )
    assert rep_res.status_code == 200

    # Verify only Replier One is paused_replied; Silent Two stays active
    enrs = (await db_session.execute(select(CampaignEnrollment))).scalars().all()
    status_by_contact = {e.contact_id: e.status for e in enrs}
    assert status_by_contact[replier.id] == "paused_replied"
    others = [s for cid, s in status_by_contact.items() if cid != replier.id]
    assert all(s != "paused_replied" for s in others)

    # Record warm-up actions in LinkedInActionLog and check /api/outreach/limits
    for action_type in [
        "visit_profile",
        "like_post",
        "endorse_skill",
        "connection_request",
        "message",
    ]:
        db_session.add(
            LinkedInActionLog(contact_id=replier.id, action_type=action_type)
        )
    await db_session.commit()

    limits_res = await client.get("/api/outreach/limits")
    assert limits_res.status_code == 200
    lim = limits_res.json()
    assert lim["linkedin_visits_today"] == 1
    assert lim["linkedin_likes_today"] == 1
    assert lim["linkedin_endorsements_today"] == 1
    assert lim["linkedin_connections_sent_today"] == 1
    assert lim["linkedin_messages_sent_today"] == 1
    assert lim["can_visit_linkedin_profile"] is True
    assert lim["can_like_linkedin_post"] is True
    assert lim["can_endorse_linkedin_skill"] is True

    # Stage contacts drill-down endpoint works
    emp_camp = (
        await db_session.execute(
            select(Campaign).where(Campaign.role_category == "employee")
        )
    ).scalar_one()
    start_node = emp_camp.workflow_json["nodes"][0]["id"]
    stage_res = await client.get(
        f"/api/campaigns/{emp_camp.id}/stages/{start_node}/contacts"
    )
    assert stage_res.status_code == 200
    stage_rows = stage_res.json()
    assert len(stage_rows) == 2
    assert all(r.get("passed_at") for r in stage_rows)
    assert stage_rows[0]["passed_at"] >= stage_rows[1]["passed_at"]
