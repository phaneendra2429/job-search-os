# Skill 01: Job Processing

## Task Types
- `extract_jd` (skill_name: `job-processing`)

## Workflow
1. Claim next pending task via `JobSearchAPIClient.claim_task(worker_id, skills=["job-processing"])` (`POST /api/tasks/claim`).
   - Task payload contains `job_id`, `raw_url`, `canonical_url`, and `source_portal`.
   - Note: Duplicate URLs have already been stripped by the FastAPI backend on import.
2. Open `payload.canonical_url` using OpenBot's browser or web fetch tools.
3. **Not-Found / Expired / Closed Verification Rule:**
   - If the posting returns HTTP `404` / `410`, redirects to a generic careers page with no open role, or explicitly says the position is closed/filled/expired, call:
     `JobSearchAPIClient.mark_job_not_found(job_id, reason="...", task_id=task_id)` (`POST /api/jobs/{job_id}/not-found`).
   - FastAPI immediately **hard-deletes** the dead job row from PostgreSQL and records an audit summary on the completed task so dead postings never clutter the Job Board.
4. For active postings, extract clean, structured fields:
   - `title`, `company_name`, `company_domain` (optional), `location` (optional), `salary_range` (optional), and full `jd_text`.
5. Send a heartbeat (`POST /api/tasks/{task_id}/heartbeat`) if page loading takes longer than 60 seconds.
6. Submit extracted data via `JobSearchAPIClient.submit_job_extraction(...)` (`POST /api/jobs/{job_id}/extracted`), passing `task_id`.
   - FastAPI updates `jobs`, upserts `companies`, completes `extract_jd`, and automatically enqueues `evaluate_job`.
7. Only call `fail_task(task_id, error_message, retryable=True)` for transient network/timeout errors where the posting status could not be verified.
