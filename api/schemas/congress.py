"""Response models for /api/v1/congress."""

from __future__ import annotations

import datetime as dt
from datetime import datetime

from pydantic import BaseModel, Field

from api.schemas.members import SourceRef


class PartyGroup(BaseModel):
    party_group: str = Field(description="republican, democratic, independent, or vacant")
    label: str
    seats: int
    seat_pct: float = Field(description="Share of the chamber's seats; the bar segment's width")
    caucus_with: str | None = Field(description="For independents, the party they caucus with")


class ChamberComposition(BaseModel):
    chamber: str = Field(description="house or senate")
    seats: int
    seated: int
    vacant: int
    majority_threshold: int = Field(
        description=(
            "Seats to control the chamber: filled seats / 2 + 1, or half the filled seats in the "
            "Senate for the Vice President's party (ADR 0014, 0039)"
        )
    )
    tiebreak_letter: str | None = Field(
        description="Senate only: the Vice President's party letter (ADR 0014)"
    )
    majority_pct: float = Field(description="Where the majority line falls along the bar, in %")
    republican_caucus: int
    democratic_caucus: int
    majority_party: str | None
    majority_letter: str | None = Field(description="R or D; null on a tie")
    majority_margin: int
    groups: list[PartyGroup] = Field(description="Republican, Democratic, Independent, Vacant")
    source_url: str


class Composition(BaseModel):
    as_of: dt.date = Field(
        description="The day the member list the seats are counted from was read"
    )
    seats: int
    seated: int
    vacant: int
    chambers: list[ChamberComposition] = Field(description="House, then Senate")


class Activity(BaseModel):
    """Every bill of the Congress, whoever sponsored it (ADR 0013, ADR 0023)."""

    tracked_members: int
    bills_in_dataset: int = Field(
        description="Bills introduced in the Congress; the counts are drawn from all of them"
    )
    bills_house: int = Field(description="By chamber of origin")
    bills_senate: int
    passed_chamber: int
    passed_chamber_house_origin: int
    passed_chamber_senate_origin: int
    became_law: int
    became_law_pct: float | None
    vetoed: int
    vetoed_overridden: int
    vetoed_not_overridden: int


class PassedBothItem(BaseModel):
    congress: int
    bill_type: str
    bill_number: str
    label: str
    title: str | None
    outcome: str | None = Field(
        description="law, vetoed, overridden, adopted (concurrent resolution), or pending"
    )
    public_law_number: str | None
    outcome_date: dt.date | None
    house_yea: int | None = Field(description="Null when the House left no passage roll call")
    house_nay: int | None
    senate_yea: int | None = Field(description="Null when the Senate left no passage roll call")
    senate_nay: int | None
    congress_gov_url: str
    has_page: bool = Field(description="Whether /bills/{congress}/{type}/{number} exists")


class PassedBoth(BaseModel):
    """The table of measures that cleared both chambers (ADR 0013)."""

    total: int
    enacted: int
    adopted: int = Field(description="Concurrent resolutions, which never go to the President")
    vetoed: int = Field(description="Vetoed and overridden")
    items: list[PassedBothItem] = Field(description="Every measure, newest outcome first")


class OverviewResponse(BaseModel):
    congress: int
    congress_start: dt.date
    congress_end: dt.date
    composition: Composition
    activity: Activity
    passed_both: PassedBoth
    generated_at: datetime
    sources: list[SourceRef]


class SeatHolder(BaseModel):
    """One seat and whoever holds it today (mart.seat)."""

    seat_key: str = Field(description="house-WI-1, house-DC-0, senate-AR-2")
    chamber: str = Field(description="house or senate")
    state: str = Field(description="Two-letter postal code, territories included")
    state_name: str | None
    district: int | None = Field(
        description="House only: 0 for an at-large seat and for a delegate"
    )
    senate_class: int | None
    state_rank: str | None = Field(description="Senate only: senior or junior")
    bioguide_id: str
    name: str = Field(description="official_full_name as congress-legislators writes it")
    last_name: str
    party: str | None = Field(description="As congress-legislators writes it: Democrat, ...")
    caucus: str | None = Field(description="For independents, the party they caucus with")
    is_tracked: bool = Field(description="True when the member has a dashboard on the site")
    photo_url: str
    website_url: str | None


class SeatsResponse(BaseModel):
    seats: list[SeatHolder]
    generated_at: datetime
    sources: list[SourceRef]
