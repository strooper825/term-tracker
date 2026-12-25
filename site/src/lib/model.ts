/** Pure functions from API rows (mart columns) to the props the design components take.
 *  Nothing here computes a statistic; it formats, labels, groups, and fills empty weeks.
 *  Every displayed number traces back to a named mart column (see docs/data-dictionary.md). */

import { EVENT_TYPE_FROM_MART, type EventKey, type PartyName } from '@/data/eventTypes';
import {
  addDays,
  billPath,
  congressLabel,
  cycleLabel,
  daysBetween,
  formatDate,
  formatLongDate,
  formatMoney,
  formatNumber,
  formatPercent,
  formatShare,
  formatTimestampUtc,
  ordinal,
  parseDate,
  titleCase,
  toIsoDate,
} from './format';
import type {
  BillAction,
  BillCosponsor,
  BillDetail,
  BillRollCall,
  BillSummaryVersion,
  CommitteeAssignment,
  ContactResponse,
  CongressSession,
  ConstituencyResponse,
  Estimate,
  FeedItem,
  FreshnessResponse,
  FundraisingResponse,
  JourneyStage,
  JourneyStatus,
  KeyDate,
  PassageVote,
  MemberDetail,
  StatementsResponse,
  StockTradesResponse,
  AnnualDisclosuresResponse,
  AnnualNetWorth,
  CommitteeIndustriesResponse,
  MemberListItem,
  RaceKey,
} from './types';

export type Chamber = 'House' | 'Senate';

export interface Stat {
  label: string;
  value: string;
  note: string;
}

export interface MemberHeaderModel {
  bioguideId: string;
  name: string;
  lastName: string;
  party: PartyName;
  chamber: Chamber;
  chamberLabel: string;
  state: string;
  seat: string;
  seatShort: string;
  congress: string;
  /** The three or four facts under the name, each a label over a value (term dates, age,
   *  serving since, term number). */
  facts: HeaderFact[];
  /** Current party or chamber leadership title from congress-legislators, if any. */
  leadershipTitle: string | null;
  /** "Caucuses with Democrats" for an Independent; null otherwise. */
  caucusNote: string | null;
  photoUrl: string | null;
}

export interface HeaderFact {
  label: string;
  value: string;
  /** A qualifier set apart from the value: "in the 119th", "3rd in the Senate". */
  note?: string;
}

export interface TermModel {
  start: string;
  end: string;
  elapsed: number;
  total: number;
}

export interface CommitteeRow {
  name: string;
  role: string;
}

export interface ElectionModel {
  date: string;
  daysAway: number;
  kind: string;
  onBallot: boolean;
}

export interface KeyDateRow {
  date: string;
  label: string;
}

export interface FeedRow {
  type: EventKey;
  lead?: string;
  headline: string;
  secondary: string;
  /** Uncapped text when `secondary` is a summary (en bloc votes); shown on hover. */
  secondaryFull?: string;
  /** Where the row goes when there is no bill page: congress.gov or senate.gov. */
  source: string;
  /** The bill page here, set when the event names a bill that has one. A row shows either
   *  this or `source`, never both, so each row has a single destination. */
  detailsHref?: string;
  /** mart.member_feed.policy_area. Null on nomination votes, procedural roll calls,
   *  amendments, and bills Congress.gov has not classified. */
  policyArea: string | null;
  /** mart.member_feed.event_date, ISO, for the date filter to compare against. */
  isoDate: string;
}

export interface IndexRow {
  bioguideId: string;
  name: string;
  lastName: string;
  party: PartyName;
  chamber: Chamber;
  state: string;
  seatShort: string;
  attendance: number | null;
  sponsored: number;
  unity: number | null;
  photoUrl: string | null;
}

/** mart.term.party uses congress-legislators spelling ("Democrat"); the design uses "Democratic". */
export function partyName(party: string | null): PartyName {
  if (party === 'Democrat' || party === 'Democratic') return 'Democratic';
  if (party === 'Republican') return 'Republican';
  return 'Independent';
}

export function chamberName(chamber: 'house' | 'senate'): Chamber {
  return chamber === 'house' ? 'House' : 'Senate';
}

export function chamberLabel(chamber: 'house' | 'senate'): string {
  return chamber === 'house' ? 'U.S. House of Representatives' : 'U.S. Senate';
}

export function memberDisplayName(chamber: 'house' | 'senate', officialFull: string): string {
  return `${chamber === 'house' ? 'Rep.' : 'Sen.'} ${officialFull}`;
}

/** Long seat form: "Wisconsin’s 1st District", "Alaska At Large", "Arkansas · Class 2". */
export function seatLong(seat: MemberDetail['seat']): string {
  const state = seat.state_name ?? seat.state;
  if (seat.chamber === 'senate') {
    return seat.senate_class ? `${state} · Class ${seat.senate_class}` : state;
  }
  if (seat.district === 0 || seat.district === null) return `${state} At Large`;
  return `${state}’s ${ordinal(seat.district)} District`;
}

export function committeeRole(title: string | null): string {
  if (!title) return 'Member';
  const t = title.toLowerCase();
  if (t.startsWith('vice chair')) return 'Vice Chair';
  if (t.startsWith('chair')) return 'Chair';
  if (t.startsWith('ranking')) return 'Ranking';
  return title;
}

export function committeeDisplayName(c: CommitteeAssignment): string {
  if (c.parent_thomas_id && !/subcommittee/i.test(c.name)) return `Subcommittee on ${c.name}`;
  return c.name;
}

/** Subcommittee chairs are labelled apart from full-committee chairs so the card agrees with
 *  the chairmanships stat (which counts full committees only). */
export function committeeRowRole(c: CommitteeAssignment): string {
  const role = committeeRole(c.title);
  return role === 'Chair' && c.parent_thomas_id ? 'Subcommittee chair' : role;
}

export function buildCommitteeRows(committees: CommitteeAssignment[]): CommitteeRow[] {
  const order = (c: CommitteeAssignment) => (committeeRole(c.title) === 'Chair' ? 0 : 1);
  return [...committees]
    .sort((a, b) => order(a) - order(b) || (a.parent_thomas_id ? 1 : 0) - (b.parent_thomas_id ? 1 : 0))
    .map((c) => ({ name: committeeDisplayName(c), role: committeeRowRole(c) }));
}

const PARTY_MEMBERS: Record<PartyName, string> = {
  Republican: 'Republicans',
  Democratic: 'Democrats',
  Independent: 'Independents',
};

/** The caucus as a party name when it differs from the member's own party, else null. */
export function caucusParty(detail: Pick<MemberDetail, 'party' | 'caucus'>): PartyName | null {
  if (!detail.caucus) return null;
  const caucus = partyName(detail.caucus);
  return caucus === partyName(detail.party) ? null : caucus;
}

/** Age, serving since, and term number as labelled facts; members who changed chamber get
 *  "3rd in the Senate" as a note on the term, so a first-term senator with House service reads
 *  correctly. */
export function serviceFacts(detail: MemberDetail): HeaderFact[] {
  const svc = detail.service;
  const chamber = chamberName(detail.seat.chamber);
  const since = parseDate(svc.serving_since).getUTCFullYear();
  const changedChamber = svc.terms.some((t) => t.chamber !== detail.seat.chamber);
  return [
    ...(detail.bio.age === null ? [] : [{ label: 'Age', value: String(detail.bio.age) }]),
    { label: 'Serving since', value: String(since) },
    {
      label: 'Term',
      value: ordinal(svc.term_number),
      ...(changedChamber ? { note: `${ordinal(svc.chamber_term_number)} in the ${chamber}` } : {}),
    },
  ];
}

export function buildHeader(detail: MemberDetail): MemberHeaderModel {
  const chamber = chamberName(detail.seat.chamber);
  const tracked = ordinal(detail.term.tracked_congress);
  const multi = detail.term.congresses.length > 1;
  const caucus = caucusParty(detail);
  return {
    bioguideId: detail.bioguide_id,
    name: memberDisplayName(detail.seat.chamber, detail.name.official_full),
    lastName: detail.name.last,
    party: partyName(detail.party),
    chamber,
    chamberLabel: chamberLabel(detail.seat.chamber),
    state: detail.seat.state_name ?? detail.seat.state,
    seat: seatLong(detail.seat),
    seatShort: detail.seat.label,
    congress: multi ? `Tracking ${tracked} Congress` : `${tracked} Congress`,
    facts: [
      {
        label: 'Current term',
        value: `${formatDate(detail.term.start_date)} – ${formatDate(detail.term.end_date)}`,
      },
      ...serviceFacts(detail),
    ],
    leadershipTitle: detail.leadership.find((r) => r.is_current)?.title ?? null,
    caucusNote: caucus ? `Caucuses with ${PARTY_MEMBERS[caucus]}` : null,
    photoUrl: detail.photo_url,
  };
}

/** Party unity shows the CQ-style figure (opposing party majorities), the one comparable to
 *  published vote studies; for an Independent it is scored against the caucus (ADR 0005) and
 *  the note says so. Chairmanships is the mart column (full committees, joint included). */
export function buildStats(detail: MemberDetail): Stat[] {
  const v = detail.votes;
  const chairs = detail.activity.chairmanships;
  const tracked = `${ordinal(detail.term.tracked_congress)} Congress`;
  const caucus = caucusParty(detail);
  return [
    {
      label: 'Attendance',
      value: formatPercent(v.attendance_pct),
      note: `${formatNumber(v.votes_cast)} of ${formatNumber(v.positions)} roll calls`,
    },
    {
      label: 'Party unity',
      value: formatPercent(v.party_unity_cq_pct),
      note: caucus ? `votes with ${caucus} caucus` : 'votes with party majority',
    },
    { label: 'Bills sponsored', value: formatNumber(detail.activity.bills_sponsored), note: tracked },
    {
      label: 'Bills cosponsored',
      value: formatNumber(detail.activity.bills_cosponsored),
      note: tracked,
    },
    {
      label: 'Committees',
      value: formatNumber(detail.activity.committees),
      note:
        chairs === 0
          ? 'no full committee chairs'
          : `${chairs} full committee ${chairs === 1 ? 'chair' : 'chairs'}`,
    },
  ];
}

export function buildTerm(detail: MemberDetail): TermModel {
  const start = parseDate(detail.term.start_date);
  const end = parseDate(detail.term.end_date);
  return {
    start: formatDate(detail.term.start_date),
    end: formatDate(detail.term.end_date),
    elapsed: detail.term.days_elapsed,
    total: daysBetween(start, end),
  };
}

const VOTE_LEAD = /^(Voted .+? on |Did not vote on )([\s\S]*)$/;

/** The bill page for a feed event, when the event names a bill that has one.
 *
 *  mart.member_feed sets bill_label only for legislation that is in mart.bill, which is
 *  exactly when a page exists, so the frontend never has to guess. A nomination vote, a
 *  procedural roll call, or a committee action on a bill with no page returns undefined and
 *  the row keeps its source link instead. */
export function billDetailsHref(item: FeedItem): string | undefined {
  if (!item.bill_label || !item.bill_type || !item.bill_number) return undefined;
  return billPath(item.congress, item.bill_type, item.bill_number);
}

/** Split a mart.member_feed vote headline into the bold position and the rest. */
export function feedRow(item: FeedItem): FeedRow {
  const type = EVENT_TYPE_FROM_MART[item.event_type] ?? 'vote';
  const source = item.url ?? item.source_url;
  const secondary = item.detail ?? '';
  const secondaryFull = item.detail_full && item.detail_full !== secondary ? item.detail_full : undefined;
  const detailsHref = billDetailsHref(item);
  if (type === 'vote') {
    const m = VOTE_LEAD.exec(item.headline);
    if (m) {
      return {
        type,
        lead: m[1].replace(/ on $/, ' '),
        headline: `on ${m[2]}`,
        secondary,
        secondaryFull,
        source,
        detailsHref,
        policyArea: item.policy_area,
        isoDate: item.event_date,
      };
    }
  }
  return {
    type,
    headline: item.headline,
    secondary,
    secondaryFull,
    source,
    detailsHref,
    policyArea: item.policy_area,
    isoDate: item.event_date,
  };
}

export interface PolicyAreaCount {
  name: string;
  count: number;
}

/** The policy areas present in this member's feed, commonest first, then alphabetically so
 *  the order is stable between builds. Counting rows the page already holds, the same way
 *  eventTotals does; the areas themselves are mart.member_feed.policy_area. */
export function policyAreaTotals(items: FeedItem[]): PolicyAreaCount[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.policy_area) counts.set(item.policy_area, (counts.get(item.policy_area) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** How many feed rows carry no policy area. Shown when a policy filter is on, so a shorter
 *  list is never silent about what it left out. */
export function rowsWithoutPolicyArea(items: FeedItem[]): number {
  return items.filter((item) => !item.policy_area).length;
}

export interface DateRange {
  key: string;
  label: string;
  /** Inclusive ISO bounds; null means unbounded on that side. */
  from: string | null;
  to: string | null;
}

export const ALL_DATES = 'all';

/** The date presets, every boundary from data rather than from the browser clock:
 *  the session bounds are mart.congress_session, the term bounds mart.member_summary, and the
 *  rolling windows count back from `asOf`, which callers pass as the latest ingest time. */
export function buildDateRanges(
  sessions: CongressSession[],
  term: { start_date: string; end_date: string },
  asOf: Date,
): DateRange[] {
  const current = sessions.find((s) => s.is_current) ?? sessions[sessions.length - 1];
  const back = (days: number) => toIsoDate(addDays(asOf, -days));
  return [
    { key: ALL_DATES, label: 'All dates', from: null, to: null },
    { key: 'last30', label: 'Last 30 days', from: back(30), to: null },
    { key: 'last90', label: 'Last 90 days', from: back(90), to: null },
    ...(current
      ? [
          {
            key: 'session',
            label: `This session (${current.year})`,
            from: current.start_date,
            to: current.end_date,
          },
        ]
      : []),
    { key: 'term', label: 'Whole term', from: term.start_date, to: term.end_date },
  ];
}

export type VotePosition = 'Yea' | 'Nay' | 'Present' | 'Not Voting' | 'Other';

export interface VoteRow {
  key: string;
  position: VotePosition;
  /** "Voted YEA " or "Did not vote ": the bold opening of the row's sentence. */
  lead: string;
  /** The bill, nomination or roll call the vote was on: "H.R. 3424: Title". */
  subject: string;
  /** "On Passage · Passed 219–213", the question and result the mart carries. */
  secondary: string;
  secondaryFull?: string;
  date: string;
  isoDate: string;
  policyArea: string | null;
  /** The bill page here when the mart says there is one, else the public roll-call record. */
  detailsHref?: string;
  source: string;
}

const VOTE_POSITIONS: VotePosition[] = ['Yea', 'Nay', 'Present', 'Not Voting'];

/** Roll-call votes from mart.member_feed (event_type vote), in the API's order, newest first. */
export function buildVoteRows(items: FeedItem[]): VoteRow[] {
  return items
    .filter((item) => item.event_type === 'vote')
    .map((item) => {
      const row = feedRow(item);
      const position = VOTE_POSITIONS.find((p) => p === item.position) ?? 'Other';
      return {
        key: item.event_key,
        position,
        lead: row.lead ?? '',
        subject: row.headline,
        secondary: row.secondary,
        secondaryFull: row.secondaryFull,
        date: formatDate(item.event_date),
        isoDate: item.event_date,
        policyArea: item.policy_area,
        detailsHref: row.detailsHref,
        source: row.source,
      };
    });
}

export interface FactRow {
  label: string;
  value: string;
  note?: string;
}

export interface RecordModel {
  stats: FactRow[];
  /** One row per term served, oldest first. */
  history: FactRow[];
}

/** The "Record" card: the vote figures behind the stat strip, in full, and the member's
 *  terms in office. */
export function buildRecord(detail: MemberDetail): RecordModel {
  const v = detail.votes;
  const tracked = ordinal(detail.term.tracked_congress);
  return {
    stats: [
      {
        label: 'Votes cast',
        value: formatNumber(v.votes_cast),
        note: `of ${formatNumber(v.positions)} roll calls in the ${tracked}`,
      },
      { label: 'Not voting', value: formatNumber(v.not_voting) },
      { label: 'Missed votes', value: formatPercent(v.missed_vote_pct) },
    ],
    history: detail.service.terms.map((t, i) => ({
      label: `${ordinal(i + 1)} term`,
      value: `${chamberName(t.chamber)} · ${parseDate(t.start_date).getUTCFullYear()}–${parseDate(t.end_date).getUTCFullYear()}`,
      note: t.state + (t.chamber === 'house' && t.district !== null ? `-${t.district || 'AL'}` : ''),
    })),
  };
}

export interface ContactRow {
  label: string;
  value: string;
  /** What the value links to: a web page, or tel:. Absent for plain text. */
  href?: string;
}

export interface ContactModel {
  /** Ways to reach the office: website, contact form, phone, fax. */
  reach: ContactRow[];
  /** Where the office is: building and room, mailing address. */
  visit: ContactRow[];
  sourceUrl: string | null;
}

/** "https://www.boozman.senate.gov/public" -> "boozman.senate.gov/public" */
function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

/** The Contact tab from mart.member_contact, or null when the source has nothing for the member,
 *  in which case the tab is left out. Values are the source's, unaltered
 *  beyond dropping the scheme from a displayed web address. */
export function buildContact(c: ContactResponse): ContactModel | null {
  const reach: ContactRow[] = [];
  if (c.website_url) reach.push({ label: 'Website', value: displayUrl(c.website_url), href: c.website_url });
  if (c.contact_form_url) {
    reach.push({ label: 'Contact form', value: displayUrl(c.contact_form_url), href: c.contact_form_url });
  }
  if (c.phone) {
    const digits = c.phone.replace(/\D/g, '');
    // a ten-digit US number dials as +1; anything else is passed through as digits
    reach.push({ label: 'Phone', value: c.phone, href: `tel:${digits.length === 10 ? '+1' : ''}${digits}` });
  }
  if (c.fax) reach.push({ label: 'Fax', value: c.fax });
  const visit: ContactRow[] = [];
  if (c.office) visit.push({ label: 'Office', value: c.office });
  if (c.address) visit.push({ label: 'Mailing address', value: c.address });
  if (reach.length === 0 && visit.length === 0) return null;
  return { reach, visit, sourceUrl: c.sources[0]?.source_url ?? null };
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
};

/** Decodes the named and numeric character references press releases actually use; anything
 *  else is left as written rather than guessed. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, ref: string) => {
    if (ref[0] === '#') {
      const code = ref[1].toLowerCase() === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      try {
        return String.fromCodePoint(code);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[ref.toLowerCase()] ?? match;
  });
}

/** A press release's HTML as plain text, paragraphs separated by a blank line. Tags are
 *  dropped before entities are decoded, so text that spells out a tag cannot become one. */
export function htmlToText(html: string): string {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote|tr)\s*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '');
  return decodeEntities(stripped)
    .replace(/[ \t ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** How much of each release travels with the page: search covers this much, and a page with
 *  seven hundred releases stays around a megabyte and a half. */
export const STATEMENT_TEXT_CAP = 3000;

function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40))}…`;
}

const GENERIC_CATEGORIES = new Set(['press releases', 'press release', 'uncategorized', 'news']);

export interface StatementRow {
  key: string;
  title: string;
  isoDate: string;
  dateLabel: string;
  /** The release on the office's own site. */
  url: string;
  /** Topic tags the office gave it; the generic ones every release carries are dropped. */
  categories: string[];
  /** Plain text of the release, cut at STATEMENT_TEXT_CAP characters. */
  text: string;
}

export interface StatementsModel {
  /** feed: the releases below are shown; link: only the office's press page is linked. */
  mode: 'feed' | 'link';
  /** The host the statements come from, e.g. sanders.senate.gov. */
  label: string;
  pressUrl: string;
  /** False when pressUrl is only the office's home page: no press listing was found on it. */
  isPressPage: boolean;
  statements: StatementRow[];
  /** Newest first. Every release the office's feed gave since the tracked Congress began. */
  total: number;
  newest: string | null;
  sourceUrl: string | null;
}

/** The Public statements tab from mart.statement_source and mart.statement, or null when there
 *  is nowhere to send a reader. A feed member with nothing loaded yet falls back to the link,
 *  which the Contact tab carries (withPressLink), so the tab is never empty. */
export function buildStatements(r: StatementsResponse): StatementsModel | null {
  if (r.mode === 'none' || !r.press_url || !r.label) return null;
  const base = {
    label: r.label,
    pressUrl: r.press_url,
    isPressPage: r.link_kind !== 'official_website',
    sourceUrl: r.sources[0]?.source_url ?? null,
  };
  if (r.mode === 'link' || r.items.length === 0) {
    return { ...base, mode: 'link', statements: [], total: 0, newest: null };
  }
  const statements = r.items.map<StatementRow>((s) => ({
    key: s.guid,
    title: decodeEntities(s.title).trim(),
    isoDate: s.published_date,
    dateLabel: formatDate(s.published_date),
    url: s.url,
    categories: s.categories
      .map((c) => decodeEntities(c).trim())
      .filter((c) => c && !GENERIC_CATEGORIES.has(c.toLowerCase())),
    text: capText(htmlToText(s.content_html ?? s.description ?? ''), STATEMENT_TEXT_CAP),
  }));
  return {
    ...base,
    mode: 'feed',
    statements,
    total: r.total,
    newest: statements[0].dateLabel,
  };
}

/** The Contact rows with the office's press page added, for a member with no feed to read here.
 *  A link that is only the official website is left out when Contact already lists the website. */
export function withPressLink(
  contact: ContactModel | null,
  statements: StatementsModel | null,
): ContactModel | null {
  if (statements?.mode !== 'link') return contact;
  const reach = contact?.reach ?? [];
  if (!statements.isPressPage && reach.some((r) => r.label === 'Website')) return contact;
  const row: ContactRow = {
    label: statements.isPressPage ? 'Press releases' : 'Website',
    value: displayUrl(statements.pressUrl),
    href: statements.pressUrl,
  };
  const at = reach[0]?.label === 'Website' ? 1 : 0;
  return {
    reach: [...reach.slice(0, at), row, ...reach.slice(at)],
    visit: contact?.visit ?? [],
    sourceUrl: contact?.sourceUrl ?? null,
  };
}

/* ---- Stock trades (ADR 0018) ------------------------------------------------------------ */

export type StockTradesStatus = 'filed' | 'no_filings' | 'senate_unavailable';
export type FilingStatus = 'parsed' | 'scanned' | 'failed' | 'unread';

export interface StockTradeRow {
  /** doc id and row number: unique per trade */
  key: string;
  isoDate: string;
  dateLabel: string;
  /** "Filed 34 days later", from mart.stock_trade.days_to_file. */
  filedLabel: string;
  asset: string;
  ticker: string | null;
  assetType: string;
  /** Self, Spouse, Dependent child or Joint, from the seed mapping. */
  owner: string;
  /** "Purchase", "Sale", "Partial sale", "Exchange": the mart's label for the code. */
  transaction: string;
  direction: 'purchase' | 'sale' | 'exchange' | 'other';
  /** The band as the report prints it, e.g. "$1,001 - $15,000". */
  amount: string;
  /** The holding account or fund the report names ("Subholding of"), when it does. */
  heldIn: string | null;
  description: string | null;
  /** The SEC's industry for the company (ADR 0032), null for a bond, a fund or an unlisted ticker. */
  industry: string | null;
  /** Committees the member sits on that oversee the company's industry (ADR 0032), by name. */
  overlaps: string[];
  /** "2026": the year traded, for the year filter. */
  year: string;
  /** The PDF, at the page the row is printed on. */
  url: string;
}

export interface StockFilingRow {
  key: string;
  isoDate: string;
  dateLabel: string;
  status: FilingStatus;
  statusLabel: string;
  /** "Amendment 1" for a Senate amendment, else null. */
  amendmentLabel: string | null;
  /** A Senate report an amendment replaced: listed, but its trades are not. */
  replaced: boolean;
  /** "Report 20033945" (House DocID) or "Report on eFD" (Senate). */
  linkLabel: string;
  pages: number | null;
  trades: number;
  tradesLabel: string;
  error: string | null;
  url: string;
}

export interface StockTradesModel {
  status: StockTradesStatus;
  chamber: 'house' | 'senate';
  /** A senator who filed some of these reports with the House Clerk before moving chambers. */
  filedInHouse: boolean;
  /** Senate reports an amendment replaced; they stay in filingRows. */
  filingsReplaced: number;
  lookupUrl: string;
  /** First day of the tracked Congress: what "no reports" is measured from. */
  coversFrom: string;
  checkedAt: string | null;
  filings: number;
  filingsParsed: number;
  filingsScanned: number;
  filingsFailed: number;
  /** Reports eFD lists that have not been opened yet. */
  filingsUnread: number;
  /** A senator with House reports whom no eFD search has covered yet. */
  senateUnread: boolean;
  trades: number;
  purchases: number;
  sales: number;
  exchanges: number;
  /** Summed value bands, null when there are none: "$16,002 - $65,000", "$50,001,001 or more". */
  purchasesRange: string | null;
  salesRange: string | null;
  firstTrade: string | null;
  lastTrade: string | null;
  tradeRows: StockTradeRow[];
  filingRows: StockFilingRow[];
  /** Trades in an industry one of the member's committees oversees (ADR 0032). */
  overlapTrades: number;
}

const FILING_STATUS_LABEL: Record<FilingStatus, string> = {
  parsed: 'Trades read',
  scanned: 'Scanned paper form',
  failed: 'Could not be read',
  unread: 'Not read yet',
};

/** A summed value band. An open top band has no high end, so only the floor is stated. */
function valueRange(low: number, high: number, open: boolean, count: number): string | null {
  if (count === 0) return null;
  if (open) return `${formatMoney(low)} or more`;
  return low === high ? formatMoney(low) : `${formatMoney(low)} \u2013 ${formatMoney(high)}`;
}

/** The Stock trades tab from mart.member_stock_trades, mart.stock_trade_filing and
 *  mart.stock_trade. Formats and labels only: every count and total is a mart column. */
export function buildStockTrades(r: StockTradesResponse): StockTradesModel {
  const sum = r.summary;
  const tradeRows = r.items.map<StockTradeRow>((t) => ({
    key: `${t.doc_id}-${t.row_number}`,
    isoDate: t.trade_date,
    dateLabel: formatDate(t.trade_date),
    filedLabel:
      t.days_to_file === 0
        ? 'Filed the same day'
        : `Filed ${formatNumber(t.days_to_file)} day${t.days_to_file === 1 ? '' : 's'} later`,
    asset: t.asset_name,
    ticker: t.ticker,
    assetType: t.asset_type_label,
    owner: t.owner_label,
    transaction: t.transaction_type_label,
    direction: t.direction,
    amount: t.amount_raw.replace(' - ', ' – '),
    heldIn: t.subholding_of,
    description: t.description,
    industry: t.industry ?? null,
    overlaps: (t.overlaps ?? []).map((o) => o.committee_name),
    year: t.trade_date.slice(0, 4),
    url: t.source_url,
  }));
  const filingRows = r.filings.map<StockFilingRow>((f) => ({
    key: f.doc_id,
    isoDate: f.filing_date,
    dateLabel: formatDate(f.filing_date),
    status: f.status,
    statusLabel: f.superseded_by ? 'Replaced by amendment' : FILING_STATUS_LABEL[f.status],
    amendmentLabel: f.amendment ? `Amendment ${f.amendment}` : null,
    replaced: f.superseded_by !== null,
    linkLabel: f.source === 'senate_efd' ? 'Report on eFD' : `Report ${f.doc_id}`,
    pages: f.pages,
    trades: f.trades,
    tradesLabel:
      f.status === 'parsed' && !f.superseded_by
        ? `${formatNumber(f.trades)} trade${f.trades === 1 ? '' : 's'}`
        : '',
    error: f.error,
    url: f.source_url,
  }));
  return {
    status: r.status,
    chamber: r.chamber,
    filedInHouse: r.chamber === 'senate' && r.filings.some((f) => f.source === 'house_clerk_ptr'),
    filingsReplaced: r.filings.filter((f) => f.superseded_by !== null).length,
    lookupUrl: r.lookup_url,
    coversFrom: formatDate(r.covers_from),
    checkedAt: r.checked_at ? formatTimestampUtc(r.checked_at) : null,
    filings: sum.filings,
    filingsParsed: sum.filings_parsed,
    filingsScanned: sum.filings_scanned,
    filingsFailed: sum.filings_failed,
    filingsUnread: sum.filings_unread,
    senateUnread: r.chamber === 'senate' && r.status === 'filed' && !r.checked_at,
    trades: sum.trades,
    purchases: sum.purchases,
    sales: sum.sales,
    exchanges: sum.exchanges,
    purchasesRange: valueRange(sum.purchases_low, sum.purchases_high, sum.purchases_high_is_open, sum.purchases),
    salesRange: valueRange(sum.sales_low, sum.sales_high, sum.sales_high_is_open, sum.sales),
    firstTrade: sum.first_trade_date ? formatDate(sum.first_trade_date) : null,
    lastTrade: sum.last_trade_date ? formatDate(sum.last_trade_date) : null,
    tradeRows,
    filingRows,
    overlapTrades: tradeRows.filter((t) => t.overlaps.length > 0).length,
  };
}

export interface AnnualReportRow {
  key: string;
  label: string;
  isoDate: string;
  dateLabel: string;
  /** A report due after an extension and not filed yet: the date is the extension's. */
  pending: boolean;
  /** "after an extension requested Apr 9, 2026" (follows the filing date), or for a pending
   *  report "Extension requested May 15, 2025"; null when neither. */
  note: string | null;
  url: string;
  /** "Report" for a filed report, "Extension" for a pending one. */
  linkLabel: string;
}

export interface HoldingRow {
  key: string;
  name: string;
  /** "Mutual Funds · Mutual Fund" */
  kind: string;
  owner: string;
  /** The account the holding sits in, when the report nests it in one. */
  heldIn: string | null;
  /** The band as printed, or "Not valued by the filer". */
  value: string;
  income: string | null;
  notes: string | null;
}

export interface DebtRow {
  key: string;
  /** "Mortgage", "Other (Margin Loan)" */
  kind: string;
  creditor: string;
  owner: string;
  amount: string;
  /** "Incurred 2013 · 8.0% (30 years)" */
  detail: string | null;
}

/** One line of a section read from the rest of an annual report (ADR 0030). */
export interface DisclosureRow {
  key: string;
  title: string;
  /** "Pension · Self · Burlington, VT" */
  meta: string | null;
  /** The filer's own words: terms, comments, an itinerary. */
  notes: string | null;
  /** A dollar figure on the right, when the line has one. */
  figure: string | null;
}

export interface DisclosureSection {
  id: 'income' | 'positions' | 'agreements' | 'gifts' | 'travel';
  title: string;
  note: string | null;
  rows: DisclosureRow[];
}

export interface NetWorthModel {
  year: number;
  /** "Annual report for 2025" */
  reportLabel: string;
  /** "filed Aug 13, 2026", lower case: it sits mid-sentence. */
  filedLabel: string;
  url: string;
  assets: string;
  liabilities: string;
  holdingsNote: string;
  liabilitiesNote: string;
  /** Largest first by the band's high end; accounts are not rows of their own. */
  holdings: HoldingRow[];
  debts: DebtRow[];
  /** Income, positions, agreements, gifts and travel the filer listed, in that order; only
   *  sections with lines. */
  sections: DisclosureSection[];
  /** "gifts or paid travel": sections read from the report in which the filer listed nothing.
   *  Null when there are none, or when the report has not been read that far. */
  noneReported: string | null;
  /** Outside income stated to the dollar, summed: "$345,000"; null when none is stated or the
   *  report is not read that far. Never adds a range or an "over $1,000". */
  incomeStated: string | null;
  /** "1 more without an exact amount"; null when every line has one. */
  incomeNote: string | null;
  /** Report link and date for the heading: "Filed May 15, 2026". */
  filedOn: string;
}

export interface AnnualReportsModel {
  status: 'filed' | 'no_filings' | 'unavailable';
  chamber: 'house' | 'senate';
  coversFrom: string;
  checkedAt: string | null;
  lookupUrl: string;
  rows: AnnualReportRow[];
  /** What the newest read report adds up to; null until one is read (House reports for now). */
  worth: NetWorthModel | null;
  /** Every read report, newest first; `worth` is the first. The year switch picks among them. */
  years: NetWorthModel[];
}

function moneyRange(low: number | null, high: number | null, lowOpen = false): string {
  if (low === null && high === null) return 'Unknown';
  if (high === null) return `${formatMoney(low as number)} or more`;
  if (low === null || lowOpen) return `Up to ${formatMoney(high)}`;
  return low === high ? formatMoney(low) : `${formatMoney(low)} \u2013 ${formatMoney(high)}`;
}

const SECTION_TITLES: Record<DisclosureSection['id'], [title: string, noneLabel: string]> = {
  income: ['Outside income', 'outside income'],
  positions: ['Outside positions', 'outside positions'],
  agreements: ['Agreements', 'agreements'],
  gifts: ['Gifts', 'gifts'],
  travel: ['Paid travel', 'paid travel'],
};

function joined(parts: (string | null | undefined)[], sep = ' \u00b7 '): string | null {
  return parts.filter(Boolean).join(sep) || null;
}

/** "Pension", "Book advance" (eFD's "Other" with the filer's words), "Royalties (Consulting)". */
function incomeTypeLabel(type: string, detail: string | null): string {
  if (!detail) return type;
  return type === 'Other' ? detail : `${type} (${detail})`;
}

/** What the income amounts mean, naming only the reporting rules the lines shown follow: the
 *  Senate prints a spouse's income as over $1,000, the House often lists a source with "N/A". */
function incomeNote(income: NonNullable<AnnualNetWorth['income']>): string {
  return [
    'Earned and other non-investment income; investment income is listed with each holding.',
    income.some((i) => i.amount_kind === 'over') ? 'A spouse’s is reported only as over $1,000.' : null,
    income.some((i) => i.amount_kind === 'not_stated')
      ? 'A spouse’s earned income can be listed by source alone, without an amount.'
      : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Income, positions, agreements, gifts and travel of a read report (ADR 0030, ADR 0031). Only orders and
 *  formats what the marts give. A null list (House, for now) is neither shown nor called none. */
export function buildDisclosureSections(w: AnnualNetWorth): Pick<NetWorthModel, 'sections' | 'noneReported'> {
  const lists: Record<DisclosureSection['id'], DisclosureRow[] | null> = {
    income:
      w.income?.map((i, n) => ({
        key: `income-${n}`,
        title: i.payer,
        meta: joined([
          incomeTypeLabel(i.income_type, i.income_detail),
          i.owner_label,
          i.payer_location,
          i.amount_period,
        ]),
        notes: i.comments,
        figure:
          i.amount_kind === 'not_stated'
            ? 'No amount given'
            : i.amount_kind === 'over' && i.amount_low !== null
              ? `Over ${formatMoney(i.amount_low)}`
              : i.amount_low !== null
                ? formatMoney(i.amount_low)
                : i.amount_raw,
      })) ?? null,
    positions:
      w.positions?.map((p, n) => ({
        key: `position-${n}`,
        title: `${p.position_held}, ${p.entity}`,
        meta: joined([p.entity_type, p.entity_location, p.position_dates]),
        notes: p.comments,
        figure: null,
      })) ?? null,
    agreements:
      w.agreements?.map((a, n) => ({
        key: `agreement-${n}`,
        title: a.agreement_type ? `${a.agreement_type} \u00b7 ${a.parties}` : a.parties,
        meta: joined([a.agreement_date, a.parties_location]),
        notes: joined([a.terms, a.comments], ' '),
        figure: null,
      })) ?? null,
    gifts:
      w.gifts?.map((g, n) => ({
        key: `gift-${n}`,
        title: g.gift,
        meta: joined([
          `From ${g.giver}`,
          g.giver_location,
          g.owner_label ? `to ${g.owner_label}` : null,
          g.gift_date ? formatDate(g.gift_date) : null,
        ]),
        notes: g.comments,
        figure: formatMoney(g.value),
      })) ?? null,
    travel:
      w.travel?.map((t, n) => ({
        key: `travel-${n}`,
        title: `Paid by ${t.sponsor}`,
        meta: joined([
          t.departed === t.returned ? formatDate(t.departed) : `${formatDate(t.departed)} \u2013 ${formatDate(t.returned)}`,
          t.travelers,
          t.sponsor_location,
          t.days_at_own_expense
            ? `${t.days_at_own_expense} day${t.days_at_own_expense === 1 ? '' : 's'} at own expense`
            : null,
        ]),
        notes: joined([t.itinerary, t.reimbursed_for ? `Covered: ${t.reimbursed_for}` : null, t.comments], '. '),
        figure: null,
      })) ?? null,
  };
  const ids = Object.keys(SECTION_TITLES) as DisclosureSection['id'][];
  const sections = ids
    .filter((id) => (lists[id]?.length ?? 0) > 0)
    .map<DisclosureSection>((id) => ({
      id,
      title: SECTION_TITLES[id][0],
      note: id === 'income' ? incomeNote(w.income ?? []) : null,
      rows: lists[id] as DisclosureRow[],
    }));
  const none = ids.filter((id) => lists[id] !== null && lists[id]!.length === 0).map((id) => SECTION_TITLES[id][1]);
  const noneReported =
    none.length > 1 ? `${none.slice(0, -1).join(', ')} or ${none[none.length - 1]}` : (none[0] ?? null);
  return { sections, noneReported };
}

/** The net-worth figures, holdings and debts of the newest read report (ADR 0028). Every figure
 *  is a mart column; this only orders and formats. */
/** The outside-income figure: the lines stated to the dollar, added up, and how many lines have
 *  no exact amount (a spouse's "over $1,000", the House's "N/A"). Those are counted, never added. */
function incomeFigure(w: AnnualNetWorth): Pick<NetWorthModel, 'incomeStated' | 'incomeNote'> {
  const lines = w.income ?? [];
  const exact = lines.filter((i) => i.amount_kind === 'exact' && i.amount_low !== null);
  if (exact.length === 0) return { incomeStated: null, incomeNote: null };
  const rest = lines.length - exact.length;
  return {
    incomeStated: formatMoney(exact.reduce((n, i) => n + (i.amount_low as number), 0)),
    incomeNote: rest ? `${formatNumber(rest)} more without an exact amount` : null,
  };
}

export function buildNetWorth(w: AnnualNetWorth): NetWorthModel {
  const holdings = w.assets
    .filter((a) => !a.is_account)
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (y.a.value_high ?? y.a.value_low ?? -1) - (x.a.value_high ?? x.a.value_low ?? -1) || x.i - y.i)
    .map<HoldingRow>(({ a }) => ({
      key: a.row_label,
      name: a.asset_name,
      kind: [a.asset_category, a.asset_subtype].filter(Boolean).join(' \u00b7 '),
      owner: a.owner_label,
      heldIn: a.held_in,
      value:
        a.value_kind === 'unascertainable'
          ? 'Value not stated by the filer'
          : a.value_kind === 'not_valued'
            ? 'No value given'
            : a.value_raw,
      income: a.income_type && a.income_raw ? `${a.income_type}: ${a.income_raw}` : a.income_raw,
      notes: a.asset_notes,
    }));
  const debts = w.liabilities_list.map<DebtRow>((d, i) => ({
    key: String(i),
    kind: d.liability_type,
    creditor: d.creditor,
    owner: d.owner_label,
    amount: d.amount_raw,
    detail: [d.incurred ? `Incurred ${d.incurred}` : null, d.rate].filter(Boolean).join(' \u00b7 ') || null,
  }));
  const unvalued = w.unascertainable ? ` \u00b7 ${w.unascertainable} not valued` : '';
  return {
    year: w.covers_year,
    reportLabel: w.label,
    filedLabel: `filed ${formatDate(w.filing_date)}`,
    url: w.source_url,
    assets: moneyRange(w.assets_low, w.assets_high_is_open ? null : w.assets_high),
    liabilities: w.liabilities === 0 ? 'None reported' : moneyRange(w.liabilities_low, w.liabilities_high_is_open ? null : w.liabilities_high),
    holdingsNote: `${formatNumber(w.holdings)} holding${w.holdings === 1 ? '' : 's'}${unvalued}`,
    liabilitiesNote: `${formatNumber(w.liabilities)} debt${w.liabilities === 1 ? '' : 's'}`,
    holdings,
    debts,
    ...buildDisclosureSections(w),
    ...incomeFigure(w),
    filedOn: `Filed ${formatDate(w.filing_date)}`,
  };
}

/** The annual-disclosure section from mart.annual_disclosure (ADR 0027): reports listed and
 *  linked, nothing inside them read. Formats and labels only. */
export function buildAnnualReports(r: AnnualDisclosuresResponse): AnnualReportsModel {
  return {
    status: r.status,
    chamber: r.chamber,
    coversFrom: formatDate(r.covers_from),
    checkedAt: r.checked_at ? formatTimestampUtc(r.checked_at) : null,
    lookupUrl: r.lookup_url,
    worth: r.latest ? buildNetWorth(r.latest) : null,
    years: (r.years?.length ? r.years : r.latest ? [r.latest] : []).map(buildNetWorth),
    rows: r.items.map((i) => {
      const pending = i.kind === 'extension';
      return {
        key: `${i.source}-${i.doc_id}`,
        label: i.label,
        isoDate: i.filing_date,
        dateLabel: formatDate(i.filing_date),
        pending,
        note: pending
          ? `Extension requested ${formatDate(i.filing_date)}`
          : i.extended_on
            ? `after an extension requested ${formatDate(i.extended_on)}`
            : null,
        url: i.source_url,
        linkLabel: pending ? 'Extension' : 'Report',
      };
    }),
  };
}

export function buildKeyDates(dates: KeyDate[]): KeyDateRow[] {
  return [...dates]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ date: formatDate(d.date), label: d.label }));
}

/** The next election-kind key date on or after `today` (else the most recent one), or null. */
export function buildElection(dates: KeyDate[], detail: MemberDetail, today: Date): ElectionModel | null {
  const elections = dates.filter((d) => d.kind === 'election').sort((a, b) => a.date.localeCompare(b.date));
  if (elections.length === 0) return null;
  const todayIso = toIsoDate(today);
  const next = elections.find((d) => d.date >= todayIso) ?? elections[elections.length - 1];
  const electionDate = parseDate(next.date);
  const termEnd = parseDate(detail.term.end_date);
  return {
    date: formatDate(next.date),
    daysAway: daysBetween(today, electionDate),
    kind: next.label,
    // The seat is on the ballot when the term ends in the January after the election.
    onBallot: termEnd.getUTCFullYear() === electionDate.getUTCFullYear() + 1 && termEnd.getUTCMonth() === 0,
  };
}

/** What a reader calls the rows of a source that can go unavailable (ADR 0020). */
const SOURCE_LABELS: Record<string, string> = {
  senate_votes: 'Senate roll call votes',
  openstates_people: 'State legislators',
};

/** The footer's "Last updated" stamp: the newest successful read of any source. A source that
 *  is refusing the nightly reader is named with its own, older date, so the stamp never claims
 *  those rows are as fresh as the rest: "Nov 10, 2026 07:12 UTC (Senate roll call votes: Oct
 *  22, 2026)". */
export function lastUpdated(freshness: FreshnessResponse): string | null {
  const latest = freshness.sources.map((s) => s.fetched_at).sort().at(-1);
  if (!latest) return null;
  const behind = freshness.sources
    .filter((s) => s.unavailable)
    .map((s) => `${SOURCE_LABELS[s.source] ?? s.source}: ${formatDate(s.fetched_at.slice(0, 10))}`);
  return formatTimestampUtc(latest) + (behind.length ? ` (${behind.join('; ')})` : '');
}

/** The sentence shown above a senator's vote list while senate.gov refuses the nightly reader,
 *  or null when Senate votes are current. */
export function senateVotesNotice(freshness: FreshnessResponse): string | null {
  const senate = freshness.sources.find((s) => s.source === 'senate_votes' && s.unavailable);
  if (!senate) return null;
  return (
    `Senate.gov has not answered this site's nightly reader since ` +
    `${formatDate(senate.fetched_at.slice(0, 10))}, so roll call votes held after that date are ` +
    `missing here. They are on Senate.gov.`
  );
}

export function buildIndexRow(item: MemberListItem, detail: MemberDetail): IndexRow {
  return {
    bioguideId: item.bioguide_id,
    name: memberDisplayName(item.seat.chamber, item.name.official_full),
    lastName: item.name.last,
    party: partyName(detail.party ?? item.party),
    chamber: chamberName(item.seat.chamber),
    state: item.seat.state_name ?? item.seat.state,
    seatShort: item.seat.label,
    attendance: detail.votes.attendance_pct,
    sponsored: detail.activity.bills_sponsored,
    unity: detail.votes.party_unity_cq_pct,
    photoUrl: item.photo_url ?? detail.photo_url,
  };
}

export interface FundraisingStat {
  label: string;
  value: string;
  note?: string;
  title?: string;
}

export interface ShareRow {
  label: string;
  /** Formatted dollar amount, shown on hover. */
  amount: string;
  /** Bar width: the mart share, clamped to 0..100 for rendering only. */
  pct: number;
  pctLabel: string;
  /** One-line explanation under the row, for sources readers may not recognise. */
  note?: string;
}

export interface FundraisingModel {
  cycleLabel: string;
  filed: boolean;
  stats: FundraisingStat[];
  shares: ShareRow[];
  /** What is missing, when not filed. */
  message: string | null;
  /** Coverage and committee lines under the card. */
  footer: string[];
  /** FEC.gov page for the committee (or the candidate when there is no committee). */
  sourceUrl: string | null;
}

/** Receipt sources in display order. The first row is the small-donor share (it is the
 *  same mart column, small_donor_pct = individual_small_pct), so it is not repeated as a
 *  headline stat. */
const SHARE_ROWS: {
  key: keyof NonNullable<FundraisingResponse['receipts']>;
  label: string;
  note?: string;
}[] = [
  { key: 'individual_small', label: 'Small donors: individuals, $200 and under' },
  { key: 'individual_large', label: 'Individuals, over $200' },
  { key: 'pac', label: 'PACs' },
  { key: 'party', label: 'Party committees' },
  { key: 'self_funding', label: 'Self-funding' },
  {
    key: 'transfers',
    label: 'Transfers from authorized committees',
    note: 'Money moved in from a joint fundraising committee or a prior campaign account of the same candidate.',
  },
  { key: 'other', label: 'Other receipts' },
];

function committeeLabel(name: string | null, id: string): string {
  return name ? titleCase(name) : id;
}

/** Fundraising panel from a mart.member_fundraising row. Shares are the mart *_pct columns;
 *  rows with nothing in them are left out so the card stays the size of its placeholder. */
export function buildFundraising(
  f: FundraisingResponse,
  chamber: 'house' | 'senate',
): FundraisingModel {
  const cycle = cycleLabel(f.cycle);
  const seat = chamber === 'house' ? 'House' : 'Senate';
  if (f.status !== 'filed' || !f.totals || !f.receipts || !f.coverage) {
    const committee = f.committee ? committeeLabel(f.committee.name, f.committee.committee_id) : null;
    const message =
      f.status === 'no_candidate'
        ? `The FEC has no ${seat} candidate record for this member, so there are no filings to show.`
        : f.status === 'no_committee'
          ? `No principal campaign committee is registered with the FEC for the ${cycle}.`
          : `${committee ?? 'The principal campaign committee'} has not filed a report covering the ${cycle} yet.`;
    return {
      cycleLabel: cycle,
      filed: false,
      stats: [],
      shares: [],
      message,
      footer: committee ? [committee] : f.candidate ? [`FEC candidate ${f.candidate.candidate_id}`] : [],
      sourceUrl: f.committee?.fec_url ?? f.candidate?.fec_url ?? null,
    };
  }
  const t = f.totals;
  const stats: FundraisingStat[] = [
    { label: 'Raised', value: formatMoney(t.raised), title: 'Total receipts this cycle' },
    { label: 'Spent', value: formatMoney(t.spent), title: 'Total disbursements this cycle' },
    {
      label: 'Cash on hand',
      value: formatMoney(t.cash_on_hand),
      note: t.debts > 0 ? `${formatMoney(t.debts)} in debts` : 'no debts',
      title: 'At the end of the latest report',
    },
  ];
  // Every source with any money in it, dollar amount alongside the share so a small source
  // ($15 of self-funding) reads as $15, not as 0.0%. Only exactly-zero rows are left out.
  const shares: ShareRow[] = SHARE_ROWS.filter((r) => f.receipts![r.key].amount > 0).map((r) => {
    const src = f.receipts![r.key];
    return {
      label: r.label,
      amount: formatMoney(src.amount),
      pct: Math.min(100, Math.max(0, src.pct ?? 0)),
      pctLabel: formatShare(src.pct),
      note: r.note,
    };
  });
  const report = f.coverage.last_report_type ? ` · ${titleCase(f.coverage.last_report_type)} report` : '';
  return {
    cycleLabel: cycle,
    filed: true,
    stats,
    shares,
    message: null,
    footer: [
      `Through ${formatDate(f.coverage.end_date)}${report}`,
      `${committeeLabel(f.committee?.name ?? null, f.committee?.committee_id ?? '')} · principal campaign committee`,
    ],
    sourceUrl: f.committee?.fec_url ?? null,
  };
}

/* ---------------------------------------------------------------- bill detail page */

const ALLOWED_SUMMARY_TAGS = new Set([
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  'ul',
  'ol',
  'li',
  'span',
  'sup',
  'sub',
]);

/** CRS summaries arrive as HTML. Only a fixed set of formatting tags survives, and every
 *  attribute is dropped, so nothing from the payload can carry a link, a style, or a handler
 *  into the page. Text inside a dropped tag is kept; script and style bodies are not.
 *
 *  The last pass handles every "<" and ">" left: it is part of a tag written here from the
 *  allowlist, dropped with its tag, or escaped. So removing one tag cannot join the text around
 *  it into another ("<<a>img onerror=...>"), and a tag with no closing ">" is only text. */
export function sanitizeSummaryHtml(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^<>]*>|[<>]/g, (match, rawTag?: string) => {
      if (!rawTag) return match === '<' ? '&lt;' : '&gt;';
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_SUMMARY_TAGS.has(tag)) return '';
      // rebuilt from the tag name alone, so no attribute survives and <BR/> becomes <br>
      return match.startsWith('</') ? `</${tag}>` : `<${tag}>`;
    });
}

export interface SummaryVersionRow {
  label: string;
  date: string;
  current: boolean;
}

export interface BillSummaryModel {
  asOf: string;
  stage: string;
  html: string;
  versions: SummaryVersionRow[];
}

export interface ActionGroup {
  date: string;
  items: { text: string; meta: string }[];
}

export interface CosponsorRow {
  name: string;
  meta: string;
  date: string;
  withdrawn: boolean;
  href: string | null;
}

export interface CosponsorsModel {
  total: number;
  /** Corner line: "53 recorded - earliest first". */
  meta: string;
  /** Pre-pluralised party counts, e.g. "1 Democrat", "12 Republicans". */
  chips: { label: string; count: number }[];
  rows: CosponsorRow[];
  withdrawn: number;
}

export interface PositionSummaryLine {
  label: string;
  text: string;
}

export interface RollCallRow {
  /** Element id of the row, which the vote journey links to. */
  anchor: string;
  heading: string;
  question: string | null;
  tally: string;
  detail: string;
  positions: { name: string; party: string | null; position: string }[];
  /** Party breakdown of `positions` ("Yea: R 5 · D 3"), for the card once the chip list is
   *  long enough that reading every chip stops being the fastest way to answer "which way did
   *  it split" (RollCallCard). Empty when there are no positions. */
  positionSummary: PositionSummaryLine[];
  source: string;
}

const PARTY_LETTER: Record<PartyName, string> = { Republican: 'R', Democratic: 'D', Independent: 'I' };

/** Compact party breakdown of a roll call's tracked-member positions, e.g. "Yea: R 5 · D 3 · I 2".
 *  A plain count line in the card's existing navy-monochrome palette, not the whole-chamber vote
 *  bar's party colors (see VoteBar in BillJourney.tsx) -- with a dozen or so tracked members a
 *  proportional bar would be mostly unreadable slivers, so this stays text. */
export function rollCallPositionSummary(
  positions: { party: string | null; position: string }[],
): PositionSummaryLine[] {
  const buckets: Record<string, Partial<Record<string, number>>> = { Yea: {}, Nay: {}, 'Not voting': {} };
  for (const p of positions) {
    const label = p.position === 'Yea' ? 'Yea' : p.position === 'Nay' ? 'Nay' : 'Not voting';
    const letter = PARTY_LETTER[partyName(p.party)];
    buckets[label][letter] = (buckets[label][letter] ?? 0) + 1;
  }
  return (['Yea', 'Nay', 'Not voting'] as const)
    .map((label) => ({
      label,
      text: ['R', 'D', 'I']
        .filter((letter) => (buckets[label][letter] ?? 0) > 0)
        .map((letter) => `${letter} ${buckets[label][letter]}`)
        .join(' · '),
    }))
    .filter((line) => line.text !== '');
}

export interface BillPageModel {
  label: string;
  title: string;
  kindLabel: string;
  congress: string;
  policyArea: string | null;
  introduced: string;
  sponsorName: string;
  sponsorMeta: string;
  sponsorHref: string | null;
  latestAction: { date: string; text: string } | null;
  amends: { label: string; href: string } | null;
  congressGovUrl: string;
  summary: BillSummaryModel | null;
  summaryEmpty: string | null;
  actions: ActionGroup[];
  actionCount: number;
  /** Corner line for the action card, the treatment the other two cards now match. */
  actionsMeta: string;
  cosponsors: CosponsorsModel;
  rollCalls: RollCallRow[];
  rollCallsMeta: string;
  /** Shown stages of mart.bill_journey_stage; empty for amendments. */
  journey: JourneyStageModel[];
  /** Days between the first and last shown journey stage's dates; null with fewer than two. */
  journeyDurationDays: number | null;
}

export type JourneyTone = 'done' | 'failed' | 'neutral' | 'pending';

export interface VoteSegmentModel {
  key: string;
  direction: 'Yea' | 'Nay' | 'Not voting';
  /** null for the non-R/D bucket, which reads in the neutral "not voting" tone, not a third party color. */
  party: 'R' | 'D' | null;
  count: number;
  /** Share of the vote total (yea + nay + present + not voting): one bar, one scale. */
  pct: number;
  color: string;
  /** Full sentence for the bar's aria-label, e.g. "Yea · Republican 215". */
  label: string;
  /** Legend row text before the count, e.g. "Yea · Republican", "Not voting". */
  legendLabel: string;
  /** Inline label drawn in white on the segment itself, abbreviated to fit: "215 YEA · R". Only
   *  rendered when the segment is a leader and wide enough. */
  barLabel: string;
  /** The larger of R/D within this direction: the only segment wide enough to carry its own
   *  inline label on the bar (Bill Detail Redesign mockup). */
  isLeader: boolean;
}

/** One bar for the whole vote -- Yea then Nay then Not voting, left to right -- rather than a
 *  bar per direction, so the chamber's split reads as a single line (see design-refactor-bills). */
export interface VoteBarModel {
  segments: VoteSegmentModel[];
  ariaLabel: string;
}

export interface JourneyVoteModel {
  chamber: 'house' | 'senate';
  tally: string;
  yeaCount: number;
  nayCount: number;
  notVotingCount: number;
  href: string;
  linkLabel: string;
  majority: string | null;
  /** A tied vote that passed can only have passed on the Vice President's constitutional
   *  tie-breaking vote (Senate only; the House has no equivalent mechanism). Derived from the
   *  tally already on the row, not a new data source. */
  tiebreak: boolean;
  bar: VoteBarModel;
}

export interface JourneyStageModel {
  key: string;
  label: string;
  statusLabel: string;
  tone: JourneyTone;
  date: string | null;
  detail: string | null;
  endsJourney: boolean;
  vote: JourneyVoteModel | null;
}

const JOURNEY_TONE: Record<JourneyStatus, JourneyTone> = {
  complete: 'done',
  passed: 'done',
  passed_no_roll_call: 'done',
  failed: 'failed',
  vetoed: 'failed',
  no_roll_call: 'neutral',
  not_recorded: 'neutral',
  pending: 'pending',
};

/* Only the two parties that organize the chamber get their own color on the vote bar (also the
   tailwind.config.js rule: party colors never become page chrome). Everyone else -- Independents,
   any other letter -- reads in the same neutral gray as "not voting", not a third hue: distinct
   from the party.i badge color, which is a different, member-identity context. Within a
   direction (Yea or Nay), whichever of R/D cast more votes gets its full party color; the other
   gets a lighter tint of its own color, so a large majority and a small crossover read at a
   glance without a legend (see design-refactor-bills PR, and the "Bill Detail Redesign" mockup
   this reproduces). */
const RED = '#B8202F';
const RED_TINT = '#E3A5AB';
const BLUE = '#1F4F92';
const BLUE_TINT = '#ABC0DD';
const NEUTRAL = '#676E75'; // shared by "not voting" and any non-R/D position on the bar
const PARTY_WORD: Record<string, string> = { D: 'Democrat', R: 'Republican', I: 'Independent' };

/** Element id of a roll call's row in the bill page's Roll calls card. */
export function rollCallAnchor(chamber: string, session: number, rollNumber: number): string {
  return `roll-call-${chamber}-${session}-${rollNumber}`;
}

/** The word for the bar's non-R/D bucket: the one other letter's full party name (congressional
 *  vote records realistically carry only R, D and I), or "Other" when more than one is mixed
 *  together. */
function otherPartyWord(otherParties: { party: string; count: number }[]): string {
  const distinct = otherParties.filter((p) => p.count > 0);
  if (distinct.length === 1) return PARTY_WORD[distinct[0].party] ?? distinct[0].party;
  return 'Other';
}

function directionSegments(
  direction: 'Yea' | 'Nay',
  rCount: number,
  dCount: number,
  otherParties: { party: string; count: number }[],
  total: number,
): VoteSegmentModel[] {
  const rLeads = rCount >= dCount;
  const segments: VoteSegmentModel[] = [];
  if (rCount > 0) {
    segments.push({
      key: `${direction}-R`,
      direction,
      party: 'R',
      count: rCount,
      pct: (rCount / total) * 100,
      color: rLeads ? RED : RED_TINT,
      label: `${direction} · Republican ${formatNumber(rCount)}`,
      legendLabel: `${direction} · Republican`,
      barLabel: `${formatNumber(rCount)} ${direction.toUpperCase()} · R`,
      isLeader: rLeads,
    });
  }
  if (dCount > 0) {
    segments.push({
      key: `${direction}-D`,
      direction,
      party: 'D',
      count: dCount,
      pct: (dCount / total) * 100,
      color: rLeads ? BLUE_TINT : BLUE,
      label: `${direction} · Democrat ${formatNumber(dCount)}`,
      legendLabel: `${direction} · Democrat`,
      barLabel: `${formatNumber(dCount)} ${direction.toUpperCase()} · D`,
      isLeader: !rLeads,
    });
  }
  const otherCount = otherParties.reduce((sum, p) => sum + p.count, 0);
  if (otherCount > 0) {
    const word = otherPartyWord(otherParties);
    segments.push({
      key: `${direction}-other`,
      direction,
      party: null,
      count: otherCount,
      pct: (otherCount / total) * 100,
      color: NEUTRAL,
      label: `${direction} · ${word} ${formatNumber(otherCount)}`,
      legendLabel: `${direction} · ${word}`,
      barLabel: `${formatNumber(otherCount)} ${direction.toUpperCase()} · ${word}`,
      isLeader: false,
    });
  }
  return segments;
}

/** One bar for the whole vote: Yea (by party), then Nay (by party), then Not voting, each
 *  segment's width its share of the vote total. Counts are mart.bill_passage_vote columns; the
 *  shares are computed here (there is no mart column at this grain), the same category of
 *  frontend arithmetic as every other width-from-a-count bar on the site. */
function voteBar(vote: PassageVote): VoteBarModel {
  const total = vote.yea_total + vote.nay_total + vote.present_total + vote.not_voting_total;
  const count = (party: string, direction: 'yea' | 'nay') =>
    vote.parties.find((p) => p.party === party)?.[direction] ?? 0;
  const otherParties = (direction: 'yea' | 'nay') =>
    vote.parties
      .filter((p) => p.party !== 'R' && p.party !== 'D')
      .map((p) => ({ party: p.party, count: p[direction] }));

  const segments = [
    ...directionSegments('Yea', count('R', 'yea'), count('D', 'yea'), otherParties('yea'), total),
    ...directionSegments('Nay', count('R', 'nay'), count('D', 'nay'), otherParties('nay'), total),
  ];
  const notVoting = vote.not_voting_total + vote.present_total;
  if (notVoting > 0) {
    segments.push({
      key: 'not-voting',
      direction: 'Not voting',
      party: null,
      count: notVoting,
      pct: (notVoting / total) * 100,
      color: NEUTRAL,
      label: `Not voting ${formatNumber(notVoting)}`,
      legendLabel: 'Not voting',
      barLabel: `${formatNumber(notVoting)} NOT VOTING`,
      isLeader: false,
    });
  }
  return { segments, ariaLabel: segments.map((s) => s.label).join(', ') };
}

/** Calendar days between the first and last shown stage's dates ("Bill Detail Redesign" mockup
 *  header, e.g. "45 days"); null when fewer than two stages carry a date. Pure arithmetic on
 *  dates the journey already has, not a new figure from the mart. */
function journeyDurationDays(stages: JourneyStage[]): number | null {
  const dates = stages.map((s) => s.date).filter((d): d is string => d !== null);
  if (dates.length < 2) return null;
  return daysBetween(parseDate(dates[0]), parseDate(dates[dates.length - 1]));
}

/** The vote journey from GET /bills/{congress}/{type}/{number} `journey`: labels, statuses,
 *  dates and bar widths are mart columns; this only formats them and picks the tone. */
export function buildJourney(stages: JourneyStage[]): JourneyStageModel[] {
  return stages.map((stage) => ({
    key: stage.stage_key,
    label: stage.label,
    statusLabel: stage.status_label,
    tone: JOURNEY_TONE[stage.status],
    date: stage.date ? formatDate(stage.date) : null,
    // a vote stage's status already says Passed or Failed; its question says what was voted on
    detail: stage.vote ? stage.vote.question : stage.detail,
    endsJourney: stage.ends_journey,
    vote: stage.vote
      ? {
          chamber: stage.vote.chamber === 'house' ? 'house' : 'senate',
          tally: `${stage.vote.yea_total}–${stage.vote.nay_total}`,
          yeaCount: stage.vote.yea_total,
          nayCount: stage.vote.nay_total,
          // folded with `present`, same as the bar's own not-voting segment (both are 0 for
          // nearly every passage vote; see mart.bill_passage_vote in the data dictionary)
          notVotingCount: stage.vote.not_voting_total + stage.vote.present_total,
          href: `#${rollCallAnchor(stage.vote.chamber, stage.vote.session, stage.vote.roll_number)}`,
          linkLabel: `${stage.vote.chamber === 'house' ? 'House' : 'Senate'} roll call ${stage.vote.roll_number}`,
          majority: stage.vote.majority_label,
          // The Senate breaks a tie with the Vice President's constitutional vote; the House has
          // no equivalent, so a tied House vote can only be a tied failure, never "VP tiebreak".
          tiebreak:
            stage.vote.chamber === 'senate' &&
            stage.vote.passed &&
            stage.vote.yea_total === stage.vote.nay_total,
          bar: voteBar(stage.vote),
        }
      : null,
  }));
}

/** "R-WI-1" for a representative, "R-AR" for a senator, "" when the source says neither. */
export function memberMeta(
  party: string | null,
  state: string | null,
  district: number | null,
): string {
  const parts = [party, state].filter(Boolean);
  const base = parts.join('-');
  return district === null || district === undefined ? base : `${base}-${district}`;
}

function summaryModel(detail: BillDetail): BillSummaryModel | null {
  if (!detail.summary) return null;
  const versionRow = (v: BillSummaryVersion): SummaryVersionRow => ({
    label: v.action_desc,
    date: formatDate(v.action_date),
    current: v.is_latest,
  });
  return {
    asOf: formatDate(detail.summary.action_date),
    stage: detail.summary.action_desc,
    html: sanitizeSummaryHtml(detail.summary.text_html),
    versions: detail.summary_versions.map(versionRow),
  };
}

/** Why there is no summary, in words. CRS writes summaries after introduction and skips many
 *  minor measures, so an absent one is normal and says nothing about the bill. */
function summaryEmptyMessage(detail: BillDetail): string | null {
  if (detail.summary) return null;
  if (detail.kind === 'amendment') {
    return 'The Congressional Research Service does not summarise amendments.';
  }
  return (
    'The Congressional Research Service has not published a summary of this bill. ' +
    'Summaries are written after introduction and many measures never receive one.'
  );
}

function actionGroups(actions: BillAction[]): ActionGroup[] {
  const groups: ActionGroup[] = [];
  for (const a of actions) {
    const date = formatLongDate(a.action_date);
    const meta = [a.action_type, a.source_system].filter(Boolean).join(' · ');
    const item = { text: a.action_text ?? a.action_code ?? 'Action recorded', meta };
    const last = groups[groups.length - 1];
    if (last && last.date === date) last.items.push(item);
    else groups.push({ date, items: [item] });
  }
  return groups;
}

/** "1 Democrat", "12 Democrats". The count is the mart column; only the word changes. */
export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** The line in a card's top corner, matching the action history's treatment across all three
 *  lists: how many rows and which way they run. */
export function listMeta(count: number, ordering: string): string {
  return count === 0 ? 'None recorded' : `${count} recorded · ${ordering}`;
}

function cosponsorsModel(detail: BillDetail): CosponsorsModel {
  const c = detail.cosponsors;
  const chips = [
    { label: countLabel(c.democratic, 'Democrat', 'Democrats'), count: c.democratic },
    { label: countLabel(c.republican, 'Republican', 'Republicans'), count: c.republican },
    { label: countLabel(c.other, 'other', 'other'), count: c.other },
  ].filter((chip) => chip.count > 0);
  return {
    total: c.total,
    withdrawn: c.withdrawn,
    meta: listMeta(c.total, 'earliest first'),
    chips,
    rows: detail.cosponsor_list.map((p: BillCosponsor) => ({
      name: p.name,
      meta: memberMeta(p.party, p.state, p.district),
      date: formatDate(p.date),
      withdrawn: p.is_withdrawn,
      href: p.is_tracked_member ? `/members/${p.bioguide_id}` : null,
    })),
  };
}

function rollCallRows(detail: BillDetail): RollCallRow[] {
  return detail.roll_calls.map((r: BillRollCall) => ({
    anchor: rollCallAnchor(r.chamber, r.session, r.roll_number),
    heading: `${r.chamber === 'house' ? 'House' : 'Senate'} roll call ${r.roll_number} · ${formatDate(r.vote_date)}`,
    question: r.question,
    tally: `${r.yea_total}–${r.nay_total}`,
    detail: [r.result, `${r.present_total} present`, `${r.not_voting_total} not voting`]
      .filter(Boolean)
      .join(' · '),
    positions: r.tracked_positions.map((p) => ({
      name: p.name,
      party: p.party,
      position: p.position,
    })),
    positionSummary: rollCallPositionSummary(r.tracked_positions),
    source: r.source_url,
  }));
}

/** Everything the bill page renders, from one GET /bills/{congress}/{type}/{number} row.
 *  Formatting and labelling only: every count is an API field, which is a mart column. */
export function buildBillPage(detail: BillDetail): BillPageModel {
  const sponsorParty = detail.sponsor.party;
  return {
    label: detail.label,
    title: detail.title,
    kindLabel: detail.kind === 'amendment' ? 'Amendment' : 'Bill',
    congress: congressLabel(detail.congress),
    policyArea: detail.policy_area,
    introduced: formatDate(detail.introduced_date),
    sponsorName: detail.sponsor.name,
    sponsorMeta: [
      sponsorParty ? PARTY_WORD[sponsorParty] ?? sponsorParty : null,
      memberMeta(null, detail.sponsor.state, detail.sponsor.district),
    ]
      .filter(Boolean)
      .join(' · '),
    sponsorHref:
      detail.sponsor.is_tracked && detail.sponsor.bioguide_id
        ? `/members/${detail.sponsor.bioguide_id}`
        : null,
    latestAction: detail.latest_action_date
      ? {
          date: formatDate(detail.latest_action_date),
          text: detail.latest_action_text ?? '',
        }
      : null,
    amends:
      detail.amended_bill_congress && detail.amended_bill_type && detail.amended_bill_number
        ? {
            label: `${detail.amended_bill_type.toUpperCase()} ${detail.amended_bill_number}`,
            href: billPath(
              detail.amended_bill_congress,
              detail.amended_bill_type,
              detail.amended_bill_number,
            ),
          }
        : null,
    congressGovUrl: detail.congress_gov_url,
    summary: summaryModel(detail),
    summaryEmpty: summaryEmptyMessage(detail),
    actions: actionGroups(detail.actions),
    actionCount: detail.action_count,
    actionsMeta: listMeta(detail.action_count, 'most recent first'),
    cosponsors: cosponsorsModel(detail),
    rollCalls: rollCallRows(detail),
    rollCallsMeta: listMeta(detail.roll_call_count, 'most recent first'),
    journey: buildJourney(detail.journey),
    journeyDurationDays: journeyDurationDays(detail.journey),
  };
}

export interface MapViewModel {
  key: 'district' | 'state';
  /** The toggle button's text. */
  label: string;
  ariaLabel: string;
  viewBox: string;
  outline: string;
  counties: { geoid: string; name: string; d: string }[];
  /** State view only: the member's district drawn in the state's frame. */
  district: string | null;
}

export interface DemographicFact {
  label: string;
  value: string;
  /** "± 1,023": the ACS margin of error at 90 percent confidence, null when Census gave none. */
  margin: string | null;
  note?: string;
}

export interface RaceRow {
  key: RaceKey;
  label: string;
  pct: number;
  text: string;
}

export interface DemographicsModel {
  /** "2020–2024" */
  period: string;
  population: { value: string; margin: string | null };
  facts: DemographicFact[];
  race: RaceRow[];
}

export interface ConstituencyModel {
  /** "Wisconsin’s 1st District", "Wisconsin" */
  place: string;
  /** What the figures describe: a district (House) or the whole state (Senate). */
  area: 'district' | 'state';
  views: MapViewModel[];
  /** "119th Congress" when a map is drawn: the Congress whose district lines these are. */
  boundaryCongress: string | null;
  demographics: DemographicsModel | null;
  sources: { label: string; href: string }[];
}

const RACE_LABELS: Record<RaceKey, string> = {
  white: 'White',
  black: 'Black or African American',
  native: 'American Indian and Alaska Native',
  asian: 'Asian',
  pacific: 'Native Hawaiian and Pacific Islander',
  other: 'Some other race',
  multiple: 'Two or more races',
  hispanic: 'Hispanic or Latino (any race)',
};

// Public pages behind the two Census sources; the API URLs in `sources` need a key to open.
const SOURCE_LINKS: Record<string, { label: string; href: string }> = {
  census_acs: {
    label: 'American Community Survey',
    href: 'https://www.census.gov/data/developers/data-sets/acs-5year.html',
  },
  census_boundary: {
    label: 'Census boundary files',
    href: 'https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html',
  },
};

const shareMargin = (n: number) => `${n.toFixed(1)} pts`;

interface FactSpec {
  label: string;
  field:
    | 'median_age'
    | 'median_household_income'
    | 'households'
    | 'bachelors_or_higher_pct'
    | 'high_school_or_higher_pct'
    | 'unemployment_pct'
    | 'poverty_pct';
  format: (n: number) => string;
  marginFormat?: (n: number) => string;
  note?: string;
}

const FACT_SPECS: FactSpec[] = [
  { label: 'Median age', field: 'median_age', format: (n) => n.toFixed(1), note: 'years' },
  { label: 'Median household income', field: 'median_household_income', format: formatMoney },
  { label: 'Households', field: 'households', format: formatNumber },
  {
    label: 'Bachelor’s degree or higher',
    field: 'bachelors_or_higher_pct',
    format: formatShare,
    marginFormat: shareMargin,
    note: 'of adults 25 and over',
  },
  {
    label: 'High school or higher',
    field: 'high_school_or_higher_pct',
    format: formatShare,
    marginFormat: shareMargin,
    note: 'of adults 25 and over',
  },
  {
    label: 'Unemployment rate',
    field: 'unemployment_pct',
    format: formatShare,
    marginFormat: shareMargin,
    note: 'of the civilian labor force',
  },
  {
    label: 'Below the poverty level',
    field: 'poverty_pct',
    format: formatShare,
    marginFormat: shareMargin,
    note: 'of all people',
  },
];

function margin(e: Estimate, format: (n: number) => string): string | null {
  return e.margin === null ? null : `± ${format(e.margin)}`;
}

/** The Constituency tab from mart.member_constituency and mart.constituency_demographics, or
 *  null when the API has neither a map nor demographics, in which case the tab is shown as not
 *  yet published. Every figure is the mart's; this formats, labels and sorts the race shares. */
export function buildConstituency(
  c: ConstituencyResponse,
  seat: MemberDetail['seat'],
): ConstituencyModel | null {
  if (c.map === null && c.demographics === null) return null;
  const state = seat.state_name ?? seat.state;
  const area = c.chamber === 'house' && c.district !== 0 ? 'district' : 'state';
  const place = c.chamber === 'house' && c.district !== 0 ? seatLong(seat) : state;

  const views: MapViewModel[] = (c.map?.views ?? []).map((v) => ({
    key: v.key,
    label: v.key === 'district' ? 'District' : 'Statewide',
    ariaLabel:
      v.key === 'district'
        ? `Map of ${place} with its county lines`
        : v.district
          ? `Map of ${state} with ${place} highlighted`
          : `Map of ${state} with its county lines`,
    viewBox: `0 0 ${v.width} ${v.height}`,
    outline: v.outline,
    counties: v.counties,
    district: v.district,
  }));

  const d = c.demographics;
  const demographics: DemographicsModel | null = d
    ? {
        period: d.period.replace('-', '–'),
        population: {
          value: d.population.value === null ? 'n/a' : formatNumber(d.population.value),
          margin: margin(d.population, formatNumber),
        },
        facts: FACT_SPECS.map((f) => ({ f, e: d[f.field] }))
          .filter(({ e }) => e.value !== null)
          .map(({ f, e }) => ({
            label: f.label,
            value: f.format(e.value as number),
            margin: margin(e, f.marginFormat ?? f.format),
            ...(f.note ? { note: f.note } : {}),
          })),
        race: d.race
          .filter((r): r is { key: RaceKey; pct: number } => r.pct !== null)
          .sort((a, b) => b.pct - a.pct)
          .map((r) => ({ key: r.key, label: RACE_LABELS[r.key], pct: r.pct, text: formatShare(r.pct) })),
      }
    : null;

  const sources = [...new Set(c.sources.map((s) => s.source))]
    .map((s) => SOURCE_LINKS[s])
    .filter((s): s is { label: string; href: string } => s !== undefined);

  return {
    place,
    area,
    views,
    boundaryCongress: views.length > 0 && c.congress ? `${ordinal(c.congress)} Congress` : null,
    demographics,
    sources,
  };
}

export interface CommitteeIndustriesModel {
  mapped: {
    key: string;
    name: string;
    reason: string | null;
    industries: { key: string; industry: string; codes: string; basis: string }[];
  }[];
  unmapped: { key: string; name: string; reason: string | null }[];
}

/** The committee-to-industry list behind the trade overlap notes (ADR 0032), as the methods page
 *  shows it: SIC codes as four digits ("0100–0999"), mapped committees first. Formats only. */
export function buildCommitteeIndustries(r: CommitteeIndustriesResponse): CommitteeIndustriesModel {
  const sic = (n: number) => String(n).padStart(4, '0');
  return {
    mapped: r.committees
      .filter((c) => c.mapped)
      .map((c) => ({
        key: c.thomas_id,
        name: c.name,
        reason: c.reason,
        industries: c.industries.map((i) => ({
          key: `${c.thomas_id}-${i.sic_from}`,
          industry: i.industry,
          codes: i.sic_from === i.sic_to ? sic(i.sic_from) : `${sic(i.sic_from)}–${sic(i.sic_to)}`,
          basis: i.basis,
        })),
      })),
    unmapped: r.committees
      .filter((c) => !c.mapped)
      .map((c) => ({ key: c.thomas_id, name: c.name, reason: c.reason })),
  };
}
