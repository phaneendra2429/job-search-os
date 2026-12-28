from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    applications,
    campaigns,
    crm,
    dashboard,
    dev_seed,
    documents,
    health,
    inbox,
    jobs,
    knowledge_base,
    outreach,
    tasks,
)
from app.core.config import settings
from app.core.database import ProdSessionLocal, TestSessionLocal
from app.services.campaign_engine import seed_default_campaigns
from app.services.seed_loader import seed_initial_data


@asynccontextmanager
async def lifespan(_: FastAPI):
    (settings.storage_dir / "prod").mkdir(parents=True, exist_ok=True)
    (settings.storage_dir / "test").mkdir(parents=True, exist_ok=True)
    for session_factory in (ProdSessionLocal, TestSessionLocal):
        try:
            async with session_factory() as session:
                await seed_initial_data(session)
                await seed_default_campaigns(session)
        except Exception:
            # Tables may not yet be migrated on initial container boot; CLI runs alembic upgrade head
            pass
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(dashboard.router)
app.include_router(jobs.router)
app.include_router(applications.router)
app.include_router(documents.router)
app.include_router(knowledge_base.router)
app.include_router(outreach.router)
app.include_router(campaigns.router)
app.include_router(inbox.router)
app.include_router(tasks.router)
app.include_router(crm.router)
app.include_router(dev_seed.router)
