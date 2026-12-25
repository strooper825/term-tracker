-- One row per tracked member: what the Stock trades tab says (ADR 0018, ADR 0026).
--   senate_unavailable  a senator no complete eFD search has covered yet (eFD never answered, or
--                       not since they were added) and with no House report either: the tab says
--                       so instead of "none filed"
--   no_filings          a member the Clerk index (House) or the eFD search (Senate) lists no
--                       PTR for since the Congress began
--   filed               a member with at least one PTR; `filings_scanned` counts paper forms
--                       whose trades cannot be read, `filings_failed` those that did not parse,
--                       `filings_unread` those eFD lists that have not been opened yet.
--                       A Senate report an amendment replaced is counted as a filing, but its
--                       trades are not: the amendment's are.
-- Every figure the tab shows is a column here. The value totals add the ends of each trade
-- disclosed band, so `*_low` is the least the trades could have been worth and `*_high` the most;
-- `*_high_is_open` says a top-band trade ("Over $50,000,000") has no upper end, which makes the
-- high total a floor for the high end, not a ceiling. `lookup_url` is the official search for
-- checking the tab against the source. `checked_at` is when the source's list was
-- last read for the member: the last successful house_ptr run, or the last complete eFD search
-- that covered the senator (null when none has).
with latest_term as (
    select distinct on (bioguide_id) bioguide_id, chamber
    from {{ ref('term') }}
    order by bioguide_id, start_date desc
),

filings as (
    select
        bioguide_id,
        count(*)::int as filings,
        count(*) filter (where status = 'parsed')::int as filings_parsed,
        count(*) filter (where status = 'scanned')::int as filings_scanned,
        count(*) filter (where status = 'failed')::int as filings_failed,
        count(*) filter (where status = 'unread')::int as filings_unread,
        max(filing_date) as latest_filing_date,
        max(fetched_at) as fetched_at
    from {{ ref('stock_trade_filing') }}
    group by 1
),

trades as (
    select
        bioguide_id,
        count(*)::int as trades,
        count(*) filter (where direction = 'purchase')::int as purchases,
        count(*) filter (where direction = 'sale')::int as sales,
        count(*) filter (where direction = 'exchange')::int as exchanges,
        coalesce(sum(amount_low) filter (where direction = 'purchase'), 0) as purchases_low,
        coalesce(sum(amount_high) filter (where direction = 'purchase'), 0) as purchases_high,
        coalesce(bool_or(amount_high is null) filter (where direction = 'purchase'), false) as purchases_high_is_open,
        coalesce(sum(amount_low) filter (where direction = 'sale'), 0) as sales_low,
        coalesce(sum(amount_high) filter (where direction = 'sale'), 0) as sales_high,
        coalesce(bool_or(amount_high is null) filter (where direction = 'sale'), false) as sales_high_is_open,
        min(trade_date) as first_trade_date,
        max(trade_date) as last_trade_date
    from {{ ref('stock_trade') }}
    group by 1
),

checked as (
    select
        lt.bioguide_id,
        case lt.chamber when 'senate' then s.fetched_at else h.at end as at
    from latest_term as lt
    left join {{ source('raw', 'senate_ptr_search') }} as s on s.bioguide_id = lt.bioguide_id
    cross join (
        select max(finished_at) as at
        from {{ source('meta', 'ingest_run') }}
        where source = 'house_ptr' and status = 'success'
    ) as h
)

select
    m.bioguide_id,
    lt.chamber,
    case
        when f.filings > 0 then 'filed'
        when lt.chamber = 'senate' and c.at is null then 'senate_unavailable'
        else 'no_filings'
    end as status,
    coalesce(f.filings, 0) as filings,
    coalesce(f.filings_parsed, 0) as filings_parsed,
    coalesce(f.filings_scanned, 0) as filings_scanned,
    coalesce(f.filings_failed, 0) as filings_failed,
    coalesce(f.filings_unread, 0) as filings_unread,
    f.latest_filing_date,
    coalesce(t.trades, 0) as trades,
    coalesce(t.purchases, 0) as purchases,
    coalesce(t.sales, 0) as sales,
    coalesce(t.exchanges, 0) as exchanges,
    coalesce(t.purchases_low, 0) as purchases_low,
    coalesce(t.purchases_high, 0) as purchases_high,
    coalesce(t.purchases_high_is_open, false) as purchases_high_is_open,
    coalesce(t.sales_low, 0) as sales_low,
    coalesce(t.sales_high, 0) as sales_high,
    coalesce(t.sales_high_is_open, false) as sales_high_is_open,
    t.first_trade_date,
    t.last_trade_date,
    {{ congress_start_date() }} as covers_from,
    case lt.chamber
        when 'senate' then 'https://efdsearch.senate.gov/search/'
        else 'https://disclosures-clerk.house.gov/FinancialDisclosure'
    end as lookup_url,
    case lt.chamber when 'senate' then 'senate_efd' else 'house_clerk_ptr' end as source,
    case lt.chamber
        when 'senate' then 'https://efdsearch.senate.gov/search/'
        else 'https://disclosures-clerk.house.gov/FinancialDisclosure'
    end as source_url,
    coalesce(f.fetched_at, c.at, now()) as fetched_at,
    c.at as checked_at
from {{ ref('member') }} as m
inner join latest_term as lt on lt.bioguide_id = m.bioguide_id
left join filings as f on f.bioguide_id = m.bioguide_id
left join trades as t on t.bioguide_id = m.bioguide_id
left join checked as c on c.bioguide_id = m.bioguide_id
