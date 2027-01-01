-- One row per chamber: seats, seated and vacant, the majority threshold, and who leads (ADR 0012).
-- Independents count with the party they caucus with, the same rule ADR 0005 uses for party
-- unity. The threshold is more than half of the filled seats, seated / 2 + 1, so it moves as seats
-- empty and fill: 218 of 435, 216 of 431 (ADR 0039). The Senate is the exception (ADR 0014): the
-- Vice President votes only to break a tie, so the party that holds the office controls the chamber
-- with half the filled seats (50 of 100) while the other party needs 51. With an odd number filled
-- there is no tie, and half rounds up. The Vice President's party is the dbt var senate_vp_party,
-- which is maintained by hand.
{% set threshold %}
    case
        when chamber = 'senate'
            and (
                ('{{ var("senate_vp_party") }}' = 'republican' and republican_caucus > democratic_caucus)
                or ('{{ var("senate_vp_party") }}' = 'democratic' and democratic_caucus > republican_caucus)
            )
            then (seated + 1) / 2
        else seated / 2 + 1
    end
{% endset %}
with seated as (
    select
        chamber,
        sum(seats) as chamber_seats,
        coalesce(sum(seats) filter (where party_group <> 'vacant'), 0) as seated,
        sum(seats) filter (where party_group = 'vacant') as vacant,
        coalesce(sum(seats) filter (
            where party_group = 'republican'
                or (party_group = 'independent' and caucus_with = 'republican')
        ), 0) as republican_caucus,
        coalesce(sum(seats) filter (
            where party_group = 'democratic'
                or (party_group = 'independent' and caucus_with = 'democratic')
        ), 0) as democratic_caucus,
        max(source_url) as source_url,
        max(fetched_at) as fetched_at,
        max(as_of) as as_of
    from {{ ref('chamber_composition') }}
    group by chamber
)

select
    chamber,
    chamber_seats,
    seated,
    coalesce(vacant, 0) as vacant,
    -- the whole Congress, repeated on both rows so the page reads "533 of 535 seated" from a column
    sum(chamber_seats) over () as congress_seats,
    sum(seated) over () as congress_seated,
    sum(coalesce(vacant, 0)) over () as congress_vacant,
    {{ threshold }} as majority_threshold,
    -- Senate only: the Vice President's party letter, who breaks ties
    case when chamber = 'senate' then upper(left('{{ var("senate_vp_party") }}', 1)) end as tiebreak_letter,
    -- where the majority line falls along the bar, which spans all the chamber's seats, vacant included
    round(100.0 * ({{ threshold }}) / chamber_seats, 2) as majority_pct,
    republican_caucus,
    democratic_caucus,
    case
        when republican_caucus > democratic_caucus then 'republican'
        when democratic_caucus > republican_caucus then 'democratic'
    end as majority_party,
    case
        when republican_caucus > democratic_caucus then 'R'
        when democratic_caucus > republican_caucus then 'D'
    end as majority_letter,
    abs(republican_caucus - democratic_caucus) as majority_margin,
    'legislators' as source,
    source_url,
    fetched_at,
    as_of
from seated
