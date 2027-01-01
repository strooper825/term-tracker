# Moving to a new Congress

How to archive the Congress that is ending and put the live site on the next one. Written for
the 119th to 120th change in January 2027 (ADR 0021); the same steps apply every two years.

Rehearsed on 2026-11-09 against a copy of the local database: the mart for the 120th builds
empty and passes its tests, the API answers every endpoint, and the site builds. Not rehearsed:
anything that runs only in GitHub Actions (the archive deploy, the database dump) and anything
that needs data that does not exist yet (120th terms, 120th district files).

Rehearsed again on 2027-01-01 with congress-legislators' files as they stood on January 3, 2025,
its first evening with the new members, and with a made-up 120th list on top of the 119th's rows.
On that first day expect: no committee assignments (the 2025 ones came from January 17), no
votes, bills or 2028 fundraising reports, no website for new members, no Senate vote positions
for new senators until their Senate id is added, and a missing birthday or two.

## Before the old Congress ends

1. **Create the archive's Vercel project** (for example `term-tracker-119`) in the same team as
   the live one, with no Git connection, and add its id as the repository secret
   `VERCEL_ARCHIVE_PROJECT_ID`. Its production address is where the archive will live for good.
2. **Plan for the roster.** Term follows all of Congress, so `python -m ingest.roster` writes it
   in step 6. A new member needs no row in `dbt/seeds/statement_sources.csv`: without one the
   page links out to their website.
3. **Check the nightly is healthy**, and whether any source is still marked unavailable
   (ADR 0020). An archive taken while senate.gov is refusing the runner freezes Senate votes at
   the last date they were read. If that is not acceptable, the Senate votes have to be loaded
   from somewhere senate.gov serves before step 4.

## Archive day (January 3 to 5)

The old Congress ends at noon Eastern on January 3. congress-legislators replaces its committee
and leadership files with the new Congress's soon after, and the nightly overwrites those rows,
so the archive should be built from the last nightly that ran before that happened.

4. **Disable the schedule** of `ingest.yml` once that nightly has finished, so nothing changes
   under the archive.
5. **Dispatch `archive.yml` on `main`** with `archive_congress` = `119` and `archive_live_url` =
   the live site's address. Leave `archive_states_as_of` at `2026-11-02` (ADR 0035): the archive's
   States section then describes each state as it stood the day before the 2026 elections, the
   legislatures that served alongside the 119th, while the live site keeps showing today. The
   run rebuilds the mart on the database for that day; the next ingest rebuilds it for today. Do
   not start it while `ingest.yml` is running. It builds the site with the archive banner,
   deploys it to the archive project, and attaches `term-tracker-119.dump` to the release
   `archive-119`. It stops without deploying if the mart is not the 119th. It can be run again:
   each run replaces the last. Open the archive and check a senator, a representative, a bill,
   `/congress`, and that `/states` says "As of Nov 2, 2026". The live site is not touched.

## Switching the live site (planned for January 6)

6. **One pull request:**
   - `current_congress` to `120` in `api/config.py` and `dbt/dbt_project.yml` (a test fails if
     they differ). The dates and the FEC cycle follow from the number.
   - `dbt/seeds/tracked_members.csv` and `statement_sources.csv`: run `python -m ingest.roster`
     with `current_congress` already changed. It writes everyone with a term in the new Congress,
     drops the statement sources of who left, and prints both lists. It refuses, and writes
     nothing, until congress-legislators has recorded the swearing-in.
   - Nothing for the party counts on `/congress`: they are counted from the member list (ADR
     0036). A member congress-legislators has not recorded yet shows as a vacancy.
   - `senate_vp_party` in `dbt_project.yml` only if the Vice President changed.
   - Nothing for the States section: the live site always shows today (ADR 0035). Open States records most new legislators within a few weeks of their
     swearing-in; until then a seat whose new holder is missing shows as vacant, and a state
     whose new governor is missing says so (warning `assert_state_governors_recorded`).
   - `dbt/seeds/key_dates.csv`: the new Congress's convening and end, and the next general
     election.
   - `dbt/seeds/election_dates.csv`: the 2028 rows for all 50 states (filing deadline, primary,
     runoff). The mart shows only the current cycle's rows, so until they are added the member
     pages list no state dates. The FEC and most states had published no 2028 calendar by
     November 2026: fill each state from its statutory rule with `basis` `projected`, and move
     a row to `official` when the state or the FEC publishes it (ADR 0023; the owner decided on
     2026-11-15 to add 2028 here, not before).
   - `site/public/maps/national.json`: `python -m ingest.national_map` redraws the homepage map.
     Until the cartographic `cd120` file exists it takes the new districts from TIGER/Line
     (`TIGER_DISTRICTS` in that file).
   - `ingest/census.py` and `api/config.py`: add the 120th to `GEOGRAPHY_CONGRESS` and move
     `census_geography_year` only when Census has published the `cd120` boundary file, and the
     same for ACS. Until then the Constituency tab says the data is not published, by design
     (ADR 0016).
7. **Merge, set the repository variable `ARCHIVES`** to `119=<archive address>`, re-enable the
   schedule and dispatch `ingest.yml`. The build fails on `assert_tracked_members_seated` for as
   long as any tracked member has no term in the new Congress, and a failed build does not
   deploy, so the live site keeps showing the last 119th build until it passes. If it names
   members who were sworn in, congress-legislators has not recorded them yet: wait for the next
   nightly. `assert_few_seats_vacant` holds it the same way while more than 10 seats have no
   recorded holder (ADR 0038). If it names someone who left Congress, the roster is wrong: fix the seed.
8. **Check the first 120th deploy:** the header says 120th, the footer links to the archive,
   members show zero or few votes, and `/bills/0/none/0` or real bill pages exist.

## Afterwards

- In `full` mode the first nightly of the new Congress re-reads every tracked member's bill
  lists, which is the long case for the Congress.gov rate limit. In `incremental` mode
  (ADR 0023) the watermark is kept per Congress, so the first night reads the new Congress's
  whole list, which is short, and there is no backlog.
- Deployment size starts again near zero and grows with the new Congress's bill pages.
- The old Congress's rows stay in `raw`. Remove them only after confirming the dump restores.
- Links from elsewhere to a 119th bill on the live site no longer resolve; the same path exists
  on the archive.

## The election maps (ADR 0024)

Before the first nightly of the new Congress, while the seat data still describes the old one:

1. Write the outgoing Senate map's holders into its file, from `site/`, with the API running
   against the mart: `API_BASE_URL=http://127.0.0.1:8000 node scripts/freeze-election-holders.mjs 2026 senate`.
   Commit the changed file. Without this the 2026 map would show the new senators as the ones
   who held the seats going in.
2. Once every race of the cycle is called, tick "Archived" on each of its maps at `/admin`.
