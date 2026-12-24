"""Add LinkedIn role-based drip campaigns, enrollments, step events, and action logs

Revision ID: 0002_linkedin_campaigns
Revises: 0001_initial_schema
Create Date: 2026-12-23
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_linkedin_campaigns"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None

JSONType = postgresql.JSONB(astext_type=sa.Text()).with_variant(sa.JSON(), "sqlite")


def upgrade() -> None:
    op.create_table(
        "campaigns",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("role_category", sa.String(40), nullable=False, unique=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("auto_enroll", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("workflow_json", JSONType, nullable=False, server_default=sa.text("'{}'")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_campaigns_role_category", "campaigns", ["role_category"], unique=True)

    op.create_table(
        "campaign_enrollments",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("campaign_id", sa.Uuid(as_uuid=True), sa.ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(40), nullable=False, server_default="active"),
        sa.Column("current_node_id", sa.String(80), nullable=False, server_default="start"),
        sa.Column("next_action_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("connection_timeout_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("connected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("enrolled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("campaign_id", "contact_id", name="uq_campaign_enrollment_contact"),
    )
    op.create_index("ix_campaign_enrollments_campaign_id", "campaign_enrollments", ["campaign_id"])
    op.create_index("ix_campaign_enrollments_contact_id", "campaign_enrollments", ["contact_id"])
    op.create_index("ix_campaign_enrollments_status", "campaign_enrollments", ["status"])

    op.create_table(
        "campaign_step_events",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("enrollment_id", sa.Uuid(as_uuid=True), sa.ForeignKey("campaign_enrollments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("campaign_id", sa.Uuid(as_uuid=True), sa.ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), sa.ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("node_id", sa.String(80), nullable=False),
        sa.Column("node_type", sa.String(40), nullable=False),
        sa.Column("action_status", sa.String(30), nullable=False, server_default="entered"),
        sa.Column("details_json", JSONType, nullable=False, server_default=sa.text("'{}'")),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_campaign_step_events_enrollment_id", "campaign_step_events", ["enrollment_id"])
    op.create_index("ix_campaign_step_events_campaign_id", "campaign_step_events", ["campaign_id"])
    op.create_index("ix_campaign_step_events_contact_id", "campaign_step_events", ["contact_id"])
    op.create_index("ix_campaign_step_events_node_id", "campaign_step_events", ["node_id"])

    op.create_table(
        "linkedin_action_logs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("contact_id", sa.Uuid(as_uuid=True), sa.ForeignKey("contacts.id", ondelete="SET NULL"), nullable=True),
        sa.Column("enrollment_id", sa.Uuid(as_uuid=True), sa.ForeignKey("campaign_enrollments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("action_type", sa.String(40), nullable=False),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_linkedin_action_logs_action_type", "linkedin_action_logs", ["action_type"])
    op.create_index("ix_linkedin_action_logs_executed_at", "linkedin_action_logs", ["executed_at"])


def downgrade() -> None:
    op.drop_table("linkedin_action_logs")
    op.drop_table("campaign_step_events")
    op.drop_table("campaign_enrollments")
    op.drop_table("campaigns")
