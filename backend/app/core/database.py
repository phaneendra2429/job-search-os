from __future__ import annotations

from collections.abc import AsyncGenerator
from pathlib import Path
from typing import Literal

from fastapi import Depends, Header, Query
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings

EnvName = Literal["prod", "test"]


class Base(DeclarativeBase):
    pass


prod_engine = create_async_engine(settings.database_url, echo=False, pool_pre_ping=True)
test_engine = create_async_engine(settings.resolved_test_database_url, echo=False, pool_pre_ping=True)

ProdSessionLocal = async_sessionmaker(prod_engine, expire_on_commit=False, class_=AsyncSession)
TestSessionLocal = async_sessionmaker(test_engine, expire_on_commit=False, class_=AsyncSession)

# Backwards-compatible aliases pointing to Production
engine = prod_engine
AsyncSessionLocal = ProdSessionLocal


def get_env(
    x_jobsearch_env: str | None = Header(default=None, alias="X-JobSearch-Env"),
    env: str | None = Query(default=None),
) -> EnvName:
    """Resolve active environment from X-JobSearch-Env header or ?env= query param (defaults strictly to prod)."""
    candidate = (x_jobsearch_env or env or "prod").strip().lower()
    return "test" if candidate == "test" else "prod"


def get_storage_dir(active_env: EnvName = Depends(get_env)) -> Path:
    """Return isolated storage directory for the active environment."""
    target = settings.storage_dir / active_env
    target.mkdir(parents=True, exist_ok=True)
    return target


async def get_db(active_env: EnvName = Depends(get_env)) -> AsyncGenerator[AsyncSession, None]:
    session_factory = TestSessionLocal if active_env == "test" else ProdSessionLocal
    async with session_factory() as session:
        session.info["env"] = active_env
        yield session
