# Skill 06: Contact Discovery

## Task Types
- `discover_contacts` (skill_name: `contact-discovery`)

## Workflow & Per-Company Limits
1. Claim task via `claim_task(worker_id, skills=["contact-discovery"])`.
   - Payload includes `job_id`, `company_id`, `company_name`, `discovery_limits`, and `discovery_instructions`.
   - You can also fetch live defaults anytime via `GET /api/outreach/discovery-settings`.
2. **Respect Exact Per-Company Targets** (default: **15 contacts total per company**):
   - `hiring_manager` — up to `discovery_limits.hiring_managers_target` (default **5**): Hiring Managers & Team Leaders for the target team
   - `recruiter` — up to `discovery_limits.recruiters_target` (default **5**): Recruiters & Talent Acquisition (TA)
   - `employee` — up to `discovery_limits.employees_target` (default **5**): Relevant peers/engineers on the target team
   - Total contacts submitted must not exceed `discovery_limits.max_contacts_per_company` (default **15**).
3. Follow any custom guidance provided in `payload.discovery_instructions`.
4. Submit discovered contacts via `JobSearchAPIClient.submit_discovered_contacts(contacts=[...], job_id=..., company_id=..., task_id=task_id)` (`POST /api/outreach/contacts/batch`).
   - FastAPI deduplicates by `linkedin_url`, stores contacts in PostgreSQL, marks the discovery queue item `completed`, and records `contacts_saved`.
5. Optionally draft personalized Step 1 outreach messages (`POST /api/outreach/messages` with `auto_approve=False`) so they appear in the Portal's Dripify-style Outreach page for review.
