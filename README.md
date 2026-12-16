# Job Search OS

A **single-user, local-first Job Search OS** installable inside **OpenBot**.

> **Core Principle:** The portal displays. The backend manages. PostgreSQL remembers. OpenBot executes.

## Architecture

| Component | Port (Localhost Only) | Purpose |
| :--- | :--- | :--- |
| `jobsearch-frontend` | `127.0.0.1:3000` | Next.js + Tailwind + shadcn/ui Control Portal (6 views) |
| `jobsearch-backend` | `127.0.0.1:8000` | FastAPI REST API, URL deduplication, PostgreSQL task queue |
| `jobsearch-postgres` | `127.0.0.1:5432` | Persistent database (11 tables across all 5 phases) |
| **OpenBot (Host)** | Polls `127.0.0.1:8000` | Intelligence & execution via 10 reusable skills (`openbot/skills/`) |

## Quickstart (OpenBot or Manual)

Prerequisites: **Docker Desktop** running + **Python 3.10+**.

```bash
# Install, build containers, run Alembic migrations, seed profile, and verify health
python scripts/jobsearch.py install

# Day-to-day lifecycle
python scripts/jobsearch.py status
python scripts/jobsearch.py logs -f
python scripts/jobsearch.py stop
python scripts/jobsearch.py start
```

On Windows PowerShell, you can also run:

```powershell
.\scripts\install.ps1
```

Once running:
- **Portal Dashboard:** http://127.0.0.1:3000
- **FastAPI OpenAPI Docs:** http://127.0.0.1:8000/docs
- **Health Check:** http://127.0.0.1:8000/health

## Customizing Your Seed Profile

Copy the example files in `seed/` (without `.example`) to seed your own verified experience and Q&A on startup (ignored by git):
- `seed/profile.json`
- `seed/qa_bank.json`
- `seed/outreach_templates.json`

You can also edit your profile and Q&A directly inside the **Knowledge Base** page in the Portal.
