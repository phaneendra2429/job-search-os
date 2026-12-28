"""Add Twenty CRM ID and sync timestamp columns to companies, jobs, applications, and contacts

Revision ID: 0003_twenty_crm_ids
Revises: 0002_linkedin_campaigns
Create Date: 2026-12-27
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0003_twenty_crm_ids"
down_revision = "0002_linkedin_campaigns"
branch_labels = None
depends_on = None

TABLES = ("companies", "jobs", "applications", "contacts")


def upgrade() -> None:
    for table in TABLES:
        op.add_column(table, sa.Column("twenty_crm_id", sa.String(120), nullable=True))
        op.add_column(table, sa.Column("crm_synced_at", sa.DateTime(timezone=True), nullable=True))
        op.create_index(f"ix_{table}_twenty_crm_id", table, ["twenty_crm_id"])


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_index(f"ix_{table}_twenty_crm_id", table_name=table)
        op.drop_column(table, "crm_synced_at")
        op.drop_column(table, "twenty_crm_id")
