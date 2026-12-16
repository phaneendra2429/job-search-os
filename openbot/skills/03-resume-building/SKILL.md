# Skill 03: Resume Building

## Task Types
- `generate_resume` (skill_name: `resume-building`)

## Workflow & Guardrails
1. Claim task via `claim_task(worker_id, skills=["resume-building"])`. Payload contains `job_id` and `application_id`.
2. Fetch the target job (`GET /api/jobs/{job_id}`) and your canonical verified Master Profile (`GET /api/knowledge-base/profile`).
3. **Zero Fabrication Rule:** Construct structured `resume_data` JSON (`full_name`, `email`, `phone`, `location`, `linkedin_url`, `github_url`, `summary`, `skills`, `experience`, `education`) using **only** verified companies, roles, metrics, and skills from the Master Profile. Reorder and emphasize bullets to match the JD.
4. Submit to `JobSearchAPIClient.render_resume(application_id, resume_data, max_pages=2, task_id=task_id)` (`POST /api/documents/render-resume`).
   - FastAPI validates truthfulness against `profile_entries`, renders ATS-friendly **PDF + DOCX** into the Docker storage volume, checks page count, and **automatically enqueues** `fill_application` if validation passes.
   - If `validation_passed` is `false`, inspect `validation_report.warnings`, remove any unverified claims or trim bullets to fit `max_pages`, and re-render.
