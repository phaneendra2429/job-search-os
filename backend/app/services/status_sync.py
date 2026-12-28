from __future__ import annotations

from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import Application, Job, SystemSetting

DEFAULT_PIPELINE_SETTINGS: dict[str, Any] = {
    "auto_apply_without_approval": False,
    "min_qualified_percent": 70,
}

APP_STATUS_TO_JOB_STATUS: dict[str, str] = {
    "queued": "selected",
    "preparing_docs": "selected",
    "filling_form": "selected",
    "needs_answers": "selected",
    "blocked": "selected",
    "awaiting_approval": "selected",
    "submitting": "applied",
    "submitted": "applied",
    "assessment": "assessment",
    "interview": "interview",
    "offer": "offer",
    "rejected": "rejected",
}

ALLOWED_APPLICATION_STAGES = set(APP_STATUS_TO_JOB_STATUS.keys())


def derive_effective_job_status(job_status: str, application_status: str | None) -> str:
    """Single source of truth for displaying a job's status across Job Board and Applications."""
    if application_status and application_status in APP_STATUS_TO_JOB_STATUS:
        return APP_STATUS_TO_JOB_STATUS[application_status]
    return job_status


async def sync_job_status_from_application(
    db: AsyncSession, app_row: Application
) -> Job | None:
    """Keep Job.status synchronized whenever its linked Application.status changes."""
    job = await db.get(Job, app_row.job_id)
    if job is not None:
        mapped = APP_STATUS_TO_JOB_STATUS.get(app_row.status)
        if mapped and job.status != mapped:
            job.status = mapped
    return job


async def get_pipeline_settings(db: AsyncSession) -> dict[str, Any]:
    setting = await db.get(SystemSetting, "pipeline_settings")
    if setting is None or not isinstance(setting.value, dict):
        return dict(DEFAULT_PIPELINE_SETTINGS)
    return {
        "auto_apply_without_approval": bool(
            setting.value.get(
                "auto_apply_without_approval",
                DEFAULT_PIPELINE_SETTINGS["auto_apply_without_approval"],
            )
        ),
        "min_qualified_percent": int(
            setting.value.get(
                "min_qualified_percent",
                DEFAULT_PIPELINE_SETTINGS["min_qualified_percent"],
            )
        ),
    }


async def save_pipeline_settings(
    db: AsyncSession,
    *,
    auto_apply_without_approval: bool,
    min_qualified_percent: int,
) -> dict[str, Any]:
    data = {
        "auto_apply_without_approval": bool(auto_apply_without_approval),
        "min_qualified_percent": max(0, min(100, int(min_qualified_percent))),
    }
    setting = await db.get(SystemSetting, "pipeline_settings")
    if setting is None:
        setting = SystemSetting(key="pipeline_settings", value=data)
        db.add(setting)
    else:
        setting.value = data
    await db.commit()
    return data
