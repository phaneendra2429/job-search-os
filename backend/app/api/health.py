from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import EnvName, get_db, get_env, get_storage_dir
from app.schemas.dto import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check(
    active_env: EnvName = Depends(get_env),
    storage_dir: Path = Depends(get_storage_dir),
    db: AsyncSession = Depends(get_db),
) -> HealthResponse:
    db_status = "ok"
    try:
        await db.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"

    storage_writable = False
    try:
        storage_dir.mkdir(parents=True, exist_ok=True)
        probe = storage_dir / ".healthcheck"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        storage_writable = True
    except Exception:
        storage_writable = False

    overall = "ok" if db_status == "ok" and storage_writable else "degraded"
    return HealthResponse(
        status=overall,
        env=active_env,
        database=db_status,
        storage_writable=storage_writable,
        version=settings.app_version,
    )
