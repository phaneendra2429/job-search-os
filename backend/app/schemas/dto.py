from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    env: str = "prod"
    database: str
    storage_writable: bool
    version: str


class JobImportRequest(BaseModel):
    urls: list[str] = Field(..., min_length=1)
    source_portal: str | None = None


class JobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    company_id: uuid.UUID | None = None
    company_name: str | None = None
    raw_url: str
    canonical_url: str
    source_portal: str | None = None
    title: str | None = None
    location: str | None = None
    salary_range: str | None = None
    jd_text: str | None = None
    status: str
    application_id: uuid.UUID | None = None
    application_status: str | None = None
    effective_status: str | None = None
    match_score: int | None = None
    evaluation_json: dict[str, Any] = Field(default_factory=dict)
    twenty_crm_id: str | None = None
    crm_synced_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class JobExtractionSubmit(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    company_name: str = Field(..., min_length=1, max_length=255)
    company_domain: str | None = None
    location: str | None = None
    salary_range: str | None = None
    jd_text: str = Field(..., min_length=10)
    task_id: uuid.UUID | None = None


class JobEvaluationSubmit(BaseModel):
    match_score: int = Field(..., ge=0, le=100)
    decision: str = Field(..., pattern="^(qualified|filtered_out)$")
    summary: str = ""
    strengths: list[str] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list)
    keywords_matched: list[str] = Field(default_factory=list)
    provider_model: str | None = None
    task_id: uuid.UUID | None = None


class JobStatusUpdate(BaseModel):
    status: str = Field(
        ..., pattern="^(imported|processing|qualified|filtered_out|selected|applied|failed)$"
    )


class JobNotFoundRequest(BaseModel):
    reason: str = "Job posting not found (404 / expired / closed)"
    task_id: uuid.UUID | None = None


class JobBatchDeleteRequest(BaseModel):
    job_ids: list[uuid.UUID] = Field(..., min_length=1)


class CompanyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    domain: str | None = None
    is_target_company: bool
    created_at: datetime


class CompanyTargetUpdate(BaseModel):
    is_target_company: bool


class JobImportResponse(BaseModel):
    submitted_count: int
    imported_count: int
    duplicate_count: int
    invalid_count: int
    imported_jobs: list[JobRead]
    duplicate_urls: list[str]


class JobBatchSelectRequest(BaseModel):
    job_ids: list[uuid.UUID] = Field(..., min_length=1)


class TaskClaimRequest(BaseModel):
    worker_id: str = Field(..., min_length=1, max_length=120)
    skills: list[str] | None = None
    lease_seconds: int = Field(default=300, ge=30, le=3600)


class TaskHeartbeatRequest(BaseModel):
    worker_id: str = Field(..., min_length=1, max_length=120)
    lease_seconds: int = Field(default=300, ge=30, le=3600)


class TaskCompleteRequest(BaseModel):
    result: dict[str, Any] = Field(default_factory=dict)


class TaskPauseRequest(BaseModel):
    reason: str = Field(..., min_length=1)
    details: dict[str, Any] = Field(default_factory=dict)


class TaskFailRequest(BaseModel):
    error_message: str = Field(..., min_length=1)
    retryable: bool = True


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    skill_name: str
    task_type: str
    status: str
    priority: int
    payload: dict[str, Any]
    result: dict[str, Any] | None = None
    error_message: str | None = None
    claimed_by: str | None = None
    lease_expires_at: datetime | None = None
    attempts: int
    max_attempts: int
    created_at: datetime
    updated_at: datetime


class ProfileEntryCreate(BaseModel):
    section: str
    title: str
    content_json: dict[str, Any] = Field(default_factory=dict)
    verified: bool = True


class ProfileEntryUpdate(BaseModel):
    section: str | None = None
    title: str | None = None
    content_json: dict[str, Any] | None = None
    verified: bool | None = None


class ProfileEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    section: str
    title: str
    content_json: dict[str, Any]
    verified: bool
    updated_at: datetime


class ResumeExperienceItem(BaseModel):
    company: str
    role: str
    start_date: str | None = None
    end_date: str | None = None
    highlights: list[str] = Field(default_factory=list)


class ResumeEducationItem(BaseModel):
    school: str
    degree: str
    year: str | None = None


class ResumeData(BaseModel):
    full_name: str
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    summary: str | None = None
    skills: list[str] = Field(default_factory=list)
    experience: list[ResumeExperienceItem] = Field(default_factory=list)
    education: list[ResumeEducationItem] = Field(default_factory=list)


class ResumeRenderRequest(BaseModel):
    application_id: uuid.UUID
    resume_data: ResumeData
    max_pages: int = Field(default=2, ge=1, le=3)
    auto_queue_application: bool = True
    task_id: uuid.UUID | None = None


class DocumentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    application_id: uuid.UUID | None = None
    doc_type: str
    file_format: str
    storage_path: str
    page_count: int | None = None
    validation_passed: bool
    validation_report: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class ResumeRenderResponse(BaseModel):
    pdf_document: DocumentRead
    docx_document: DocumentRead
    validation_passed: bool
    validation_report: dict[str, Any]


class CoverLetterRenderRequest(BaseModel):
    application_id: uuid.UUID
    full_name: str
    greeting: str = "Dear Hiring Team,"
    paragraphs: list[str] = Field(..., min_length=1)
    signoff: str = "Sincerely,"
    task_id: uuid.UUID | None = None


class ApplicationUnknownQuestionsRequest(BaseModel):
    questions: list[str] = Field(..., min_length=1)
    form_snapshot: dict[str, Any] = Field(default_factory=dict)
    task_id: uuid.UUID | None = None


class ApplicationReadyForApprovalRequest(BaseModel):
    form_snapshot: dict[str, Any] = Field(default_factory=dict)
    notes: str | None = None
    task_id: uuid.UUID | None = None


class ApplicationSubmittedRequest(BaseModel):
    confirmation_id: str | None = None
    notes: str | None = None
    task_id: uuid.UUID | None = None


class ApplicationDenyRequest(BaseModel):
    reason: str = "Denied by user in Portal"


class PipelineSettingsUpdate(BaseModel):
    auto_apply_without_approval: bool = False
    min_qualified_percent: int = Field(default=70, ge=0, le=100)


class ApplicationStageUpdateRequest(BaseModel):
    status: str = Field(
        ...,
        pattern="^(queued|preparing_docs|filling_form|needs_answers|blocked|awaiting_approval|submitting|submitted|assessment|interview|offer|rejected)$",
    )
    notes: str | None = None


class ApplicationDetailRead(BaseModel):
    id: uuid.UUID
    job_id: uuid.UUID
    job_title: str | None = None
    company_name: str | None = None
    canonical_url: str | None = None
    status: str
    approval_granted: bool
    notes: str | None = None
    form_snapshot: dict[str, Any] = Field(default_factory=dict)
    resume_doc_id: uuid.UUID | None = None
    cover_letter_doc_id: uuid.UUID | None = None
    documents: list[DocumentRead] = Field(default_factory=list)
    pending_questions_count: int = 0
    submitted_at: datetime | None = None
    twenty_crm_id: str | None = None
    crm_synced_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class QAEntryCreate(BaseModel):
    question_raw: str = Field(..., min_length=2)
    answer_text: str | None = None
    status: str = "pending_review"
    source_application_id: uuid.UUID | None = None


class QAEntryUpdate(BaseModel):
    question_raw: str | None = None
    answer_text: str
    status: str = "verified"


class QAEntryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    question_normalized: str
    question_raw: str
    answer_text: str | None = None
    status: str
    source_application_id: uuid.UUID | None = None
    updated_at: datetime


class ApplicationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    job_id: uuid.UUID
    status: str
    approval_granted: bool
    notes: str | None = None
    submitted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class OutreachMessageRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    contact_id: uuid.UUID
    channel: str
    direction: str
    sequence_step: int
    subject: str | None = None
    body: str
    status: str
    scheduled_for: datetime | None = None
    sent_at: datetime | None = None
    created_at: datetime


class ContactRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    company_id: uuid.UUID | None = None
    job_id: uuid.UUID | None = None
    full_name: str
    role_category: str
    title: str | None = None
    linkedin_url: str | None = None
    email: str | None = None
    outreach_status: str
    twenty_crm_id: str | None = None
    crm_synced_at: datetime | None = None
    created_at: datetime


class ContactDetailRead(ContactRead):
    company_name: str | None = None
    messages: list[OutreachMessageRead] = Field(default_factory=list)
    active_enrollment: dict[str, Any] | None = None


class ContactCreateItem(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=255)
    role_category: str = Field(default="recruiter", pattern="^(hiring_manager|recruiter|employee)$")
    title: str | None = None
    linkedin_url: str | None = None
    email: str | None = None


class ContactDiscoverySubmit(BaseModel):
    job_id: uuid.UUID | None = None
    company_id: uuid.UUID | None = None
    contacts: list[ContactCreateItem] = Field(..., min_length=1)
    task_id: uuid.UUID | None = None


class ContactDiscoveryTrigger(BaseModel):
    job_id: uuid.UUID | None = None
    company_name: str | None = None


class OutreachMessageCreate(BaseModel):
    contact_id: uuid.UUID
    channel: str = Field(..., pattern="^(linkedin|email)$")
    sequence_step: int = Field(default=1, ge=1, le=10)
    subject: str | None = None
    body: str = Field(..., min_length=1)
    auto_approve: bool = False


class OutreachMessageSentRequest(BaseModel):
    task_id: uuid.UUID | None = None


class ContactReplyRequest(BaseModel):
    channel: str = Field(..., pattern="^(linkedin|email)$")
    body: str = Field(..., min_length=1)
    subject: str | None = None


class OutreachLimitsUpdate(BaseModel):
    linkedin_daily_connection_cap: int = Field(default=12, ge=0, le=50)
    linkedin_daily_message_cap: int = Field(default=25, ge=0, le=100)
    linkedin_daily_visit_cap: int = Field(default=30, ge=0, le=150)
    linkedin_daily_like_cap: int = Field(default=20, ge=0, le=100)
    linkedin_daily_endorse_cap: int = Field(default=15, ge=0, le=100)
    email_daily_send_cap: int = Field(default=20, ge=0, le=100)
    work_hours_start: str = "09:00"
    work_hours_end: str = "18:00"
    outreach_paused: bool = False


class CampaignUpdateRequest(BaseModel):
    name: str | None = None
    description: str | None = None
    is_active: bool | None = None
    auto_enroll: bool | None = None
    workflow_json: dict[str, Any] | None = None


class CampaignEnrollRequest(BaseModel):
    contact_ids: list[uuid.UUID] = Field(..., min_length=1)


class CampaignConnectionsSyncRequest(BaseModel):
    profile_urls: list[str] = Field(default_factory=list)
    task_id: uuid.UUID | None = None


class CampaignStepCompleteRequest(BaseModel):
    enrollment_id: uuid.UUID
    node_id: str
    action_type: str
    body_sent: str | None = None
    task_id: uuid.UUID | None = None


class DiscoverySettingsUpdate(BaseModel):
    max_contacts_per_company: int = Field(default=15, ge=1, le=50)
    hiring_managers_target: int = Field(default=5, ge=0, le=25)
    recruiters_target: int = Field(default=5, ge=0, le=25)
    employees_target: int = Field(default=5, ge=0, le=25)
    discovery_instructions: str = ""


class DiscoveryQueueItem(BaseModel):
    task_id: uuid.UUID
    company_name: str
    status: str
    contacts_saved: int | None = None
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime


class InboxEventItem(BaseModel):
    event_type: str = Field(
        ..., pattern="^(recruiter_reply|assessment|interview|offer|rejection|status_change)$"
    )
    summary: str = Field(..., min_length=1)
    application_id: uuid.UUID | None = None
    company_name: str | None = None
    sender_email: str | None = None
    subject: str | None = None
    email_thread_id: str | None = None


class InboxSyncSubmit(BaseModel):
    events: list[InboxEventItem] = Field(default_factory=list)
    task_id: uuid.UUID | None = None


class ApplicationEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    application_id: uuid.UUID | None = None
    event_type: str
    summary: str
    email_thread_id: str | None = None
    occurred_at: datetime
    company_name: str | None = None
    job_title: str | None = None
    application_status: str | None = None


class DashboardOverviewResponse(BaseModel):
    total_jobs: int
    qualified_jobs: int
    active_applications: int
    awaiting_approval: int
    pending_questions: int
    discovered_contacts: int
    replied_contacts: int
    recruiter_replies_count: int
    assessments_count: int
    interviews_count: int
    pending_tasks: int
    running_tasks: int
    failed_tasks: int


class CRMSyncCompleteRequest(BaseModel):
    entity_type: str = Field(..., pattern="^(company|job|application|contact|note)$")
    entity_id: uuid.UUID | None = None
    twenty_crm_id: str | None = None
    task_id: uuid.UUID | None = None
