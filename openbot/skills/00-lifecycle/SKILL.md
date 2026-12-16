# Skill 00: Lifecycle (Docker & Stack Bootstrap)

## Purpose
Install, start, stop, inspect, and verify the local Job Search OS Docker stack (`jobsearch-postgres`, `jobsearch-backend`, `jobsearch-frontend`) from inside OpenBot.

## Commands
- First-time install (builds images, runs Alembic migrations, seeds profile, waits for health):
  `python scripts/jobsearch.py install`
- Start existing stack:
  `python scripts/jobsearch.py start`
- Stop stack (preserves PostgreSQL and document volumes):
  `python scripts/jobsearch.py stop`
- Check status / logs:
  `python scripts/jobsearch.py status`
  `python scripts/jobsearch.py logs --tail 100`

## Verification
Confirm `GET http://127.0.0.1:8000/health` returns `{"status": "ok", "database": "ok", "storage_writable": true}` and `http://127.0.0.1:3000` responds with HTTP 200.
