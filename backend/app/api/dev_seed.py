from __future__ import annotations

import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import EnvName, get_db, get_env, get_storage_dir
from app.models.entities import (
    AgentTask,
    Application,
    ApplicationEvent,
    Campaign,
    CampaignEnrollment,
    CampaignStepEvent,
    Company,
    Contact,
    Document,
    Job,
    LinkedInActionLog,
    OutreachMessage,
    ProfileEntry,
    QAEntry,
    SystemSetting,
)
from app.services.campaign_engine import (
    enroll_contact_in_role_campaign,
    seed_default_campaigns,
)
from app.services.document_renderer import (
    build_storage_paths,
    render_resume_docx,
    render_resume_pdf,
)
from app.services.status_sync import sync_job_status_from_application
from app.services.seed_loader import seed_initial_data
from app.services.url_dedup import normalize_question

router = APIRouter(prefix="/api/dev", tags=["dev"])


def _require_test_env(active_env: EnvName) -> None:
    if active_env != "test":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Test seed/reset endpoints are strictly disabled in Production.",
        )


@router.post("/reset-test-db")
async def reset_test_db(
    active_env: EnvName = Depends(get_env),
    storage_dir: Path = Depends(get_storage_dir),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Truncate the isolated Test DB, wipe /app/storage/test, re-seed base settings + sample data."""
    _require_test_env(active_env)

    # Clear test storage subdirectory safely
    if storage_dir.exists() and storage_dir.name == "test":
        for child in storage_dir.iterdir():
            if child.is_dir():
                shutil.rmtree(child, ignore_errors=True)
            else:
                child.unlink(missing_ok=True)
    storage_dir.mkdir(parents=True, exist_ok=True)

    dialect_name = db.bind.dialect.name if db.bind is not None else ""
    if dialect_name == "postgresql":
        await db.execute(
            text(
                "TRUNCATE TABLE linkedin_action_logs, campaign_step_events, campaign_enrollments, "
                "campaigns, application_events, outreach_messages, documents, "
                "qa_entries, contacts, applications, jobs, companies, "
                "agent_tasks, profile_entries, system_settings CASCADE"
            )
        )
    else:
        for model in (
            LinkedInActionLog,
            CampaignStepEvent,
            CampaignEnrollment,
            Campaign,
            ApplicationEvent,
            OutreachMessage,
            Document,
            QAEntry,
            Contact,
            Application,
            Job,
            Company,
            AgentTask,
            ProfileEntry,
            SystemSetting,
        ):
            await db.execute(delete(model))
    await db.commit()

    await seed_initial_data(db)
    await seed_default_campaigns(db)
    return await seed_sample_data(active_env=active_env, storage_dir=storage_dir, db=db)


@router.post("/seed-sample-data")
async def seed_sample_data(
    active_env: EnvName = Depends(get_env),
    storage_dir: Path = Depends(get_storage_dir),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Idempotently seed rich realistic sample data into the isolated Test DB ONLY."""
    _require_test_env(active_env)
    now = datetime.now(timezone.utc)
    created = {"jobs": 0, "applications": 0, "contacts": 0, "events": 0}

    sample_jobs = [
        {
            "company": "Stripe",
            "domain": "stripe.com",
            "target": True,
            "url": "https://stripe.com/jobs/listing/staff-backend-engineer-payments/1001",
            "portal": "jobright",
            "title": "Staff Backend Engineer, Payments Infrastructure",
            "location": "San Francisco, CA (Hybrid)",
            "salary": "$215,000 - $255,000",
            "status": "applied",
            "score": 94,
            "summary": "Strong match across distributed Python/FastAPI APIs, PostgreSQL tuning, and high-reliability financial pipelines.",
            "strengths": ["High-throughput API architecture", "PostgreSQL latency optimization", "Docker & CI/CD"],
            "gaps": ["Direct Ruby/Sorbet production experience"],
            "jd": "Build and scale Stripe's core payment routing APIs serving millions of merchants globally.\n\nRequirements:\n- 5+ years backend distributed systems\n- Deep relational database performance expertise (PostgreSQL)\n- Strong API design and observability habits",
        },
        {
            "company": "Anthropic",
            "domain": "anthropic.com",
            "target": True,
            "url": "https://boards.greenhouse.io/anthropic/jobs/4029100",
            "portal": "greenhouse",
            "title": "Senior Software Engineer, Agent Runtime",
            "location": "San Francisco, CA / Remote",
            "salary": "$230,000 - $280,000",
            "status": "selected",
            "score": 91,
            "summary": "Exceptional fit for AI agent orchestration, tool execution sandboxes, and Python/TypeScript full-stack control planes.",
            "strengths": ["Agent workflow orchestration", "Python + TypeScript full-stack", "Docker container lifecycle"],
            "gaps": ["Large-scale GPU cluster scheduling"],
            "jd": "Design the execution runtime and developer tooling powering autonomous AI workflows.\n\nRequirements:\n- Experience building reliable async task queues and agent APIs\n- Fluency in Python and TypeScript\n- Passion for safety-first human-in-the-loop controls",
        },
        {
            "company": "Databricks",
            "domain": "databricks.com",
            "target": True,
            "url": "https://boards.greenhouse.io/databricks/jobs/5598123",
            "portal": "builtin",
            "title": "Senior Platform Engineer, Workflow Orchestration",
            "location": "Remote (US)",
            "salary": "$195,000 - $235,000",
            "status": "qualified",
            "score": 86,
            "summary": "Strong alignment with PostgreSQL task queues, lease-based scheduling, and cloud-native Python tooling.",
            "strengths": ["Task queue & lease recovery", "SQL optimization", "Containerized deployments"],
            "gaps": ["Apache Spark internals"],
            "jd": "Own the control plane for Lakehouse workflow scheduling and reliability.\n\nRequirements:\n- 4+ years building backend orchestration systems\n- Strong Python/SQL skills",
        },
        {
            "company": "Linear",
            "domain": "linear.app",
            "target": False,
            "url": "https://linear.app/careers/senior-product-engineer-sync",
            "portal": "startups",
            "title": "Senior Product Engineer, Sync Engine",
            "location": "Remote",
            "salary": "$185,000 - $220,000",
            "status": "qualified",
            "score": 82,
            "summary": "Great Next.js + TypeScript craftsmanship and local-first architecture alignment.",
            "strengths": ["TypeScript & Next.js App Router", "Local-first state design", "High-craft UI"],
            "gaps": ["IndexedDB CRDT internals"],
            "jd": "Craft ultra-fast, local-first productivity tools for high-velocity engineering teams.",
        },
        {
            "company": "LegacyBank Corp",
            "domain": "legacybank.example.com",
            "target": False,
            "url": "https://jobs.legacybank.example.com/openings/cobol-mainframe-88",
            "portal": "linkedin",
            "title": "Mainframe COBOL Systems Analyst",
            "location": "On-site Only",
            "salary": "$110,000 - $125,000",
            "status": "filtered_out",
            "score": 38,
            "summary": "Low technical stack overlap; requires on-site legacy mainframe maintenance.",
            "strengths": ["Relational database familiarity"],
            "gaps": ["COBOL", "z/OS Mainframe", "On-site relocation"],
            "jd": "Maintain legacy mainframe batch jobs written in COBOL.",
        },
    ]

    job_map: dict[str, Job] = {}
    company_map: dict[str, Company] = {}

    for item in sample_jobs:
        comp = await db.scalar(select(Company).where(Company.name == item["company"]))
        if comp is None:
            comp = Company(
                name=item["company"],
                domain=item["domain"],
                is_target_company=item["target"],
            )
            db.add(comp)
            await db.flush()
        company_map[item["company"]] = comp

        existing_job = await db.scalar(select(Job).where(Job.canonical_url == item["url"]))
        if existing_job is None:
            j = Job(
                company_id=comp.id,
                company_name=comp.name,
                raw_url=item["url"],
                canonical_url=item["url"],
                source_portal=item["portal"],
                title=item["title"],
                location=item["location"],
                salary_range=item["salary"],
                jd_text=item["jd"],
                status=item["status"],
                match_score=item["score"],
                evaluation_json={
                    "summary": item["summary"],
                    "strengths": item["strengths"],
                    "gaps": item["gaps"],
                    "keywords_matched": ["Python", "FastAPI", "PostgreSQL", "Docker", "TypeScript"],
                    "provider_model": "openbot-sample-eval",
                },
            )
            db.add(j)
            await db.flush()
            job_map[item["company"]] = j
            created["jobs"] += 1
        else:
            job_map[item["company"]] = existing_job

    # Applications across stages (interview, awaiting_approval with real PDF/DOCX, needs_answers)
    app_specs = [
        ("Stripe", "interview", True, now - timedelta(days=3)),
        ("Anthropic", "awaiting_approval", False, None),
        ("Databricks", "needs_answers", False, None),
    ]
    app_map: dict[str, Application] = {}
    for comp_name, app_status, approved, sub_at in app_specs:
        job = job_map[comp_name]
        existing_app = await db.scalar(select(Application).where(Application.job_id == job.id))
        if existing_app is None:
            app_row = Application(
                job_id=job.id,
                status=app_status,
                approval_granted=approved,
                submitted_at=sub_at,
                form_snapshot={
                    "full_name": "Your Name",
                    "email": "you@example.com",
                    "work_authorization": "Authorized to work in the US without sponsorship",
                    "preferred_location": job.location or "Remote",
                },
                notes="Prepared by OpenBot with tailored resume." if comp_name == "Anthropic" else None,
            )
            db.add(app_row)
            await db.flush()

            # Render real PDF + DOCX resume for Anthropic so user can preview it in the Drawer!
            if comp_name in ("Anthropic", "Stripe"):
                pdf_path, docx_path = build_storage_paths(storage_dir, app_row.id, "resume")
                resume_payload = {
                    "full_name": "Your Name",
                    "email": "you@example.com",
                    "phone": "+1-555-0100",
                    "location": "San Francisco, CA",
                    "summary": f"Senior Software Engineer tailored for {job.title} at {comp_name}.",
                    "skills": ["Python", "FastAPI", "PostgreSQL", "Docker", "TypeScript", "Next.js"],
                    "experience": [
                        {
                            "company": "Example Corp",
                            "role": "Senior Software Engineer",
                            "start_date": "2023-01",
                            "end_date": "Present",
                            "highlights": [
                                "Designed Python/FastAPI microservices handling 50M+ monthly requests with 99.95% uptime.",
                                "Reduced PostgreSQL query latency by 62% via composite indexing and read-replica routing.",
                            ],
                        }
                    ],
                }
                pages = render_resume_pdf(resume_payload, pdf_path)
                render_resume_docx(resume_payload, docx_path)
                pdf_doc = Document(
                    application_id=app_row.id,
                    doc_type="resume",
                    file_format="pdf",
                    storage_path=str(pdf_path),
                    page_count=pages,
                    validation_passed=True,
                    validation_report={"truthfulness_passed": True, "page_count": pages},
                )
                docx_doc = Document(
                    application_id=app_row.id,
                    doc_type="resume",
                    file_format="docx",
                    storage_path=str(docx_path),
                    page_count=pages,
                    validation_passed=True,
                    validation_report={"truthfulness_passed": True, "page_count": pages},
                )
                db.add(pdf_doc)
                db.add(docx_doc)
                await db.flush()
                app_row.resume_doc_id = pdf_doc.id

            app_map[comp_name] = app_row
            await sync_job_status_from_application(db, app_row)
            created["applications"] += 1
        else:
            app_map[comp_name] = existing_app
            await sync_job_status_from_application(db, existing_app)

    # Pending Unknown Question for Databricks
    q_raw = "What is your earliest available start date for this role?"
    q_norm = normalize_question(q_raw)
    if await db.scalar(select(QAEntry).where(QAEntry.question_normalized == q_norm)) is None:
        db.add(
            QAEntry(
                question_normalized=q_norm,
                question_raw=q_raw,
                status="pending_review",
                source_application_id=app_map["Databricks"].id,
            )
        )

    # Contacts + Dripify sequence + Discovery Queue entries
    sample_contacts = [
        (
            "Stripe",
            "Maya Lin",
            "hiring_manager",
            "Engineering Manager, Payments API",
            "https://linkedin.com/in/mayalin-stripe-demo",
            "maya.lin@stripe.com",
            "replied",
        ),
        (
            "Anthropic",
            "Jordan Patel",
            "recruiter",
            "Senior Technical Recruiter",
            "https://linkedin.com/in/jordanpatel-anthropic-demo",
            "jordan.patel@anthropic.com",
            "connection_sent",
        ),
        (
            "Databricks",
            "Elena Gomez",
            "employee",
            "Staff Software Engineer",
            "https://linkedin.com/in/elenagomez-dbx-demo",
            "elena.gomez@databricks.com",
            "discovered",
        ),
    ]
    for comp_name, name, role, title, li_url, email, status in sample_contacts:
        existing_c = await db.scalar(select(Contact).where(Contact.linkedin_url == li_url))
        if existing_c is None:
            c = Contact(
                company_id=company_map[comp_name].id,
                job_id=job_map[comp_name].id,
                full_name=name,
                role_category=role,
                title=title,
                linkedin_url=li_url,
                email=email,
                outreach_status=status,
            )
            db.add(c)
            await db.flush()
            if comp_name == "Stripe":
                db.add(
                    OutreachMessage(
                        contact_id=c.id,
                        channel="linkedin",
                        direction="outbound",
                        sequence_step=1,
                        body="Hi Maya, I just applied for the Staff Backend Engineer role on Payments API—would love to connect!",
                        status="sent",
                        sent_at=now - timedelta(days=2),
                    )
                )
                db.add(
                    OutreachMessage(
                        contact_id=c.id,
                        channel="email",
                        direction="inbound",
                        sequence_step=0,
                        subject="Re: Staff Backend Engineer — Payments API",
                        body="Thanks for reaching out! Our recruiting team forwarded your profile and we'd love to schedule a 45-min technical chat.",
                        status="replied",
                        sent_at=now - timedelta(hours=14),
                    )
                )
            elif comp_name == "Anthropic":
                db.add(
                    OutreachMessage(
                        contact_id=c.id,
                        channel="linkedin",
                        direction="outbound",
                        sequence_step=1,
                        body="Hi Jordan, excited about the Agent Runtime role at Anthropic—just prepared my application!",
                        status="sent",
                        sent_at=now - timedelta(hours=18),
                    )
                )
                db.add(
                    OutreachMessage(
                        contact_id=c.id,
                        channel="email",
                        direction="outbound",
                        sequence_step=2,
                        subject="Following up: Senior Software Engineer, Agent Runtime",
                        body="Hi Jordan, following up on my application for the Agent Runtime team. Happy to share my local-first agent architecture notes.",
                        status="draft",
                    )
                )
            created["contacts"] += 1

    # Discovery Queue sample tasks
    existing_disc = await db.scalar(
        select(AgentTask).where(AgentTask.task_type == "discover_contacts")
    )
    if existing_disc is None:
        db.add(
            AgentTask(
                skill_name="contact-discovery",
                task_type="discover_contacts",
                status="completed",
                payload={"company_name": "Stripe"},
                result={"contacts_saved": 3},
            )
        )
        db.add(
            AgentTask(
                skill_name="contact-discovery",
                task_type="discover_contacts",
                status="pending",
                payload={"company_name": "Linear"},
            )
        )

    # Closed-Loop Inbox Signals across every category
    sample_events = [
        (
            app_map["Stripe"].id,
            "interview",
            "Stripe Recruiting: 45-min Technical Architecture Interview confirmed for Thursday at 11:00 AM PT.",
            "sample-thr-interview-1",
            now - timedelta(hours=3),
        ),
        (
            app_map["Databricks"].id,
            "assessment",
            "Databricks OA: CodeSignal Backend Systems Assessment link received (70 mins, due within 5 days).",
            "sample-thr-oa-1",
            now - timedelta(hours=7),
        ),
        (
            app_map["Stripe"].id,
            "recruiter_reply",
            "Maya Lin (maya.lin@stripe.com): Replied to your LinkedIn & email follow-up — asked for interview availability.",
            "sample-thr-reply-1",
            now - timedelta(hours=14),
        ),
        (
            app_map["Anthropic"].id,
            "recruiter_reply",
            "Jordan Patel (jordan.patel@anthropic.com): Confirmed your Agent Runtime profile is under hiring manager review.",
            "sample-thr-reply-2",
            now - timedelta(days=1),
        ),
        (
            None,
            "rejection",
            "LegacyBank Corp Talent Team: Thank you for your interest; moving forward with candidates with COBOL mainframe experience.",
            "sample-thr-rej-1",
            now - timedelta(days=2),
        ),
    ]
    for app_id, ev_type, summary, thr_id, ts in sample_events:
        exists = await db.scalar(
            select(ApplicationEvent).where(ApplicationEvent.email_thread_id == thr_id)
        )
        if exists is None:
            db.add(
                ApplicationEvent(
                    application_id=app_id,
                    event_type=ev_type,
                    summary=summary,
                    email_thread_id=thr_id,
                    occurred_at=ts,
                )
            )
            created["events"] += 1

    await db.commit()

    # Ensure the 3 constant campaigns exist & seed realistic stage progression in Test DB
    await seed_default_campaigns(db)
    all_contacts = (await db.execute(select(Contact))).scalars().all()
    for c in all_contacts:
        enr = await enroll_contact_in_role_campaign(db, c, force=True)
        if enr is None:
            continue
        if c.outreach_status == "replied":
            for nid, ntype in (
                ("visit_profile", "visit_profile"),
                ("delay_1", "delay"),
                ("like_post", "like_post"),
                ("endorse_skill", "endorse_skill"),
                ("connection_request", "connection_request"),
                ("if_connected", "if_connected"),
                ("first_message", "message"),
            ):
                db.add(
                    CampaignStepEvent(
                        enrollment_id=enr.id,
                        campaign_id=enr.campaign_id,
                        contact_id=c.id,
                        node_id=nid,
                        node_type=ntype,
                        action_status="completed",
                        occurred_at=now - timedelta(hours=18),
                    )
                )
            enr.current_node_id = "first_message"
            enr.connected_at = now - timedelta(days=1)
            enr.status = "paused_replied"
        elif c.outreach_status == "connection_sent":
            for nid, ntype in (
                ("visit_profile", "visit_profile"),
                ("delay_1", "delay"),
                ("like_post", "like_post"),
                ("endorse_skill", "endorse_skill"),
                ("connection_request", "connection_request"),
            ):
                db.add(
                    CampaignStepEvent(
                        enrollment_id=enr.id,
                        campaign_id=enr.campaign_id,
                        contact_id=c.id,
                        node_id=nid,
                        node_type=ntype,
                        action_status="completed",
                        occurred_at=now - timedelta(hours=6),
                    )
                )
            enr.current_node_id = "if_connected"
            enr.status = "waiting_connection"
            enr.connection_timeout_at = now + timedelta(days=13)
            db.add(
                LinkedInActionLog(
                    contact_id=c.id,
                    enrollment_id=enr.id,
                    action_type="visit_profile",
                    executed_at=now,
                )
            )
            db.add(
                LinkedInActionLog(
                    contact_id=c.id,
                    enrollment_id=enr.id,
                    action_type="like_post",
                    executed_at=now,
                )
            )
            db.add(
                LinkedInActionLog(
                    contact_id=c.id,
                    enrollment_id=enr.id,
                    action_type="endorse_skill",
                    executed_at=now,
                )
            )
            db.add(
                LinkedInActionLog(
                    contact_id=c.id,
                    enrollment_id=enr.id,
                    action_type="connection_request",
                    executed_at=now,
                )
            )

    await db.commit()
    return created
