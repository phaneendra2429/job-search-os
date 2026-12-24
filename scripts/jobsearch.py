#!/usr/bin/env python3
"""Cross-platform lifecycle CLI for Job Search OS (invoked by OpenBot or user)."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
COMPOSE_FILE = ROOT_DIR / "docker-compose.yml"
ENV_FILE = ROOT_DIR / ".env"
ENV_EXAMPLE = ROOT_DIR / ".env.example"

BACKEND_HEALTH_URL = "http://127.0.0.1:8000/health"
BACKEND_RESET_TEST_URL = "http://127.0.0.1:8000/api/dev/reset-test-db"
FRONTEND_URL = "http://127.0.0.1:3000"


def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    print(f"[jobsearch] $ {' '.join(cmd)}")
    return subprocess.run(cmd, cwd=ROOT_DIR, check=check, text=True)


def ensure_docker() -> None:
    if shutil.which("docker") is None:
        sys.exit("ERROR: 'docker' binary not found. Please install and start Docker Desktop.")
    result = subprocess.run(
        ["docker", "info"],
        cwd=ROOT_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if result.returncode != 0:
        sys.exit("ERROR: Docker daemon is not running. Please start Docker Desktop and retry.")


def ensure_env() -> None:
    if not ENV_FILE.exists():
        shutil.copyfile(ENV_EXAMPLE, ENV_FILE)
        print(f"[jobsearch] Created {ENV_FILE} from .env.example")


def wait_for_url(url: str, label: str, timeout_seconds: int = 120) -> None:
    deadline = time.time() + timeout_seconds
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=3) as resp:
                if 200 <= resp.status < 400:
                    print(f"[jobsearch] {label} is healthy ({url})")
                    return
        except (urllib.error.URLError, TimeoutError, ConnectionResetError):
            pass
        time.sleep(2)
    sys.exit(f"ERROR: Timed out waiting for {label} at {url}")


def compose_cmd(*args: str) -> list[str]:
    return ["docker", "compose", "-f", str(COMPOSE_FILE), *args]


def ensure_test_database() -> None:
    """Ensure the isolated jobsearch_os_test database exists inside jobsearch-postgres."""
    check = subprocess.run(
        compose_cmd(
            "exec",
            "-T",
            "jobsearch-postgres",
            "psql",
            "-U",
            "jobsearch",
            "-d",
            "jobsearch_os",
            "-tAc",
            "SELECT 1 FROM pg_database WHERE datname='jobsearch_os_test'",
        ),
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
    )
    if check.stdout.strip() != "1":
        print("[jobsearch] Creating isolated database 'jobsearch_os_test'...")
        run(
            compose_cmd(
                "exec",
                "-T",
                "jobsearch-postgres",
                "psql",
                "-U",
                "jobsearch",
                "-d",
                "jobsearch_os",
                "-c",
                "CREATE DATABASE jobsearch_os_test",
            )
        )
    else:
        print("[jobsearch] Isolated database 'jobsearch_os_test' already exists.")


def migrate_all_databases() -> None:
    ensure_test_database()
    print("[jobsearch] Running Alembic migrations on Production DB (jobsearch_os)...")
    run(compose_cmd("exec", "-T", "jobsearch-backend", "alembic", "upgrade", "head"))
    print("[jobsearch] Running Alembic migrations on Test DB (jobsearch_os_test)...")
    run(
        compose_cmd(
            "exec",
            "-T",
            "-e",
            "ALEMBIC_TARGET_ENV=test",
            "jobsearch-backend",
            "alembic",
            "upgrade",
            "head",
        )
    )


def cmd_install(_: argparse.Namespace) -> None:
    ensure_docker()
    ensure_env()
    run(compose_cmd("up", "-d", "--build"))
    migrate_all_databases()
    wait_for_url(BACKEND_HEALTH_URL, "FastAPI Backend")
    wait_for_url(FRONTEND_URL, "Next.js Portal")
    print("\nJob Search OS is installed and running:")
    print(f"  Portal:  {FRONTEND_URL}")
    print(f"  API:     http://127.0.0.1:8000/docs")
    print(f"  Health:  {BACKEND_HEALTH_URL}")


def cmd_start(_: argparse.Namespace) -> None:
    ensure_docker()
    ensure_env()
    run(compose_cmd("up", "-d"))
    migrate_all_databases()
    wait_for_url(BACKEND_HEALTH_URL, "FastAPI Backend")
    wait_for_url(FRONTEND_URL, "Next.js Portal")


def cmd_stop(_: argparse.Namespace) -> None:
    ensure_docker()
    run(compose_cmd("down"))


def cmd_status(_: argparse.Namespace) -> None:
    ensure_docker()
    run(compose_cmd("ps"))


def cmd_logs(args: argparse.Namespace) -> None:
    ensure_docker()
    extra = ["logs", "--tail", str(args.tail)]
    if args.follow:
        extra.append("-f")
    if args.service:
        extra.append(args.service)
    run(compose_cmd(*extra))


def cmd_migrate(_: argparse.Namespace) -> None:
    ensure_docker()
    migrate_all_databases()


def cmd_reset_test(_: argparse.Namespace) -> None:
    ensure_docker()
    migrate_all_databases()
    req = urllib.request.Request(
        BACKEND_RESET_TEST_URL,
        method="POST",
        headers={"X-JobSearch-Env": "test", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        print(f"[jobsearch] Test DB reset & re-seeded: {resp.read().decode('utf-8')}")


def cmd_clean_prod_samples(_: argparse.Namespace) -> None:
    ensure_docker()
    run(
        compose_cmd(
            "exec",
            "-T",
            "jobsearch-backend",
            "python",
            "-m",
            "scripts.cleanup_prod_sample_data",
        )
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Job Search OS Docker lifecycle manager")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("install", help="Build and start all containers, run migrations, verify health")
    sub.add_parser("start", help="Start containers and verify health")
    sub.add_parser("stop", help="Stop containers (preserves volumes)")
    sub.add_parser("status", help="Show container status")
    sub.add_parser("migrate", help="Ensure test DB exists and run Alembic migrations on Prod + Test")
    sub.add_parser("reset-test", help="Wipe and re-seed isolated Test DB with sample data")
    sub.add_parser("clean-prod-samples", help="Surgically remove seeded demo records from Prod DB")

    logs_p = sub.add_parser("logs", help="View container logs")
    logs_p.add_argument("service", nargs="?", default=None)
    logs_p.add_argument("-f", "--follow", action="store_true")
    logs_p.add_argument("--tail", type=int, default=100)

    args = parser.parse_args()
    handlers = {
        "install": cmd_install,
        "start": cmd_start,
        "stop": cmd_stop,
        "status": cmd_status,
        "logs": cmd_logs,
        "migrate": cmd_migrate,
        "reset-test": cmd_reset_test,
        "clean-prod-samples": cmd_clean_prod_samples,
    }
    handlers[args.command](args)


if __name__ == "__main__":
    main()
