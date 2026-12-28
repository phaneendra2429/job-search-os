# Job Search OS — OpenBot Turnkey Setup Instructions (`SETUP.md`)

> **How to run this file in OpenBot:**
> Tell OpenBot: **"Read `SETUP.md` and execute every step — start the Docker stack, register all 10 local skills, and create all 3 scheduled routines listed below."**
>
> Everything below (including routine names, schedules, timezone, and instructions) is **explicitly pre-authorized** by the user so OpenBot can complete setup without pausing **except** when a host prerequisite is missing or to prompt the user for the **Twenty CRM API credentials** during first-time setup (see Section 1).

---

## 1. Prerequisites (Verify Before Running)

Confirm the following on the local machine before running setup commands:
1. **Docker Desktop** is installed and running (`docker info` exits `0`).
2. **Python 3.10+** is installed (`python --version` or `python3 --version`).
3. **OpenBot account connections** (configured by the user inside OpenBot):
   - Browser automation enabled (for career portals and LinkedIn)
   - LinkedIn session signed in (for Contact Discovery & LinkedIn Outreach)
   - Email inbox / SMTP connected in OpenBot (for Email Management & Inbox Monitoring)

If Docker Desktop is not running or a required account sign-in is missing, report the exact blocker clearly to the user.

### First-Time Setup Prompt: Twenty CRM API Connection
Twenty CRM credentials are **intentionally NOT hardcoded** in this repository. Whenever running **first-time setup** (i.e., Twenty CRM is not yet configured in OpenBot's credentials/secrets), **OpenBot MUST ask the user**:
1. **Twenty CRM Base API URL** — e.g. `https://api.twenty.com` (cloud) or your self-hosted URL (e.g. `http://localhost:3000`).
2. **Twenty CRM API Key** — generated from Twenty CRM under *Settings → Developers → API & Webhooks*.
3. **Skip Option** — confirm if the user prefers to skip Twenty CRM for now and connect it later.

**Security & Storage Rules:**
- **Never** write the Twenty CRM API key into source code, `SETUP.md`, markdown logs, or any git-tracked file.
- Store the URL and key strictly inside **OpenBot's secure credential/secret store** (or ask the user before saving to an untracked local `.env`).
- Once provided, verify connectivity with a lightweight read-only request using `Authorization: Bearer <TWENTY_CRM_API_KEY>` (e.g. REST `/rest/people?limit=1` or GraphQL health query) and report success or the exact HTTP error to the user.

### First-Time Browser Setup Prompt: Configure Twenty CRM Data Model (UI Only, Not API)
Twenty CRM's schema (stages and custom fields) is configured through the **web UI** under *Settings → Data Model*, **not** via the REST API. If OpenBot has browser access to the user's logged-in Twenty CRM workspace, ask the user before making schema changes and run this exact prompt:

> **OpenBot Browser Prompt — Twenty CRM Data Model Setup:**
> "Open the logged-in Twenty CRM workspace in the browser and navigate to **Settings → Data Model**. Configure the following standard objects carefully (keep all existing built-in fields and relations intact; skip any field or stage option that already exists):
>
> 1. **Opportunities (`Opportunity` object):**
>    - Locate the **Stage** (`stage`) SELECT field and ensure these exact stage API values exist (in this order):
>      - `NEW` — label: *New / Imported*
>      - `QUALIFIED` — label: *Qualified*
>      - `PREPARING_RESUME` — label: *Preparing Resume*
>      - `FILLING_FORM` — label: *Filling Form*
>      - `SUBMITTED` — label: *Submitted*
>      - `INTERVIEW` — label: *Assessment / Interview*
>      - `OFFER` — label: *Offer Letter*
>      - `ARCHIVED` — label: *Archived / Rejected*
>    - Confirm the built-in **Company** relation (`company` / `companyId`) is enabled.
>    - Add the following optional custom fields for full visibility (if missing):
>      - `Job URL` (Link)
>      - `Source Portal` (Text)
>      - `Location` (Text)
>      - `Salary Range` (Text)
>      - `Match Score` (Number)
>      - `Job Search OS ID` (Text)
>      - `Is Test Record` (Boolean)
>
> 2. **Companies (`Company` object):**
>    - Confirm built-in **Name** (`name`) and **Domain Name** (`domainName`) fields are enabled.
>    - Confirm built-in relations to **People** and **Opportunities** are enabled.
>    - Add optional custom fields (if missing):
>      - `Is Target Company` (Boolean)
>      - `Job Search OS ID` (Text)
>
> 3. **People (`Person` object):**
>    - Confirm built-in **Name** (`name`), **Job Title** (`jobTitle`), **Emails** (`emails`), **LinkedIn** (`linkedinLink`), and **Company** relation (`company` / `companyId`) are enabled.
>    - Add optional custom fields (if missing):
>      - `Role Category` (Select: `hiring_manager`, `recruiter`, `employee`)
>      - `Outreach Status` (Select: `discovered`, `connection_sent`, `connected`, `messaged`, `replied`)
>      - `Job Search OS ID` (Text)
>
> 4. **Notes (`Note` object):**
>    - Confirm built-in **Notes** are enabled and linked to **Companies**, **People**, and **Opportunities** via **Note Targets** (`noteTargets`).
>
> 5. **API Key Generation (if user hasn't created one yet):**
>    - Guide the user to **Settings → Developers → API & Webhooks** to generate an API key (pause if a confirmation or secret reveal requires the user). Never store or print the key in git-tracked files.
>
> After finishing, report every stage/field added, skipped (already existed), or blocked by permissions/UI."

---

## 2. Exact Setup & Lifecycle Commands

Run from the root of this repository (`Job-search-Os/`):

```bash
# 1. Full first-time install: creates .env if missing, builds & starts all 3 containers,
#    runs Alembic migrations, seeds initial settings/profile, and waits for healthchecks.
python scripts/jobsearch.py install
```

### Day-to-Day Lifecycle Commands
```bash
python scripts/jobsearch.py start     # Start existing containers & verify /health
python scripts/jobsearch.py stop      # Stop containers (preserves PostgreSQL & storage volumes)
python scripts/jobsearch.py status    # Check running containers
python scripts/jobsearch.py migrate   # Run pending Alembic DB migrations
python scripts/jobsearch.py logs      # Inspect container logs
```

### Verify Stack Is Healthy
- **Backend Health:** `GET http://127.0.0.1:8000/health` → must return `{"status": "ok", "database": "ok", "storage_writable": true}`
- **Portal UI:** `http://127.0.0.1:3000` → returns HTTP `200`
- **API Docs:** `http://127.0.0.1:8000/docs`
- **OpenBot Python API Helper:** `openbot/client/api_client.py` (`JobSearchAPIClient("http://127.0.0.1:8000")`)

---

## 3. Skills to Register Locally in OpenBot (10 Skills)

Register all 10 skills from `openbot/skills/` (also indexed in `openbot.manifest.json`):

| # | Skill Name | Skill File Path | Description to Display |
| :--- | :--- | :--- | :--- |
| 00 | `job-search-os-lifecycle` | `openbot/skills/00-lifecycle/SKILL.md` | Install, start, stop, migrate, and health-check the local Job Search OS Docker stack. |
| 01 | `job-processing` | `openbot/skills/01-job-processing/SKILL.md` | Claim `extract_jd` tasks, fetch job URLs, hard-delete verified 404/expired jobs via `/not-found`, and submit structured JDs. |
| 02 | `job-evaluation` | `openbot/skills/02-job-evaluation/SKILL.md` | Claim `evaluate_job` tasks, score JDs 0–100 against the verified Master Profile, and mark `qualified` or `filtered_out`. |
| 03 | `resume-building` | `openbot/skills/03-resume-building/SKILL.md` | Claim `generate_resume` tasks, tailor resume JSON strictly from verified Master Profile facts, and render validated PDF/DOCX. |
| 04 | `cover-letter` | `openbot/skills/04-cover-letter/SKILL.md` | Claim `generate_cover_letter` tasks and render concise role-specific PDF cover letters grounded in verified experience. |
| 05 | `application` | `openbot/skills/05-application/SKILL.md` | Fill job forms using Knowledge Base, pause on any unknown question ("don't fill if unclear"), and pause for Portal approval before submitting. |
| 06 | `contact-discovery` | `openbot/skills/06-contact-discovery/SKILL.md` | Claim `discover_contacts` tasks and find Hiring Managers, Recruiters/TA, and Employees strictly within per-company discovery limits & instructions. |
| 07 | `linkedin-outreach` | `openbot/skills/07-linkedin-outreach/SKILL.md` | Execute approved LinkedIn connections, messages, and follow-ups within daily caps and working hours from `/api/outreach/limits`. |
| 08 | `email-management` | `openbot/skills/08-email-management/SKILL.md` | Send Portal-approved outreach emails and monitor inbox for recruiter replies, assessments, interviews, offers, and rejections. |
| 09 | `knowledge-base` | `openbot/skills/09-knowledge-base/SKILL.md` | Retrieve verified Master Profile & Q&A answers and capture unknown application questions for user approval. |

---

## 4. OpenBot Scheduled Routines to Create (Explicitly Pre-Authorized)

The dashboard cannot wake OpenBot on its own. Create the following **3 OpenBot routines** using timezone **`America/Los_Angeles` (PST/PDT)**:

### Routine 1 — `Job Search OS: Queue Worker`
- **Schedule:** Every 15 minutes (`*/15 * * * *`)
- **Timezone:** `America/Los_Angeles`
- **Exact Instruction:**
  > Check `GET http://127.0.0.1:8000/health`. If healthy, loop calling `POST http://127.0.0.1:8000/api/tasks/claim` with `worker_id: "openbot-routine-worker"` and `skills: ["job-processing", "job-evaluation", "resume-building", "cover-letter", "application", "contact-discovery"]` until HTTP `204` (queue empty). For each claimed task, execute the matching skill in `openbot/skills/` strictly following its guardrails: delete verified 404/expired jobs via `POST /api/jobs/{id}/not-found`, never fabricate resume experience, pause on any unknown form question via `POST /api/applications/{id}/unknown-questions`, pause before final submission via `POST /api/applications/{id}/ready-for-approval`, and enforce `discovery_limits` and `discovery_instructions` during contact discovery. **Finally, run the deterministic Twenty CRM sync worker** (no LLM calls, passing secrets solely as process env vars from OpenBot's secret store): `TWENTY_CRM_API_URL=<from secret> TWENTY_CRM_API_KEY=<from secret> JOBSEARCH_ENV=prod python openbot/client/crm_sync_worker.py`.

### Routine 2 — `Job Search OS: Inbox Monitor`
- **Schedule:** Every 2 hours from 08:00 to 20:00 daily (`0 8-20/2 * * *`)
- **Timezone:** `America/Los_Angeles`
- **Exact Instruction:**
  > Check `GET http://127.0.0.1:8000/health`. Claim any pending `sync_inbox` task (`skills: ["email-management"]`) or run an unprompted inbox scan following `openbot/skills/08-email-management/SKILL.md`. Scan recent job-search emails, classify each into `recruiter_reply`, `assessment`, `interview`, `offer`, or `rejection`, and post deduplicated events to `POST http://127.0.0.1:8000/api/inbox/events`.

### Routine 3 — `Job Search OS: Outreach Drip`
- **Schedule:** Twice daily at 10:00 and 15:00, Monday through Friday (`0 10,15 * * 1-5`)
- **Timezone:** `America/Los_Angeles`
- **Exact Instruction:**
  > Always send header `X-JobSearch-Env: prod`. Check `GET http://127.0.0.1:8000/api/outreach/limits`. If `outreach_paused` is `true` or current local time is outside `work_hours_start`–`work_hours_end`, stop immediately. First call `POST http://127.0.0.1:8000/api/campaigns/tick` to advance due delays/timeouts and queue ready tasks across the 3 role campaigns (Hiring Managers, Recruiters & TA, Employees). Next run a batch `sync_linkedin_connections` check on LinkedIn *My Network → Connections* and post newly accepted URLs to `POST http://127.0.0.1:8000/api/campaigns/sync-connections`. Finally, claim and execute `linkedin-outreach` / `email-management` tasks strictly while each matching `can_*` daily cap flag is `true` (Visits 30, Likes 20, Endorsements 15, Connections 12, Messages 25, Emails 20), skipping any task with `dry_run: true`, and report completion via `POST /api/campaigns/step-complete` or `POST /api/outreach/messages/{id}/sent`.

---

## 5. Safety Boundaries & Limits to Know

- **Local-only API:** FastAPI and PostgreSQL are bound strictly to `127.0.0.1` (`3000`, `8000`, `5432`) with no external network exposure.
- **Zero-guessing on forms:** Never guess answers to unknown application questions — always pause and log them to Knowledge Base.
- **Human-in-the-loop submission:** Never click final Submit on a job application unless `submit_application` was queued by the user clicking **Approve & Submit** in the Portal.
- **No CAPTCHA bypass:** If a career portal or LinkedIn presents a CAPTCHA or security check, pause the task and notify the user.
- **Reporting:** After executing this setup file, report: (1) Docker stack health status, (2) Twenty CRM connection status (`connected` / `skipped` / `pending API key`), (3) all 10 registered skills, (4) all 3 created routines, and (5) any missing host credentials or blockers.
