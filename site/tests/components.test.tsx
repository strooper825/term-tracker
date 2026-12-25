import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemberDashboard } from '@/components/MemberDashboard';
import { MembersIndex } from '@/components/MembersIndex';
import { RollCallVotes } from '@/components/RollCallVotes';
import {
  buildCommitteeRows,
  buildElection,
  buildFundraising,
  buildHeader,
  buildIndexRow,
  buildKeyDates,
  buildRecord,
  buildStats,
  buildTerm,
  buildConstituency,
  buildContact,
  buildStatements,
  buildStockTrades,
  buildAnnualReports,
  type StatementsModel,
  buildDateRanges,
  policyAreaTotals,
  buildVoteRows,
} from '@/lib/model';
import { KeyDatesCard, NextElectionCard } from '@/components/SideCards';
import type { StockTradesResponse } from '@/lib/types';
import {
  ANNUAL_NONE,
  ANNUAL_SENATE_UNREAD,
  COTTON,
  COTTON_FUNDRAISING,
  COTTON_LIST,
  FEED,
  NO_CANDIDATE_FUNDRAISING,
  NO_COMMITTEE_FUNDRAISING,
  NO_FILINGS_FUNDRAISING,
  SANDERS,
  SANDERS_LIST,
  SLOTKIN,
  SLOTKIN_LIST,
  STEIL,
  STEIL_COMMITTEES,
  STEIL_FUNDRAISING,
  STEIL_KEY_DATES,
  STEIL_LIST,
  BOOZMAN_CONTACT,
  COTTON_CONSTITUENCY,
  DEMOGRAPHICS_ONLY,
  MAP_ONLY,
  NO_CONSTITUENCY,
  NO_CONTACT,
  STEIL_CONSTITUENCY,
  STEIL_NO_FILINGS,
  COTTON_SENATE,
  SANDERS_STATEMENTS,
  STEIL_STATEMENTS,
  STEIL_CONTACT,
  SESSIONS,
} from './fixtures';

const TODAY = new Date(Date.UTC(2026, 8, 13));

/** The header facts as label -> the text of the value and its note. */
function facts(): Record<string, string> {
  const list = document.querySelector('dl') as HTMLElement;
  return Object.fromEntries(
    [...list.children].map((f) => [f.querySelector('dt')!.textContent, f.querySelector('dd')!.textContent]),
  );
}

function dashboard(
  detail = STEIL,
  fundraising = STEIL_FUNDRAISING,
  contact = STEIL_CONTACT,
  statements: StatementsModel | null = null,
  // the constituency fixtures are Steil's and Cotton's; any other member gets the not-yet-published tab
  constituency = detail === STEIL ? STEIL_CONSTITUENCY : NO_CONSTITUENCY,
  stockTrades: StockTradesResponse = detail === COTTON ? COTTON_SENATE : STEIL_NO_FILINGS,
) {
  return (
    <MemberDashboard
      member={buildHeader(detail)}
      stats={buildStats(detail)}
      term={buildTerm(detail)}
      votes={buildVoteRows(FEED)}
      congressLabel="119th Congress"
      policyAreas={policyAreaTotals(FEED)}
      dateRanges={buildDateRanges(SESSIONS, detail.term, TODAY)}
      record={buildRecord(detail)}
      election={buildElection(STEIL_KEY_DATES, detail, TODAY)}
      committees={buildCommitteeRows(STEIL_COMMITTEES)}
      contact={buildContact(contact)}
      statements={statements}
      stockTrades={buildStockTrades(stockTrades)}
      annualReports={buildAnnualReports(detail === COTTON ? ANNUAL_SENATE_UNREAD : ANNUAL_NONE)}
      constituency={buildConstituency(constituency, detail.seat)}
      keyDates={buildKeyDates(STEIL_KEY_DATES)}
      fundraising={buildFundraising(fundraising, detail.seat.chamber)}
      lastUpdated="Sep 13, 2026 02:09 UTC"
    />
  );
}

describe('member dashboard: given these mart rows, this text renders', () => {
  it('header, breadcrumb, five stats, term bar, and footer', () => {
    render(dashboard());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Rep. Bryan Steil');
    // the header names the seat; the Constituency tab's card repeats it
    expect(screen.getAllByText('Wisconsin’s 1st District')[0]).toBeInTheDocument();
    expect(screen.getAllByText('REPUBLICAN').length).toBeGreaterThan(0);
    expect(screen.getByText('99.24%')).toBeInTheDocument(); // member_vote_stats.attendance_pct
    expect(screen.getByText('652 of 657 roll calls')).toBeInTheDocument();
    expect(screen.getByText('98.70%')).toBeInTheDocument(); // member_vote_stats.party_unity_cq_pct
    const strip = screen.getByText('Bills sponsored').parentElement!.parentElement!; // stat grid
    expect(within(strip).getByText('36')).toBeInTheDocument(); // member_summary.bills_sponsored
    expect(within(strip).getByText('118')).toBeInTheDocument(); // member_summary.bills_cosponsored
    expect(screen.getByText('2 full committee chairs')).toBeInTheDocument(); // member_summary.chairmanships
    expect(screen.getByText(/Term progress · 618 of 730 days elapsed/)).toBeInTheDocument();
    expect(screen.getByText('84.7%')).toBeInTheDocument();
    expect(screen.getByText(/Data last updated Sep 13, 2026 02:09 UTC/)).toBeInTheDocument();
    expect(screen.getAllByRole('navigation')).toHaveLength(2); // site nav + breadcrumb
    expect(screen.getByText('Members', { selector: 'a.text-ink2' })).toHaveAttribute('href', '/members');
  });

  it('next election, committees, key dates, and the locked tabs', () => {
    render(dashboard());
    const election = screen.getByText('Next election').closest('section')!;
    expect(within(election).getByText('Nov 3, 2026')).toBeInTheDocument();
    expect(within(election).getByText('General election day')).toBeInTheDocument();
    expect(within(election).getByText(/51 days away/)).toBeInTheDocument();
    expect(within(election).getByText('On the ballot')).toBeInTheDocument();
    expect(within(election).queryByText('Not yet available')).not.toBeInTheDocument();
    const keyDates = screen.getByText('Key dates').closest('section')!;
    expect(within(keyDates).getByText('Nov 3, 2026')).toBeInTheDocument();
    expect(screen.getByText('House Committee on House Administration')).toBeInTheDocument();
    expect(screen.getByText('Subcommittee on Capital Markets')).toBeInTheDocument();
    const card = screen.getByText('Committees', { selector: 'h2' }).closest('section')!;
    expect(within(card).getAllByText('Chair')).toHaveLength(2); // agrees with the stat note
    expect(within(card).getByText('Subcommittee chair')).toBeInTheDocument();
    expect(screen.getByText('Wisconsin partisan primary')).toBeInTheDocument();
    for (const title of ['Public statements']) {
      expect(screen.getByRole('tab', { name: new RegExp(title) })).toBeInTheDocument();
      expect(screen.getByRole('region', { hidden: true, name: `${title} (not yet published)` })).toBeInTheDocument();
    }
    expect(screen.getAllByText('Coming in a future release')).toHaveLength(1); // only Public statements is not live for a member with no feed
  });

  it('Senate member: Class 2 seat and the header facts, no map tab', () => {
    render(dashboard(COTTON));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sen. Tom Cotton');
    expect(screen.getByText('Arkansas · Class 2')).toBeInTheDocument();
    expect(screen.getByText('Tracking 119th Congress')).toBeInTheDocument();
    expect(facts()).toEqual({
      'Current term': 'Jan 3, 2021 – Jan 3, 2027',
      Age: '49',
      'Serving since': '2013',
      Term: '3rd2nd in the Senate',
    });
    expect(screen.getByText('Senate Republican Conference Chair')).toBeInTheDocument(); // leadership_role
    expect(screen.queryByText(/(state|district) map/i)).not.toBeInTheDocument(); // the map is the Constituency tab
  });

  it('header: age and service facts from bio and term_history; no chip without a leadership role', () => {
    render(dashboard());
    expect(facts()).toEqual({
      'Current term': 'Jan 3, 2025 – Jan 3, 2027',
      Age: '45',
      'Serving since': '2019',
      Term: '4th',
    });
    expect(screen.queryByText(/Caucuses with/)).not.toBeInTheDocument();
  });

  it('Independent: INDEPENDENT badge, caucus note, unity note names the caucus, 12th term line', () => {
    render(dashboard(SANDERS));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sen. Bernard Sanders');
    expect(screen.getAllByText('INDEPENDENT').length).toBeGreaterThan(0);
    expect(screen.getByText('Caucuses with Democrats')).toBeInTheDocument(); // term.caucus
    expect(screen.getByText('Senate Democratic Outreach Chair')).toBeInTheDocument();
    expect(facts()['Serving since']).toBe('1991');
    expect(facts().Term).toBe('12th4th in the Senate');
    expect(screen.getByText('99.87%')).toBeInTheDocument(); // member_vote_stats.party_unity_cq_pct
    expect(screen.getByText('votes with Democratic caucus')).toBeInTheDocument();
    expect(screen.getByText('Vermont · Class 1')).toBeInTheDocument();
    // Class 1 seat, term to 2031: the 2026 general election is shown but the seat is not on the ballot
    const election = screen.getByText('Next election').closest('section')!;
    expect(within(election).getByText('Nov 3, 2026')).toBeInTheDocument();
    expect(within(election).queryByText('On the ballot')).not.toBeInTheDocument();
  });

  it('first-term senator with House service reads "1st in the Senate"', () => {
    render(dashboard(SLOTKIN));
    expect(facts().Term).toBe('4th1st in the Senate');
    expect(screen.getAllByText('DEMOCRATIC').length).toBeGreaterThan(0);
  });

  it('links that leave the site open in a new tab', () => {
    render(dashboard());
    const links = screen.getAllByRole('link').filter((a) => /^https?:/.test(a.getAttribute('href') ?? ''));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }
  });
});

describe('key dates card', () => {
  it('shows congress-wide rows when the state has none, and an empty state when nothing applies', () => {
    const congressOnly = STEIL_KEY_DATES.filter((d) => d.scope === 'congress');
    const { unmount } = render(<KeyDatesCard dates={buildKeyDates(congressOnly)} />);
    expect(screen.getByText('119th Congress convenes')).toBeInTheDocument();
    expect(screen.getByText('General election day')).toBeInTheDocument();
    expect(screen.queryByText('Wisconsin partisan primary')).not.toBeInTheDocument();
    unmount();
    render(<KeyDatesCard dates={[]} />);
    expect(screen.getByText('No dates recorded.')).toBeInTheDocument();
  });
});

describe('roll call votes', () => {
  const votes = () => buildVoteRows(FEED);
  const list = (rows = votes()) => (
    <RollCallVotes
      votes={rows}
      congressLabel="119th Congress"
      policyAreas={policyAreaTotals(FEED)}
      dateRanges={buildDateRanges(SESSIONS, STEIL.term, TODAY)}
    />
  );
  const items = () => screen.getAllByRole('listitem');

  it('lists only the roll-call votes as plain sentences, with question and result', () => {
    render(list());
    expect(items()).toHaveLength(4); // 4 of the 7 feed rows are votes
    expect(items()[0]).toHaveTextContent(
      'Voted YEA on H.R. 4795: Protect Economic and Academic Freedom Act of 2026',
    );
    expect(screen.getByText('On the Nomination · Nomination Confirmed 52–45')).toHaveClass('line-clamp-2');
    expect(screen.getByText('Did not vote', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/Introduced H\.R\. 4735/)).not.toBeInTheDocument(); // not a vote
    expect(screen.getByText(/^4 votes in the/)).toBeInTheDocument();
    expect(screen.getByText('4 of 4 votes')).toBeInTheDocument();
  });

  it('gives each vote one destination: the bill page when the mart has one, else the source', () => {
    render(list());
    // the title is the link, and each row has exactly one
    const links = items().map((li) => within(li).getByRole('link'));
    const here = links.filter((a) => !a.getAttribute('target'));
    expect(here.map((a) => a.getAttribute('href'))).toEqual(['/bills/119/hr/4795']);
    const elsewhere = links.filter((a) => a.getAttribute('target') === '_blank');
    expect(elsewhere).toHaveLength(3);
    for (const link of elsewhere) expect(link).toHaveAccessibleName(/opens the public record in a new tab/);
    // how the member voted is a tag beside the title
    expect(within(items()[0]).getByText('Yea')).toBeInTheDocument();
  });

  it('filters by position and by search, says when nothing matches, and clears', () => {
    render(list());
    fireEvent.click(screen.getByRole('button', { name: /Yea/ })); // turn Yea off
    expect(items()).toHaveLength(2);
    expect(screen.getByText('2 of 4 votes')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search roll call votes'), { target: { value: 'zzzz' } });
    expect(screen.getByText(/No votes match “zzzz”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(items()).toHaveLength(4);
  });

  it('policy area: the dropdown lists the areas present, and filtering says what it hid', () => {
    render(list());
    fireEvent.click(screen.getByRole('button', { name: 'All policy areas' }));
    const options = within(screen.getByRole('listbox', { name: 'Policy areas' }))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual([
      'Congress1',
      'Education1',
      'Finance and Financial Sector1',
      'Government Operations and Politics1',
    ]);
    fireEvent.click(screen.getByRole('option', { name: /Education/ }));
    expect(screen.getByText('1 of 4 votes')).toBeInTheDocument();
    // the three votes with no policy area are named, not silently dropped
    expect(screen.getByText(/3 votes have no policy area and are hidden/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear policy areas' }));
    expect(screen.queryByText(/no policy area and/)).not.toBeInTheDocument();
  });

  it('date range: presets come from the mart, and Clear resets every filter', () => {
    render(list());
    const select = screen.getByLabelText('Date range') as HTMLSelectElement;
    expect(select.value).toBe('all');
    expect([...select.options].map((o) => o.textContent)).toEqual([
      'All dates',
      'Last 30 days',
      'Last 90 days',
      'This session (2026)',
      'Whole term',
    ]);
    fireEvent.change(select, { target: { value: 'session' } });
    expect(screen.getByText('2 of 4 votes')).toBeInTheDocument(); // the two 2025 votes drop out
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect((screen.getByLabelText('Date range') as HTMLSelectElement).value).toBe('all');
    expect(screen.getByText('4 of 4 votes')).toBeInTheDocument();
  });

  it('shows ten at a time and offers the rest', () => {
    const many = Array.from({ length: 23 }, (_, i) => ({
      ...votes()[0],
      key: `vote:house:1:${i}`,
    }));
    render(list(many));
    expect(items()).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: /Show 10 more/ }));
    expect(items()).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: /Show 3 more/ }));
    expect(items()).toHaveLength(23);
    expect(screen.queryByRole('button', { name: /more/ })).not.toBeInTheDocument();
  });
});

describe('member tabs', () => {
  it('the tabs in order, the first selected, and the other panels hidden', () => {
    render(dashboard());
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Congress activity',
      'Election',
      'Contact',
      'Stock trades',
      'Annual disclosure',
      'Public statements' + 'Soon',
      'Constituency',
    ]);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-activity');
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(7);
  });

  it('Congress activity holds the votes, committees and record, and no current-term card', () => {
    render(dashboard());
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('heading', { name: 'Roll call votes' })).toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: 'Committees' })).toBeInTheDocument();
    const record = within(panel).getByRole('region', { name: 'Record' });
    expect(within(record).getByText('Votes cast')).toBeInTheDocument();
    expect(within(record).getByText('0.76%')).toBeInTheDocument(); // missed_vote_pct
    expect(within(record).getByText('Terms in office')).toBeInTheDocument();
    expect(within(panel).queryByRole('region', { name: 'Current term' })).not.toBeInTheDocument();
    expect(within(panel).queryByText('Next election')).not.toBeInTheDocument();
  });

  it('the Election tab holds the next election, key dates and fundraising', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: 'Election' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-election');
    expect(within(panel).getByText('Next election')).toBeInTheDocument();
    expect(within(panel).getByText('Key dates')).toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: 'Fundraising' })).toBeInTheDocument();
    expect(within(panel).queryByText('Roll call votes')).not.toBeInTheDocument();
    expect(window.location.hash).toBe('#election');
  });

  it('arrow keys move between tabs and wrap', () => {
    render(dashboard());
    const [first] = screen.getAllByRole('tab');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Election' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Election' }), { key: 'ArrowLeft' });
    fireEvent.keyDown(screen.getAllByRole('tab')[0], { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: /Constituency/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('the tab bar sticks below the site header and never scrolls vertically', () => {
    render(dashboard());
    const bar = screen.getByRole('tablist');
    expect(bar).toHaveClass('sticky', 'top-[var(--header-h)]', 'overflow-x-auto', 'overflow-y-hidden');
    expect(screen.getAllByRole('tabpanel', { hidden: true })[0]).toHaveAttribute('tabindex', '0');
  });

  it('the Contact tab lists the office phone, website, and address, and links them', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: 'Contact' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-contact');
    expect(within(panel).getByRole('link', { name: '202-225-3031' })).toHaveAttribute('href', 'tel:+12022253031');
    const site = within(panel).getByRole('link', { name: 'steil.house.gov' });
    expect(site).toHaveAttribute('href', 'https://steil.house.gov');
    expect(site).toHaveAttribute('target', '_blank');
    expect(within(panel).getByText('1526 Longworth House Office Building')).toBeInTheDocument();
    expect(within(panel).getByText(/Washington DC 20515-4901/)).toBeInTheDocument();
    // the source has no contact form or fax for this member, so neither row is drawn
    expect(within(panel).queryByText('Contact form')).not.toBeInTheDocument();
    expect(within(panel).queryByText('Fax')).not.toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: /^Source/ })).toBeInTheDocument();
  });

  it('a member with a contact form shows it', () => {
    render(dashboard(STEIL, STEIL_FUNDRAISING, BOOZMAN_CONTACT));
    fireEvent.click(screen.getByRole('tab', { name: 'Contact' }));
    expect(screen.getByRole('link', { name: 'boozman.senate.gov/public/index.cfm/contact' })).toHaveAttribute(
      'href',
      'https://www.boozman.senate.gov/public/index.cfm/contact',
    );
  });

  it('with no contact information the tab is a coming-soon panel, like public statements', () => {
    render(dashboard(STEIL, STEIL_FUNDRAISING, NO_CONTACT));
    const tab = screen.getByRole('tab', { name: /Contact/ });
    expect(tab).toHaveTextContent('Soon');
    fireEvent.click(tab);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Coming in a future release');
    expect(screen.queryByText('Reach the office')).not.toBeInTheDocument();
  });

  it('the Constituency tab shows the district map with county lines and the ACS figures', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: 'Constituency' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-constituency');
    const map = within(panel).getByRole('region', { name: 'Map' });
    expect(within(map).getByRole('heading', { name: 'Wisconsin’s 1st District' })).toBeInTheDocument();
    // a House member opens on the district, with county names as hover text
    expect(within(map).getByRole('img', { name: 'Map of Wisconsin’s 1st District with its county lines' })).toBeInTheDocument();
    expect(within(map).getByText('Kenosha County', { selector: 'title' })).toBeInTheDocument();
    expect(within(map).getByText('Racine County', { selector: 'title' })).toBeInTheDocument();
    expect(within(map).getByText(/119th Congress district lines/)).toBeInTheDocument();
    const demographics = within(panel).getByRole('region', { name: 'Demographics' });
    expect(within(demographics).getByText('People in the district')).toBeInTheDocument();
    expect(within(demographics).getByText('742,318')).toBeInTheDocument(); // population
    expect(within(demographics).getByText('± 1,204')).toBeInTheDocument(); // its margin of error
    expect(within(demographics).getByText('2020–2024 American Community Survey estimate')).toBeInTheDocument();
    expect(within(demographics).getByText('$83,450')).toBeInTheDocument(); // median household income
    expect(within(demographics).getByText('± $1,915')).toBeInTheDocument();
    expect(within(demographics).getByText('41.2')).toBeInTheDocument(); // median age
    expect(within(demographics).getByText('31.4%')).toBeInTheDocument(); // bachelor's or higher
    expect(within(demographics).getByText('± 1.1 pts')).toBeInTheDocument();
    // race and ethnicity, largest first
    const race = within(demographics).getAllByRole('listitem').map((li) => li.textContent);
    expect(race[0]).toBe('White78.5%');
    expect(race[1]).toBe('Hispanic or Latino (any race)9.9%');
    expect(race).toHaveLength(8);
  });

  it('the map toggles between the district and the whole state', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: 'Constituency' }));
    const map = screen.getByRole('region', { name: 'Map' });
    const district = within(map).getByRole('button', { name: 'District' });
    const statewide = within(map).getByRole('button', { name: 'Statewide' });
    expect(district).toHaveAttribute('aria-pressed', 'true');
    expect(statewide).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(statewide);
    expect(statewide).toHaveAttribute('aria-pressed', 'true');
    expect(within(map).getByRole('img', { name: 'Map of Wisconsin with Wisconsin’s 1st District highlighted' })).toBeInTheDocument();
    expect(within(map).getByText('Milwaukee County', { selector: 'title' })).toBeInTheDocument();
    expect(within(map).queryByText('Kenosha County', { selector: 'title' })).not.toBeInTheDocument();
    // the district is drawn in the state's frame and named on hover
    expect(within(map).getByText('Wisconsin’s 1st District', { selector: 'title' })).toBeInTheDocument();
    fireEvent.click(district);
    expect(within(map).getByText('Kenosha County', { selector: 'title' })).toBeInTheDocument();
  });

  it('a senator gets the state map with no toggle, and the state figures', () => {
    render(dashboard(COTTON, STEIL_FUNDRAISING, STEIL_CONTACT, null, COTTON_CONSTITUENCY));
    fireEvent.click(screen.getByRole('tab', { name: 'Constituency' }));
    const map = screen.getByRole('region', { name: 'Map' });
    expect(within(map).getByRole('heading', { name: 'Arkansas' })).toBeInTheDocument();
    expect(within(map).getByRole('img', { name: 'Map of Arkansas with its county lines' })).toBeInTheDocument();
    expect(within(map).queryByRole('button')).not.toBeInTheDocument();
    expect(within(map).getByText('Pulaski County', { selector: 'title' })).toBeInTheDocument();
    expect(screen.getByText('People in the state')).toBeInTheDocument();
  });

  it('shows what exists when only the demographics or only the map is loaded', () => {
    const { unmount } = render(dashboard(STEIL, STEIL_FUNDRAISING, STEIL_CONTACT, null, DEMOGRAPHICS_ONLY));
    fireEvent.click(screen.getByRole('tab', { name: 'Constituency' }));
    expect(screen.queryByRole('region', { name: 'Map' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Demographics' })).toBeInTheDocument();
    unmount();
    render(dashboard(STEIL, STEIL_FUNDRAISING, STEIL_CONTACT, null, MAP_ONLY));
    fireEvent.click(screen.getByRole('tab', { name: 'Constituency' }));
    expect(screen.getByRole('region', { name: 'Map' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Demographics' })).not.toBeInTheDocument();
  });

  it('with neither map nor demographics the tab is a coming-soon panel', () => {
    render(dashboard(STEIL, STEIL_FUNDRAISING, STEIL_CONTACT, null, NO_CONSTITUENCY));
    const tab = screen.getByRole('tab', { name: /Constituency/ });
    expect(tab).toHaveTextContent('Soon');
    fireEvent.click(tab);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Coming in a future release');
  });

  it('a locked tab says it is not published yet', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: /Public statements/ }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Coming in a future release');
  });
});

describe('member dashboard: public statements tab', () => {
  it('stays a coming-soon tab for a member outside the statement sources seed', () => {
    render(dashboard());
    expect(screen.getByRole('tab', { name: /Public statements/ })).toHaveTextContent('Soon');
  });

  it('opens on the feed for a member with one, with no Soon marker', () => {
    render(dashboard(SANDERS, STEIL_FUNDRAISING, STEIL_CONTACT, buildStatements(SANDERS_STATEMENTS)));
    const tab = screen.getByRole('tab', { name: /Public statements/ });
    expect(tab).not.toHaveTextContent('Soon');
    fireEvent.click(tab);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-statements');
    expect(within(panel).getByRole('searchbox', { name: 'Search public statements' })).toBeInTheDocument();
    expect(within(panel).getAllByRole('article')).toHaveLength(25);
  });

  it('opens on the press-page link for a member whose office has no feed', () => {
    render(dashboard(STEIL, STEIL_FUNDRAISING, STEIL_CONTACT, buildStatements(STEIL_STATEMENTS)));
    fireEvent.click(screen.getByRole('tab', { name: /Public statements/ }));
    expect(
      within(screen.getByRole('tabpanel')).getByRole('link', { name: /Press releases on steil\.house\.gov/ }),
    ).toHaveAttribute('href', 'https://steil.house.gov/media/press-releases');
  });
});

describe('members index', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));

  const rows = [buildIndexRow(STEIL_LIST, STEIL), buildIndexRow(COTTON_LIST, COTTON)];

  it('cards link to dashboards and show attendance, sponsored, unity', () => {
    render(<MembersIndex members={rows} congressLabel="119th Congress" />);
    expect(screen.getByText('Members of the 119th Congress')).toBeInTheDocument();
    const steil = screen.getByRole('link', { name: /Rep\. Bryan Steil/ });
    expect(steil).toHaveAttribute('href', '/members/S001213');
    expect(within(steil).getByRole('presentation', { hidden: true })).toHaveAttribute(
      'src',
      'https://www.congress.gov/img/member/s001213_200.jpg',
    ); // member.photo_url on the index card
    expect(within(steil).getByText('99.24%')).toBeInTheDocument();
    expect(within(steil).getByText('36')).toBeInTheDocument();
    expect(within(steil).getByText('98.70%')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sen\. Tom Cotton/ })).toHaveAttribute('href', '/members/C001095');
  });

  it('zero-count chips are disabled; chamber filter, search, and sort work; empty state clears', () => {
    render(<MembersIndex members={rows} congressLabel="119th Congress" />);
    expect(screen.getByRole('button', { name: /Democratic/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Independent/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /^House/ }));
    expect(screen.getByText('1 of 2 members')).toBeInTheDocument();
    expect(screen.queryByText('Rep. Bryan Steil')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Attendance' } });
    const links = screen.getAllByRole('link', { name: /Rep\.|Sen\./ });
    expect(links[0]).toHaveTextContent('Rep. Bryan Steil'); // 99.24 sorts above 98.43

    fireEvent.change(screen.getByLabelText('Search members'), { target: { value: 'Nebraska' } });
    expect(screen.getByText(/No members match “Nebraska”/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('2 of 2 members')).toBeInTheDocument();
  });

  it('with Democrats and an Independent present, every party chip is enabled and filters', () => {
    const four = [...rows, buildIndexRow(SANDERS_LIST, SANDERS), buildIndexRow(SLOTKIN_LIST, SLOTKIN)];
    render(<MembersIndex members={four} congressLabel="119th Congress" />);
    expect(screen.getByRole('button', { name: /Republican/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Democratic/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Independent/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /Democratic/ })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: /Independent/ })).toHaveTextContent('1');
    const sanders = screen.getByRole('link', { name: /Sen\. Bernard Sanders/ });
    expect(within(sanders).getByText('INDEPENDENT')).toBeInTheDocument();
    expect(within(sanders).getByText('99.87%')).toBeInTheDocument();
    expect(within(screen.getByRole('link', { name: /Sen\. Elissa Slotkin/ })).getByText('DEMOCRATIC')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Republican/ }));
    fireEvent.click(screen.getByRole('button', { name: /Democratic/ }));
    expect(screen.getByText('1 of 4 members')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sen\. Bernard Sanders/ })).toBeInTheDocument();
  });
});

describe('members index: long lists', () => {
  afterEach(() => window.history.replaceState(null, '', '/'));
  const base = buildIndexRow(STEIL_LIST, STEIL);
  const many = Array.from({ length: 70 }, (_, i) => ({
    ...base,
    bioguideId: `X${i}`,
    name: i === 69 ? 'Rep. Nydia Velázquez' : `Rep. Member ${i}`,
    lastName: `L${String(i).padStart(2, '0')}`,
  }));
  const cards = () => screen.queryAllByRole('link', { name: /^Rep\./ });

  it('shows 30 at a time and starts again when the list changes', () => {
    render(<MembersIndex members={many} congressLabel="119th Congress" />);
    expect(cards()).toHaveLength(30);
    fireEvent.click(screen.getByRole('button', { name: 'Show 30 more' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show 10 more' }));
    expect(cards()).toHaveLength(70);
    expect(screen.queryByRole('button', { name: /^Show/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'State' } });
    expect(cards()).toHaveLength(30);
  });

  it('finds an accented name typed without the accent, and keeps the search in the address', () => {
    const { unmount } = render(<MembersIndex members={many} congressLabel="119th Congress" />);
    fireEvent.change(screen.getByLabelText('Search members'), { target: { value: 'velazquez' } });
    expect(cards()).toHaveLength(1);
    expect(window.location.search).toContain('q=velazquez');
    unmount();
    render(<MembersIndex members={many} congressLabel="119th Congress" />);
    expect(screen.getByLabelText('Search members')).toHaveValue('velazquez');
    expect(cards()).toHaveLength(1);
  });

  it('shows initials behind the photo, and alone when neither photo loads', () => {
    render(<MembersIndex members={[{ ...base, name: 'Rep. Donald S. Beyer, Jr.' }]} congressLabel="119th Congress" />);
    const photo = () => document.querySelector('a img') as HTMLImageElement;
    expect(photo()).toHaveAttribute('loading', 'lazy');
    expect(screen.getByText('DB')).toBeInTheDocument();
    fireEvent.error(photo());
    fireEvent.error(photo());
    expect(photo()).toBeNull();
    expect(screen.getByText('DB')).toBeInTheDocument();
  });
});

describe('member header photo', () => {
  it('loads with the page, not on scroll', () => {
    render(dashboard());
    expect(document.querySelector('img')).toHaveAttribute('loading', 'eager');
  });
});

describe('next election card', () => {
  it('drops "On the ballot" once the election has passed', () => {
    const election = buildElection(STEIL_KEY_DATES, STEIL, new Date(Date.UTC(2026, 11, 25)));
    render(<NextElectionCard election={election} />);
    expect(screen.getByRole('heading', { name: 'Latest election' })).toBeInTheDocument();
    expect(screen.getByText(/days ago/)).toBeInTheDocument();
    expect(screen.queryByText('On the ballot')).not.toBeInTheDocument();
  });
});

describe('fundraising card: given a mart.member_fundraising row, this text renders', () => {
  // the card lives in the Election tab, so open it first
  const card = () => {
    fireEvent.click(screen.getByRole('tab', { name: 'Election' }));
    return screen.getByRole('region', { name: 'Fundraising' });
  };

  it('three figures, the receipt-share bars with amounts, coverage, committee, and the FEC source link', () => {
    render(dashboard());
    const c = card();
    expect(within(c).getByText('2025–26 cycle')).toBeInTheDocument();
    expect(within(c).getByText('$5,467,777')).toBeInTheDocument(); // raised
    expect(within(c).getByText('$1,359,849')).toBeInTheDocument(); // spent
    expect(within(c).getByText('$6,327,099')).toBeInTheDocument(); // cash_on_hand
    expect(within(c).getByText('no debts')).toBeInTheDocument(); // debts = 0
    // small_donor_pct appears once, as the first breakdown row, never as a second headline stat
    expect(within(c).getAllByText('4.6%')).toHaveLength(1);
    expect(within(c).queryByText('Small-donor share')).not.toBeInTheDocument();
    expect(within(c).getByText('Small donors: individuals, $200 and under')).toBeInTheDocument();
    expect(within(c).getByText('$253,363')).toBeInTheDocument(); // the amount sits beside the share
    expect(within(c).getByText('40.1%')).toBeInTheDocument(); // transfers_pct
    expect(within(c).getByText('29.9%')).toBeInTheDocument(); // pac_pct
    expect(within(c).getByText('$1,000')).toBeInTheDocument(); // party: $1,000 beside "0.0%"
    expect(within(c).queryByText('Self-funding')).not.toBeInTheDocument(); // amount 0 is left out
    expect(within(c).getByText(/Money moved in from a joint fundraising committee/)).toBeInTheDocument();
    expect(within(c).getByText('Through Jul 22, 2026 · Pre-Primary report')).toBeInTheDocument();
    expect(within(c).getByText('Steil for Wisconsin, Inc. · principal campaign committee')).toBeInTheDocument();
    expect(within(c).getByRole('link', { name: /^Source/ })).toHaveAttribute(
      'href',
      'https://www.fec.gov/data/committee/C00677286/?cycle=2026',
    );
    const bars = c.querySelectorAll('div[style]');
    expect(Array.from(bars).map((b) => (b as HTMLElement).style.width)).toEqual([
      '4.63%',
      '22.68%',
      '29.88%',
      '0.02%',
      '40.07%',
      '2.72%',
    ]);
  });

  it('Senate committee with debts shows the debt note and its own committee', () => {
    render(dashboard(COTTON, COTTON_FUNDRAISING));
    const c = card();
    expect(within(c).getByText('$9,931,885')).toBeInTheDocument();
    expect(within(c).getByText('$73,959 in debts')).toBeInTheDocument();
    expect(within(c).getByText('Cotton for Senate, Inc. · principal campaign committee')).toBeInTheDocument();
    expect(within(c).getByText('Through Jun 30, 2026 · July Quarterly report')).toBeInTheDocument();
  });

  it('says what is missing instead of showing zeros', () => {
    const { unmount } = render(dashboard(STEIL, NO_FILINGS_FUNDRAISING));
    expect(within(card()).getByText(/Steil for Wisconsin, Inc\. has not filed a report covering the 2025–26 cycle yet/)).toBeInTheDocument();
    expect(within(card()).queryByText('$0')).not.toBeInTheDocument();
    expect(within(card()).getByRole('link', { name: /^Source/ })).toHaveAttribute('href', 'https://www.fec.gov/data/committee/C00677286/?cycle=2026');
    unmount();

    const second = render(dashboard(STEIL, NO_COMMITTEE_FUNDRAISING));
    expect(within(card()).getByText(/No principal campaign committee is registered with the FEC for the 2025–26 cycle/)).toBeInTheDocument();
    expect(within(card()).getByRole('link', { name: /^Source/ })).toHaveAttribute('href', 'https://www.fec.gov/data/candidate/H8WI01156/?cycle=2026&election_full=false');
    second.unmount();

    render(dashboard(STEIL, NO_CANDIDATE_FUNDRAISING));
    expect(within(card()).getByText(/The FEC has no House candidate record for this member/)).toBeInTheDocument();
    expect(within(card()).queryByRole('link', { name: /^Source/ })).not.toBeInTheDocument();
  });
});


describe('member dashboard: annual disclosure tab', () => {
  it('is its own tab beside the trades, not a section inside them', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: 'Annual disclosure' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-annual-disclosure');
    expect(within(panel).getByRole('heading', { name: 'Annual disclosure' })).toBeInTheDocument();
    expect(within(panel).queryByRole('heading', { name: 'Stock trades' })).not.toBeInTheDocument();
  });
});

describe('member dashboard: stock trades tab', () => {
  it('is a live tab, not a locked placeholder, keeping the stock-trades id for old links', () => {
    render(dashboard());
    const tab = screen.getByRole('tab', { name: 'Stock trades' });
    expect(tab).not.toHaveTextContent('Soon');
    fireEvent.click(tab);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'panel-stock-trades');
    expect(panel).not.toHaveTextContent('Coming in a future release');
  });

  it('a House member with no reports on file gets the empty-record message', () => {
    render(dashboard());
    fireEvent.click(screen.getByRole('tab', { name: 'Stock trades' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent('No trade reports since Jan 3, 2025');
  });

  it('a senator gets the not-available-for-the-Senate message, not the same empty record', () => {
    render(dashboard(COTTON));
    fireEvent.click(screen.getByRole('tab', { name: 'Stock trades' }));
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveTextContent('Trade reports not read yet');
    expect(panel).not.toHaveTextContent('No trade reports since');
    expect(within(panel).getByRole('link', { name: /Search the Senate’s eFD/ })).toHaveAttribute(
      'href',
      'https://efdsearch.senate.gov/search/',
    );
  });
});
