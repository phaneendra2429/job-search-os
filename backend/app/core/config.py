from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Job Search OS API"
    app_version: str = "0.1.0"
    database_url: str = (
        "postgresql+asyncpg://jobsearch:jobsearch_local_dev@127.0.0.1:5432/jobsearch_os"
    )
    test_database_url: str | None = None
    storage_dir: Path = Path("./storage")
    seed_dir: Path = Path("./seed")
    cors_origins: str = "http://127.0.0.1:3000,http://localhost:3000"

    linkedin_daily_connection_cap: int = 12
    linkedin_daily_message_cap: int = 25
    email_daily_send_cap: int = 20
    outreach_work_hours_start: str = "09:00"
    outreach_work_hours_end: str = "18:00"

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def resolved_test_database_url(self) -> str:
        if self.test_database_url:
            return self.test_database_url
        if "/jobsearch_os" in self.database_url:
            return self.database_url.replace("/jobsearch_os", "/jobsearch_os_test", 1)
        return f"{self.database_url}_test"

    @property
    def sync_database_url(self) -> str:
        return self.database_url.replace("+asyncpg", "+psycopg2")

    @property
    def sync_test_database_url(self) -> str:
        return self.resolved_test_database_url.replace("+asyncpg", "+psycopg2")


settings = Settings()
