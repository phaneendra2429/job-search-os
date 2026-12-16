# Skill 06: Contact Discovery

## Task Types
- `discover_contacts` (skill_name: `contact-discovery`)

## Workflow
1. Claim task via `claim_task(worker_id, skills=["contact-discovery"])`. Payload includes `job_id`, `company_id`, and `company_name`.
2. Identify relevant people at the target company across three tiers:
   - `hiring_manager` — Hiring Managers & Team Leaders for the target team
   - `recruiter` — Recruiters & Talent Acquisition (TA)
   - `employee` — Relevant peers/engineers on the team
3. Submit discovered contacts via `JobSearchAPIClient.submit_discovered_contacts(contacts=[...], job_id=..., company_id=..., task_id=task_id)` (`POST /api/outreach/contacts/batch`).
   - FastAPI deduplicates by `linkedin_url`, stores contacts in PostgreSQL, and marks the task complete.
4. Optionally draft personalized Step 1 outreach messages (`POST /api/outreach/messages` with `auto_approve=False`) so they appear in the Portal's Dripify-style Outreach page for review.
