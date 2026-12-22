# Skill 07: LinkedIn Outreach

## Task Types
- `linkedin_connect`, `linkedin_message`, `linkedin_followup` (skill_name: `linkedin-outreach`)

## LinkedIn Job Hiring-Team Priority (Post-Submission)
- Right after an application is submitted (`POST /api/applications/{id}/submitted`), FastAPI automatically queues contact discovery for that job.
- **If the job is directly from LinkedIn** (`source_portal == "linkedin"` or `linkedin.com` URL):
  1. Prioritize contacts extracted from the **"Meet the hiring team"** section on the LinkedIn job description itself (tagged as `recruiter`, `hiring_manager`, or `employee`).
  2. Reference the exact role just submitted and connect/message those hiring-team members **first** before broader company contacts.
- **If the job is from another portal** (Greenhouse, BuiltIn, Jobright, etc.):
  - Run outreach against contacts found via regular LinkedIn company search (`hiring_manager`, `recruiter`, `employee`).

## Mandatory Safety & Rate-Limit Checks
1. **Before EVERY LinkedIn action**, call `GET /api/outreach/limits` (`JobSearchAPIClient.get_outreach_limits()`).
2. Verify:
   - `outreach_paused == false`
   - Current local time is within `work_hours_start` – `work_hours_end`
   - For Step 1 connections: `can_send_linkedin_connection == true`
   - For follow-up DMs: `can_send_linkedin_message == true`
3. If any check fails, do NOT send; release/fail task with `retryable=True` so it retries after the window resets.
4. Execute the connection request or message with randomized human-like delays.
5. Call `mark_outreach_message_sent(payload.message_id, task_id=task_id)` (`POST /api/outreach/messages/{id}/sent`).
6. If you detect an inbound LinkedIn reply while checking threads, call `log_contact_reply(contact_id, channel="linkedin", body=...)` — FastAPI automatically marks the contact `replied` and blocks further follow-ups.
