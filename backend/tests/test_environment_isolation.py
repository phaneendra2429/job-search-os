from __future__ import annotations

from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from fastapi import Depends
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.core.database import Base, EnvName, get_db, get_env
from app.main import app
from app.services.seed_loader import seed_initial_data


@pytest.mark.asyncio
async def test_prod_and_test_database_storage_and_guardrail_isolation(tmp_path: Path):
    original_storage = settings.storage_dir
    settings.storage_dir = tmp_path / "storage"

    prod_engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'prod.db'}", echo=False)
    test_engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}", echo=False)

    for eng in (prod_engine, test_engine):
        async with eng.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    prod_factory = async_sessionmaker(prod_engine, expire_on_commit=False, class_=AsyncSession)
    test_factory = async_sessionmaker(test_engine, expire_on_commit=False, class_=AsyncSession)

    seed_dir = Path(__file__).resolve().parents[2] / "seed"
    async with prod_factory() as s:
        await seed_initial_data(s, seed_dir=seed_dir)
    async with test_factory() as s:
        await seed_initial_data(s, seed_dir=seed_dir)

    async def override_get_db(
        active_env: EnvName = Depends(get_env),
    ) -> AsyncGenerator[AsyncSession, None]:
        factory = test_factory if active_env == "test" else prod_factory
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Health reports active env
            h_prod = (await client.get("/health")).json()
            assert h_prod["env"] == "prod"
            h_test = (await client.get("/health", headers={"X-JobSearch-Env": "test"})).json()
            assert h_test["env"] == "test"

            # 2. Seed/Reset strictly blocked on Prod (HTTP 403)
            seed_prod = await client.post("/api/dev/seed-sample-data")
            assert seed_prod.status_code == 403
            reset_prod = await client.post(
                "/api/dev/reset-test-db", headers={"X-JobSearch-Env": "prod"}
            )
            assert reset_prod.status_code == 403

            # 3. Job created in Prod does NOT appear in Test
            await client.post(
                "/api/jobs/import",
                json={"urls": ["https://boards.greenhouse.io/realcorp/jobs/1"]},
                headers={"X-JobSearch-Env": "prod"},
            )
            assert len((await client.get("/api/jobs", headers={"X-JobSearch-Env": "prod"})).json()) == 1
            assert len((await client.get("/api/jobs", headers={"X-JobSearch-Env": "test"})).json()) == 0

            # 4. Reset & Reseed Test DB populates sample data ONLY in Test
            reset_test = await client.post(
                "/api/dev/reset-test-db", headers={"X-JobSearch-Env": "test"}
            )
            assert reset_test.status_code == 200
            assert reset_test.json()["jobs"] == 5

            # Prod still has only its 1 real job
            prod_jobs = (await client.get("/api/jobs", headers={"X-JobSearch-Env": "prod"})).json()
            assert len(prod_jobs) == 1
            assert "realcorp" in prod_jobs[0]["canonical_url"]

            # Test resumes stored strictly under /test subdirectory
            assert (settings.storage_dir / "test").exists()
            assert any((settings.storage_dir / "test").rglob("resume.pdf"))

            # 5. Claiming a task in Test marks payload with env="test" and dry_run=True
            claimed_test = (
                await client.post(
                    "/api/tasks/claim",
                    json={"worker_id": "openbot-dryrun", "skills": ["contact-discovery"]},
                    headers={"X-JobSearch-Env": "test"},
                )
            ).json()
            assert claimed_test["payload"]["env"] == "test"
            assert claimed_test["payload"]["dry_run"] is True

            # Claiming in Prod does NOT have dry_run marker
            claimed_prod = (
                await client.post(
                    "/api/tasks/claim",
                    json={"worker_id": "openbot-live", "skills": ["job-processing"]},
                    headers={"X-JobSearch-Env": "prod"},
                )
            ).json()
            assert "dry_run" not in claimed_prod["payload"]
    finally:
        app.dependency_overrides.clear()
        settings.storage_dir = original_storage
        await prod_engine.dispose()
        await test_engine.dispose()
