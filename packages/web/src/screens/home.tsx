import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CHANGE_TYPE, RELATIONSHIP, type AccountRow, type ChangeRow, type HomeView, type JobRow } from '@orgsight/shared';
import { useOpen } from '../components/forms.tsx';
import { DataTable, type Column } from '../components/table.tsx';
import { Card, CHANGE_TONE, Chip, CoverageBar, Empty, Failed, Later, Loading, Page } from '../components/ui.tsx';
import { age, clockTime, homeQuery, plural, shortDate } from '../lib.ts';

const standing = (a: AccountRow) => {
  if (a.accountRelationship && a.accountRelationship !== 'none') return RELATIONSHIP[a.accountRelationship];
  if (!a.relationships.length) return 'None yet';
  return a.relationships.slice(0, 2).map((r) => `${r.count} ${RELATIONSHIP[r.relationship].toLowerCase()}`).join(', ');
};
export const accountColumns: Column<AccountRow>[] = [
  { key: 'name', head: 'Account', width: '24%', rowHead: true, sort: (a) => a.name, cell: (a) => <Link to="/accounts/$id" params={{ id: a.id }} className="link">{a.name}</Link> },
  { key: 'teams', head: 'Teams', width: '9%', sort: (a) => a.teams, cell: (a) => a.teams },
  { key: 'people', head: 'People', width: '9%', sort: (a) => a.people, cell: (a) => a.people },
  { key: 'coverage', head: 'Coverage', width: '16%', sort: (a) => a.coveragePct, cell: (a) => <CoverageBar pct={a.coveragePct} label /> },
  { key: 'standing', head: 'Where we stand', width: '21%', sort: standing, cell: standing },
  { key: 'change', head: 'Last change', width: '21%', sort: (a) => a.lastChange?.at ?? '', cell: (a) => (a.lastChange ? `${shortDate(a.lastChange.at)}: ${a.lastChange.text}` : a.researching ? 'Researching now' : 'None yet') },
];

const Need = ({ n, title, detail, children }: { n: number; title: string; detail: string; children: ReactNode }) => (
  <div className="card flex flex-col gap-1.5 px-[18px] py-4">
    <div className="flex items-baseline gap-2.5"><span className="font-head text-[26px] leading-normal font-semibold tracking-[-0.01em]">{n}</span><span className="font-semibold">{title}</span></div>
    <div className="text-caption text-muted">{detail}</div>
    <div className="mt-0.5 text-control font-semibold">{children}</div>
  </div>
);

/** The team's name inside the sentence becomes the link. */
function ChangeText({ c }: { c: ChangeRow }) {
  const at = c.teamName ? c.text.indexOf(c.teamName) : -1;
  if (at < 0 || !c.teamId) return <>{c.text}</>;
  return <>{c.text.slice(0, at)}<Link to="/teams/$id" params={{ id: c.teamId }} className="link">{c.teamName}</Link>{c.text.slice(at + c.teamName!.length)}</>;
}

export const JobRowItem = ({ job }: { job: JobRow }) => (
  <div className="flex flex-col gap-1.5 border-t border-line-soft py-2.5">
    <div className="flex gap-2.5"><span className="flex-1 font-semibold">{job.label}</span><span className="text-caption text-muted">{job.progress}%</span></div>
    <div role="progressbar" aria-label={job.label} aria-valuenow={job.progress} aria-valuemin={0} aria-valuemax={100} className="h-1 rounded-[2px] bg-track"><div className="h-1 rounded-[2px] bg-accent" style={{ width: `${job.progress}%` }} /></div>
    <div className="text-caption text-muted">{job.stepText}{job.costUsd > 0 && ` Spent $${job.costUsd.toFixed(2)} so far.`}</div>
  </div>
);

export function Home() {
  const q = useQuery(homeQuery);
  if (q.isPending) return <Loading top={110} />;
  if (q.isError) return <Failed what="account list" error={q.error} retry={() => q.refetch()} />;
  return <HomeBody d={q.data} />;
}

function HomeBody({ d }: { d: HomeView }) {
  const open = useOpen();
  const sf = d.salesforce.ready + d.salesforce.conflicts;
  const refreshed = d.lastRefreshAt && ` The weekly refresh ran ${age(d.lastRefreshAt, d.now)}${d.lastRefreshAt.length > 10 ? ` at ${clockTime(d.lastRefreshAt)}` : ''}.`;
  return (
    <Page>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-[1_1_min(360px,100%)] flex-col gap-1.5">
          <h1 className="text-[30px] leading-[1.15]">Your accounts</h1>
          <p className="text-muted">{plural(d.counts.accounts, 'account')}, {plural(d.counts.teams, 'team')}, {plural(d.counts.people, 'person', 'people')}.{refreshed}</p>
        </div>
        <div className="flex gap-2"><button type="button" className="btn" onClick={() => open({ kind: 'import' })}>Import CSV</button><Later m={2}>Paste a profile</Later></div>
      </div>

      {(d.review.total > 0 || d.oldRelationships.length > 0 || sf > 0) && (
        <section aria-label="Needs you" className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3.5">
          {d.review.total > 0 && (
            <Need n={d.review.total} title={d.review.total === 1 ? 'item to review' : 'items to review'} detail={`${plural(d.review.personMatches, 'person match', 'person matches')}, ${plural(d.review.teamMerges, 'team merge')}, ${plural(d.review.conflicts, 'conflict')} with your entries`}>
              <Link to="/review" className="link">Open the review queue</Link>
            </Need>
          )}
          {d.oldRelationships.length > 0 && (
            <Need n={d.oldRelationships.length} title={`${d.oldRelationships.length === 1 ? 'relationship' : 'relationships'} older than 90 days`} detail={d.oldRelationships.map((r) => r.label).join(', ')}>
              <Link to="/teams/$id" params={{ id: d.oldRelationships[0]!.teamId }} className="link">Open the oldest</Link>
            </Need>
          )}
          {sf > 0 && (
            <Need n={sf} title={`Salesforce ${sf === 1 ? 'change' : 'changes'} waiting`} detail={`${d.salesforce.ready} ready to send, ${d.salesforce.conflicts} changed in Salesforce since the last sync`}>
              <Link to="/sync" className="link">Review before sending</Link>
            </Need>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-start gap-[18px]">
        <section aria-label="Accounts" className="card flex min-w-0 flex-[999_1_min(600px,100%)] flex-col overflow-hidden">
          <div className="flex flex-wrap items-center gap-2.5 px-[18px] pt-[18px] pb-3"><h2 className="flex-1 text-[16px]">Accounts</h2><span className="text-caption text-muted">Select a column to sort</span></div>
          {d.accounts.length
            ? <DataTable label="Accounts table" columns={accountColumns} rows={d.accounts} minWidth={680} initial={{ key: 'change', desc: true }} />
            : <div className="px-[18px] pb-[18px]"><Empty action={<button type="button" className="btn btn-primary" onClick={() => open({ kind: 'account' })}>Add an account</button>}>Your accounts will appear here.</Empty></div>}
        </section>
        <aside aria-label="Activity" className="flex min-w-0 flex-[1_1_min(360px,100%)] flex-col gap-[18px]">
          <Card title="Changes this week" aside={<Link to="/changes" className="link text-caption">All changes</Link>}>
            {d.changes.length ? d.changes.map((c) => (
              <div key={c.id} className="flex items-start gap-2.5 border-t border-line-soft py-2.5">
                <div className="w-[126px] flex-none"><Chip tone={CHANGE_TONE[c.type]}>{CHANGE_TYPE[c.type]}</Chip></div>
                <div className="min-w-0 flex-1"><ChangeText c={c} /></div>
                <span className="flex-none text-caption text-muted">{shortDate(c.at, d.now)}</span>
              </div>
            )) : <Empty>New teams, departures and postings will appear here as you update your accounts, or after research.</Empty>}
          </Card>
          <Card title="Research running">
            {d.jobs.length ? d.jobs.map((j) => <JobRowItem key={j.id} job={j} />) : <Empty>Nothing is running. Research on a new account shows its progress here.</Empty>}
          </Card>
        </aside>
      </div>
    </Page>
  );
}
