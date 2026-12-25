"""OpenFEC client and source: key handling, pagination, selection rules, shapes."""

from __future__ import annotations

import json
from urllib.parse import parse_qs, urlparse

import pytest

from ingest.congress_gov import RateLimiter
from ingest.fec import BASE_URL, FecClient, candidate_page_url, committee_page_url
from ingest.sources import fec as src
from tests.fixtures.fec import CYCLE, PRINCIPAL, fixture_client, fixture_name


def _client(pages: dict[str, dict]) -> FecClient:
    def fetch(url: str) -> str:
        return json.dumps(pages[url])

    return FecClient(
        "secret-key", fetch=fetch, hourly=RateLimiter(10**6), per_minute=RateLimiter(10**6, 60)
    )


def test_api_key_travels_in_header_not_url() -> None:
    client = _client({})
    url = client.url("candidate/H8WI01156/committees", cycle=2026, page=None)
    assert "secret-key" not in url
    assert url == f"{BASE_URL}/candidate/H8WI01156/committees/?cycle=2026"
    assert client._http.headers["X-Api-Key"] == "secret-key"
    client.close()


def test_results_follow_pagination_pages() -> None:
    base = f"{BASE_URL}/committee/C1/totals/?per_page=100&page="
    client = _client(
        {
            base + "1&cycle=2026": {"results": [{"a": 1}], "pagination": {"pages": 2}},
            base + "2&cycle=2026": {"results": [{"a": 2}], "pagination": {"pages": 2}},
        }
    )
    assert client.results("committee/C1/totals", cycle=2026) == [{"a": 1}, {"a": 2}]
    assert client.requests_made == 2


def test_both_rate_limiters_are_consulted() -> None:
    calls: list[str] = []

    class Spy(RateLimiter):
        def __init__(self, name: str) -> None:
            super().__init__(10**6)
            self.name = name

        def acquire(self) -> None:
            calls.append(self.name)

    client = FecClient(
        "k", fetch=lambda url: '{"results": []}', hourly=Spy("h"), per_minute=Spy("m")
    )
    client.get("candidate/X")
    assert calls == ["h", "m"]


def test_public_page_urls() -> None:
    assert (
        candidate_page_url("H8WI01156", 2026)
        == "https://www.fec.gov/data/candidate/H8WI01156/?cycle=2026&election_full=false"
    )
    assert (
        committee_page_url("C00677286", 2026)
        == "https://www.fec.gov/data/committee/C00677286/?cycle=2026"
    )


def test_fixture_names() -> None:
    assert fixture_name(f"{BASE_URL}/candidate/H8WI01156/") == "candidate__H8WI01156.json"
    assert (
        fixture_name(f"{BASE_URL}/candidate/H8WI01156/committees/?per_page=100&page=1&cycle=2026")
        == "candidate__H8WI01156__committees__cycle=2026.json"
    )


def test_a_list_of_ids_is_one_repeated_parameter() -> None:
    url = FecClient.url("candidates", candidate_id=["H8WI01156", "S4AR00103"], per_page=100)
    ids = "candidate_id=H8WI01156&candidate_id=S4AR00103"
    assert url == f"{BASE_URL}/candidates/?{ids}&per_page=100"


def test_candidates_committees_totals_from_fixtures() -> None:
    client = fixture_client()
    candidates = src.fetch_candidates(client, [c for c, _ in PRINCIPAL.values()])
    committees = src.fetch_committees(client, sorted(candidates), CYCLE)
    totals = src.fetch_totals(client, [k for _, k in PRINCIPAL.values()], CYCLE)
    assert client.requests_made == 3
    for bioguide, (candidate_id, committee_id) in PRINCIPAL.items():
        assert candidates[candidate_id]["office"] == candidate_id[0], bioguide
        linked = [c for c in committees if candidate_id in c["candidate_ids"]]
        principal = src.select_principal_committee(linked)
        assert principal is not None and principal["committee_id"] == committee_id, bioguide
        assert totals[committee_id]["cycle"] == CYCLE and totals[committee_id]["receipts"] > 0


def test_ids_go_out_in_batches() -> None:
    asked: list[list[str]] = []

    def fetch(url: str) -> str:
        asked.append(parse_qs(urlparse(url).query)["candidate_id"])
        return json.dumps({"results": [], "pagination": {"pages": 1}})

    client = FecClient(
        "k", fetch=fetch, hourly=RateLimiter(10**6), per_minute=RateLimiter(10**6, 60)
    )
    ids = [f"H{n:08d}" for n in range(src.CANDIDATES_PER_REQUEST + 5)]
    assert src.fetch_candidates(client, ids) == {}
    assert [len(batch) for batch in asked] == [src.CANDIDATES_PER_REQUEST, 5]


def test_cotton_house_id_is_not_the_senate_candidate() -> None:
    """The old House id H2AR04083 stays in raw but is never the current-office candidate."""
    found = src.fetch_candidates(fixture_client(), ["H2AR04083", "S4AR00103"])
    house, senate = found["H2AR04083"], found["S4AR00103"]
    assert src.select_candidate("senate", [house, senate])["candidate_id"] == "S4AR00103"
    assert src.select_candidate("house", [senate]) is None


def test_two_candidates_for_one_office_stop_the_run() -> None:
    a = {"candidate_id": "S4AR00103", "office": "S"}
    b = {"candidate_id": "S6AR00999", "office": "S"}
    with pytest.raises(src.SourceShapeError, match="2 FEC candidate ids with office S"):
        src.select_candidate("senate", [a, b])


def test_an_id_from_a_former_district_gives_way_to_the_latest_election() -> None:
    """A member who ran for another district keeps the old id (14 House members, 2026-12)."""
    old = {"candidate_id": "H4AZ06045", "office": "H", "active_through": 2010}
    new = {"candidate_id": "H8AZ05097", "office": "H", "active_through": 2026}
    assert src.select_candidate("house", [old, new]) is new
    assert src.select_candidate("house", [new, old]) is new
    refiled = {**new, "candidate_id": "H2AZ01000", "last_file_date": "2026-03-01"}
    assert src.select_candidate("house", [new, refiled]) is refiled
    with pytest.raises(src.SourceShapeError):
        src.select_candidate("house", [new, {**new, "candidate_id": "H2AZ01000"}])


def test_two_principal_committees_stop_the_run() -> None:
    committees = [
        {"committee_id": "C1", "designation": "P"},
        {"committee_id": "C2", "designation": "P"},
        {"committee_id": "C3", "designation": "D"},
    ]
    with pytest.raises(src.SourceShapeError, match="2 principal campaign committees"):
        src.select_principal_committee(committees)
    assert src.select_principal_committee(committees[2:]) is None


def test_kiley_leadership_pac_is_listed_but_not_principal() -> None:
    committees = src.fetch_committees(fixture_client(), ["H2CA03157"], CYCLE)
    designations = {c["committee_id"]: c["designation"] for c in committees}
    assert designations == {"C00801985": "P", "C00818328": "D"}


def _one_page(path: str, query: str, results: list[dict]) -> FecClient:
    url = f"{BASE_URL}/{path}/?{query}"
    return _client({url: {"results": results, "pagination": {"pages": 1}}})


@pytest.mark.parametrize(
    "record",
    [
        {"candidate_id": "H8WI01156", "name": "X"},
        {"candidate_id": "H8WI01156", "name": "X", "office": "Z"},
        {"candidate_id": "OTHER0001", "name": "X", "office": "H"},
    ],
)
def test_candidate_shape_changes_stop_the_run(record: dict) -> None:
    client = _one_page("candidates", "per_page=100&page=1&candidate_id=H8WI01156", [record])
    with pytest.raises(src.SourceShapeError):
        src.fetch_candidates(client, ["H8WI01156"])


def test_missing_candidate_and_unfiled_cycle_are_absent() -> None:
    client = _one_page("candidates", "per_page=100&page=1&candidate_id=H00000000", [])
    assert src.fetch_candidates(client, ["H00000000"]) == {}
    client = _one_page("totals/house-senate", "per_page=100&page=1&committee_id=C1&cycle=2026", [])
    assert src.fetch_totals(client, ["C1"], 2026) == {}


def test_totals_for_another_cycle_stop_the_run() -> None:
    client = _one_page(
        "totals/house-senate",
        "per_page=100&page=1&committee_id=C1&cycle=2026",
        [{"committee_id": "C1", "cycle": 2024}],
    )
    with pytest.raises(src.SourceShapeError, match="another committee or cycle"):
        src.fetch_totals(client, ["C1"], 2026)


def test_a_committee_that_names_no_asked_candidate_stops_the_run() -> None:
    committee = {
        "committee_id": "C00000001",
        "name": "X",
        "designation": "J",
        "candidate_ids": ["S0XX00001"],
    }
    client = _one_page(
        "committees", "per_page=100&page=1&candidate_id=H8WI01156&cycle=2026", [committee]
    )
    with pytest.raises(src.SourceShapeError, match="names none of the candidates"):
        src.fetch_committees(client, ["H8WI01156"], 2026)
