# Skill 06: Contact Discovery

## Task Types
- `discover_contacts` (skill_name: `contact-discovery`)

## Trigger Timing
- **Automatically queued immediately after an application is submitted** (`POST /api/applications/{id}/submitted`), or manually triggered from `/outreach`.

## Workflow & LinkedIn "Meet the Hiring Team" First-Priority Rule
1. Claim task via `claim_task(worker_id, skills=["contact-discovery"])`.
   - Payload includes `job_id`, `application_id`, `company_id`, `company_name`, `source_portal`, `canonical_url`, `is_linkedin_job`, `priority_source`, `discovery_limits`, and `discovery_instructions`.
2. **Priority 1 — LinkedIn Jobs (`is_linkedin_job == true` or `canonical_url` on `linkedin.com`):**
   - FIRST open `payload.canonical_url` on LinkedIn and inspect the **"Meet the hiring team"** section inside the job posting.
   - Extract every listed person (job poster, hiring manager, technical recruiter, or team employee) along with their LinkedIn profile URL and title.
   - Tag each person accurately into their respective category:
     - `recruiter` — Technical Recruiter, Talent Acquisition, Sourcer
     - `hiring_manager` — Hiring Manager, Engineering Manager, Team Lead, Director
     - `employee` — Engineer or team member listed on the posting
   - Add these hiring-team contacts to the outreach campaign **first**.
   - If fewer than `discovery_limits.max_contacts_per_company` contacts were listed in "Meet the hiring team", supplement with regular company search on LinkedIn to fill the remaining targets.
3. **Priority 2 — Non-LinkedIn Jobs (`is_linkedin_job == false`):**
   - Search LinkedIn and company pages in regular style to find relevant contacts across the three tiers.
4. **Respect Per-Company Discovery Limits** (default **15 contacts/company**):
   - `hiring_manager` — up to `discovery_limits.hiring_managers_target` (default **5**)
   - `recruiter` — up to `discovery_limits.recruiters_target` (default **5**)
   - `employee` — up to `discovery_limits.employees_target` (default **5**)
   - Total submitted must not exceed `discovery_limits.max_contacts_per_company` (default **15**).
   - Follow any custom rules in `payload.discovery_instructions`.
5. Submit discovered contacts via `JobSearchAPIClient.submit_discovered_contacts(contacts=[...], job_id=..., company_id=..., task_id=task_id)` (`POST /api/outreach/contacts/batch`).
6. Draft personalized Step 1 outreach messages (`POST /api/outreach/messages`, prioritizing the LinkedIn "Meet the hiring team" contacts first) so they enter the Dripify-style Outreach campaign immediately.
