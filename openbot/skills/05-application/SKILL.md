# Skill 05: Application

## Task Types
- `fill_application`, `submit_application` (skill_name: `application`)

## Workflow & Hard Guardrails ("Don't Fill If You Are Unclear")
1. **On `fill_application`:**
   - Fetch verified profile (`GET /api/knowledge-base/profile`) and verified Q&A (`GET /api/knowledge-base/qa?status=verified`).
   - Open the job application form and attach the validated resume PDF (`payload.resume_pdf_path` or download from `/api/documents/{resume_doc_id}/download`).
   - **If ANY required question is unknown or ambiguous:**
     - Do NOT guess. Call `report_application_unknown_questions(application_id, questions=[...], form_snapshot={...}, task_id=task_id)` (`POST /api/applications/{id}/unknown-questions`).
     - This pauses the task (`waiting_user`) and surfaces the questions in the Portal Knowledge Base. Once the user answers them, FastAPI automatically re-queues `fill_application`.
   - **When all fields are filled cleanly:**
     - Do NOT click Submit yet. Call `mark_application_ready_for_approval(application_id, form_snapshot={...}, task_id=task_id)` (`POST /api/applications/{id}/ready-for-approval`).
2. **On `submit_application` (queued only after user clicks Approve & Submit in Portal):**
   - Submit the authorized form and capture confirmation details.
   - Call `mark_application_submitted(application_id, confirmation_id=..., notes=..., task_id=task_id)` (`POST /api/applications/{id}/submitted`).
   - FastAPI automatically enqueues `discover_contacts` right after submission (prioritizing LinkedIn's **"Meet the hiring team"** section when the job is from LinkedIn).
3. **CAPTCHA / Anti-Bot Rule:** Never attempt to bypass CAPTCHAs; pause the task and notify the user.
