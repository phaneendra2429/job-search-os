# Skill 02: Job Evaluation

## Task Types
- `evaluate_job` (skill_name: `job-evaluation`)

## Workflow
1. Claim next pending task via `JobSearchAPIClient.claim_task(worker_id, skills=["job-evaluation"])` (`POST /api/tasks/claim`).
2. Fetch full job details (`GET /api/jobs/{payload.job_id}`) and your verified Master Profile (`GET /api/knowledge-base/profile`).
3. Using OpenBot's configured AI provider, score the job from **0 to 100** based on:
   - Core technical skills & domain alignment (45 pts)
   - Experience level & seniority match (25 pts)
   - Location / remote / work-authorization fit (20 pts)
   - Target-company or role-impact bonus (10 pts)
4. Decide `qualified` (recommended default: `match_score >= 65` and no hard disqualifiers like unsupported visa sponsorship) or `filtered_out`.
5. Submit evaluation via `JobSearchAPIClient.submit_job_evaluation(...)` (`POST /api/jobs/{job_id}/evaluation`) with:
   - `match_score` (0–100)
   - `decision`: `"qualified"` or `"filtered_out"`
   - `summary`: 2–3 sentence fit rationale
   - `strengths`: list of matching strengths
   - `gaps`: list of missing skills or risks
   - `keywords_matched`: list of matched keywords from the JD
   - `provider_model`: AI model identifier used by OpenBot
   - `task_id`: current task ID (marks task completed automatically)
