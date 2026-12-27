import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { RELATIONSHIP, TEAM_STATUS, type PersonRow, type TeamRow } from '@orgsight/shared';
import { Filter } from '../components/filter.tsx';
import { useOpen } from '../components/forms.tsx';
import { DataTable, type Column } from '../components/table.tsx';
import { Chip, Empty, Failed, Loading, Page } from '../components/ui.tsx';
import { accountsQuery, peopleQuery, plural, teamsQuery, year } from '../lib.ts';
import { listColumns } from './account.tsx';
import { accountColumns } from './home.tsx';

const Frame = ({ title, count, actions, children }: { title: string; count: string; actions: ReactNode; children: ReactNode }) => (
  <Page>
    <div className="flex flex-wrap items-end gap-4">
      <div className="flex flex-[1_1_min(300px,100%)] flex-col gap-1.5"><h1 className="text-[30px] leading-[1.15]">{title}</h1><p role="status" className="text-muted">{count}</p></div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
    {children}
  </Page>
);
const Nothing = ({ children }: { children: ReactNode }) => <div className="card p-[18px]"><Empty>{children}</Empty></div>;
const uniq = (v: string[]) => [...new Set(v)].sort((a, b) => a.localeCompare(b));
const all = (label: string, values: string[]): [string, string][] => [['', label], ...values.map((v): [string, string] => [v, v])];

export function Accounts() {
  const q = useQuery(accountsQuery), open = useOpen();
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="account list" error={q.error} retry={() => q.refetch()} />;
  const rows = q.data.accounts;
  return (
    <Frame title="Accounts" count={plural(rows.length, 'account')} actions={<><button type="button" className="btn" onClick={() => open({ kind: 'import', what: 'accounts' })}>Import CSV</button><button type="button" className="btn btn-primary" onClick={() => open({ kind: 'account' })}>Add an account</button></>}>
      {rows.length ? <section aria-label="Accounts" className="card overflow-hidden"><DataTable label="Accounts table" columns={accountColumns} rows={rows} minWidth={760} initial={{ key: 'name', desc: false }} /></section> : <Nothing>Your accounts will appear here.</Nothing>}
    </Frame>
  );
}

const COVERAGE = { low: 'Under half', some: 'Half or more', full: 'Complete' } as const;
export const teamSearch = z.object({ tool: z.string().optional().catch(undefined), status: z.string().optional().catch(undefined), relationship: z.string().optional().catch(undefined), coverage: z.enum(['low', 'some', 'full']).optional().catch(undefined) });
const inBand = (pct: number, band: keyof typeof COVERAGE | undefined) => !band || (band === 'low' ? pct < 50 : band === 'some' ? pct >= 50 && pct < 100 : pct === 100);
const teamsRoute = getRouteApi('/teams');

export function Teams() {
  const q = useQuery(teamsQuery), open = useOpen(), f = teamsRoute.useSearch(), go = useNavigate();
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="team list" error={q.error} retry={() => q.refetch()} />;
  const teams = q.data.teams;
  const rows = teams.filter((t) => (!f.tool || t.tools.includes(f.tool)) && (!f.status || t.status === f.status) && (!f.relationship || t.relationship === f.relationship) && inBand(t.coveragePct, f.coverage));
  const set = (k: keyof typeof f) => (v: string) => void go({ to: '/teams', search: { ...f, [k]: v || undefined }, replace: true });
  const [name, ...rest] = listColumns(q.data) as Column<TeamRow>[];
  const columns: Column<TeamRow>[] = [name!, { key: 'account', head: 'Account', width: '14%', sort: (t) => t.accountName, cell: (t) => <Link to="/accounts/$id" params={{ id: t.accountId }} className="link">{t.accountName}</Link> }, ...rest];
  const filtered = Object.values(f).some(Boolean);
  return (
    <Frame title="Teams" count={filtered ? `${rows.length} of ${plural(teams.length, 'team')}` : plural(teams.length, 'team')} actions={<button type="button" className="btn btn-primary" onClick={() => open({ kind: 'team' })}>Add a team</button>}>
      {teams.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Filter label="Tool" value={f.tool ?? ''} onChange={set('tool')} options={all('any', uniq([...teams.flatMap((t) => t.tools), ...(f.tool ? [f.tool] : [])]))} />
          <Filter label="Status" value={f.status ?? ''} onChange={set('status')} options={[['', 'any'], ...Object.entries(TEAM_STATUS)]} />
          <Filter label="Relationship" value={f.relationship ?? ''} onChange={set('relationship')} options={[['', 'any'], ...Object.entries(RELATIONSHIP)]} />
          <Filter label="Coverage" value={f.coverage ?? ''} onChange={set('coverage')} options={[['', 'any'], ...Object.entries(COVERAGE)]} />
          {filtered && <button type="button" className="btn" onClick={() => void go({ to: '/teams', search: {}, replace: true })}>Clear filters</button>}
        </div>
      )}
      {rows.length ? <section aria-label="Teams" className="card overflow-hidden"><DataTable label="Teams table" columns={columns} rows={rows} minWidth={1020} initial={{ key: 'name', desc: false }} /></section> : <Nothing>{teams.length ? 'No team matches the filters.' : 'Teams across all your accounts will appear here.'}</Nothing>}
    </Frame>
  );
}

const PAGE = 200;
export function PeopleTable({ rows, hideAccount = false }: { rows: PersonRow[]; hideAccount?: boolean }) {
  const [shown, setShown] = useState(PAGE);
  const columns: Column<PersonRow>[] = [
    { key: 'name', head: 'Name', width: '24%', rowHead: true, sort: (p) => p.name, cell: (p) => <span className="flex flex-wrap items-center gap-2"><Link to="/people/$id" params={{ id: p.id }} className="link">{p.name}</Link>{!p.current && <Chip tone="grey">Left</Chip>}</span> },
    { key: 'title', head: 'Title', width: '30%', sort: (p) => p.title ?? '', cell: (p) => p.title ?? <span className="text-muted">Not known</span> },
    { key: 'team', head: 'Team', width: '22%', sort: (p) => p.teamName ?? '', cell: (p) => (p.teamId ? <Link to="/teams/$id" params={{ id: p.teamId }} className="link">{p.teamName}</Link> : <span className="text-muted">Not known</span>) },
    ...(hideAccount ? [] : [{ key: 'account', head: 'Account', width: '16%', sort: (p: PersonRow) => p.accountName, cell: (p: PersonRow) => <Link to="/accounts/$id" params={{ id: p.accountId }} className="link">{p.accountName}</Link> }]),
    { key: 'since', head: 'On team since', width: '12%', sort: (p) => p.since ?? '', cell: (p) => (p.since ? year(p.since) : 'No date') },
  ];
  return <>
    <DataTable label="People table" columns={columns} rows={rows} limit={shown} minWidth={hideAccount ? 600 : 720} initial={{ key: 'name', desc: false }} />
    {rows.length > shown && <div className="border-t border-line-soft px-[18px] py-3"><button type="button" className="btn" onClick={() => setShown(shown + PAGE)}>Show more ({rows.length - shown} left)</button></div>}
  </>;
}

export function People() {
  const q = useQuery(peopleQuery), open = useOpen();
  const [account, setAccount] = useState(''), [team, setTeam] = useState(''), [title, setTitle] = useState('');
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="people list" error={q.error} retry={() => q.refetch()} />;
  const people = q.data.people, here = people.filter((p) => !account || p.accountName === account);
  const rows = here.filter((p) => (!team || p.teamName === team) && (!title.trim() || (p.title ?? '').toLowerCase().includes(title.trim().toLowerCase())));
  return (
    <Frame title="People" count={rows.length === people.length ? plural(people.length, 'person', 'people') : `${rows.length} of ${plural(people.length, 'person', 'people')}`} actions={<><button type="button" className="btn" onClick={() => open({ kind: 'import' })}>Import CSV</button><button type="button" className="btn btn-primary" onClick={() => open({ kind: 'person' })}>Add a person</button></>}>
      {people.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Filter label="Account" value={account} onChange={(v) => { setAccount(v); setTeam(''); }} options={all('any', uniq(people.map((p) => p.accountName)))} />
          <Filter label="Team" value={team} onChange={setTeam} options={all('any', uniq(here.flatMap((p) => p.teamName ?? [])))} />
          <label className="btn gap-1.5 !px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent"><span>Title has:</span><input value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-[34px] w-36 bg-transparent font-normal outline-none" /></label>
        </div>
      )}
      {rows.length ? <section aria-label="People" className="card overflow-hidden"><PeopleTable rows={rows} /></section> : <Nothing>{people.length ? 'Nobody matches the filters.' : 'People across all your accounts will appear here.'}</Nothing>}
    </Frame>
  );
}
