-- Holds the deploy when more than max_vacant_seats of the 535 voting seats have no holder
-- (ADR 0038). A member congress-legislators has not recorded yet is drawn as a vacancy, so in the
-- first days of a Congress a late list would show filled seats as empty. Real vacancies are few:
-- four on 2026-12-25. assert_tracked_members_seated does not cover this, as a new member missing
-- from the list is missing from the mart too.
--
-- raw.legislator keeps everyone it has ever seen, so its size tells a real database, however
-- short tonight's list, from CI's empty one and the fixtures' seven members.
select
    chamber,
    vacant,
    congress_vacant
from {{ ref('chamber_majority') }}
where congress_vacant > {{ var('max_vacant_seats') }}
    and (select count(*) from {{ source('raw', 'legislator') }}) > 100
