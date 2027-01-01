"""The openstates/people source (ADR 0035): reading the repository tarball and loading
raw.state_person."""

from __future__ import annotations

import json

import httpx
import pytest
from sqlalchemy import Engine, text

from ingest.db import connect
from ingest.shape import SourceShapeError
from ingest.sources import openstates_people as src
from tests.fixtures.openstates_people import (
    FIXTURE_COMMITTEES,
    FIXTURE_PEOPLE,
    SHA,
    fixture_fetch,
    tarball,
)


def test_latest_commit_reads_the_sha():
    assert src.latest_commit(lambda url: json.dumps({"sha": SHA}).encode()) == SHA


def test_latest_commit_refuses_an_answer_without_one():
    with pytest.raises(SourceShapeError, match="no commit sha"):
        src.latest_commit(lambda url: b'{"message": "rate limited"}')


@pytest.mark.parametrize("token", [None, "test-token"])
def test_only_the_api_request_carries_the_github_token(monkeypatch, token):
    seen: dict[str, str | None] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen[str(request.url)] = request.headers.get("Authorization")
        return httpx.Response(200, content=b"{}")

    real = httpx.Client
    monkeypatch.setattr(
        httpx, "Client", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    )
    if token:
        monkeypatch.setenv("GITHUB_TOKEN", token)
    else:
        monkeypatch.delenv("GITHUB_TOKEN", raising=False)
    tarball_url = src.TARBALL_URL.format(sha=SHA)
    src._fetch_bytes(src.COMMIT_URL)
    src._fetch_bytes(tarball_url)
    assert seen == {src.COMMIT_URL: token and f"Bearer {token}", tarball_url: None}


def test_read_people_keeps_recent_roles_in_scope_only():
    retired_long_ago = {
        "id": "ocd-person/00000000-0000-0000-0000-000000000001",
        "name": "Long Gone",
        "roles": [
            {"type": "lower", "district": "1", "jurisdiction": "x", "end_date": "2019-01-01"}
        ],
    }
    lieutenant = {
        "id": "ocd-person/00000000-0000-0000-0000-000000000002",
        "name": "Lieutenant Only",
        "roles": [{"type": "lt_governor", "jurisdiction": "x", "start_date": "2023-01-01"}],
    }
    guam = {
        "id": "ocd-person/00000000-0000-0000-0000-000000000003",
        "name": "Out Of Scope",
        "roles": [{"type": "legislature", "district": "1", "jurisdiction": "x"}],
    }
    extra = [
        ("CA", "retired", retired_long_ago),
        ("CA", "executive", lieutenant),
        ("GU", "legislature", guam),
    ]
    kept = list(src.read_people(tarball(extra)))
    ids = {p["id"] for _, _, p in kept}
    assert len(kept) == FIXTURE_PEOPLE
    assert not ids & {p["id"] for _, _, p in extra}
    assert {folder for _, folder, _ in kept} == {"legislature", "executive", "retired"}


def _person(**fields):
    role = {"type": "upper", "district": "1", "jurisdiction": "x"}
    return {
        "id": "ocd-person/00000000-0000-0000-0000-000000000009",
        "name": "Partly Dated",
        "roles": [role],
        **fields,
    }


def _read_one(person):
    kept = src.read_people(tarball([("CA", "legislature", person)]))
    return next(p for _, _, p in kept if p["id"] == person["id"])


def test_read_people_completes_dates_given_as_a_year_or_a_month():
    """On 2026-12-29 one mayor's start_date of "2016-06" stopped the nightly."""
    role = {"type": "upper", "district": "1", "jurisdiction": "x"}
    person = _person(
        party=[
            {"name": "Democratic", "end_date": "2022"},
            {"name": "Republican", "start_date": "2022"},
        ],
        roles=[
            {**role, "start_date": "2021-01-05"},
            {**role, "type": "mayor", "start_date": "2016-06", "end_date": "2018-04"},
            {**role, "start_date": "2016-02", "end_date": "2020-02"},
        ],
    )
    read = _read_one(person)
    assert [p.get("end_date") or p.get("start_date") for p in read["party"]] == [
        "2022-12-31",
        "2022-01-01",
    ]
    assert [(r.get("start_date"), r.get("end_date")) for r in read["roles"]] == [
        ("2021-01-05", None),
        ("2016-06-01", "2018-04-30"),
        ("2016-02-01", "2020-02-29"),
    ]


def test_read_people_keeps_a_role_that_ended_some_time_in_the_first_year_kept():
    role = {"type": "upper", "district": "1", "jurisdiction": "x", "end_date": "2025"}
    assert _read_one(_person(roles=[role]))["roles"][0]["end_date"] == "2025-12-31"


@pytest.mark.parametrize("value", ["2016-13", "June 2016"])
def test_read_people_still_refuses_a_date_it_cannot_read(value):
    role = {"type": "upper", "district": "1", "jurisdiction": "x", "start_date": value}
    with pytest.raises(SourceShapeError):
        list(src.read_people(tarball([("CA", "legislature", _person(roles=[role]))])))


def test_read_committees_reads_the_committee_folder_only():
    committees = list(src.read_committees(tarball()))
    assert len(committees) == FIXTURE_COMMITTEES
    assert {state for state, _ in committees} == {"ca"}
    budget = next(c for _, c in committees if c["name"] == "Budget and Fiscal Review")
    assert budget["members"][0]["role"] == "Chair" and "person_id" not in budget["members"][2]


def test_read_people_refuses_a_file_without_roles_shape():
    broken = {"id": "not-an-ocd-id", "name": "X", "roles": [{"type": "upper", "jurisdiction": "x"}]}
    with pytest.raises(SourceShapeError):
        list(src.read_people(tarball([("CA", "legislature", broken)])))


@pytest.mark.integration
def test_load_replaces_the_table_and_skips_a_commit_already_loaded(migrated_engine: Engine):
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO raw.state_person (person_id, state, folder, payload, source_url, "
                "fetched_at) VALUES ('ocd-person/stale', 'CA', 'legislature', '{}', 'x', now()) "
                "ON CONFLICT DO NOTHING"
            )
        conn.commit()
        loaded = src.load(
            conn, fetch=fixture_fetch, minimum=1, minimum_committees=1, full_refresh=True
        )
        assert loaded == FIXTURE_PEOPLE
        again = src.load(conn, fetch=fixture_fetch, minimum=1, minimum_committees=1)
        assert again == 0
    with migrated_engine.connect() as conn:
        count = conn.execute(text("SELECT count(*) FROM raw.state_person")).scalar_one()
        stale = conn.execute(
            text("SELECT count(*) FROM raw.state_person WHERE person_id = 'ocd-person/stale'")
        ).scalar_one()
        last = conn.execute(
            text(
                "SELECT status, rows_loaded, source_url FROM meta.ingest_run WHERE source = "
                ":s ORDER BY id DESC LIMIT 1"
            ),
            {"s": src.SOURCE},
        ).one()
    assert count == FIXTURE_PEOPLE and stale == 0
    with migrated_engine.connect() as conn:
        committees = conn.execute(text("SELECT count(*) FROM raw.state_committee")).scalar_one()
    assert committees == FIXTURE_COMMITTEES
    assert last.status == "success" and last.rows_loaded == 0 and last.source_url.endswith(SHA)


@pytest.mark.integration
def test_load_refuses_too_few_people_and_keeps_the_table(migrated_engine: Engine):
    with connect() as conn:
        src.load(conn, fetch=fixture_fetch, minimum=1, minimum_committees=1, full_refresh=True)
        with pytest.raises(SourceShapeError, match="expected at least"):
            src.load(conn, fetch=fixture_fetch, full_refresh=True)
    with migrated_engine.connect() as conn:
        assert (
            conn.execute(text("SELECT count(*) FROM raw.state_person")).scalar_one()
            == FIXTURE_PEOPLE
        )


@pytest.mark.integration
def test_load_refuses_too_few_committees(migrated_engine: Engine):
    with connect() as conn:
        with pytest.raises(SourceShapeError, match="committees; expected at least"):
            src.load(conn, fetch=fixture_fetch, minimum=1, full_refresh=True)
