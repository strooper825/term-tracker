"""The roster seeds written for a new Congress (ingest/roster.py)."""

from __future__ import annotations

import pytest

from ingest import roster as r


def _legislator(bioguide: str, *terms: tuple, name: str = "Pat Doe") -> dict:
    keys = ("type", "start", "end", "state", "seat")
    built = [dict(zip(keys, t, strict=True)) for t in terms]
    for t in built:
        t["class" if t["type"] == "sen" else "district"] = t.pop("seat")
    return {
        "id": {"bioguide": bioguide},
        "name": {"first": "Pat", "last": "Doe", "official_full": name},
        "terms": built,
    }


OLD, NEW = ("2025-01-03", "2027-01-03"), ("2027-01-03", "2029-01-03")
CONGRESS = [
    _legislator("A000001", ("rep", *OLD, "WI", 1), ("rep", *NEW, "WI", 1)),
    _legislator("A000002", ("rep", *OLD, "WI", 2)),  # not re-elected
    _legislator("A000003", ("sen", "2023-01-03", "2029-01-03", "WI", 3), name="Sam Roe"),
    _legislator("A000004", ("rep", *OLD, "WY", 0), ("sen", *NEW, "WY", 2)),  # changed chamber
    _legislator("A000005", ("rep", *NEW, "AK", 0), name='Lee "Bo" Poe, Jr.'),
    _legislator("A000006", ("rep", *NEW, "GU", 0)),
]


@pytest.fixture(autouse=True)
def _small_congress(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(r, "VOTING_SEATS", 4)
    monkeypatch.setattr(r, "MAX_VACANT_SEATS", 0)


def test_the_roster_is_everyone_with_a_term_in_the_congress() -> None:
    notes = {b: m.note for b, m in r.roster(CONGRESS, 120).items()}
    assert notes == {
        "A000001": "Pat Doe (House WI-1)",
        "A000003": "Sam Roe (Senate WI Class 3)",
        "A000004": "Pat Doe (Senate WY Class 2)",
        "A000005": 'Lee "Bo" Poe, Jr. (House AK-AL)',
        "A000006": "Pat Doe (House GU-AL)",
    }


def test_a_list_without_the_new_terms_is_refused() -> None:
    # a delegate does not count towards the voting seats
    with pytest.raises(r.RosterNotReady, match="only 3 of 4 voting seats"):
        r.roster([m for m in CONGRESS if m["id"]["bioguide"] != "A000001"], 120)


def test_the_seeds_keep_their_order_and_drop_who_left() -> None:
    members = r.roster(CONGRESS, 120)
    tracked = r.tracked_members_csv(
        "bioguide_id,note\nA000003,old note\nA000002,gone\nA000001,x\n", members
    )
    assert [line.split(",")[0] for line in tracked.splitlines()] == [
        "bioguide_id",
        "A000003",
        "A000001",
        "A000005",
        "A000006",
        "A000004",
    ]
    assert '"Lee ""Bo"" Poe, Jr. (House AK-AL)"' in tracked
    statements = r.statement_sources_csv(
        'bioguide_id,mode,note\nA000002,link,x\nA000001,feed,"a, b"\n', members
    )
    assert statements == 'bioguide_id,mode,note\nA000001,feed,"a, b"\n'


def test_nothing_is_written_when_the_list_is_not_ready(tmp_path, monkeypatch, capsys) -> None:
    (tmp_path / "tracked_members.csv").write_text("bioguide_id,note\nA000002,x\n")
    (tmp_path / "statement_sources.csv").write_text("bioguide_id,mode\n")
    monkeypatch.setattr(r, "SEEDS", tmp_path)
    monkeypatch.setattr(r, "parse_legislators", lambda _: CONGRESS[:2])
    source = tmp_path / "list.yaml"
    source.write_text("")
    assert r.main(["--file", str(source)]) == 1
    assert "nothing written" in capsys.readouterr().err
    assert (tmp_path / "tracked_members.csv").read_text() == "bioguide_id,note\nA000002,x\n"
