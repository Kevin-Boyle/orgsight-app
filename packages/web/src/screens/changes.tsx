import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { CHANGE_TYPE, type ChangesView, type ChangeType } from '@orgsight/shared';
import { z } from 'zod';
import { FactMarker } from '../components/evidence.tsx';
import { Filter } from '../components/filter.tsx';
import { useSave } from '../components/save.tsx';
import { Card, CHANGE_TONE, Chip, Empty, Failed, Loading, Page } from '../components/ui.tsx';
import { changesQueryOf, plural, shortDate } from '../lib.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const RANGE = { 7: 'last 7 days', 30: 'last 30 days', 90: 'last 90 days', 365: 'last year' } as const;
const STEP = 100;

export const changeSearch = z.object({
  account: z.string().optional().catch(undefined), type: z.enum(Object.keys(CHANGE_TYPE) as [ChangeType, ...ChangeType[]]).optional().catch(undefined), days: z.coerce.number().int().min(1).max(3660).optional().catch(undefined),
});
const route = getRouteApi('/changes');

/** One section a month, newest first. */
function Months({ d, hideAccount = false }: { d: ChangesView; hideAccount?: boolean }) {
  const { act, busy } = useSave(), [shown, setShown] = useState(STEP);
  const rows = d.changes.slice(0, shown), months = [...new Set(rows.map((c) => c.at.slice(0, 7)))];
  return (
    <>
      {months.map((m) => (
        <Card key={m} title={monthName(m)}>
          <ul className="flex flex-col">
            {rows.filter((c) => c.at.startsWith(m)).map((c) => (
              <li key={c.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 border-t border-line-soft py-2.5">
                <span className="w-14 flex-none text-caption leading-[22px] text-muted">{shortDate(c.at, d.now)}</span>
                <span className="w-[126px] flex-none"><Chip tone={CHANGE_TONE[c.type]}>{CHANGE_TYPE[c.type]}</Chip></span>
                <span className="flex min-w-0 flex-[1_1_min(260px,100%)] items-start gap-2">{c.fact && <span className="mt-1.5 flex"><FactMarker fact={c.fact} about={c.text} /></span>}<span className="min-w-0 break-words">{c.text}</span></span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {c.personId && c.personName && <Link to="/people/$id" params={{ id: c.personId }} className="link">{c.personName}</Link>}
                  {c.teamId && c.teamName && <Link to="/teams/$id" params={{ id: c.teamId }} className="link">{c.teamName}</Link>}
                  {!hideAccount && <Link to="/accounts/$id" params={{ id: c.accountId }} className="link">{c.accountName}</Link>}
                  <button type="button" disabled={busy} aria-label={`Remove: ${c.text}`} className="min-h-6 text-muted underline" onClick={() => void act('DELETE', `/changes/${c.id}`)}>Remove</button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {d.changes.length > shown && <button type="button" className="btn self-start" onClick={() => setShown(shown + STEP)}>Show more</button>}
      {d.total > d.changes.length && shown >= d.changes.length && <p className="text-ink-2">The newest {d.changes.length} of {d.total} are shown. Use the filters to reach older ones.</p>}
    </>
  );
}
const NONE = 'Departures, moves, promotions and renamed teams will appear here as you update your accounts. Research adds postings and tools later.';

export function Changes() {
  const f = route.useSearch(), go = useNavigate(), q = useQuery(changesQueryOf(f));
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="list of changes" error={q.error} retry={() => q.refetch()} />;
  const d = q.data, filtered = !!(f.account || f.type || f.days);
  const set = (part: Partial<typeof f>) => void go({ to: '/changes', search: { ...f, ...part }, replace: true });
  return (
    <Page>
      <div className="flex flex-col gap-1.5"><h1 className="text-[30px] leading-[1.15]">Changes</h1><p className="text-ink-2">{filtered ? `${plural(d.total, 'change')} found.` : `${plural(d.total, 'change')} across all your accounts.`} Remove one if it was only a correction.</p></div>
      {d.any && (
        <div className="flex flex-wrap gap-2">
          <Filter label="Account" value={f.account ?? ''} onChange={(v) => set({ account: v || undefined })} options={[['', 'any'], ...d.accounts.map((a): [string, string] => [a.id, a.name])]} />
          <Filter label="Type" value={f.type ?? ''} onChange={(v) => set({ type: (v || undefined) as ChangeType | undefined })} options={[['', 'any'], ...Object.entries(CHANGE_TYPE)]} />
          <Filter label="When" value={String(f.days ?? '')} onChange={(v) => set({ days: v ? Number(v) : undefined })} options={[['', 'any time'], ...Object.entries(RANGE), ...(f.days && !(f.days in RANGE) ? [[String(f.days), `last ${plural(f.days, 'day')}`] as [string, string]] : [])]} />
          {filtered && <button type="button" className="btn" onClick={() => void go({ to: '/changes', search: {}, replace: true })}>Clear filters</button>}
        </div>
      )}
      {d.changes.length ? <Months key={JSON.stringify(f)} d={d} /> : <div className="card p-[18px]">{d.any ? 'No change matches the filters.' : NONE}</div>}
    </Page>
  );
}

export function Timeline({ accountId, name }: { accountId: string; name: string }) {
  const q = useQuery(changesQueryOf({ account: accountId }));
  if (q.isPending) return <div role="status" className="bone" style={{ height: 220 }}><span className="sr-only">Loading</span></div>;
  if (q.isError) return <Card title="Timeline"><Empty action={<button type="button" className="btn" onClick={() => void q.refetch()}>Retry</button>}>The timeline could not be shown.</Empty></Card>;
  return q.data.changes.length ? <Months d={q.data} hideAccount /> : <Card title="Timeline"><Empty>What changes at {name} will appear here, month by month.</Empty></Card>;
}
