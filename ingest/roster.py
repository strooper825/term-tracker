"""Write the roster seeds for the tracked Congress from congress-legislators.

    python -m ingest.roster            # fetches legislators-current.yaml
    python -m ingest.roster --file legislators-current.yaml

Term follows every member of Congress, so the roster is whoever has a term in
``Settings.current_congress``. This rewrites ``dbt/seeds/tracked_members.csv`` and drops the
rows of ``statement_sources.csv`` whose member is no longer on it (a dbt relationship test
fails on a leftover). Members already listed keep their place, so the diff reads as who left and
who joined. Run it when moving to a new Congress (docs/rollover-runbook.md, step 6), once
congress-legislators has recorded the swearing-in: until then it refuses and writes nothing.
"""

from __future__ import annotations

import argparse
import csv
import io
import sys
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

from api.config import get_settings
from ingest.http import fetch_text
from ingest.sources.legislators import BASE_URL, LEGISLATORS_FILE, parse_legislators
from ingest.sources.statements import congress_start

SEEDS = Path(__file__).resolve().parent.parent / "dbt/seeds"
DELEGATE_STATES = frozenset({"AS", "DC", "GU", "MP", "PR", "VI"})
VOTING_SEATS = 535
MAX_VACANT_SEATS = 10  # dbt var max_vacant_seats, the gate this would otherwise meet later


class RosterNotReady(RuntimeError):
    """The member list does not describe the tracked Congress yet."""


@dataclass(frozen=True)
class RosterMember:
    bioguide_id: str
    note: str
    voting: bool


def _member(item: dict[str, Any], start: date, end: date) -> RosterMember | None:
    terms = [
        t
        for t in item["terms"]
        if date.fromisoformat(str(t["start"])) < end and date.fromisoformat(str(t["end"])) > start
    ]
    if not terms:
        return None
    term = max(terms, key=lambda t: str(t["start"]))
    name = item["name"].get("official_full") or f"{item['name']['first']} {item['name']['last']}"
    state = term["state"]
    if term["type"] == "sen":
        seat = f"Senate {state} Class {term['class']}"
    else:
        seat = f"House {state}-{term['district'] or 'AL'}"
    return RosterMember(item["id"]["bioguide"], f"{name} ({seat})", state not in DELEGATE_STATES)


def roster(legislators: list[dict[str, Any]], congress: int) -> dict[str, RosterMember]:
    """Everyone with a term in ``congress``; raises when too few seats are filled."""
    start, end = congress_start(congress), congress_start(congress + 1)
    members = [m for item in legislators if (m := _member(item, start, end))]
    filled = sum(m.voting for m in members)
    if filled < VOTING_SEATS - MAX_VACANT_SEATS:
        raise RosterNotReady(
            f"only {filled} of {VOTING_SEATS} voting seats have a term in Congress {congress}: "
            "congress-legislators has not recorded the swearing-in yet"
        )
    return {m.bioguide_id: m for m in members}


def _rows(text: str) -> tuple[list[str], list[dict[str, str]]]:
    reader = csv.DictReader(io.StringIO(text))
    return list(reader.fieldnames or []), list(reader)


def _csv(fields: list[str], rows: list[dict[str, str]]) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def tracked_members_csv(current: str, members: dict[str, RosterMember]) -> str:
    fields, rows = _rows(current)
    kept = [r["bioguide_id"] for r in rows if r["bioguide_id"] in members]
    joined = sorted(set(members) - set(kept), key=lambda b: members[b].note)
    return _csv(fields, [{"bioguide_id": b, "note": members[b].note} for b in [*kept, *joined]])


def statement_sources_csv(current: str, members: dict[str, RosterMember]) -> str:
    fields, rows = _rows(current)
    return _csv(fields, [r for r in rows if r["bioguide_id"] in members])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write the roster seeds for the tracked Congress")
    parser.add_argument("--file", type=Path, help="a local legislators-current.yaml")
    args = parser.parse_args(argv)
    text = args.file.read_text("utf-8") if args.file else fetch_text(BASE_URL + LEGISLATORS_FILE)
    congress = get_settings().current_congress
    try:
        members = roster(parse_legislators(text), congress)
    except RosterNotReady as exc:
        print(f"nothing written: {exc}", file=sys.stderr)
        return 1

    tracked, statements = SEEDS / "tracked_members.csv", SEEDS / "statement_sources.csv"
    before = {r["bioguide_id"]: r["note"] for r in _rows(tracked.read_text("utf-8"))[1]}
    new_statements = statement_sources_csv(statements.read_text("utf-8"), members)
    tracked.write_text(tracked_members_csv(tracked.read_text("utf-8"), members), "utf-8")
    statements.write_text(new_statements, "utf-8")
    left = [note for b, note in before.items() if b not in members]
    joined = [m.note for b, m in members.items() if b not in before]
    print(f"Congress {congress}: {len(members)} members, {len(left)} left, {len(joined)} joined")
    for label, notes in (("left", left), ("joined", joined)):
        print("\n".join(f"  {label}: {note}" for note in sorted(notes)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
