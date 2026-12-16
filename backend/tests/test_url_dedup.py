from app.services.url_dedup import canonicalize_url, detect_portal, normalize_question


def test_canonicalize_url_strips_tracking_and_normalizes():
    a = canonicalize_url("https://www.Greenhouse.io/acme/jobs/123/?utm_source=linkedin&ref=abc#top")
    b = canonicalize_url("https://greenhouse.io/acme/jobs/123?gh_src=xyz")
    assert a == b == "https://greenhouse.io/acme/jobs/123"


def test_canonicalize_preserves_meaningful_query_params_sorted():
    a = canonicalize_url("https://jobs.example.com/openings?role=eng&loc=sf&utm_medium=email")
    b = canonicalize_url("https://jobs.example.com/openings?loc=sf&role=eng")
    assert a == b == "https://jobs.example.com/openings?loc=sf&role=eng"


def test_detect_portal():
    assert detect_portal("https://boards.greenhouse.io/acme/jobs/1") == "greenhouse"
    assert detect_portal("https://builtin.com/job/backend-engineer/123") == "builtin"
    assert detect_portal("https://unknown-startup.io/careers/1", fallback="manual") == "manual"
    assert detect_portal("https://unknown-startup.io/careers/1") == "unknown-startup.io"


def test_normalize_question():
    assert normalize_question("  Are you   authorized to work?! ") == "are you authorized to work?"
