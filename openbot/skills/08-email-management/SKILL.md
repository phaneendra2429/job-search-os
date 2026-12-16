# Skill 08: Email Management

## Task Types
- `send_outreach_email`, `sync_inbox` (skill_name: `email-management`)

## Workflow
### 1. Outbound Approved Emails (`send_outreach_email`)
1. Claim task via `claim_task(worker_id, skills=["email-management"])`.
2. Verify daily email quota via `GET /api/outreach/limits` (`can_send_email == true` and `outreach_paused == false`).
3. Send the Portal-approved email (`payload.email`, `payload.subject`, `payload.body`) using OpenBot's native email capability.
4. Report completion via `mark_outreach_message_sent(payload.message_id, task_id=task_id)`.

### 2. Closed-Loop Inbox Monitoring (`sync_inbox`)
1. Triggered periodically by OpenBot or on demand from the Portal Overview page (`POST /api/inbox/sync/trigger`).
2. Scan unread/recent job-search emails using OpenBot's native email capability.
3. Classify each relevant email into one of:
   - `recruiter_reply` — Recruiter or hiring manager reached out or replied
   - `assessment` — Coding challenge / take-home / OA invitation
   - `interview` — Phone screen, technical, or onsite interview invite
   - `offer` — Verbal or written job offer
   - `rejection` — Rejection notice
4. Push structured events via `JobSearchAPIClient.ingest_inbox_events(events=[...], task_id=task_id)` (`POST /api/inbox/events`).
   - FastAPI deduplicates by `(email_thread_id, event_type)`, auto-matches applications by `company_name`, advances `applications.status`, halts follow-ups if `sender_email` matches a contact, and updates the Overview & Applications dashboards automatically.
