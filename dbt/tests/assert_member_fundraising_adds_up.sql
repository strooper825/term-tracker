{{ config(severity='warn') }}
-- The receipt sources should partition total receipts (`other` is the residual) and the shares
-- add up to 100. A warning, not a failure: some committees file summary pages whose lines come
-- to more than their own total (four of 537 members on 2026-12-25, one of them by $774,000),
-- and the panel shows what the FEC publishes.
select
    bioguide_id, raised, individual_small, individual_large, individual_total, pac, party,
    self_funding, transfers, other
from {{ ref('member_fundraising') }}
where status = 'filed' and (
    other < -0.01
    or abs(
        coalesce(individual_small_pct, 0) + coalesce(individual_large_pct, 0)
        + coalesce(pac_pct, 0) + coalesce(party_pct, 0) + coalesce(self_funding_pct, 0)
        + coalesce(transfers_pct, 0) + coalesce(other_pct, 0) - 100
    ) > 0.1
    or abs(coalesce(individual_pct, 0) - coalesce(individual_small_pct, 0)
        - coalesce(individual_large_pct, 0)) > 0.02
)
