# Skill 07: LinkedIn Outreach

## Task Types
- `linkedin_connect`, `linkedin_message`, `linkedin_followup` (skill_name: `linkedin-outreach`)

## Mandatory Safety & Rate-Limit Checks
1. **Before EVERY LinkedIn action**, call `GET /api/outreach/limits` (`JobSearchAPIClient.get_outreach_limits()`).
2. Check:
   - `outreach_paused == false`
   - Current local time is within `work_hours_start` – `work_hours_end`
   - For Step 1 connections: `can_send_linkedin_connection == true`
   - For follow-up DMs: `can_send_linkedin_message == true`
3. If any check fails, do NOT send; release/fail task with `retryable=True` so it retries after the window resets.
4. Execute the connection request or message with randomized human-like delays.
5. Call `mark_outreach_message_sent(payload.message_id, task_id=task_id)` (`POST /api/outreach/messages/{id}/sent`).
6. If you detect an inbound LinkedIn reply while checking threads, call `log_contact_reply(contact_id, channel="linkedin", body=...)` — FastAPI automatically marks the contact `replied` and blocks further follow-ups.
