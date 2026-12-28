# Skill 05: Application

## 5-Stage Pipeline
1. **Queued & Preparing Resume:** `queued` → `preparing_docs`
2. **Filling the Form:** `filling_form` (pauses in `needs_answers` if any required question is unknown)
   - *Conditional (Aggressive mode OFF):* `awaiting_approval`
3. **Submitted:** `submitting` → `submitted` (when Aggressive mode `auto_apply_without_approval` is ON, `ready-for-approval` auto-advances directly to `submitting` and enqueues `submit_application`)
4. **Assessment / Interview:** `assessment` → `interview`
5. **Offer Letter:** `offer`

## Task Types
- `fill_application`, `submit_application` (skill_name: `application`)

## Workflow & Hard Guardrails ("Don't Fill If You Are Unclear")
1. **On `fill_application`:**
   - Report stage via `PATCH /api/applications/{application_id}/stage` (`{"status": "filling_form"}`) when opening the form.
   - Fetch verified profile (`GET /api/knowledge-base/profile`) and verified Q&A (`GET /api/knowledge-base/qa?status=verified`).
   - Open the job application form and attach the validated resume PDF (`payload.resume_pdf_path` or download from `/api/documents/{resume_doc_id}/download`).
   - **If ANY required question is unknown or ambiguous (even in Aggressive mode):**
     - Do NOT guess. Call `report_application_unknown_questions(application_id, questions=[...], form_snapshot={...}, task_id=task_id)` (`POST /api/applications/{id}/unknown-questions`).
     - This pauses the task (`waiting_user`) and surfaces the questions in the Portal Knowledge Base. Once the user answers them, FastAPI automatically re-queues `fill_application`.
   - **When all fields are filled cleanly:**
     - Call `mark_application_ready_for_approval(application_id, form_snapshot={...}, task_id=task_id)` (`POST /api/applications/{id}/ready-for-approval`).
     - If `auto_apply_without_approval` is ON, FastAPI automatically sets `status = submitting` and enqueues `submit_application` immediately. Otherwise it pauses at `awaiting_approval` until the user approves in the Portal.
2. **On `submit_application`:**
   - Submit the authorized form and capture confirmation details.
   - Call `mark_application_submitted(application_id, confirmation_id=..., notes=..., task_id=task_id)` (`POST /api/applications/{id}/submitted`).
   - FastAPI automatically enqueues `discover_contacts` right after submission (prioritizing LinkedIn's **"Meet the hiring team"** section when the job is from LinkedIn).
3. **CAPTCHA / Anti-Bot Rule:** Never attempt to bypass CAPTCHAs; pause the task and notify the user.
