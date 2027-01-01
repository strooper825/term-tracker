-- One row per (committee or subcommittee, member) unnested from raw.committee_membership.
--
-- raw keeps a row for every committee it has ever seen, and congress-legislators empties the
-- membership file when a new Congress begins (it took until mid-January in 2025 to refill). So
-- only rows from the newest load count, or last Congress's assignments would pass for this
-- one's. The newest load is read from raw.legislator, which the same run always fills: an empty
-- membership file leaves no row here to date it by.
select
    c.committee_id,
    m.value ->> 'bioguide' as bioguide_id,
    m.value ->> 'name' as member_name,
    m.value ->> 'party' as party,
    (m.value ->> 'rank')::int as rank,
    m.value ->> 'title' as title,
    'legislators' as source,
    c.source_url,
    c.fetched_at
from {{ source('raw', 'committee_membership') }} as c
cross join lateral jsonb_array_elements(c.payload) as m (value)
where c.fetched_at = (select max(l.fetched_at) from {{ source('raw', 'legislator') }} as l)
