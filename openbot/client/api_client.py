"""Zero-dependency HTTP client for OpenBot skills communicating with Job Search OS FastAPI."""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any


class JobSearchAPIClient:
    def __init__(
        self,
        base_url: str = "http://127.0.0.1:8000",
        timeout: int = 15,
        env: str = "prod",
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.env = "test" if env.strip().lower() == "test" else "prod"

    def _request(self, method: str, path: str, body: dict[str, Any] | None = None) -> Any:
        url = f"{self.base_url}{path}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-JobSearch-Env": self.env,
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                if resp.status == 204:
                    return None
                raw = resp.read().decode("utf-8")
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"FastAPI {method} {path} failed ({exc.code}): {detail}") from exc

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/health")

    def claim_task(
        self,
        worker_id: str,
        skills: list[str] | None = None,
        lease_seconds: int = 300,
    ) -> dict[str, Any] | None:
        return self._request(
            "POST",
            "/api/tasks/claim",
            {"worker_id": worker_id, "skills": skills, "lease_seconds": lease_seconds},
        )

    def heartbeat(self, task_id: str, worker_id: str, lease_seconds: int = 300) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/tasks/{task_id}/heartbeat",
            {"worker_id": worker_id, "lease_seconds": lease_seconds},
        )

    def complete_task(self, task_id: str, result: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", f"/api/tasks/{task_id}/complete", {"result": result})

    def pause_task(
        self, task_id: str, reason: str, details: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/tasks/{task_id}/pause",
            {"reason": reason, "details": details or {}},
        )

    def fail_task(
        self, task_id: str, error_message: str, retryable: bool = True
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/tasks/{task_id}/fail",
            {"error_message": error_message, "retryable": retryable},
        )

    def get_profile(self) -> list[dict[str, Any]]:
        return self._request("GET", "/api/knowledge-base/profile")

    def list_qa(self, status: str | None = None) -> list[dict[str, Any]]:
        query = f"?status={status}" if status else ""
        return self._request("GET", f"/api/knowledge-base/qa{query}")

    def report_unknown_question(
        self, question_raw: str, source_application_id: str | None = None
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/knowledge-base/qa",
            {
                "question_raw": question_raw,
                "status": "pending_review",
                "source_application_id": source_application_id,
            },
        )

    def get_outreach_limits(self) -> dict[str, Any]:
        return self._request("GET", "/api/outreach/limits")

    def get_discovery_settings(self) -> dict[str, Any]:
        return self._request("GET", "/api/outreach/discovery-settings")

    def get_job(self, job_id: str) -> dict[str, Any]:
        return self._request("GET", f"/api/jobs/{job_id}")

    def mark_job_not_found(
        self,
        job_id: str,
        *,
        reason: str = "Job posting not found (404 / expired / closed)",
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/jobs/{job_id}/not-found",
            {"reason": reason, "task_id": task_id},
        )

    def submit_job_extraction(
        self,
        job_id: str,
        *,
        title: str,
        company_name: str,
        jd_text: str,
        location: str | None = None,
        salary_range: str | None = None,
        company_domain: str | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/jobs/{job_id}/extracted",
            {
                "title": title,
                "company_name": company_name,
                "company_domain": company_domain,
                "location": location,
                "salary_range": salary_range,
                "jd_text": jd_text,
                "task_id": task_id,
            },
        )

    def submit_job_evaluation(
        self,
        job_id: str,
        *,
        match_score: int,
        decision: str,
        summary: str = "",
        strengths: list[str] | None = None,
        gaps: list[str] | None = None,
        keywords_matched: list[str] | None = None,
        provider_model: str | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/jobs/{job_id}/evaluation",
            {
                "match_score": match_score,
                "decision": decision,
                "summary": summary,
                "strengths": strengths or [],
                "gaps": gaps or [],
                "keywords_matched": keywords_matched or [],
                "provider_model": provider_model,
                "task_id": task_id,
            },
        )

    def render_resume(
        self,
        application_id: str,
        resume_data: dict[str, Any],
        *,
        max_pages: int = 2,
        auto_queue_application: bool = True,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/documents/render-resume",
            {
                "application_id": application_id,
                "resume_data": resume_data,
                "max_pages": max_pages,
                "auto_queue_application": auto_queue_application,
                "task_id": task_id,
            },
        )

    def render_cover_letter(
        self,
        application_id: str,
        *,
        full_name: str,
        paragraphs: list[str],
        greeting: str = "Dear Hiring Team,",
        signoff: str = "Sincerely,",
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/documents/render-cover-letter",
            {
                "application_id": application_id,
                "full_name": full_name,
                "greeting": greeting,
                "paragraphs": paragraphs,
                "signoff": signoff,
                "task_id": task_id,
            },
        )

    def report_application_unknown_questions(
        self,
        application_id: str,
        questions: list[str],
        *,
        form_snapshot: dict[str, Any] | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/applications/{application_id}/unknown-questions",
            {
                "questions": questions,
                "form_snapshot": form_snapshot or {},
                "task_id": task_id,
            },
        )

    def mark_application_ready_for_approval(
        self,
        application_id: str,
        *,
        form_snapshot: dict[str, Any],
        notes: str | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/applications/{application_id}/ready-for-approval",
            {
                "form_snapshot": form_snapshot,
                "notes": notes,
                "task_id": task_id,
            },
        )

    def mark_application_submitted(
        self,
        application_id: str,
        *,
        confirmation_id: str | None = None,
        notes: str | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/applications/{application_id}/submitted",
            {
                "confirmation_id": confirmation_id,
                "notes": notes,
                "task_id": task_id,
            },
        )

    def submit_discovered_contacts(
        self,
        contacts: list[dict[str, Any]],
        *,
        job_id: str | None = None,
        company_id: str | None = None,
        task_id: str | None = None,
    ) -> list[dict[str, Any]]:
        return self._request(
            "POST",
            "/api/outreach/contacts/batch",
            {
                "job_id": job_id,
                "company_id": company_id,
                "contacts": contacts,
                "task_id": task_id,
            },
        )

    def create_outreach_message(
        self,
        contact_id: str,
        *,
        channel: str,
        body: str,
        sequence_step: int = 1,
        subject: str | None = None,
        auto_approve: bool = False,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/outreach/messages",
            {
                "contact_id": contact_id,
                "channel": channel,
                "sequence_step": sequence_step,
                "subject": subject,
                "body": body,
                "auto_approve": auto_approve,
            },
        )

    def mark_outreach_message_sent(
        self, message_id: str, *, task_id: str | None = None
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/outreach/messages/{message_id}/sent",
            {"task_id": task_id},
        )

    def log_contact_reply(
        self,
        contact_id: str,
        *,
        channel: str,
        body: str,
        subject: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/outreach/contacts/{contact_id}/reply",
            {"channel": channel, "body": body, "subject": subject},
        )

    def ingest_inbox_events(
        self,
        events: list[dict[str, Any]],
        *,
        task_id: str | None = None,
    ) -> list[dict[str, Any]]:
        return self._request(
            "POST",
            "/api/inbox/events",
            {"events": events, "task_id": task_id},
        )

    def trigger_campaign_tick(self) -> dict[str, int]:
        return self._request("POST", "/api/campaigns/tick", {})

    def sync_accepted_connections(
        self,
        profile_urls: list[str],
        *,
        task_id: str | None = None,
    ) -> dict[str, int]:
        return self._request(
            "POST",
            "/api/campaigns/sync-connections",
            {"profile_urls": profile_urls, "task_id": task_id},
        )

    def complete_campaign_step(
        self,
        enrollment_id: str,
        node_id: str,
        action_type: str,
        *,
        body_sent: str | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/campaigns/step-complete",
            {
                "enrollment_id": enrollment_id,
                "node_id": node_id,
                "action_type": action_type,
                "body_sent": body_sent,
                "task_id": task_id,
            },
        )

    def get_crm_status(self) -> dict[str, Any]:
        return self._request("GET", "/api/crm/status")

    def complete_crm_sync(
        self,
        entity_type: str,
        *,
        entity_id: str | None = None,
        twenty_crm_id: str | None = None,
        task_id: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            "/api/crm/sync-complete",
            {
                "entity_type": entity_type,
                "entity_id": entity_id,
                "twenty_crm_id": twenty_crm_id,
                "task_id": task_id,
            },
        )
