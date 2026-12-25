-- The status must agree with which columns are populated, and no total may be negative. Whether
-- the FEC's own figures add up is assert_member_fundraising_adds_up, a warning.
select *
from {{ ref('member_fundraising') }}
where (status = 'filed') <> (raised is not null)
    or (status in ('filed', 'no_filings')) <> (committee_id is not null)
    or (status <> 'no_candidate') <> (candidate_id is not null)
    or (status = 'filed' and (
        small_donor_pct <> individual_small_pct
        or raised < 0 or spent < 0 or cash_on_hand < 0 or debts < 0
    ))
