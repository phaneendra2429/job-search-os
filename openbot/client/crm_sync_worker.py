"""Deterministic Twenty CRM sync worker invoked by OpenBot (Option B).

Zero LLM calls, zero secrets stored in git or backend .env.
Reads credentials strictly from process environment variables:
  - TWENTY_CRM_API_URL  (e.g. https://api.twenty.com or http://localhost:3000)
  - TWENTY_CRM_API_KEY  (Bearer token from Twenty CRM Settings -> Developers -> API)
  - JOBSEARCH_API_URL   (optional, defaults to http://127.0.0.1:8000)
  - JOBSEARCH_ENV       (optional, "prod" or "test", defaults to "prod")
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any


def _http_json(
    url: str,
    method: str = "GET",
    body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
    timeout: int = 30,
) -> tuple[int, dict[str, Any] | list[Any] | None]:
    req_headers = {"Accept": "application/json", **(headers or {})}
    raw_body: bytes | None = None
    if body is not None:
        raw_body = json.dumps(body).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=raw_body, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            text = resp.read().decode("utf-8")
            return resp.status, (json.loads(text) if text.strip() else None)
    except urllib.error.HTTPError as err:
        err_body = err.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(err_body)
        except json.JSONDecodeError:
            parsed = {"error": err_body}
        return err.code, parsed


def _extract_crm_id(resp: dict[str, Any] | list[Any] | None) -> str | None:
    if not isinstance(resp, dict):
        return None
    if "id" in resp and resp["id"]:
        return str(resp["id"])
    data = resp.get("data")
    if isinstance(data, dict):
        if data.get("id"):
            return str(data["id"])
        for val in data.values():
            if isinstance(val, dict) and val.get("id"):
                return str(val["id"])
    return None


class TwentyCRMClient:
    def __init__(self, base_url: str, api_key: str) -> None:
        self.base_url = base_url.rstrip("/")
        self.headers = {"Authorization": f"Bearer {api_key}"}

    def _request(self, path: str, method: str, body: dict[str, Any]) -> tuple[int, Any]:
        return _http_json(
            f"{self.base_url}{path}",
            method=method,
            body=body,
            headers=self.headers,
        )

    def upsert_company(self, data: dict[str, Any], crm_id: str | None, prefix: str) -> tuple[int, str | None, Any]:
        payload: dict[str, Any] = {
            "name": f"{prefix}{data.get('name') or 'Unknown Company'}",
        }
        if data.get("domain"):
            payload["domainName"] = {"primaryLinkUrl": f"https://{data['domain']}"}
        if crm_id:
            code, resp = self._request(f"/rest/companies/{crm_id}", "PATCH", payload)
        else:
            code, resp = self._request("/rest/companies", "POST", payload)
        return code, _extract_crm_id(resp) or crm_id, resp

    def upsert_person(self, data: dict[str, Any], crm_id: str | None, prefix: str) -> tuple[int, str | None, Any]:
        full = (data.get("full_name") or "Unknown").strip()
        parts = full.split(" ", 1)
        payload: dict[str, Any] = {
            "name": {
                "firstName": f"{prefix}{parts[0]}",
                "lastName": parts[1] if len(parts) > 1 else "",
            },
            "jobTitle": data.get("title") or data.get("role_category") or "",
        }
        if data.get("email"):
            payload["emails"] = {"primaryEmail": data["email"]}
        if data.get("linkedin_url"):
            payload["linkedinLink"] = {"primaryLinkUrl": data["linkedin_url"]}
        if data.get("company_crm_id"):
            payload["companyId"] = data["company_crm_id"]
        if crm_id:
            code, resp = self._request(f"/rest/people/{crm_id}", "PATCH", payload)
        else:
            code, resp = self._request("/rest/people", "POST", payload)
        return code, _extract_crm_id(resp) or crm_id, resp

    def upsert_opportunity(self, data: dict[str, Any], crm_id: str | None, prefix: str) -> tuple[int, str | None, Any]:
        title = data.get("title") or data.get("canonical_url") or "Job Opportunity"
        company = data.get("company_name")
        opp_name = f"{prefix}{title}" + (f" @ {company}" if company and company not in title else "")
        payload: dict[str, Any] = {
            "name": opp_name[:250],
            "stage": data.get("stage") or "NEW",
        }
        if data.get("company_crm_id"):
            payload["companyId"] = data["company_crm_id"]
        if crm_id:
            code, resp = self._request(f"/rest/opportunities/{crm_id}", "PATCH", payload)
        else:
            code, resp = self._request("/rest/opportunities", "POST", payload)
        return code, _extract_crm_id(resp) or crm_id, resp

    def create_note(self, data: dict[str, Any], prefix: str) -> tuple[int, str | None, Any]:
        title = f"{prefix}{data.get('title') or 'Job Search OS Update'}"
        body = str(data.get("body") or "")
        code, resp = self._request(
            "/rest/notes",
            "POST",
            {"title": title[:250], "bodyV2": {"markdown": body}},
        )
        note_id = _extract_crm_id(resp)
        if code in (200, 201) and note_id and data.get("target_crm_id"):
            target_payload: dict[str, Any] = {"noteId": note_id}
            target_type = data.get("target_entity_type")
            if target_type == "contact":
                target_payload["personId"] = data["target_crm_id"]
            elif target_type in ("job", "application"):
                target_payload["opportunityId"] = data["target_crm_id"]
            elif target_type == "company":
                target_payload["companyId"] = data["target_crm_id"]
            self._request("/rest/noteTargets", "POST", target_payload)
        return code, note_id, resp


def process_pending_crm_tasks(
    *,
    crm_url: str,
    crm_key: str,
    jobsearch_url: str = "http://127.0.0.1:8000",
    env_name: str = "prod",
    worker_id: str = "openbot-crm-sync-worker",
    max_tasks: int = 100,
) -> dict[str, int]:
    """Drain pending crm_sync tasks deterministically and report summary counts."""
    crm = TwentyCRMClient(crm_url, crm_key)
    api_headers = {"X-JobSearch-Env": env_name}
    base = jobsearch_url.rstrip("/")
    summary = {"synced": 0, "archived": 0, "failed": 0}

    for _ in range(max_tasks):
        code, task = _http_json(
            f"{base}/api/tasks/claim",
            method="POST",
            body={"worker_id": worker_id, "skills": ["crm-sync"], "lease_seconds": 120},
            headers=api_headers,
        )
        if code == 204 or not isinstance(task, dict) or not task.get("id"):
            break

        task_id = str(task["id"])
        payload = task.get("payload") or {}
        entity_type = str(payload.get("entity_type") or "")
        entity_id = payload.get("entity_id")
        crm_id = payload.get("twenty_crm_id")
        action = str(payload.get("action") or "upsert")
        prefix = str(payload.get("name_prefix") or "")
        data = payload.get("data") or {}

        try:
            if action == "create_note" or entity_type == "note":
                status_code, returned_id, resp = crm.create_note(data, prefix)
            elif action == "archive":
                if entity_type in ("job", "application") and crm_id:
                    status_code, returned_id, resp = crm.upsert_opportunity(
                        {**data, "stage": "ARCHIVED"}, crm_id, prefix
                    )
                    if status_code in (200, 201):
                        crm.create_note(
                            {
                                "title": "Archived in Job Search OS",
                                "body": data.get("note") or "Archived / Deleted locally.",
                                "target_entity_type": entity_type,
                                "target_crm_id": returned_id or crm_id,
                            },
                            prefix,
                        )
                else:
                    status_code, returned_id, resp = crm.create_note(
                        {
                            "title": f"Archived {entity_type}: {data.get('full_name') or data.get('title') or entity_id}",
                            "body": data.get("note") or "Deleted in Job Search OS.",
                            "target_entity_type": entity_type,
                            "target_crm_id": crm_id,
                        },
                        prefix,
                    )
            elif entity_type == "company":
                status_code, returned_id, resp = crm.upsert_company(data, crm_id, prefix)
            elif entity_type == "contact":
                status_code, returned_id, resp = crm.upsert_person(data, crm_id, prefix)
            elif entity_type in ("job", "application"):
                status_code, returned_id, resp = crm.upsert_opportunity(data, crm_id, prefix)
            else:
                raise ValueError(f"Unsupported entity_type={entity_type} action={action}")

            if status_code in (200, 201):
                _http_json(
                    f"{base}/api/crm/sync-complete",
                    method="POST",
                    body={
                        "entity_type": entity_type,
                        "entity_id": entity_id,
                        "twenty_crm_id": returned_id,
                        "task_id": task_id,
                    },
                    headers=api_headers,
                )
                if action == "archive":
                    summary["archived"] += 1
                else:
                    summary["synced"] += 1
            else:
                retryable = status_code == 429 or status_code >= 500
                _http_json(
                    f"{base}/api/tasks/{task_id}/fail",
                    method="POST",
                    body={
                        "error_message": f"Twenty CRM HTTP {status_code}: {json.dumps(resp)[:400]}",
                        "retryable": retryable,
                    },
                    headers=api_headers,
                )
                summary["failed"] += 1
        except Exception as exc:
            _http_json(
                f"{base}/api/tasks/{task_id}/fail",
                method="POST",
                body={"error_message": str(exc)[:400], "retryable": True},
                headers=api_headers,
            )
            summary["failed"] += 1

    return summary


def main() -> int:
    crm_url = os.getenv("TWENTY_CRM_API_URL", "").strip()
    crm_key = os.getenv("TWENTY_CRM_API_KEY", "").strip()
    if not crm_url or not crm_key:
        print(
            json.dumps(
                {
                    "skipped": True,
                    "reason": "TWENTY_CRM_API_URL or TWENTY_CRM_API_KEY not set in environment.",
                }
            )
        )
        return 0

    result = process_pending_crm_tasks(
        crm_url=crm_url,
        crm_key=crm_key,
        jobsearch_url=os.getenv("JOBSEARCH_API_URL", "http://127.0.0.1:8000"),
        env_name=os.getenv("JOBSEARCH_ENV", "prod"),
    )
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
