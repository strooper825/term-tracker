"""End to end on fixtures: raw load -> dbt build -> GET /api/v1/congress/overview.

The composition is counted from the seats the homepage map draws, so it is checked against them
(ADR 0036); its figures for a full chamber are a dbt unit test. The activity figures
depend on the fixture bills, so they are checked for agreeing with each other and with the rows
the API lists, which is the property the page relies on (ADR 0013).
"""

from __future__ import annotations

from collections import Counter

import pytest
from fastapi.testclient import TestClient

pytestmark = [pytest.mark.integration, pytest.mark.dbt]


def _overview(client: TestClient) -> dict:
    response = client.get("/api/v1/congress/overview")
    assert response.status_code == 200
    return response.json()


NON_VOTING = {"AS", "DC", "GU", "MP", "PR", "VI"}
GROUP = {"Republican": "republican", "Democrat": "democratic"}


def test_composition_counts_the_seats_on_the_map(built_mart: None, client: TestClient) -> None:
    composition = _overview(client)["composition"]
    voting = [
        s
        for s in client.get("/api/v1/congress/seats").json()["seats"]
        if s["state"] not in NON_VOTING
    ]
    assert voting
    assert (composition["seats"], composition["seated"]) == (535, len(voting))
    assert composition["vacant"] == 535 - len(voting)

    house, senate = composition["chambers"]
    assert (house["chamber"], house["seats"]) == ("house", 435)
    # ADR 0039: more than half of the filled seats, so the line follows vacancies
    assert house["majority_threshold"] == house["seated"] // 2 + 1
    assert (senate["chamber"], senate["seats"]) == ("senate", 100)
    # ADR 0014: only the Senate has a tie to break
    assert (house["tiebreak_letter"], senate["tiebreak_letter"]) == (None, "R")
    # the majority line sits at threshold / seats along the bar
    assert house["majority_pct"] == pytest.approx(100 * house["majority_threshold"] / 435, abs=0.01)

    for chamber in (house, senate):
        held = [s for s in voting if s["chamber"] == chamber["chamber"]]
        expected = Counter(GROUP.get(s["party"], "independent") for s in held)
        expected["vacant"] = chamber["seats"] - len(held)
        counted: Counter[str] = Counter()
        for g in chamber["groups"]:
            counted[g["party_group"]] += g["seats"]
        assert counted == expected
        assert sum(g["seat_pct"] for g in chamber["groups"]) == pytest.approx(100, abs=0.05)
        # Independents count with the party they caucus with, for the margin only.
        sides = Counter(GROUP.get(s["caucus"] or s["party"]) for s in held)
        assert chamber["republican_caucus"] == sides["republican"]
        assert chamber["democratic_caucus"] == sides["democratic"]


def test_activity_figures_agree_with_each_other(built_mart: None, client: TestClient) -> None:
    body = _overview(client)
    a = body["activity"]
    assert a["bills_house"] + a["bills_senate"] == a["bills_in_dataset"]
    assert (
        a["passed_chamber_house_origin"] + a["passed_chamber_senate_origin"]
        == (a["passed_chamber"])
    )
    assert a["vetoed_overridden"] + a["vetoed_not_overridden"] == a["vetoed"]
    # one dataset, so each figure fits inside the one it is a subset of
    assert a["became_law"] <= a["passed_chamber"] <= a["bills_in_dataset"]


def test_passed_both_table_matches_its_header_counts(built_mart: None, client: TestClient) -> None:
    body = _overview(client)
    passed = body["passed_both"]
    assert passed["total"] == len(passed["items"])
    assert passed["total"] <= body["activity"]["passed_chamber"]
    outcomes = [item["outcome"] for item in passed["items"]]
    assert passed["enacted"] == outcomes.count("law")
    assert passed["adopted"] == outcomes.count("adopted")
    assert passed["vetoed"] == outcomes.count("vetoed") + outcomes.count("overridden")
    for item in passed["items"]:
        assert item["congress_gov_url"].startswith("https://www.congress.gov/")
        if item["outcome"] == "law":
            assert item["public_law_number"]


def test_seats_lists_who_holds_each_seat_today(built_mart: None, client: TestClient) -> None:
    response = client.get("/api/v1/congress/seats")
    assert response.status_code == 200
    seats = {s["bioguide_id"]: s for s in response.json()["seats"]}
    # the fixture legislators all hold a seat in the 119th Congress
    steil = seats["S001213"]
    assert (steil["seat_key"], steil["chamber"], steil["district"]) == ("house-WI-1", "house", 1)
    assert steil["is_tracked"] is True
    baldwin = seats["B001230"]
    assert (baldwin["seat_key"], baldwin["senate_class"]) == ("senate-WI-1", 1)
    assert baldwin["party"] == "Democrat"
    assert seats["C001095"]["seat_key"] == "senate-AR-2"
    keys = [s["seat_key"] for s in seats.values()]
    assert len(keys) == len(set(keys))
