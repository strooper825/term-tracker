"""Tell the owner when the site stops updating (ADR 0038). Run by .github/workflows/alerts.yml.

``run`` looks at one finished workflow run: a failure or a time-out opens an issue assigned to
the repository's owner, or comments on the open one, and a later success closes it. ``stale``
reads the date the live site itself prints and opens an issue when that is more than two days
old, whatever the reason, so a nightly that never starts is noticed too.

Standard library and the ``gh`` command only, so the job needs no install step that could fail.

Usage::

    python3 -m ingest.alerts run --run-id 123
    python3 -m ingest.alerts stale
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

NIGHTLY = "Nightly ingest"
# workflow name -> (issue label, what it does in plain words)
WORKFLOWS = {
    NIGHTLY: ("nightly-failure", "nightly update"),
    "Deploy site": ("publish-failure", "publish"),
    "Archive a Congress": ("archive-failure", "archive"),
}
STALE_LABEL = "site-out-of-date"
STALE_AFTER = timedelta(hours=48)
# GitHub reports a job that hit its time limit as "cancelled", the same as one a person or a
# newer run stopped. The shortest limit on a job that matters is 60 minutes, so a cancelled job
# that ran this long is taken as out of time (the nightly of 2026-12-20 said nothing at all).
TIMED_OUT_AFTER = timedelta(minutes=55)
FAILED = {"failure", "timed_out", "startup_failure"}

# The start of a step's name -> what went wrong, for someone who does not read the workflows.
STEP_REASONS = (
    ("Check the database secret", "The database password is missing from the GitHub secrets."),
    ("Check the secrets", "A password is missing from the GitHub secrets."),
    ("Migrate", "The database could not be brought up to date."),
    ("dbt seed", "The hand-kept lists could not be loaded."),
    ("Ingest", "A data source could not be read."),
    ("dbt build", "A data check failed, so the update was held."),
    ("Freshness check", "A data source has not been read successfully for more than a day."),
    ("Snapshot the mart", "The data could not be copied out of the database."),
    ("Build the site", "The pages could not be built from the new data."),
    ("Confirm the built site", "The built pages failed the safety check before publishing."),
    ("Deploy the prebuilt", "Vercel did not accept the new version of the site."),
)

STAMP = re.compile(r"Data last updated (\w{3} \d{1,2}, \d{4} \d{2}:\d{2}) UTC")
FAILED_SOURCES = re.compile(r"\d+ of \d+ sources failed: ([\w, ]+)")
FAILED_CHECK = re.compile(r"\d+ of \d+ (?:FAIL|ERROR)\b.*?\b((?:assert|not_null|unique|accepted|"
                          r"relationships)_\w+)")  # fmt: skip


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def timed_out(job: dict[str, Any]) -> bool:
    if job["conclusion"] != "cancelled" or not job.get("started_at") or not job.get("completed_at"):
        return job["conclusion"] == "timed_out"
    return _time(job["completed_at"]) - _time(job["started_at"]) >= TIMED_OUT_AFTER


@dataclass
class Verdict:
    failed: bool
    reason: str = ""
    job_id: int | None = None  # whose log may name the source or the check


def judge(conclusion: str | None, jobs: list[dict[str, Any]]) -> Verdict:
    """Whether a finished run failed, and why in a sentence."""
    for job in jobs:
        if timed_out(job):
            return Verdict(True, "It ran out of time and was stopped.")
    if conclusion not in FAILED:
        return Verdict(False)
    for job in jobs:
        if job["conclusion"] != "failure":
            continue
        for step in job.get("steps") or []:
            if step["conclusion"] == "failure":
                name = step["name"]
                reason = next((r for start, r in STEP_REASONS if name.startswith(start)), None)
                return Verdict(True, reason or f"It stopped at the step “{name}”.", job["id"])
        return Verdict(True, f"The job “{job['name']}” stopped.", job["id"])
    return Verdict(True, "GitHub could not start it.")


def details(log: str) -> str:
    """The failed sources or checks a job log names. Only their names: issues are public."""
    if sources := FAILED_SOURCES.search(log):
        return f"Source: {sources.group(1).strip()}."
    checks = list(dict.fromkeys(FAILED_CHECK.findall(log)))
    if checks:
        more = f" and {len(checks) - 3} more" if len(checks) > 3 else ""
        return f"Check: {', '.join(checks[:3])}{more}."
    return ""


def parse_stamp(html: str) -> datetime | None:
    """The data date in the site's footer. React puts empty comments between text nodes."""
    match = STAMP.search(html.replace("<!-- -->", ""))
    if not match:
        return None
    return datetime.strptime(match.group(1), "%b %d, %Y %H:%M").replace(tzinfo=UTC)


def live_date(url: str, tries: int = 3, wait: float = 20.0) -> datetime | None:
    for attempt in range(tries):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "term-tracker-alerts"})
            with urllib.request.urlopen(request, timeout=30) as response:
                return parse_stamp(response.read().decode("utf-8", "replace"))
        except OSError as exc:
            print(f"{url}: {exc}")
            if attempt + 1 < tries:
                time.sleep(wait)
    return None


def live_line(date: datetime | None) -> str:
    if date is None:
        return "The live site's data date could not be read, so check that the site opens."
    return f"The live site is showing data from {date:%b} {date.day}, {date:%Y %H:%M} UTC."


def is_stale(date: datetime | None, now: datetime) -> bool:
    return date is None or now - date > STALE_AFTER


def gh(*args: str) -> str:
    done = subprocess.run(["gh", *args], capture_output=True, text=True)
    if done.returncode:
        raise RuntimeError(f"gh {' '.join(args[:2])}: {done.stderr.strip()}")
    return done.stdout


def open_issues(label: str) -> list[int]:
    found = json.loads(gh("issue", "list", "--label", label, "--state", "open", "--json", "number"))
    return [issue["number"] for issue in found]


def raise_issue(label: str, title: str, body: str, *, comment: bool) -> None:
    """Open an issue assigned to the owner. One already open gets a comment, or nothing."""
    owner = os.environ["GITHUB_REPOSITORY_OWNER"]
    existing = open_issues(label)
    if not existing:
        gh("label", "create", label, "--color", "B60205", "--force")
        gh("issue", "create", "--title", title, "--label", label, "--assignee", owner,
           "--body", body)  # fmt: skip
    elif comment:
        gh("issue", "edit", str(existing[0]), "--add-assignee", owner)
        gh("issue", "comment", str(existing[0]), "--body", body)


def close_issues(label: str, comment: str) -> None:
    for number in open_issues(label):
        gh("issue", "close", str(number), "--comment", comment)


def job_log(repo: str, job_id: int) -> str:
    try:
        return gh("api", f"repos/{repo}/actions/jobs/{job_id}/logs")
    except RuntimeError as exc:  # the alert matters more than its detail
        print(exc)
        return ""


def check_run(repo: str, run_id: int, site_url: str) -> None:
    run = json.loads(gh("api", f"repos/{repo}/actions/runs/{run_id}"))
    jobs = json.loads(gh("api", f"repos/{repo}/actions/runs/{run_id}/jobs?per_page=100"))["jobs"]
    label, noun = WORKFLOWS[run["name"]]
    verdict = judge(run["conclusion"], jobs)
    if verdict.failed:
        detail = details(job_log(repo, verdict.job_id)) if verdict.job_id else ""
        lines = [
            f"**The {noun} failed on {datetime.now(UTC):%Y-%m-%d}.** {verdict.reason} {detail}",
            live_line(live_date(site_url)),
            f"[Open the run]({run['html_url']})",
        ]
        raise_issue(label, f"Term: the {noun} failed", "\n\n".join(s.strip() for s in lines),
                    comment=True)  # fmt: skip
        return
    if run["conclusion"] != "success":
        return  # stopped by a person or replaced by a newer run
    done = f"Recovered on {datetime.now(UTC):%Y-%m-%d}: {run['html_url']}"
    published = any(j["name"].startswith("deploy /") and j["conclusion"] == "success" for j in jobs)
    # A run that only restored the schema skipped the ingest and says nothing about it.
    ingested = any(j["name"].startswith("migrate") and j["conclusion"] == "success" for j in jobs)
    if run["name"] != NIGHTLY or ingested:
        close_issues(label, done)
    if run["name"] == NIGHTLY and published:
        close_issues(WORKFLOWS["Deploy site"][0], done)


def check_stale(site_url: str) -> None:
    date = live_date(site_url)
    print(live_line(date))
    if is_stale(date, datetime.now(UTC)):
        body = (
            f"{live_line(date)}\n\nIt should be updated every day. Either the nightly update is "
            "not starting or it is failing; a failure has its own issue. This one closes itself "
            "when the site is up to date."
        )
        raise_issue(STALE_LABEL, "Term: the live site is out of date", body, comment=False)
    else:
        close_issues(STALE_LABEL, live_line(date))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m ingest.alerts")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("run").add_argument("--run-id", type=int, required=True)
    commands.add_parser("stale")
    args = parser.parse_args(argv)
    site_url = os.environ["SITE_URL"]
    if args.command == "run":
        check_run(os.environ["GITHUB_REPOSITORY"], args.run_id, site_url)
    else:
        check_stale(site_url)
    return 0


if __name__ == "__main__":
    sys.exit(main())
