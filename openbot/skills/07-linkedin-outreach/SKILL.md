# Skill 07: LinkedIn Outreach & Role-Based Drip Campaigns

## Task Types (skill_name: `linkedin-outreach`)
- `linkedin_visit_profile` — Open the contact's LinkedIn profile page (warm-up)
- `linkedin_like_post` — Like one recent relevant post by the contact (warm-up)
- `linkedin_endorse_skill` — Endorse one top relevant skill on the contact's profile (warm-up)
- `linkedin_connect` — Send a connection request (with `payload.body` note if present)
- `linkedin_message` / `linkedin_followup` — Send a personalized first or follow-up DM
- `linkedin_withdraw_request` — Withdraw an unanswered connection request on NO-branch timeout
- `sync_linkedin_connections` — **Batch sync**: open LinkedIn *My Network → Connections* once, collect newly accepted profile URLs, and submit to `POST /api/campaigns/sync-connections`

## Three Constant Campaigns
Newly discovered contacts are automatically enrolled into their matching constant campaign:
1. **Hiring Managers Campaign** (`hiring_manager`)
2. **Recruiters & TA Campaign** (`recruiter`)
3. **Employees & Referrals Campaign** (`employee`)

Default flowchart:
`Start → Visit Profile → Delay (1d) → Like Post → Endorse Skill → Connection Request → If Connected?`
- **YES (matched by batch `sync_linkedin_connections`):** `First Message → Delay (3d) → Follow-up 1 → Delay (5d) → Follow-up 2 → End`
- **NO (timeout expires):** `Delay (7d) → Withdraw Request → End`

## Mandatory Safety & Dry-Run Checks
1. **Always poll Production (`X-JobSearch-Env: prod`).** If any claimed task payload contains `"dry_run": true` or `"env": "test"`, **DO NOT perform any real LinkedIn browser action**.
2. **Before EVERY LinkedIn action**, call `GET /api/outreach/limits` and check:
   - `outreach_paused == false`
   - Current local time is within `work_hours_start` – `work_hours_end`
   - Matching daily cap flag is `true`:
     - `can_visit_linkedin_profile` (default 30/day)
     - `can_like_linkedin_post` (default 20/day)
     - `can_endorse_linkedin_skill` (default 15/day)
     - `can_send_linkedin_connection` (default 12/day)
     - `can_send_linkedin_message` (default 25/day)
3. After executing a campaign step, call `complete_campaign_step(enrollment_id, node_id, action_type, body_sent=..., task_id=task_id)` (`POST /api/campaigns/step-complete`).
4. On any inbound LinkedIn reply, call `log_contact_reply(contact_id, channel="linkedin", body=...)` — FastAPI immediately pauses **that contact's enrollment** (`paused_replied`) while the rest of the campaign keeps running.
