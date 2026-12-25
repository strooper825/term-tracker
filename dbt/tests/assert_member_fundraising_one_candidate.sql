-- At most one FEC candidate id per tracked member is the latest (election, then filing) for the
-- chamber of the latest term; the loader stops on a tie (ingest/sources/fec.py), and this
-- catches the same case in the mart.
with latest_term as (
    select distinct on (bioguide_id) bioguide_id, chamber
    from {{ ref('term') }}
    order by bioguide_id, start_date desc
),

ranked as (
    select
        cand.bioguide_id,
        rank() over (
            partition by cand.bioguide_id
            order by coalesce(cand.active_through, 0) desc, cand.last_file_date desc nulls last
        ) as recency
    from {{ ref('stg_fec_candidates') }} as cand
    inner join latest_term as t on t.bioguide_id = cand.bioguide_id
    where cand.office = case t.chamber when 'house' then 'H' else 'S' end
)

select bioguide_id, count(*) as candidates
from ranked
where recency = 1
group by 1
having count(*) > 1
