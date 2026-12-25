# 0036. Chamber composition is counted from the seats on the homepage map

Date: 2026-12-25
Status: Accepted. Replaces the hand-maintained seed of ADR 0012; its other rules stand.

## Context

ADR 0012 typed the party split of `/congress` into a seed, because the mart held only the tracked
members and no source lists vacancies. ADR 0022 then added `mart.seat`, everyone who holds a seat,
for the homepage map. The seed was last edited on 2026-09-19, and by 2026-12-24 the two pages
disagreed: `/congress` said House 218 R, 214 D, 1 I, 2 vacant and Senate 53 R, 45 D, 2 I, while the
map held House 217 R, 213 D, 1 I and Senate 52 R, 46 D, 2 I.

## Decision

- `mart.chamber_composition` counts `mart.seat`, without the six non-voting seats. Vacancies are
  435 or 100 less the seats held.
- Independents keep the caucus congress-legislators records, one row per caucus.
- "As of" is the day the member list was read. The page links to Methodology,
  which credits congress-legislators (moved off the page on 2026-12-25 at the owner's request).
- The seed, its dbt vars and the drift test `assert_composition_matches_legislators` are gone:
  there is no second copy to drift. The seat-total test still fails the build.
- `senate_vp_party` (ADR 0014) stays a dbt var. The member list does not hold the Vice President.

## Consequences

- The counts follow each nightly, so the switch to a new Congress needs no edit for them.
- The page is as current as congress-legislators. A member it is late to add shows as a vacancy,
  on the map and on `/congress` alike, which will be visible for the first days of a Congress.
