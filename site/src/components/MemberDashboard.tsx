// Ported from design/src/pages/MemberDashboard.jsx, then reorganised into tabs. Server
// component: every prop is built at build time in src/lib/model.ts from API rows. The header
// (identity, facts, stats, term progress) stays in view; everything below it is a tab, and each
// tab is one function here, so a section can grow without touching the others.
import type {
  CommitteeRow,
  ConstituencyModel,
  ContactModel,
  DateRange,
  ElectionModel,
  FundraisingModel,
  KeyDateRow,
  MemberHeaderModel,
  PolicyAreaCount,
  RecordModel,
  Stat,
  StatementsModel,
  StockTradesModel,
  AnnualReportsModel,
  TermModel,
  VoteRow,
} from '@/lib/model';
import { withPressLink } from '@/lib/model';
import { ConstituencyTab } from './ConstituencyPanel';
import { ContactTab } from './ContactCards';
import { FundraisingCard } from './FundraisingCard';
import { MemberFacts, MemberHeader, StatStrip, TermProgress } from './MemberHeader';
import { MemberTabs, type TabSpec } from './MemberTabs';
import { RollCallVotes } from './RollCallVotes';
import { CommitteesCard, KeyDatesCard, NextElectionCard } from './SideCards';
import { Breadcrumb } from './SiteChrome';
import { PageShell } from './SiteFrame';
import { StatementsTab } from './StatementsTab';
import { AnnualDisclosureTab } from './AnnualDisclosureTab';
import { StockTradesTab } from './StockTradesTab';
import { RecordCard } from './TermCards';

export interface DashboardProps {
  member: MemberHeaderModel;
  stats: Stat[];
  term: TermModel;
  votes: VoteRow[];
  /** Set while the source of this member's roll calls is refusing the nightly reader. */
  votesNotice?: string | null;
  /** "119th Congress": the Congress the vote list covers. */
  congressLabel: string;
  policyAreas: PolicyAreaCount[];
  dateRanges: DateRange[];
  record: RecordModel;
  election: ElectionModel | null;
  committees: CommitteeRow[];
  /** Null when the source has no contact information: the tab is then left out. */
  contact: ContactModel | null;
  /** Null when there is nowhere to send a reader. Only a feed gets the tab; a link goes on Contact. */
  statements: StatementsModel | null;
  /** Always present: a House member's reports, or the reason there are none to show. */
  stockTrades: StockTradesModel;
  /** The annual reports listed above the trades on the same tab (ADR 0027). */
  annualReports: AnnualReportsModel;
  /** Null when the API has neither a map nor demographics: the tab is then left out. */
  constituency: ConstituencyModel | null;
  keyDates: KeyDateRow[];
  fundraising: FundraisingModel;
  lastUpdated: string | null;
}

/* Congress activity: what the member does in the chamber. Votes take the wide column; their
   committees and record sit beside it. */
function CongressActivityTab(props: DashboardProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-main gap-7 items-start">
      <div className="min-w-0">
        {props.votesNotice ? (
          <p role="note" className="text-meta text-ink2 border border-rule px-4 py-3 mt-0 mb-4">
            {props.votesNotice}{' '}
            <a
              href="https://www.senate.gov/legislative/votes_new.htm"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Senate.gov roll call votes
            </a>
          </p>
        ) : null}
        <RollCallVotes
          votes={props.votes}
          congressLabel={props.congressLabel}
          policyAreas={props.policyAreas}
          dateRanges={props.dateRanges}
        />
      </div>
      <div className="flex flex-col gap-5 min-w-0">
        <CommitteesCard committees={props.committees} />
        <RecordCard record={props.record} />
      </div>
    </div>
  );
}

/* Election: fundraising takes the wide column at full size; the next election and the calendar
   sit beside it. */
function ElectionTab(props: DashboardProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-main gap-7 items-start">
      <div className="min-w-0">
        <FundraisingCard model={props.fundraising} />
      </div>
      <div className="flex flex-col gap-5 min-w-0">
        <NextElectionCard election={props.election} />
        <KeyDatesCard dates={props.keyDates} />
      </div>
    </div>
  );
}

/* A tab with nothing to show is left out, and returns when its data arrives. */
export function memberTabs(props: DashboardProps): TabSpec[] {
  const { member, statements } = props;
  const contact = withPressLink(props.contact, statements);
  const tabs: TabSpec[] = [
    { id: 'activity', label: 'Congress activity', content: <CongressActivityTab {...props} /> },
    { id: 'election', label: 'Election', content: <ElectionTab {...props} /> },
  ];
  if (contact) {
    tabs.push({ id: 'contact', label: 'Contact', content: <ContactTab contact={contact} /> });
  }
  // ADR 0033: two tabs, not one with sub-tabs. The trades keep the old id, so #stock-trades links
  // (from when the one tab held both) still land on the trades.
  tabs.push(
    {
      id: 'stock-trades',
      label: 'Stock trades',
      content: <StockTradesTab model={props.stockTrades} name={member.name} />,
    },
    {
      id: 'annual-disclosure',
      label: 'Annual disclosure',
      content: <AnnualDisclosureTab annual={props.annualReports} name={member.name} />,
    },
  );
  // Without a feed there is only a link to the office's press page, which the Contact tab carries.
  if (statements?.mode === 'feed') {
    tabs.push({
      id: 'statements',
      label: 'Public statements',
      content: <StatementsTab model={statements} />,
    });
  }
  if (props.constituency) {
    tabs.push({
      id: 'constituency',
      label: 'Constituency',
      content: <ConstituencyTab model={props.constituency} />,
    });
  }
  return tabs;
}

export function MemberDashboard(props: DashboardProps) {
  const { member } = props;
  return (
    <PageShell active="Congress" lastUpdated={props.lastUpdated}>

        <section className="px-7 pt-5 pb-7 flex flex-col gap-[18px]">
          <Breadcrumb name={member.name} />
          <MemberHeader member={member} />
          <MemberFacts facts={member.facts} />
          <StatStrip stats={props.stats} />
          <TermProgress term={props.term} />
        </section>

        <MemberTabs tabs={memberTabs(props)} />

    </PageShell>
  );
}
