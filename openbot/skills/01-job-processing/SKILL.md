# Skill 01: Job Processing

## Task Types
- `extract_jd` (skill_name: `job-processing`)

## Workflow
1. Claim next pending task via `JobSearchAPIClient.claim_task(worker_id, skills=["job-processing"])` (`POST /api/tasks/claim`).
   - Task payload contains `job_id`, `raw_url`, `canonical_url`, and `source_portal`.
   - Note: Duplicate URLs have already been stripped by the FastAPI backend on import.
2. Open `payload.canonical_url` using OpenBot's browser or web fetch tools.
3. Extract clean, structured fields from the job posting:
   - `title`: Job title
   - `company_name`: Hiring company name
   - `company_domain` (optional): Root domain if visible
   - `location` (optional): City/state or Remote/Hybrid
   - `salary_range` (optional): Compensation range if listed
   - `jd_text`: Full job description text (responsibilities, requirements, qualifications)
4. Send a heartbeat (`POST /api/tasks/{task_id}/heartbeat`) if page loading takes longer than 60 seconds.
5. Submit extracted data via `JobSearchAPIClient.submit_job_extraction(...)` (`POST /api/jobs/{job_id}/extracted`), passing `task_id`.
   - FastAPI atomically updates the `jobs` row, upserts `companies`, marks `extract_jd` complete, and **automatically enqueues** an `evaluate_job` task for Skill 02.
6. If the posting is expired/404 or unreadable, call `fail_task(task_id, error_message, retryable=False)`.
