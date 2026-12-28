# Repository Operating Rules

## Git & GitHub Workflow (PR-Only)
- **Never push directly to `main` or `master`.** Always create or stay on a dedicated feature branch (e.g. `feat/...`, `fix/...`, `docs/...`).
- **Always push feature branches only and raise a Pull Request (PR)** for review instead of merging locally and pushing to `main`/`master`.
- If the user asks to "commit and push" or "merge into main", push the feature branch and provide/open a Pull Request link (e.g. `gh pr create` or GitHub PR compare URL) — never run `git push origin main` or `git push origin master`.
