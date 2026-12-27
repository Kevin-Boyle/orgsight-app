import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { AGENT_STEPS, AGENT_STEPS_LATER, agentInput, RUN_STATE, SCHEDULE, WEEKDAYS, type AgentInput, type AgentRow, type AgentRunView, type AgentStep } from '@orgsight/shared';
import { inputBox, Modal, Problem } from '../components/dialog.tsx';
import { useOpen } from '../components/forms.tsx';
import { useSave, wordsFor } from '../components/save.tsx';
import { Chip, Empty, Failed, Loading, Page } from '../components/ui.tsx';
import { agentsQuery, clockTime, fullDate, plural, shortDate } from '../lib.ts';

type View = { accounts: { id: string; name: string }[]; now: string; monthlyCapUsd: number };
const at = (time: string) => clockTime(`2000-01-01T${time}`);
const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const when = ({ every, weekday, day, time }: AgentRow['schedule']) => (every === 'manual' ? SCHEDULE.manual : every === 'day' ? `Every day at ${at(time)}` : every === 'week' ? `Every ${WEEKDAYS[weekday]} at ${at(time)}` : `On the ${ordinal(day)} of each month at ${at(time)}`);

export function Agents() {
  const q = useQuery(agentsQuery), { act, busy } = useSave(), open = useOpen();
  const [form, setForm] = useState<AgentRow | 'new' | null>(null);
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="agent list" error={q.error} retry={() => q.refetch()} />;
  const d = q.data, add = <button type="button" className="btn btn-primary" onClick={() => setForm('new')}>Add an agent</button>;
  return (
    <Page>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-[1_1_min(360px,100%)] flex-col gap-1.5"><h1 className="text-[30px] leading-[1.15]">Agents</h1><p className="text-ink-2">Work the app does for you on a schedule. Agents run while Orgsight is open. One missed while it was closed runs once when you next open it.</p></div>
        {!d.isSample && d.accounts.length > 0 && add}
      </div>
      {d.isSample ? <div className="card p-[18px]"><Empty action={<button type="button" disabled={busy} className="btn btn-primary" onClick={() => void act('POST', '/workspace', { active: 'own' })}>Switch to my own data</button>}>Agents work on your own accounts, not on the sample.</Empty></div>
        : !d.accounts.length ? <div className="card p-[18px]"><Empty action={<button type="button" className="btn btn-primary" onClick={() => open({ kind: 'account' })}>Add an account</button>}>Add an account first, so an agent has something to work on.</Empty></div>
        : !d.agents.length ? <div className="card p-[18px]"><Empty>You have no agents yet. One can read your Google Alerts each morning, or list duplicates and thin team pages each week.</Empty></div>
        : d.agents.map((a) => <AgentCard key={a.id} a={a} d={d} edit={() => setForm(a)} />)}
      {form && <AgentForm edit={form === 'new' ? null : form} d={d} close={() => setForm(null)} />}
    </Page>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div className="min-w-0"><dt className="label">{label}</dt><dd className="mt-[3px]">{children}</dd></div>;

function AgentCard({ a, d, edit }: { a: AgentRow; d: View; edit: () => void }) {
  const { act, busy } = useSave(), [old, setOld] = useState(false);
  const covers = a.accountIds ? a.accountIds.map((id) => d.accounts.find((x) => x.id === id)?.name).filter(Boolean).join(', ') || 'No accounts' : 'Every account';
  return (
    <section aria-label={a.name} className="card flex flex-col gap-3.5 p-[18px]">
      <div className="flex flex-wrap items-center gap-2.5">
        <h2 className="text-[17px]">{a.name}</h2><Chip tone={!a.enabled ? 'grey' : 'green'}>{a.enabled ? 'On' : 'Paused'}</Chip><div className="flex-1" />
        <button type="button" disabled={busy} className="btn" aria-label={busy ? undefined : `Run now: ${a.name}`} onClick={() => void act('POST', `/agents/${a.id}/run`)}>{busy ? 'Working…' : 'Run now'}</button>
        <button type="button" disabled={busy} className="btn" aria-label={`${a.enabled ? 'Pause' : 'Turn on'} ${a.name}`} onClick={() => void act('PUT', `/agents/${a.id}`, { ...input(a), enabled: !a.enabled })}>{a.enabled ? 'Pause' : 'Turn on'}</button>
        <button type="button" className="btn" aria-label={`Edit ${a.name}`} onClick={edit}>Edit</button>
      </div>
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(190px,100%),1fr))] gap-3.5">
        <Fact label="Plan">{a.steps.map((s) => AGENT_STEPS[s as AgentStep]?.name ?? s).join(', ')}</Fact><Fact label="Accounts">{covers}</Fact>
        <Fact label="Schedule">{when(a.schedule)}{a.enabled && a.nextRunAt && <span className="block text-caption text-muted">Next: {shortDate(a.nextRunAt, d.now)}, {clockTime(a.nextRunAt)}</span>}</Fact>
        <Fact label="Budget">${a.spentThisMonth.toFixed(2)} of ${a.monthlyCapUsd} this month{a.runCapUsd !== null && <span className="block text-caption text-muted">${a.runCapUsd} a run at most</span>}</Fact>
      </dl>
      {a.runs.length ? <><Run r={a.runs[0]!} />{old && a.runs.slice(1).map((r) => <Run key={r.id} r={r} />)}{a.runs.length > 1 && <button type="button" className="btn self-start" aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'Hide earlier runs' : `Show ${plural(a.runs.length - 1, 'earlier run')}`}</button>}</> : <Empty>It has not run yet.</Empty>}
    </section>
  );
}

function Run({ r }: { r: AgentRunView }) {
  const [all, setAll] = useState(false), shown = all ? r.findings : r.findings.slice(0, 6);
  return (
    <div className="flex flex-col gap-1.5 border-t border-line-soft pt-3">
      <div className="flex flex-wrap items-center gap-2"><Chip tone={r.state === 'done' ? 'green' : r.state === 'running' ? 'indigo' : 'amber'}>{RUN_STATE[r.state]}</Chip>{r.startedAt && <span className="text-caption text-muted">{fullDate(r.startedAt)}, {clockTime(r.startedAt)}</span>}</div>
      <p>{r.summary}</p>
      <ul className="flex flex-col">
        {shown.map((f) => (
          <li key={f.key} className="flex items-start gap-3 border-t border-line-soft py-2">
            <span className="min-w-0 flex-1 break-words">{f.url && /^https?:/i.test(f.url) ? <a href={f.url} target="_blank" rel="noreferrer" className="link">{f.text}</a> : f.text}{f.at && <span className="block text-caption text-muted">{fullDate(f.at)}</span>}</span>
            {f.on && <Link to={f.on.type === 'person' ? '/people/$id' : f.on.type === 'team' ? '/teams/$id' : '/accounts/$id'} params={{ id: f.on.id }} aria-label={`Open ${f.on.type}: ${f.text}`} className="link flex-none">Open {f.on.type}</Link>}
          </li>
        ))}
      </ul>
      {r.findings.length > 6 && <button type="button" className="btn self-start" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${r.findings.length}`}</button>}
    </div>
  );
}

const input = (a: AgentRow): AgentInput => ({ name: a.name, steps: a.steps as AgentStep[], accountIds: a.accountIds, feeds: a.feeds, schedule: a.schedule, monthlyCapUsd: a.monthlyCapUsd, runCapUsd: a.runCapUsd, enabled: a.enabled });
const NEW: AgentInput = { name: '', steps: ['relationships_old', 'duplicates', 'gaps'], accountIds: null, feeds: [], schedule: { every: 'week', weekday: 1, day: 1, time: '07:00' }, monthlyCapUsd: 0, runCapUsd: null, enabled: true };

function AgentForm({ edit, d, close }: { edit: AgentRow | null; d: View; close: () => void }) {
  const [v, setV] = useState<AgentInput>(edit ? input(edit) : NEW), [problem, setProblem] = useState<string | null>(null), { save, busy } = useSave();
  const set = (part: Partial<AgentInput>) => { setProblem(null); setV({ ...v, ...part }); }, plan = (part: Partial<AgentInput['schedule']>) => set({ schedule: { ...v.schedule, ...part } });
  const alerts = v.steps.includes('google_alerts'), sc = v.schedule, field = `${inputBox} min-h-10`;
  const go = async (method: 'POST' | 'PUT' | 'DELETE') => {
    setProblem(null);
    const body = method === 'DELETE' ? undefined : { ...v, feeds: alerts ? v.feeds : [] };
    // The same rules run here first, so a mistake is explained without a round trip.
    const checked = body && agentInput.safeParse(body);
    if (checked && !checked.success) { setProblem(checked.error.issues[0]!.message); return; }
    try { await save(method, edit ? `/agents/${edit.id}` : '/agents', body); close(); } catch (e) { setProblem(wordsFor(e)); }
  };
  return (
    <Modal wide title={edit ? `Edit ${edit.name}` : 'Add an agent'} onClose={close}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); void go(edit ? 'PUT' : 'POST'); }}>
        <label className="flex flex-col gap-1"><span className="text-control font-semibold">Agent name</span><input autoFocus value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="Monday clean-up" className={field} /></label>
        <fieldset className="flex flex-col gap-1.5"><legend className="pb-1 text-control font-semibold">Plan</legend>
          {Object.entries(AGENT_STEPS).map(([k, s]) => <label key={k} className="flex items-start gap-2.5 py-1"><input type="checkbox" className="mt-0.5 size-[18px] flex-none accent-accent" checked={v.steps.includes(k as AgentStep)} onChange={(e) => set({ steps: (Object.keys(AGENT_STEPS) as AgentStep[]).filter((x) => (x === k ? e.target.checked : v.steps.includes(x))) })} /><span><span className="font-semibold">{s.name}</span><span className="block text-caption text-ink-2">{s.detail}</span></span></label>)}
          <p className="text-caption text-muted">Coming: {AGENT_STEPS_LATER.map(([name, m]) => `${name.charAt(0).toLowerCase()}${name.slice(1)} (milestone ${m})`).join(', ')}.</p>
        </fieldset>
        {alerts && (
          <fieldset className="flex flex-col gap-2 rounded-[10px] border border-line bg-inset p-3.5"><legend className="px-1 text-control font-semibold">Google Alerts feeds</legend>
            <p className="text-caption text-ink-2">At google.com/alerts, make an alert for the company, open Show options and set Deliver to: RSS feed. Then copy the link of the feed icon and paste it here.</p>
            {v.feeds.map((f, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                <select aria-label={`Account for feed ${i + 1}`} value={f.accountId} className={`${field} !w-auto flex-[1_1_160px]`} onChange={(e) => set({ feeds: v.feeds.map((x, n) => (n === i ? { ...x, accountId: e.target.value } : x)) })}>{d.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                <input aria-label={`Link for feed ${i + 1}`} value={f.url} placeholder="https://www.google.com/alerts/feeds/…" className={`${field} !w-auto flex-[3_1_260px]`} onChange={(e) => set({ feeds: v.feeds.map((x, n) => (n === i ? { ...x, url: e.target.value } : x)) })} />
                <button type="button" aria-label={`Remove feed ${i + 1}`} className="btn min-h-10" onClick={() => set({ feeds: v.feeds.filter((_, n) => n !== i) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="btn self-start" onClick={() => set({ feeds: [...v.feeds, { accountId: v.accountIds?.[0] ?? d.accounts[0]!.id, url: '' }] })}>Add a feed</button>
          </fieldset>
        )}
        <fieldset className="flex flex-col gap-1.5"><legend className="pb-1 text-control font-semibold">Accounts</legend>
          <label className="flex items-center gap-2.5"><input type="checkbox" className="size-[18px] accent-accent" checked={!v.accountIds} onChange={(e) => set({ accountIds: e.target.checked ? null : d.accounts.map((a) => a.id) })} />Every account, including ones I add later</label>
          {v.accountIds && <div className="grid max-h-44 grid-cols-[repeat(auto-fill,minmax(min(200px,100%),1fr))] gap-1.5 overflow-y-auto pl-7">{d.accounts.map((a) => <label key={a.id} className="flex items-center gap-2.5"><input type="checkbox" className="size-[18px] accent-accent" checked={v.accountIds!.includes(a.id)} onChange={(e) => set({ accountIds: e.target.checked ? [...v.accountIds!, a.id] : v.accountIds!.filter((x) => x !== a.id) })} />{a.name}</label>)}</div>}
        </fieldset>
        <fieldset className="flex flex-wrap gap-3"><legend className="pb-1 text-control font-semibold">Schedule</legend>
          <select aria-label="How often" value={sc.every} className={`${field} !w-auto`} onChange={(e) => plan({ every: e.target.value as typeof sc.every })}>{Object.entries(SCHEDULE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
          {sc.every === 'week' && <select aria-label="Day of the week" value={sc.weekday} className={`${field} !w-auto`} onChange={(e) => plan({ weekday: Number(e.target.value) })}>{WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}</select>}
          {sc.every === 'month' && <select aria-label="Day of the month" value={sc.day} className={`${field} !w-auto`} onChange={(e) => plan({ day: Number(e.target.value) })}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{ordinal(i + 1)}</option>)}</select>}
          {sc.every !== 'manual' && <input type="time" aria-label="Time" required value={sc.time} className={`${field} !w-auto`} onChange={(e) => plan({ time: e.target.value })} />}
        </fieldset>
        <fieldset className="flex flex-col gap-1.5"><legend className="pb-1 text-control font-semibold">Budget, in US dollars</legend>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-[1_1_180px] flex-col gap-1"><span>Each month</span><input type="number" min={0} step="any" value={v.monthlyCapUsd} className={field} onChange={(e) => set({ monthlyCapUsd: e.target.valueAsNumber })} /></label>
            <label className="flex flex-[1_1_180px] flex-col gap-1"><span>Each run, if you want a limit</span><input type="number" min={0} step="any" value={v.runCapUsd ?? ''} className={field} onChange={(e) => set({ runCapUsd: e.target.value === '' ? null : e.target.valueAsNumber })} /></label>
          </div>
          <p className="text-caption text-ink-2">Everything an agent can do today is free. These limits are saved for the paid steps to come, and your overall cap of ${d.monthlyCapUsd} a month will always apply too.</p>
        </fieldset>
        {problem && <Problem>{problem}</Problem>}
        <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} className="btn btn-primary min-h-11 px-5">{busy ? 'Saving…' : edit ? 'Save' : 'Add agent'}</button>{edit && <button type="button" disabled={busy} className="btn btn-danger ml-auto min-h-11" onClick={() => void go('DELETE')}>Delete agent</button>}</div>
      </form>
    </Modal>
  );
}
