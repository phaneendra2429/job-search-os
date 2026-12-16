# Skill 09: Knowledge Base

## Purpose
Shared helper skill used by `03-resume-building` and `05-application` to retrieve verified personal facts and answers, and to capture unanswered questions for user approval in the Portal.

## Endpoints
- `GET /api/knowledge-base/profile` — Verified Master Profile sections.
- `GET /api/knowledge-base/qa?status=verified&q=<query>` — Lookup verified answers.
- `POST /api/knowledge-base/qa` — Record an unknown question (`status: "pending_review"`) so it surfaces on the Knowledge Base page for user approval.
