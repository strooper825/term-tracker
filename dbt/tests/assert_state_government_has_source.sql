-- Every state's government row names its source, also when no governor is recorded (ADR 0035): the
-- API requires one, and a null failed every states page from 2026-12-08. A database with no Open
-- States people loaded, as in CI's empty build, has no source to name and is left out.
select state, source_url, fetched_at
from {{ ref('state_government') }}
where (source_url is null or fetched_at is null)
    and exists (select 1 from {{ ref('stg_state_people') }})
