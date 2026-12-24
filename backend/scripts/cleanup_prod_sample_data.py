#!/usr/bin/env python3
"""Surgically remove ONLY the 5 seeded demo records from the Production database."""

from __future__ import annotations

import asyncio

from sqlalchemy import delete, select

from app.core.database import ProdSessionLocal
from app.models.entities import (
    AgentTask,
    ApplicationEvent,
    Company,
    Contact,
    Job,
    QAEntry,
)

DEMO_JOB_URLS = [
    "https://stripe.com/jobs/listing/staff-backend-engineer-payments/1001",
    "https://boards.greenhouse.io/anthropic/jobs/4029100",
    "https://boards.greenhouse.io/databricks/jobs/5598123",
    "https://linear.app/careers/senior-product-engineer-sync",
    "https://jobs.legacybank.example.com/openings/cobol-mainframe-88",
]

DEMO_CONTACT_URLS = [
    "https://linkedin.com/in/mayalin-stripe-demo",
    "https://linkedin.com/in/jordanpatel-anthropic-demo",
    "https://linkedin.com/in/elenagomez-dbx-demo",
]

DEMO_EVENT_THREAD_IDS = [
    "sample-thr-interview-1",
    "sample-thr-oa-1",
    "sample-thr-reply-1",
    "sample-thr-reply-2",
    "sample-thr-rej-1",
]

DEMO_COMPANY_NAMES = ["Stripe", "Anthropic", "Databricks", "Linear", "LegacyBank Corp"]


async def cleanup() -> None:
    async with ProdSessionLocal() as db:
        ev_res = await db.execute(
            delete(ApplicationEvent).where(
                ApplicationEvent.email_thread_id.in_(DEMO_EVENT_THREAD_IDS)
            )
        )
        c_res = await db.execute(
            delete(Contact).where(Contact.linkedin_url.in_(DEMO_CONTACT_URLS))
        )
        # Remove demo pending Q&A only if it's still the exact seeded question
        qa_res = await db.execute(
            delete(QAEntry).where(
                QAEntry.question_raw == "What is your earliest available start date for this role?"
            )
        )
        # Delete demo jobs directly (cascades to applications, documents, events)
        j_res = await db.execute(
            delete(Job).where(Job.canonical_url.in_(DEMO_JOB_URLS))
        )
        # Remove demo discovery tasks only if their payload company matches Stripe/Linear with seeded shape
        disc_tasks = (
            await db.execute(
                select(AgentTask).where(AgentTask.task_type == "discover_contacts")
            )
        ).scalars().all()
        t_removed = 0
        for t in disc_tasks:
            p = t.payload or {}
            if (
                p.get("company_name") in ("Stripe", "Linear")
                and set(p.keys()) == {"company_name"}
            ):
                await db.delete(t)
                t_removed += 1

        # Remove demo companies only if they now have zero remaining jobs and contacts
        comp_removed = 0
        for cname in DEMO_COMPANY_NAMES:
            comp = await db.scalar(select(Company).where(Company.name == cname))
            if comp is not None:
                has_job = await db.scalar(select(Job.id).where(Job.company_id == comp.id).limit(1))
                has_contact = await db.scalar(
                    select(Contact.id).where(Contact.company_id == comp.id).limit(1)
                )
                if not has_job and not has_contact:
                    await db.delete(comp)
                    comp_removed += 1

        await db.commit()
        print(
            f"[clean-prod-samples] Removed from Prod: "
            f"{j_res.rowcount or 0} demo jobs, "
            f"{c_res.rowcount or 0} demo contacts, "
            f"{ev_res.rowcount or 0} demo events, "
            f"{qa_res.rowcount or 0} demo Q&A, "
            f"{t_removed} demo tasks, "
            f"{comp_removed} orphaned demo companies."
        )


if __name__ == "__main__":
    asyncio.run(cleanup())
