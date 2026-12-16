from __future__ import annotations

import re
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

TRACKING_QUERY_KEYS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "ref",
    "referer",
    "referrer",
    "gh_src",
    "source",
    "trk",
    "trkinfo",
    "fbclid",
    "gclid",
    "mc_cid",
    "mc_eid",
    "currentjobid",
}

PORTAL_HINTS = [
    ("greenhouse.io", "greenhouse"),
    ("lever.co", "lever"),
    ("ashbyhq.com", "ashby"),
    ("myworkdayjobs.com", "workday"),
    ("linkedin.com", "linkedin"),
    ("builtin.com", "builtin"),
    ("jobright.ai", "jobright"),
    ("wellfound.com", "wellfound"),
    ("ycombinator.com", "yc"),
]


def canonicalize_url(raw_url: str) -> str:
    """Normalize a job URL by lowercasing scheme/host, stripping tracking params and fragments."""
    cleaned = raw_url.strip()
    if not cleaned:
        return ""
    if not re.match(r"^https?://", cleaned, flags=re.IGNORECASE):
        cleaned = f"https://{cleaned}"

    parsed = urlparse(cleaned)
    scheme = parsed.scheme.lower()
    netloc = parsed.netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]

    path = re.sub(r"/{2,}", "/", parsed.path).rstrip("/") or "/"

    filtered_query = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in TRACKING_QUERY_KEYS and not k.lower().startswith("utm_")
    ]
    filtered_query.sort(key=lambda item: (item[0].lower(), item[1]))
    query = urlencode(filtered_query)

    return urlunparse((scheme, netloc, path, "", query, ""))


def detect_portal(canonical_url: str, fallback: str | None = None) -> str:
    host = urlparse(canonical_url).netloc.lower()
    for needle, portal in PORTAL_HINTS:
        if needle in host:
            return portal
    return fallback or host or "manual"


def normalize_question(question: str) -> str:
    collapsed = re.sub(r"\s+", " ", question.strip().lower())
    return re.sub(r"[^\w\s?]", "", collapsed)
