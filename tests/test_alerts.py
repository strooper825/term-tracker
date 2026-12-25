"""Alerts to the owner (ADR 0038): what counts as failed, what the issue says, the data date."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
import yaml

from ingest import alerts

ROOT = Path(__file__).resolve().parent.parent
START = "2026-12-20T11:25:22Z"


def job(conclusion: str, end: str = "2026-12-20T11:30:00Z", step: str | None = None, name="deploy"):
    steps = [{"name": step, "conclusion": "failure"}] if step else []
    return {
        "id": 7,
        "name": name,
        "conclusion": conclusion,
        "started_at": START,
        "completed_at": end,
        "steps": steps,
    }


def test_a_time_out_counts_as_a_failure_but_a_quick_cancel_does_not() -> None:
    # GitHub called the 180-minute time-out of 2026-12-20 "cancelled", and nothing was reported.
    late = alerts.judge("cancelled", [job("cancelled", "2026-12-20T14:25:36Z")])
    assert late.failed and "out of time" in late.reason
    assert not alerts.judge("cancelled", [job("cancelled")]).failed
    assert not alerts.judge("success", [job("success", "2026-12-20T14:25:36Z")]).failed


def test_a_failure_is_explained_in_plain_words() -> None:
    build = alerts.judge(
        "failure", [job("failure", step="Build the site (Vercel prebuilt output)")]
    )
    assert build.reason == "The pages could not be built from the new data."
    other = alerts.judge("failure", [job("failure", step="Install site dependencies")])
    assert "Install site dependencies" in other.reason
    assert "could not start" in alerts.judge("startup_failure", []).reason


def test_details_name_the_source_or_the_check_and_nothing_else() -> None:
    log = "2026-12-16T01:53:06Z ERROR ingest: 1 of 15 sources failed: congress_gov_bills\nhost=x"
    assert alerts.details(log) == "Source: congress_gov_bills."
    log = (
        "16:49:40  343 of 627 FAIL 2 assert_state_holders_have_district ........ [FAIL 2 in 0.25s]"
    )
    assert alerts.details(log) == "Check: assert_state_holders_have_district."
    assert alerts.details("password=hunter2") == ""


def test_the_data_date_is_read_from_the_footer() -> None:
    html = "<span>Data last updated <!-- -->Dec 7, 2026 18:20 UTC (Senate roll call votes: Oct 22)"
    date = alerts.parse_stamp(html)
    assert date == datetime(2026, 12, 7, 18, 20, tzinfo=UTC)
    assert "Dec 7, 2026 18:20 UTC" in alerts.live_line(date)
    assert not alerts.is_stale(date, date + timedelta(hours=47))
    assert alerts.is_stale(date, date + timedelta(hours=49))
    assert alerts.parse_stamp("<html>nothing</html>") is None
    assert alerts.is_stale(None, date)  # a site that cannot be read is worth an alert too
    # the footer is where the date comes from: rewording it would blind the check
    footer = (ROOT / "site/src/components/SiteFrame.tsx").read_text(encoding="utf-8")
    assert "Data last updated {lastUpdated}" in footer
    page = (ROOT / "site/src/app/congress/page.tsx").read_text(encoding="utf-8")
    assert "lastUpdated={lastUpdated}" in page


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, ...]]:
    """gh, answering for one run (set on the list's ``run``) and recording what it would write."""

    class Calls(list):
        run: dict
        jobs: list
        open: dict = {}

    made = Calls()

    def fake(*args: str) -> str:
        if args[0] == "api":
            if args[1].endswith("/logs"):
                return ""
            return json.dumps({"jobs": made.jobs} if "/jobs" in args[1] else made.run)
        if args[:2] == ("issue", "list"):
            return json.dumps([{"number": n} for n in made.open.get(args[3], [])])
        made.append(args)
        return ""

    monkeypatch.setattr(alerts, "gh", fake)
    monkeypatch.setattr(alerts, "live_date", lambda url: datetime(2026, 12, 7, tzinfo=UTC))
    monkeypatch.setenv("GITHUB_REPOSITORY_OWNER", "owner")
    return made


def run(name: str, conclusion: str) -> dict:
    return {"name": name, "conclusion": conclusion, "html_url": "https://x.example/1"}


def test_a_failed_publish_opens_an_issue_assigned_to_the_owner(calls) -> None:
    calls.run, calls.jobs = run("Deploy site", "failure"), [job("failure", step="Migrate")]
    alerts.check_run("o/r", 1, "https://site.example")
    create = next(c for c in calls if c[:2] == ("issue", "create"))
    assert create[create.index("--assignee") + 1] == "owner"
    assert create[create.index("--label") + 1] == "publish-failure"
    assert "Dec 7, 2026" in create[-1] and "https://x.example/1" in create[-1]


def test_a_second_failure_comments_and_assigns(calls) -> None:
    calls.run, calls.jobs = run("Nightly ingest", "failure"), [job("failure", step="Ingest (all)")]
    calls.open = {"nightly-failure": [98]}
    alerts.check_run("o/r", 1, "https://site.example")
    assert [c[:3] for c in calls] == [("issue", "edit", "98"), ("issue", "comment", "98")]


def test_success_closes_only_what_it_proves(calls) -> None:
    calls.open = {"nightly-failure": [98], "publish-failure": [99]}
    calls.run = run("Nightly ingest", "success")
    calls.jobs = [
        job("success", name="migrate -> seed"),
        job("success", name="deploy / build site -> static check -> deploy"),
    ]
    alerts.check_run("o/r", 1, "https://site.example")
    assert [c[2] for c in calls] == ["98", "99"]
    calls.clear()
    # A run that only put the schema back read nothing.
    calls.jobs = [job("skipped", name="migrate -> seed"), job("skipped", name="deploy")]
    alerts.check_run("o/r", 1, "https://site.example")
    assert calls == []


def test_an_old_site_is_reported_once(calls) -> None:
    alerts.check_stale("https://site.example")
    assert any(c[:2] == ("issue", "create") for c in calls)
    calls.clear()
    calls.open = {alerts.STALE_LABEL: [5]}
    alerts.check_stale("https://site.example")
    assert calls == []


def test_the_workflow_watches_every_workflow_by_its_real_name() -> None:
    folder = ROOT / ".github/workflows"
    workflow = yaml.safe_load((folder / "alerts.yml").read_text(encoding="utf-8"))
    watched = workflow[True]["workflow_run"]["workflows"]  # YAML parses `on` as True
    assert watched == list(alerts.WORKFLOWS)
    names = [
        yaml.safe_load((folder / f).read_text(encoding="utf-8"))["name"]
        for f in ("ingest.yml", "deploy.yml", "archive.yml")
    ]
    assert watched == names
    assert workflow["permissions"]["issues"] == "write"
