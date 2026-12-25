"""Run a command with the dbt connection variables derived from DATABASE_URL.

Usage in a workflow: ``python -m ingest.dbt_env dbt build --project-dir dbt ...``. Only that
command sees the PG* variables: written to ``$GITHUB_ENV`` instead, the password would reach every
later step and the host and user would print in the public log (ADR 0037). dbt/profiles.yml reads
the variables; SSL mode comes from the URL (Neon requires ``sslmode=require``).

``python -m ingest.dbt_env --mask`` tells GitHub Actions to hide the host, user and password in
the rest of the job's log, where an error message could otherwise name them.
"""

from __future__ import annotations

import os
import subprocess
import sys

from sqlalchemy.engine import make_url

from api.config import get_settings


def dbt_env(database_url: str) -> dict[str, str]:
    url = make_url(database_url)
    return {
        "PGHOST": url.host or "localhost",
        "PGPORT": str(url.port or 5432),
        "PGUSER": url.username or "",
        "PGPASSWORD": url.password or "",
        "PGDATABASE": url.database or "",
        "PGSSLMODE": url.query.get("sslmode", "prefer"),
    }


def mask_lines(env: dict[str, str]) -> list[str]:
    return [f"::add-mask::{env[k]}" for k in ("PGHOST", "PGUSER", "PGPASSWORD") if env[k]]


def main(argv: list[str]) -> int:
    if not argv:
        print("usage: python -m ingest.dbt_env --mask | <command> [args...]", file=sys.stderr)
        return 2
    env = dbt_env(get_settings().database_url)
    if argv == ["--mask"]:
        print("\n".join(mask_lines(env)))
        return 0
    return subprocess.run(argv, env={**os.environ, **env}, check=False).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
