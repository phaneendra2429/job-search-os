# Skill 04: Cover Letter

## Task Types
- `generate_cover_letter` (skill_name: `cover-letter`)

## Workflow
1. Claim task via `claim_task(worker_id, skills=["cover-letter"])`.
2. Fetch target job (`GET /api/jobs/{job_id}`) and verified Master Profile (`GET /api/knowledge-base/profile`).
3. Draft 3 concise, role-specific paragraphs grounded strictly in verified experience.
4. Call `JobSearchAPIClient.render_cover_letter(application_id, full_name=..., paragraphs=[...], task_id=task_id)` (`POST /api/documents/render-cover-letter`).
