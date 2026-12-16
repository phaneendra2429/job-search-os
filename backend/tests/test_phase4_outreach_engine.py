from __future__ import annotations

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_phase4_contact_discovery_rate_limits_outreach_and_reply_halt(
    client: AsyncClient,
):
    # 1. Trigger contact discovery for Acme AI
    trig = await client.post(
        "/api/outreach/contacts/discover",
        json={"company_name": "Acme AI"},
    )
    assert trig.status_code == 200
    disc_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-p4", "skills": ["contact-discovery"]},
        )
    ).json()
    assert disc_task["task_type"] == "discover_contacts"

    # 2. OpenBot submits discovered contacts across all 3 tiers (with 1 duplicate URL)
    batch = await client.post(
        "/api/outreach/contacts/batch",
        json={
            "task_id": disc_task["id"],
            "contacts": [
                {
                    "full_name": "Jane Doe",
                    "role_category": "hiring_manager",
                    "title": "VP of Engineering",
                    "linkedin_url": "https://linkedin.com/in/janedoe",
                    "email": "jane@acme.ai",
                },
                {
                    "full_name": "Jane Doe",
                    "role_category": "hiring_manager",
                    "linkedin_url": "https://linkedin.com/in/janedoe",
                },
                {
                    "full_name": "Sam Recruiter",
                    "role_category": "recruiter",
                    "title": "Senior Technical Recruiter",
                    "linkedin_url": "https://linkedin.com/in/samrecruiter",
                },
            ],
        },
    )
    assert batch.status_code == 200
    contacts = (await client.get("/api/outreach/contacts")).json()
    assert len(contacts) == 2

    hm = next(c for c in contacts if c["role_category"] == "hiring_manager")

    # 3. Set daily LinkedIn connection cap to 1 to verify hard cap enforcement
    cap_res = await client.put(
        "/api/outreach/limits",
        json={
            "linkedin_daily_connection_cap": 1,
            "linkedin_daily_message_cap": 5,
            "email_daily_send_cap": 5,
            "work_hours_start": "09:00",
            "work_hours_end": "18:00",
            "outreach_paused": False,
        },
    )
    assert cap_res.status_code == 200
    assert cap_res.json()["can_send_linkedin_connection"] is True

    # 4. Draft Step 1 LinkedIn connection -> Approve -> Claim -> Mark Sent
    draft = await client.post(
        "/api/outreach/messages",
        json={
            "contact_id": hm["id"],
            "channel": "linkedin",
            "sequence_step": 1,
            "body": "Hi Jane, excited about Acme AI's backend role!",
            "auto_approve": False,
        },
    )
    assert draft.status_code == 200
    msg_id = draft.json()["id"]
    assert draft.json()["status"] == "draft"

    approve = await client.post(f"/api/outreach/messages/{msg_id}/approve")
    assert approve.status_code == 200
    assert approve.json()["status"] == "queued"

    li_task = (
        await client.post(
            "/api/tasks/claim",
            json={"worker_id": "openbot-p4", "skills": ["linkedin-outreach"]},
        )
    ).json()
    assert li_task["task_type"] == "linkedin_connect"

    sent = await client.post(
        f"/api/outreach/messages/{msg_id}/sent",
        json={"task_id": li_task["id"]},
    )
    assert sent.status_code == 200
    assert sent.json()["status"] == "sent"

    # 5. Daily connection cap (1/1) is now reached -> can_send_linkedin_connection == False
    limits_after = (await client.get("/api/outreach/limits")).json()
    assert limits_after["linkedin_connections_sent_today"] == 1
    assert limits_after["can_send_linkedin_connection"] is False

    # 6. Log inbound reply -> blocks any further automated follow-up
    reply = await client.post(
        f"/api/outreach/contacts/{hm['id']}/reply",
        json={"channel": "linkedin", "body": "Thanks! Let's chat Thursday."},
    )
    assert reply.status_code == 200

    blocked = await client.post(
        "/api/outreach/messages",
        json={
            "contact_id": hm["id"],
            "channel": "linkedin",
            "sequence_step": 2,
            "body": "Just bumping this!",
        },
    )
    assert blocked.status_code == 400
