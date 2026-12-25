# 0038. Failures reach the owner, and a short member list holds the update

Date: 2026-12-25
Status: Accepted

## Context
Every nightly from 2026-12-08 to 12-21 failed to publish and the live site stayed at the data of
December 7. The nightly opened an issue, but assigned it to no one. A job that hits its time limit
is "cancelled", not "failure", so the nightly of 12-20 reported nothing; neither did two publishes
of 11-17 that ran on their own, and nothing would notice a nightly that never starts.

Separately, a member congress-legislators has not recorded yet is drawn as a vacant seat, which
would show filled seats as empty in the first days of the 120th Congress.

## Decision
- `alerts.yml` runs after each nightly, publish and archive on main, and replaces the failure
  steps in `ingest.yml`. A failure or time-out opens an issue assigned to the repository's owner,
  saying what failed and how old the live data is; each further failure comments; a success closes
  it. Only names of sources and checks are copied from the logs, as issues are public.
- Once a day it reads the data date in the footer of the live
  site's `/congress` page and opens an issue when that is over
  48 hours old. The nightly's start drifts by many hours, so a shorter limit would raise false
  alarms.
- `assert_few_seats_vacant` fails the build, and so holds the deploy, when more than 10 voting
  seats are vacant (`max_vacant_seats` in `dbt_project.yml`).

## Consequences
- Whether an assigned issue also sends an email is set in the owner's GitHub notification settings.
- The daily check runs on GitHub's scheduler too, so it does not cover an outage of that.
- Branch runs no longer open issues.
- The switch to the 120th publishes only once at most 10 seats lack a recorded holder. If more are
  truly vacant, raise `max_vacant_seats`.
- If the live site gets its own address, set the repository variable `SITE_URL` to its
  `/congress` page: only some pages carry the data date.
