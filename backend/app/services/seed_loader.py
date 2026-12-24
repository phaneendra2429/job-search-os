from __future__ import annotations

import json
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.entities import ProfileEntry, QAEntry, SystemSetting
from app.services.url_dedup import normalize_question


def _resolve_seed_file(seed_dir: Path, primary: str, fallback: str) -> Path | None:
    primary_path = seed_dir / primary
    if primary_path.exists():
        return primary_path
    fallback_path = seed_dir / fallback
    if fallback_path.exists():
        return fallback_path
    return None


async def seed_initial_data(db: AsyncSession, seed_dir: Path | None = None) -> dict[str, int]:
    """Idempotently seed profile entries, Q&A bank, and default outreach safety settings."""
    root = seed_dir or settings.seed_dir
    seeded = {"profile_entries": 0, "qa_entries": 0, "settings": 0}

    # 1. Seed default outreach limits & discovery settings
    existing_limits = await db.get(SystemSetting, "outreach_limits")
    if existing_limits is None:
        db.add(
            SystemSetting(
                key="outreach_limits",
                value={
                    "linkedin_daily_connection_cap": settings.linkedin_daily_connection_cap,
                    "linkedin_daily_message_cap": settings.linkedin_daily_message_cap,
                    "linkedin_daily_visit_cap": 30,
                    "linkedin_daily_like_cap": 20,
                    "linkedin_daily_endorse_cap": 15,
                    "email_daily_send_cap": settings.email_daily_send_cap,
                    "work_hours_start": settings.outreach_work_hours_start,
                    "work_hours_end": settings.outreach_work_hours_end,
                    "outreach_paused": False,
                },
            )
        )
        seeded["settings"] += 1

    existing_discovery = await db.get(SystemSetting, "discovery_settings")
    if existing_discovery is None:
        db.add(
            SystemSetting(
                key="discovery_settings",
                value={
                    "max_contacts_per_company": 15,
                    "hiring_managers_target": 5,
                    "recruiters_target": 5,
                    "employees_target": 5,
                    "discovery_instructions": (
                        "Find up to 15 relevant contacts per company: 5 Hiring Managers / Team Leaders, "
                        "5 Recruiters / TA, and 5 Employees on the target team. Prioritize active LinkedIn "
                        "profiles matching the role domain and location, and avoid duplicates."
                    ),
                },
            )
        )
        seeded["settings"] += 1

    # 2. Seed profile entries only if table is empty
    profile_count = await db.scalar(select(func.count(ProfileEntry.id)))
    if not profile_count:
        profile_file = _resolve_seed_file(root, "profile.json", "profile.example.json")
        if profile_file:
            entries = json.loads(profile_file.read_text(encoding="utf-8"))
            for item in entries:
                db.add(
                    ProfileEntry(
                        section=item["section"],
                        title=item["title"],
                        content_json=item.get("content_json", {}),
                        verified=item.get("verified", True),
                    )
                )
                seeded["profile_entries"] += 1

    # 3. Seed verified Q&A entries if missing
    qa_file = _resolve_seed_file(root, "qa_bank.json", "qa_bank.example.json")
    if qa_file:
        qa_items = json.loads(qa_file.read_text(encoding="utf-8"))
        for item in qa_items:
            normalized = normalize_question(item["question_raw"])
            existing = await db.scalar(
                select(QAEntry).where(QAEntry.question_normalized == normalized)
            )
            if existing is None:
                db.add(
                    QAEntry(
                        question_normalized=normalized,
                        question_raw=item["question_raw"],
                        answer_text=item.get("answer_text"),
                        status=item.get("status", "verified"),
                    )
                )
                seeded["qa_entries"] += 1

    await db.commit()
    return seeded
