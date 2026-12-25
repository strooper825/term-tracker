"""Response models for the per-member endpoints under /api/v1/members/{bioguide}."""

from __future__ import annotations

import datetime as dt
from typing import Literal

from pydantic import BaseModel, Field

from api.schemas.members import CommitteeAssignment, MemberIds, MemberName, Seat, SourceRef

EventType = Literal["vote", "bill_sponsored", "bill_cosponsored", "committee_action"]
Role = Literal["sponsor", "cosponsor"]


class TermSpan(BaseModel):
    congress: int = Field(description="Congress in session when the term began")
    end_congress: int = Field(description="Congress in session on the day before the term ends")
    congresses: list[int] = Field(description="Every Congress the term spans, e.g. [117, 118, 119]")
    tracked_congress: int = Field(description="The Congress this dashboard covers (plan section 1)")
    start_date: dt.date
    end_date: dt.date
    days_remaining: int = Field(description="Whole days from today to end_date; 0 once past")
    days_elapsed: int


class VoteStats(BaseModel):
    roll_calls: int | None = Field(description="Roll calls in the chamber this Congress")
    positions: int
    votes_cast: int
    not_voting: int
    attendance_pct: float | None
    missed_vote_pct: float | None
    scoring_party: str | None = Field(
        default=None,
        description="Party letter the unity figures are scored against: the vote-record party, "
        "or the caucus for an Independent who caucuses with a party (ADR 0005)",
    )
    party_unity_pct: float | None = Field(
        description="Share of Yea/Nay votes matching the majority of the scoring party"
    )
    party_unity_cq_pct: float | None = Field(
        description="Same, on roll calls where Republican and Democratic majorities opposed"
    )


class MemberBio(BaseModel):
    birthday: dt.date | None
    age: int | None = Field(description="Whole years from birthday to today (UTC)")
    gender: str | None = Field(description="M or F as congress-legislators records it")


class TermHistoryItem(BaseModel):
    term_index: int = Field(description="1-based position in the source terms list")
    chamber: str
    congress: int
    end_congress: int
    start_date: dt.date
    end_date: dt.date
    state: str
    district: int | None
    senate_class: int | None
    party: str | None
    caucus: str | None
    how: str | None = Field(description="appointment or special-election when not a regular one")
    end_type: str | None = Field(description="Why the term ended early, when it did")


class ServiceRecord(BaseModel):
    first_term_start: dt.date = Field(description="Start of the first term ever served")
    serving_since: dt.date = Field(
        description="Start of the current unbroken run of terms (consecutive Congresses)"
    )
    term_number: int = Field(description="Terms served so far, this one included, both chambers")
    chamber_since: dt.date = Field(description="Start of the current unbroken run in this chamber")
    chamber_term_number: int = Field(description="Terms served in the current chamber")
    terms: list[TermHistoryItem]


class LeadershipRole(BaseModel):
    title: str
    chamber: str
    start_date: dt.date
    end_date: dt.date | None
    is_current: bool


class ActivityCounts(BaseModel):
    bills_sponsored: int
    bills_cosponsored: int
    committees: int
    chairmanships: int = Field(
        description="Chairs of full committees, joint included; subcommittees excluded"
    )


class MemberDetail(BaseModel):
    bioguide_id: str
    name: MemberName
    party: str | None
    caucus: str | None = Field(
        default=None, description="For Independents, the party they caucus with"
    )
    seat: Seat
    term: TermSpan
    bio: MemberBio
    service: ServiceRecord
    leadership: list[LeadershipRole] = Field(description="Every recorded role, newest first")
    photo_url: str | None
    ids: MemberIds
    votes: VoteStats
    activity: ActivityCounts
    sources: list[SourceRef]


class WeekBucket(BaseModel):
    week_start: dt.date
    vote: int = 0
    bill_sponsored: int = 0
    bill_cosponsored: int = 0
    committee_action: int = 0
    total: int = 0


class TimelineResponse(BaseModel):
    bioguide_id: str
    from_date: dt.date = Field(alias="from")
    to_date: dt.date = Field(alias="to")
    weeks: list[WeekBucket]
    sources: list[SourceRef]

    model_config = {"populate_by_name": True}


class FeedItem(BaseModel):
    event_key: str
    event_type: EventType
    congress: int
    event_at: dt.datetime
    event_date: dt.date
    headline: str
    detail: str | None
    detail_full: str | None = Field(
        default=None, description="Uncapped text when detail is summarised (en bloc votes)"
    )
    position: str | None
    chamber: str | None
    session: int | None
    roll_number: int | None
    bill_type: str | None
    bill_number: str | None
    bill_label: str | None = Field(
        default=None,
        description="Human bill form when the bill has a detail page on this site, else null",
    )
    policy_area: str | None = Field(
        default=None,
        description="Congress.gov policy area of the bill this event concerns. Null for a "
        "nomination vote, a procedural roll call, an amendment, and any bill the source has "
        "not assigned one",
    )
    url: str | None
    source_url: str


class FeedResponse(BaseModel):
    bioguide_id: str
    items: list[FeedItem]
    next_cursor: str | None = Field(description="Pass back as ?cursor= for the next page")
    sources: list[SourceRef]


class VoteItem(BaseModel):
    chamber: str
    session: int
    roll_number: int
    voted_at: dt.datetime | None
    vote_date: dt.date
    question: str | None
    result: str | None
    bill_type: str | None
    bill_number: str | None
    bill_title: str | None
    position: str
    position_raw: str
    yea_total: int
    nay_total: int
    not_voting_total: int
    source_url: str


class VotesResponse(BaseModel):
    bioguide_id: str
    items: list[VoteItem]
    sources: list[SourceRef]


class BillItem(BaseModel):
    congress: int
    bill_type: str
    bill_number: str
    kind: str
    title: str
    policy_area: str | None
    introduced_date: dt.date
    latest_action_date: dt.date | None
    latest_action_text: str | None
    congress_gov_url: str
    role: Role
    date: dt.date | None = Field(description="Introduction date for a sponsor, join date otherwise")
    is_original_cosponsor: bool | None
    withdrawn_date: dt.date | None


class BillsResponse(BaseModel):
    bioguide_id: str
    role: Role | None
    items: list[BillItem]
    sources: list[SourceRef]


class CommitteesResponse(BaseModel):
    bioguide_id: str
    items: list[CommitteeAssignment]
    sources: list[SourceRef]


class ContactResponse(BaseModel):
    bioguide_id: str
    website_url: str | None = Field(description="Official website")
    contact_form_url: str | None
    phone: str | None = Field(description="Washington office")
    fax: str | None
    office: str | None = Field(description="Building and room number")
    address: str | None = Field(description="Washington mailing address")
    rss_url: str | None
    sources: list[SourceRef]


StatementsMode = Literal["feed", "link", "none"]
StatementsLinkKind = Literal["press_page", "official_website"]


class StatementItem(BaseModel):
    guid: str = Field(description="The feed's own item id; not always a public URL")
    title: str
    published_at: dt.datetime
    published_date: dt.date = Field(description="Date in Eastern time")
    url: str = Field(description="The release on the office's own site")
    author: str | None
    categories: list[str]
    description: str | None = Field(description="The feed's excerpt, as published (may hold HTML)")
    content_html: str | None = Field(
        description="Full text as published (HTML), when the feed has it"
    )


class StatementsResponse(BaseModel):
    bioguide_id: str
    mode: StatementsMode = Field(
        description="feed: the office's own feed is ingested; link: the tab only links out; "
        "none: there is nowhere to link (no checked source, no website) (ADR 0015, ADR 0023)"
    )
    link_kind: StatementsLinkKind | None = Field(
        description="What press_url is: the office's press-release listing, or only its "
        "official website when no press listing was found"
    )
    label: str | None = Field(description="Host the statements come from, e.g. sanders.senate.gov")
    press_url: str | None = Field(description="Where the tab links to; see link_kind")
    feed_url: str | None
    total: int = Field(description="Statements held for the member; items may be fewer")
    newest_published_at: dt.datetime | None
    items: list[StatementItem] = Field(description="Newest first")
    sources: list[SourceRef]


StockTradesStatus = Literal["filed", "no_filings", "senate_unavailable"]
PtrFilingStatus = Literal["parsed", "scanned", "failed", "unread"]


class CommitteeOverlap(BaseModel):
    committee_thomas_id: str
    committee_name: str
    industry: str = Field(
        description="The industry under the narrow mapping (ADR 0032) that the company is in "
        "and the committee oversees"
    )


class StockTradeItem(BaseModel):
    doc_id: str = Field(
        description="The report the trade is printed on: the Clerk's DocID (House) or eFD's "
        "report UUID (Senate)"
    )
    row_number: int = Field(description="Position in that report's transaction table, from 1")
    trade_date: dt.date
    notification_date: dt.date | None = Field(
        description="When the member was notified of the trade; House reports only"
    )
    filing_date: dt.date
    days_to_file: int = Field(description="Filing date minus trade date")
    owner_code: str = Field(description="SELF, SP (spouse), DC (dependent child) or JT (joint)")
    owner_label: str
    asset_name: str
    ticker: str | None = Field(description="Read from the asset name when it holds one")
    asset_type_code: str
    asset_type_label: str
    transaction_type_code: str = Field(description="P, S, S (partial) or E as printed")
    transaction_type_label: str
    direction: str = Field(description="purchase, sale, exchange or other")
    amount_raw: str = Field(description="The disclosed band as printed, e.g. $1,001 - $15,000")
    amount_kind: Literal["band", "top_band", "exact"] = Field(
        description="band: a disclosed range; top_band: Over $50,000,000, no high end; "
        "exact: the filer entered one figure, so low equals high"
    )
    amount_low: float
    amount_high: float | None = Field(description="Null for the top band (Over $50,000,000)")
    filing_status: str | None
    subholding_of: str | None
    description: str | None
    location: str | None
    comments: str | None
    has_unmapped_code: bool = Field(description="A code no seed maps; shown by its raw code")
    company: str | None = Field(description="The SEC's name for the ticker's company (ADR 0032)")
    sic: int | None = Field(description="The company's SIC industry code, from the SEC")
    industry: str | None = Field(description="The SEC's description of that SIC code")
    overlaps: list[CommitteeOverlap] = Field(
        default_factory=list,
        description="Committees the member sat on that oversee the company's industry under "
        "the narrow mapping (ADR 0032). A note of overlap, not a finding.",
    )
    source_url: str = Field(description="The House PDF with #page=N, or the eFD report page")


class StockTradeFiling(BaseModel):
    doc_id: str
    year: int
    filing_date: dt.date
    status: PtrFilingStatus = Field(
        description="parsed: trades read; scanned: a paper form with no text layer, so no "
        "trades can be read; failed: text present but the table did not parse; "
        "unread: listed by eFD, not opened yet"
    )
    error: str | None
    pages: int | None
    amendment: int | None = Field(
        description="Senate: 0 for an original report, else its amendment number. House: null"
    )
    superseded_by: str | None = Field(
        description="The Senate amendment that replaced this report; its trades are not listed"
    )
    trades: int
    source: Literal["house_clerk_ptr", "senate_efd"]
    source_url: str = Field(description="The report PDF on the Clerk's site, or eFD's page")


class StockTradesSummary(BaseModel):
    filings: int
    filings_parsed: int
    filings_scanned: int
    filings_failed: int
    # Defaults to 0 so the site still builds from a snapshot taken before this column existed.
    filings_unread: int = Field(
        default=0, description="Listed by eFD, not opened yet; retried nightly"
    )
    latest_filing_date: dt.date | None
    trades: int
    purchases: int
    sales: int
    exchanges: int
    purchases_low: float = Field(description="Sum of the low ends of the purchase bands")
    purchases_high: float = Field(description="Sum of the high ends of the purchase bands")
    purchases_high_is_open: bool = Field(
        description="A purchase is in the top band, which has no high end: the high sum is a floor"
    )
    sales_low: float
    sales_high: float
    sales_high_is_open: bool
    first_trade_date: dt.date | None
    last_trade_date: dt.date | None


class StockTradesResponse(BaseModel):
    bioguide_id: str
    chamber: Literal["house", "senate"]
    status: StockTradesStatus = Field(
        description="filed: the member has Periodic Transaction Reports; no_filings: the "
        "Clerk (House) or eFD (Senate) lists none for the member; senate_unavailable: no "
        "complete eFD search has covered the senator yet, so nothing is known (ADR 0026)"
    )
    covers_from: dt.date = Field(description="First day of the tracked Congress")
    lookup_url: str = Field(description="The official search, for checking against the source")
    checked_at: dt.datetime | None = Field(
        description="When the source's list was last read for the member; null if never"
    )
    summary: StockTradesSummary
    filings: list[StockTradeFiling] = Field(description="Newest first")
    items: list[StockTradeItem] = Field(description="Newest trade first")
    sources: list[SourceRef]


AnnualDisclosuresStatus = Literal["filed", "no_filings", "unavailable"]


class AnnualDisclosureItem(BaseModel):
    doc_id: str = Field(description="The Clerk's DocID or eFD's report UUID")
    kind: Literal["annual", "amendment", "new_filer", "termination", "extension"] = Field(
        description="extension: a report due after an extension and not filed yet"
    )
    label: str = Field(description='As the site shows it, e.g. "Annual report for 2025"')
    covers_year: int | None = Field(description="Calendar year the report covers, when stated")
    filing_date: dt.date = Field(description="Filed, or for kind extension, the extension date")
    extended_on: dt.date | None = Field(
        description="An annual or new member report filed after an extension requested this day"
    )
    source: Literal["house_clerk", "senate_efd"]
    source_url: str = Field(description="The report (or the extension) at the source")


class AnnualAsset(BaseModel):
    row_label: str = Field(
        description='Senate: "1", or "1.1" for a holding in line 1. House: the line\'s position'
    )
    is_account: bool = Field(description="Holds other lines, which carry the values")
    held_in: str | None = Field(description="The account or plan the holding sits in")
    asset_name: str
    asset_notes: str | None = Field(description="Notes the report prints under the name")
    asset_category: str | None
    asset_subtype: str | None
    owner_label: str
    value_raw: str = Field(description="As printed, e.g. $15,001 - $50,000")
    value_kind: Literal[
        "band", "none", "top_band", "exact", "not_valued", "unascertainable", "other"
    ] = Field(description="other: written some other way; shown as printed, never totalled")
    value_low: float | None
    value_high: float | None
    income_type: str | None
    income_raw: str | None


class AnnualLiability(BaseModel):
    incurred: str | None
    owner_label: str
    liability_type: str
    rate: str | None
    amount_raw: str
    amount_low: float | None
    amount_high: float | None
    creditor: str
    comments: str | None


class AnnualIncome(BaseModel):
    owner_label: str | None = Field(
        description="Who was paid: Self, Spouse, Joint, Dependent child. Null for the House, "
        "which prints no owner (a spouse's income says so in its type)"
    )
    income_type: str = Field(description='As printed, e.g. "Salary", "Royalties", "Other"')
    income_detail: str | None = Field(description='Described by the filer, e.g. "Book advance"')
    payer: str
    payer_location: str | None
    amount_raw: str = Field(
        description='As printed: "$193,400.00"; Senate "> $1,000" for a spouse; House "N/A"'
    )
    amount_kind: Literal["exact", "over", "not_stated", "other"] = Field(
        description="not_stated: a House source listed without its amount; other: written some "
        "other way, shown as printed"
    )
    amount_low: float | None
    amount_high: float | None = Field(description="Null unless the amount is exact")
    amount_period: str | None = Field(
        description='House new member reports: "Current year to filing" or "Preceding year"'
    )
    comments: str | None


class AnnualPosition(BaseModel):
    position_dates: str | None = Field(description='As printed, e.g. "Mar 2008 to present"')
    is_current: bool | None = Field(
        description='The dates run "to present"; null for the House, which prints no dates'
    )
    position_held: str
    entity: str
    entity_location: str | None
    entity_type: str | None
    comments: str | None


class AnnualAgreement(BaseModel):
    agreement_date: str | None = Field(description='As printed, e.g. "Aug 2020"')
    parties: str
    parties_location: str | None
    agreement_type: str | None = Field(description="Null for the House, which prints none")
    terms: str | None
    comments: str | None


class AnnualGift(BaseModel):
    gift_date: dt.date | None = Field(description="Null for the House, which prints none")
    owner_label: str | None = Field(description="Who received it; null for the House")
    gift: str
    value_raw: str
    value: float
    giver: str
    giver_location: str | None
    comments: str | None


class AnnualTravel(BaseModel):
    departed: dt.date
    returned: dt.date
    travelers: str | None = Field(description="Null for the House, which prints none")
    travel_type: str | None
    itinerary: str | None
    reimbursed_for: str | None
    sponsor: str = Field(description="Who paid")
    sponsor_location: str | None
    days_at_own_expense: int | None = Field(description="House only")
    comments: str | None


class AnnualNetWorth(BaseModel):
    covers_year: int
    doc_id: str
    label: str = Field(description='The report it comes from, e.g. "Annual report for 2025"')
    filing_date: dt.date
    holdings: int = Field(description="Asset lines with a value (accounts excluded)")
    unascertainable: int = Field(description="Asset lines the filer could not value")
    assets_low: float
    assets_high: float
    assets_high_is_open: bool
    liabilities: int
    liabilities_low: float
    liabilities_high: float
    liabilities_high_is_open: bool
    net_low: float | None = Field(description="Assets low minus liabilities high")
    net_high: float | None = Field(description="Assets high minus liabilities low")
    source_url: str
    assets: list[AnnualAsset] = Field(description="In the report's order")
    liabilities_list: list[AnnualLiability] = Field(description="In the report's order")
    # ADR 0030, ADR 0031: the rest of the report. Null where the report has not been read that
    # far; an empty list where it was read and the filer reported none.
    income: list[AnnualIncome] | None = Field(
        description="Earned and non-investment income, in the report's order"
    )
    positions: list[AnnualPosition] | None = Field(description="Outside positions held")
    agreements: list[AnnualAgreement] | None = Field(
        description="Agreements and arrangements (royalties, pensions, future employment)"
    )
    gifts: list[AnnualGift] | None
    travel: list[AnnualTravel] | None = Field(description="Travel paid for by someone else")


class AnnualDisclosuresResponse(BaseModel):
    bioguide_id: str
    chamber: Literal["house", "senate"]
    status: AnnualDisclosuresStatus = Field(
        description="filed: reports are listed; no_filings: the office lists none since the "
        "Congress began; unavailable: the chamber's listing has never been read (ADR 0027)"
    )
    covers_from: dt.date = Field(description="First day of the tracked Congress")
    lookup_url: str = Field(description="The official search, for checking against the source")
    checked_at: dt.datetime | None = Field(description="Last successful read of the listing")
    items: list[AnnualDisclosureItem] = Field(description="Newest filing first")
    latest: AnnualNetWorth | None = Field(
        description="What the newest read report adds up to (ADR 0028); null until one is read"
    )
    years: list[AnnualNetWorth] = Field(
        default_factory=list,
        description="Every read report, one per year, newest first; the first is `latest`",
    )
    sources: list[SourceRef]


class KeyDate(BaseModel):
    date: dt.date
    label: str
    kind: str
    scope: str
    scope_value: str | None
    note: str | None
    source_url: str


class KeyDatesResponse(BaseModel):
    bioguide_id: str
    items: list[KeyDate]
    sources: list[SourceRef]


FundraisingStatus = Literal["filed", "no_filings", "no_committee", "no_candidate"]


class FecCandidateRef(BaseModel):
    candidate_id: str
    name: str | None
    fec_url: str = Field(description="Public candidate page, two-year totals for the cycle")


class FecCommitteeRef(BaseModel):
    committee_id: str
    name: str | None
    fec_url: str = Field(description="Public committee page for the cycle")


class FundraisingCoverage(BaseModel):
    start_date: dt.date
    end_date: dt.date = Field(description="Through date of the latest report summed in")
    last_report_type: str | None = Field(description="e.g. JULY QUARTERLY, PRE-PRIMARY")
    last_report_year: int | None


class FundraisingTotals(BaseModel):
    raised: float = Field(description="Total receipts for the cycle")
    spent: float = Field(description="Total disbursements for the cycle")
    cash_on_hand: float = Field(description="At the end of the latest report")
    debts: float = Field(description="Debts owed by the committee at the end of the latest report")


class ReceiptSource(BaseModel):
    amount: float
    pct: float | None = Field(description="Share of total receipts, from the mart")


class ReceiptBreakdown(BaseModel):
    individual_small: ReceiptSource = Field(description="Individuals, $200 or less (unitemized)")
    individual_large: ReceiptSource = Field(description="Individuals, over $200 (itemized)")
    individual: ReceiptSource = Field(description="All individual contributions")
    pac: ReceiptSource = Field(description="Other political committees")
    party: ReceiptSource = Field(description="Party committees")
    self_funding: ReceiptSource = Field(description="Candidate contributions plus candidate loans")
    transfers: ReceiptSource = Field(description="Transfers from other authorized committees")
    other: ReceiptSource = Field(description="Offsets, other receipts, other loans (residual)")


class FundraisingResponse(BaseModel):
    bioguide_id: str
    cycle: int = Field(description="Two-year election cycle, e.g. 2026 for 2025-2026")
    status: FundraisingStatus = Field(
        description="filed, or how far the chain candidate -> principal committee -> totals got"
    )
    candidate: FecCandidateRef | None
    committee: FecCommitteeRef | None = Field(description="Principal campaign committee")
    coverage: FundraisingCoverage | None
    totals: FundraisingTotals | None
    receipts: ReceiptBreakdown | None
    small_donor_pct: float | None = Field(
        description="Individual contributions of $200 or less as a share of total receipts"
    )
    small_donor_of_individual_pct: float | None = Field(
        description="Same, as a share of individual contributions only"
    )
    sources: list[SourceRef]


class MapCounty(BaseModel):
    geoid: str = Field(description="Census county GEOID (state + county FIPS)")
    name: str = Field(description="Name and type as Census gives it, e.g. Milwaukee County")
    d: str = Field(description="SVG path data in the view's frame; drawn with fill-rule evenodd")


class MapView(BaseModel):
    key: Literal["district", "state"]
    width: float = Field(
        description="Frame width in SVG user units; the viewBox is 0 0 width height"
    )
    height: float
    outline: str = Field(description="SVG path data of the shape this view is about")
    counties: list[MapCounty] = Field(
        description="County lines; in the district view clipped to the district"
    )
    district: str | None = Field(
        description="State view only: the member's district in this frame, null when the district "
        "is the whole state or has no map"
    )


class ConstituencyMap(BaseModel):
    views: list[MapView] = Field(description="First is the default; a House member has two")


class Estimate(BaseModel):
    value: float | None = Field(
        description="The ACS estimate; null when Census could not compute it"
    )
    margin: float | None = Field(description="Margin of error at 90 percent confidence")


class RaceShare(BaseModel):
    key: Literal[
        "white", "black", "native", "asian", "pacific", "other", "multiple", "hispanic"
    ] = Field(description="B03002 category; every one but hispanic is non-Hispanic")
    pct: float | None = Field(description="Share of the population, percent")


class ConstituencyDemographics(BaseModel):
    acs_year: int = Field(description="Last year of the 5-year estimates: 2024 is 2020-2024")
    period: str = Field(description="For example 2020-2024")
    name: str = Field(description="The Census's name for the geography")
    population: Estimate
    median_age: Estimate
    median_household_income: Estimate = Field(description="In dollars of the last year")
    households: Estimate
    bachelors_or_higher_pct: Estimate = Field(description="Of people 25 and over")
    high_school_or_higher_pct: Estimate = Field(description="Of people 25 and over")
    unemployment_pct: Estimate = Field(description="Of the civilian labor force")
    poverty_pct: Estimate = Field(description="Of all people")
    race: list[RaceShare] = Field(description="Sums to 100; the shares carry no margin of error")


class ConstituencyResponse(BaseModel):
    bioguide_id: str
    chamber: Literal["house", "senate"]
    label: str | None = Field(
        description="Wisconsin, WI-1, AK (At Large); null with no constituency row"
    )
    congress: int | None = Field(description="The Congress whose district lines the data uses")
    district: int | None = Field(description="Null for a senator; 0 at large")
    map: ConstituencyMap | None = Field(
        description="Null until the Census boundary files are loaded"
    )
    demographics: ConstituencyDemographics | None = Field(
        description="Null until the ACS release for this Congress's lines is loaded"
    )
    sources: list[SourceRef]
