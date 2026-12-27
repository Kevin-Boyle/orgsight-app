import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { OPENNESS, RELATIONSHIP, SENTIMENT, TEAM_STATUS, type AccountView, type TeamCardData } from '@orgsight/shared';
import { FactMarker } from '../components/evidence.tsx';
import { Filter } from '../components/filter.tsx';
import { useOpen } from '../components/forms.tsx';
import { DataTable, type Column } from '../components/table.tsx';
import { Card, Chip, Columns, CoverageBar, Empty, Failed, Later, laterText, Loading, Page, RELATIONSHIP_TONE, Row, STATUS_TONE, type Tone } from '../components/ui.tsx';
import { PeopleTable } from './lists.tsx';
import { accountQuery, age, fullDate, plural, shortDate } from '../lib.ts';

const VIEWS = [['map', 'Org map'], ['list', 'Team list'], ['people', 'People'], ['timeline', 'Timeline']] as const;
type View = (typeof VIEWS)[number][0];
const COLOURS = { relationship: 'relationship', sentiment: 'sentiment', openness: 'openness', status: 'status' } as const;
type Colour = keyof typeof COLOURS;

const chipFor = (t: TeamCardData, by: Colour): { tone: Tone; text: string } => {
  if (by === 'status') return { tone: STATUS_TONE[t.status], text: TEAM_STATUS[t.status] };
  if (by === 'sentiment') return { tone: ({ positive: 'green', negative: 'red', mixed: 'amber', neutral: 'grey', unknown: 'grey' } as const)[t.sentiment], text: t.sentiment === 'unknown' ? 'Sentiment unknown' : SENTIMENT[t.sentiment] };
  if (by === 'openness') return { tone: ({ actively_looking: 'green', open: 'green', not_now: 'amber', closed: 'red', unknown: 'grey' } as const)[t.openness], text: t.openness === 'unknown' ? 'Openness unknown' : OPENNESS[t.openness] };
  return { tone: RELATIONSHIP_TONE[t.relationship], text: RELATIONSHIP[t.relationship] };
};
const leadText = (t: TeamCardData) => (t.lead ? `${t.lead.name}${t.lead.confirmed ? '' : ' (likely)'}` : t.status === 'possibly_disbanded' ? 'None' : 'Not known');

export function TeamCard({ team: t, colour }: { team: TeamCardData; colour: Colour }) {
  const chip = chipFor(t, colour);
  return (
    <Link to="/teams/$id" params={{ id: t.id }} className={`flex flex-col gap-2 rounded-[10px] border bg-surface p-3 hover:border-accent ${t.basis === 'inferred' ? 'border-dashed border-line-dashed' : 'border-line'}`}>
      <div className="flex items-center gap-2"><span className="flex-1 text-[14px] font-semibold">{t.name}</span><Chip tone={STATUS_TONE[t.status]}>{TEAM_STATUS[t.status]}</Chip></div>
      <div className="text-caption text-muted">{plural(t.people, 'person', 'people')}. Lead: {leadText(t)}</div>
      <div className="flex items-center gap-2"><Chip tone={chip.tone}>{chip.text}</Chip><div className="flex-1" /><div className="w-[54px]"><CoverageBar pct={t.coveragePct} width={54} /></div></div>
    </Link>
  );
}

function GroupColumn({ group: g, colour, accountId }: { group: AccountView['groups'][number]; colour: Colour; accountId: string }) {
  const open = useOpen();
  const [all, setAll] = useState(false);
  const cut = !all && g.teams.length > 12;
  return (
    <div className="flex min-w-0 flex-[1_1_min(240px,100%)] flex-col">
      <div aria-hidden className={`h-[18px] w-0 self-center border-l-[1.5px] border-connector ${g.fact?.basis === 'stated' || g.fact?.basis === 'entered' ? '' : 'border-dashed'}`} />
      <section aria-label={g.name} className="flex flex-col gap-2.5 rounded-[12px] bg-group p-3">
        <div className="flex flex-col gap-0.5 px-0.5 pt-0.5 pb-1">
          <div className="flex items-center gap-2"><h2 className="flex-1 text-[15px]">{g.name}</h2>{g.id && <button type="button" aria-label={`Edit ${g.name}`} className="link min-h-6 px-1 text-caption" onClick={() => open({ kind: 'group', accountId, group: { id: g.id!, name: g.name, leaderId: g.leaderId } })}>Edit</button>}</div>
          {g.caption && <div className="flex items-center gap-[7px] text-caption text-ink-2">{g.fact && <FactMarker fact={g.fact} about={`who ${g.name} reports to`} />}<span>{g.caption}</span></div>}
        </div>
        {(cut ? g.teams.slice(0, 8) : g.teams).map((t) => <TeamCard key={t.id} team={t} colour={colour} />)}
        {cut && <button type="button" className="btn" onClick={() => setAll(true)}>Show all {g.teams.length}</button>}
        {!g.teams.length && <p className="px-0.5 pb-1 text-caption text-muted">No team here matches the filters.</p>}
      </section>
    </div>
  );
}

const OrgMap = ({ d, groups, colour }: { d: AccountView; groups: AccountView['groups']; colour: Colour }) => (
  <section aria-label="Org map" className="card @container flex flex-col items-stretch px-[18px] py-[22px]">
    {d.leader && (
      <>
        <Link to="/people/$id" params={{ id: d.leader.id }} className="flex flex-col items-center gap-0.5 self-center rounded-[10px] bg-ink px-[18px] py-3 text-center text-white">
          <span className="font-semibold">{d.leader.name}</span><span className="text-caption text-rail-text">{d.leader.title}. {d.leader.note}</span>
        </Link>
        <div aria-hidden className="h-[18px] w-0 self-center border-l-[1.5px] border-connector" />
        {groups.length > 1 && <div aria-hidden className="h-0 self-center border-t-[1.5px] border-connector @max-[748px]:hidden" style={{ width: `calc((100% + 14px) * ${1 - 1 / groups.length})` }} />}
      </>
    )}
    <div className="flex flex-wrap gap-3.5">{groups.map((g) => <GroupColumn key={g.id ?? 'none'} group={g} colour={colour} accountId={d.id} />)}</div>
    <div className="mt-[18px] flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted"><span>Solid line or border: a source states it.</span><span>Dashed: inferred, not yet confirmed.</span><span>Bar: how much of the team page is filled in.</span></div>
  </section>
);

export const listColumns = (d: { now: string }): Column<TeamCardData>[] => [
  { key: 'name', head: 'Team', width: '19%', rowHead: true, sort: (t) => t.name, cell: (t) => <Link to="/teams/$id" params={{ id: t.id }} className="link">{t.name}</Link> },
  { key: 'status', head: 'Status', width: '12%', sort: (t) => t.status, cell: (t) => <Chip tone={STATUS_TONE[t.status]}>{TEAM_STATUS[t.status]}</Chip> },
  { key: 'people', head: 'People', width: '9%', sort: (t) => t.people, cell: (t) => t.people },
  { key: 'lead', head: 'Lead', width: '14%', sort: leadText, cell: leadText },
  { key: 'relationship', head: 'Relationship', width: '13%', sort: (t) => Object.keys(RELATIONSHIP).indexOf(t.relationship), cell: (t) => <Chip tone={RELATIONSHIP_TONE[t.relationship]}>{RELATIONSHIP[t.relationship]}</Chip> },
  { key: 'coverage', head: 'Coverage', width: '12%', sort: (t) => t.coveragePct, cell: (t) => <CoverageBar pct={t.coveragePct} width={60} label /> },
  { key: 'tools', head: 'Tools', width: '12%', cell: (t) => (t.tools.length ? `${t.tools.slice(0, 3).join(', ')}${t.tools.length > 3 ? ` and ${t.tools.length - 3} more` : ''}` : 'None known') },
  { key: 'change', head: 'Last change', width: '9%', sort: (t) => t.lastChange?.at ?? '', cell: (t) => (t.lastChange ? <span title={t.lastChange.text}>{shortDate(t.lastChange.at, d.now)}</span> : 'None') },
];


function AccountPeople({ d }: { d: AccountView }) {
  const open = useOpen();
  return (
    <section aria-label="People" className="card flex flex-col overflow-hidden">
      <div className="flex items-center gap-2.5 px-[18px] pt-[18px] pb-3"><h2 className="flex-1 text-[16px]">People</h2><button type="button" className="btn" onClick={() => open({ kind: 'person', accountId: d.id })}>Add a person</button></div>
      {d.people.length ? <PeopleTable rows={d.people} hideAccount /> : <div className="px-[18px] pb-[18px]"><Empty>Everyone you know at {d.name} will appear here.</Empty></div>}
    </section>
  );
}

const route = getRouteApi('/accounts/$id');
export function Account() {
  const { id } = route.useParams();
  const q = useQuery(accountQuery(id));
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="account" error={q.error} retry={() => q.refetch()} />;
  return <AccountBody key={id} d={q.data} />;
}

const savedView = (): View => { const v = localStorage.getItem('orgsight.accountView'); return v === 'list' ? 'list' : 'map'; };

function AccountBody({ d }: { d: AccountView }) {
  const open = useOpen(), addTeam = () => open({ kind: 'team', accountId: d.id });
  const [view, setView] = useState<View>(savedView);
  const [colour, setColour] = useState<Colour>('relationship');
  const [fn, setFn] = useState('all');
  const [status, setStatus] = useState('all');
  const pick = (v: View) => { setView(v); localStorage.setItem('orgsight.accountView', v); };
  const teams = d.groups.flatMap((g) => g.teams);
  const keep = (t: TeamCardData) => (fn === 'all' || t.function === fn) && (status === 'all' || t.status === status);
  const uniq = (v: string[]) => [...new Set(v)];

  return (
    <Page>
      <div className="flex flex-col gap-3.5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-1.5 text-caption text-muted"><Link to="/accounts" className="link">Accounts</Link><span aria-hidden>/</span><span aria-current="page" className="text-ink">{d.name}</span></nav>
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex flex-[1_1_min(420px,100%)] flex-col gap-2">
            <h1 className="text-[30px] leading-[1.15]">{d.name}</h1>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-control text-muted">
              {d.website && <span>{d.website}</span>}<span>{plural(d.counts.teams, 'team')}</span><span>{plural(d.counts.people, 'person', 'people')}</span>
              {d.owner && <span>Owner: {d.owner}</span>}{d.refreshedAt && <span title={fullDate(d.refreshedAt)}>Refreshed {age(d.refreshedAt, d.now)}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2"><Later m={4}>Refresh</Later><Later m={6}>Export account brief</Later><button type="button" className="btn" onClick={() => open({ kind: 'account', edit: d })}>Edit</button><button type="button" className="btn btn-primary" onClick={addTeam}>Add a team</button></div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="View" className="flex max-w-full overflow-x-auto rounded-[8px] border border-line-strong bg-surface">
          {VIEWS.map(([v, label]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => pick(v)} className={`min-h-9 px-3.5 text-control whitespace-nowrap -outline-offset-2 ${view === v ? 'bg-ink font-semibold text-white' : 'font-medium hover:bg-field'}`}>{label}</button>)}
        </div>
        <div className="flex-1" />
        {(view === 'map' || view === 'list') && (
          <>
            <Filter label="Function" value={fn} onChange={setFn} options={[['all', 'all'], ...uniq(teams.map((t) => t.function)).map((f): [string, string] => [f, f])]} />
            <Filter label="Status" value={status} onChange={setStatus} options={[['all', 'all'], ...uniq(teams.map((t) => t.status)).map((s): [string, string] => [s, TEAM_STATUS[s as keyof typeof TEAM_STATUS]])]} />
          </>
        )}
        {view === 'map' && <Filter label="Colour by" value={colour} onChange={(v) => setColour(v as Colour)} options={Object.entries(COLOURS)} />}
      </div>

      <Columns
        main={
          view === 'people' ? <AccountPeople d={d} />
          : view !== 'timeline' && !teams.length ? <Card title="Teams"><Empty action={<button type="button" className="btn btn-primary" onClick={addTeam}>Add a team</button>}>The teams inside {d.name} will appear here.</Empty></Card>
          : view === 'map' ? <OrgMap d={d} groups={d.groups.map((g) => ({ ...g, teams: g.teams.filter(keep) }))} colour={colour} />
          : view === 'list' ? <section aria-label="Team list" className="card overflow-hidden">{teams.some(keep) ? <DataTable label="Teams table" columns={listColumns(d)} rows={teams.filter(keep)} minWidth={860} /> : <p className="p-[18px]">No team matches the filters.</p>}</section>
          : <Card title="Timeline"><Empty action={<button type="button" className="btn" onClick={() => pick('map')}>Back to the org map</button>}>{laterText('The month-by-month timeline', 4)}</Empty></Card>
        }
        side={
          <>
            <Card title="Account facts">
              {d.facts.map((f) => <Row key={f.label}><FactMarker fact={f.fact} about={f.label} /><span className="w-[110px] flex-none text-muted">{f.label}</span><span className="min-w-0 flex-1">{f.value}</span></Row>)}
              {!d.facts.length && <Empty>Facts about the company will appear here.</Empty>}
            </Card>
            <Card title="Tools across teams" aside="Teams using">
              {d.tools.map((t) => <Row key={t.name} className="!py-[7px]"><span className="flex-1 font-semibold">{t.name}</span><span className="text-caption text-muted">{plural(t.teams, 'team')}{t.replacing > 0 && `, ${t.replacing} replacing`}</span></Row>)}
              {!d.tools.length && <Empty>No tools have been found at this account yet.</Empty>}
            </Card>
            {d.next && <Card title="Where to look next"><p className="pb-2 text-ink-2">{d.next.text}</p><Later m={3} className="self-start">{d.next.action}</Later></Card>}
          </>
        }
      />
    </Page>
  );
}
