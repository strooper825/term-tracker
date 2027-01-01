# 0039. The majority line follows the filled seats

Date: 2027-01-01
Status: Accepted. Replaces the fixed threshold in ADR 0012 and ADR 0014.

## Context

ADR 0012 held the majority threshold at chamber seats / 2 + 1 however many seats were vacant. With
four House vacancies the overview page still said 218, though more than half of the 431 members is
216, and the owner reported that the line does not move.

## Decision

`mart.chamber_majority.majority_threshold` is counted from the filled seats in both chambers:
`seated / 2 + 1`, or half the filled seats, rounded up, for the Vice President's party in the
Senate (ADR 0014). `majority_pct` is still a share of all the chamber's seats, because the bar draws
the vacant ones too.

## Consequences

- The line moves with the nightly as seats empty and fill. A full chamber still reads 218 and 50.
- A member congress-legislators is late to add counts as a vacancy (ADR 0036), so the line can dip
  for a few days at the start of a Congress.
- The States section is unchanged: it counts a majority of all a chamber's seats, vacant included.
