-- The party split of the 435 House and 100 Senate seats, one row per chamber, party group and
-- caucus with seats (ADR 0036). Counted from mart.seat, the rows behind the homepage map, so the
-- two pages cannot disagree. Delegates and the Resident Commissioner are not among the 435 and
-- are left out. A vacant seat has no row in mart.seat, so vacancies are the chamber's size less
-- the seats held.
-- seat_pct is the group's share of the chamber's seats, which is what the page draws the
-- stacked bar's segment width from. A group with no seats (no Senate vacancies) has no row.
with sizes (chamber, chamber_seats) as (values ('house', 435), ('senate', 100)),

held as (
    select
        chamber,
        case party
            when 'Republican' then 'republican'
            when 'Democrat' then 'democratic'
            else 'independent'
        end as party_group,
        -- only an independent caucuses with a party other than their own
        case
            when party in ('Republican', 'Democrat') then null
            when caucus = 'Republican' then 'republican'
            when caucus = 'Democrat' then 'democratic'
        end as caucus_with,
        fetched_at
    from {{ ref('seat') }}
    where state_abbr not in ('AS', 'DC', 'GU', 'MP', 'PR', 'VI')
),

counted as (
    select chamber, party_group, caucus_with, count(*)::int as seats
    from held
    group by 1, 2, 3

    union all

    select s.chamber, 'vacant', null, (s.chamber_seats - count(h.chamber))::int
    from sizes as s
    left join held as h on h.chamber = s.chamber
    group by s.chamber, s.chamber_seats
),

snapshot as (
    select max(fetched_at) as fetched_at from held
)

select
    c.chamber,
    c.party_group,
    case c.party_group
        when 'republican' then 'Republican'
        when 'democratic' then 'Democratic'
        when 'independent' then 'Independent'
        when 'vacant' then 'Vacant'
    end as party_label,
    c.seats,
    s.chamber_seats,
    round(100.0 * c.seats / s.chamber_seats, 2) as seat_pct,
    c.caucus_with,
    case c.party_group
        when 'republican' then 1
        when 'democratic' then 2
        when 'independent' then 3
        when 'vacant' then 4
    end as sort_order,
    'legislators' as source,
    'https://github.com/unitedstates/congress-legislators' as source_url,
    snapshot.fetched_at,
    (snapshot.fetched_at at time zone 'UTC')::date as as_of
from counted as c
inner join sizes as s on s.chamber = c.chamber
cross join snapshot
where c.seats > 0
