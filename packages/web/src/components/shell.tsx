import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { plural, shellQuery } from '../lib.ts';
import { ActionsProvider, useOpen } from './forms.tsx';
import { BASIS_WORD, laterText, Mark, NoticeProvider, useNotice } from './ui.tsx';

const ICON = {
  home: 'M2.5 7.5L8 2.5l5.5 5v6h-4v-4h-3v4h-4z', accounts: 'M2.5 13.5v-9h5v9M7.5 13.5v-6h6v6M1.5 13.5h13M4.5 7h1M4.5 9.5h1M10 10h1',
  teams: 'M8 2.5v3M8 5.5L3.5 9M8 5.5L12.5 9M2 9h3v3.5H2zM11 9h3v3.5h-3zM6.5 1h3v2h-3z', people: 'M8 7.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM3 13.5c.6-2.4 2.5-3.6 5-3.6s4.4 1.2 5 3.6',
  review: 'M3 3.5h10M3 8h10M3 12.5h6M11.5 12.5l1.2 1.2 2-2.4', changes: 'M2 8a6 6 0 0110.5-4M14 8a6 6 0 01-10.5 4M12.5 1.5V4H10M3.5 14.5V12H6', ask: 'M2.5 3.5h11v7.5h-6l-3 2.5V11h-2z',
  agents: 'M4 5.5h8v7H4zM8 5.5v-3M6.5 2.5h3M6.5 8.5v1M9.5 8.5v1M2 8v2.5M14 8v2.5',
  sources: 'M2.5 4c0-1 2.5-1.7 5.5-1.7s5.5.7 5.5 1.7-2.5 1.7-5.5 1.7S2.5 5 2.5 4zM2.5 4v8c0 1 2.5 1.7 5.5 1.7s5.5-.7 5.5-1.7V4M2.5 8c0 1 2.5 1.7 5.5 1.7s5.5-.7 5.5-1.7',
  sync: 'M4.5 11.5a3 3 0 01.3-6 3.6 3.6 0 016.8.8 2.6 2.6 0 01-.4 5.2zM6.5 9l1.5-1.5L9.5 9M8 7.5V11', settings: 'M2 5h7M12 5h2M2 11h2M7 11h7M10.5 3.5v3M5.5 9.5v3',
};
type Item = [keyof typeof ICON, string, string];
const MAIN: Item[] = [['home', 'Home', '/'], ['accounts', 'Accounts', '/accounts'], ['teams', 'Teams', '/teams'], ['people', 'People', '/people'], ['review', 'Review queue', '/review'], ['changes', 'Changes', '/changes'], ['agents', 'Agents', '/agents'], ['ask', 'Ask', '/ask']];
const DATA: Item[] = [['sources', 'Sources and spend', '/sources'], ['sync', 'Salesforce sync', '/sync'], ['settings', 'Settings', '/settings']];

function NavItem({ item: [icon, label, to], path, badge }: { item: Item; path: string; badge?: number }) {
  const on = to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`);
  return (
    <Link to={to} aria-current={on ? 'page' : undefined} className={`relative flex min-h-9 flex-none items-center gap-2.5 rounded-[7px] px-2.5 font-medium whitespace-nowrap ${on ? 'bg-rail-active text-white' : 'text-rail-text hover:bg-rail-card'}`}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={ICON[icon]} /></svg>
      <span className="flex-1">{label}</span>
      {!!badge && <span className="rounded-[10px] bg-badge px-[7px] py-px text-label font-semibold text-badge-text"><span className="sr-only">, </span>{badge}<span className="sr-only"> waiting</span></span>}
    </Link>
  );
}

function Rail() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { data } = useQuery(shellQuery);
  const list = 'flex gap-0.5 max-rail:overflow-x-auto max-rail:p-0.5 rail:flex-col';
  return (
    <div className="on-rail bg-rail print:hidden rail:w-[220px] rail:flex-none">
      <nav aria-label="Main" className="flex flex-col gap-3 px-3 pt-[18px] pb-3 text-rail-text rail:sticky rail:top-0 rail:h-screen rail:gap-[22px] rail:overflow-y-auto rail:pb-5">
        <Link to="/" aria-label="Orgsight, home" className="flex items-center gap-2.5 px-2 py-0.5">
          <svg aria-hidden width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="var(--c-rail-accent)" strokeWidth="1.6"><circle cx="11" cy="5" r="2.6" /><circle cx="4.5" cy="17" r="2.6" /><circle cx="17.5" cy="17" r="2.6" /><path d="M11 7.6v3.6M11 11.2L5.6 14.8M11 11.2l5.4 3.6" /></svg>
          <span className="font-head text-[17px] font-semibold tracking-[-0.01em] text-white">Orgsight</span>
        </Link>
        <div className={list}>{MAIN.map((i) => <NavItem key={i[0]} item={i} path={path} {...(i[0] === 'review' && data ? { badge: data.reviewCount } : {})} />)}</div>
        <div>
          <div className="px-2.5 pb-1.5 text-[11px] tracking-[0.08em] text-rail-label uppercase max-rail:hidden">Data</div>
          <div className={list}>{DATA.map((i) => <NavItem key={i[0]} item={i} path={path} />)}</div>
        </div>
        {data && (
          <div className="flex flex-col gap-2 rounded-[9px] bg-rail-card px-2.5 py-3 rail:mt-auto">
            <div className="flex justify-between gap-2 text-chip"><span>Spend, {new Date(`${data.now}Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })}</span><span className="font-semibold text-white">${data.spend.used.toFixed(2)}</span></div>
            <div aria-hidden className="h-[5px] rounded-[3px] bg-rail-track"><div className="h-[5px] rounded-[3px] bg-rail-accent" style={{ width: `${Math.min(100, data.spend.cap ? (data.spend.used / data.spend.cap) * 100 : 0)}%` }} /></div>
            <div className="text-label text-rail-caption">{data.spend.cap ? `Cap $${data.spend.cap}.` : 'No cap set, so nothing can be spent.'} {plural(data.jobsRunning, 'job')} running.</div>
          </div>
        )}
      </nav>
    </div>
  );
}

function TopBar() {
  const { data } = useQuery(shellQuery), open = useOpen();
  return (
    <header className="flex flex-wrap print:hidden items-center gap-3 border-b border-line bg-surface px-4 py-3 rail:px-7">
      <button type="button" aria-keyshortcuts="Meta+K Control+K" onClick={() => open({ kind: 'palette' })} className="flex min-h-[38px] max-w-[560px] flex-[1_1_min(320px,100%)] items-center gap-2 rounded-[9px] border border-line-strong bg-field px-3 text-muted">
        <svg aria-hidden width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5L14 14" /></svg>
        <span className="min-w-0 flex-1 truncate text-left">Search accounts, teams, people, tools</span>
        <kbd aria-hidden className="rounded-[5px] border border-line-strong bg-surface px-1.5 py-0.5 font-sans text-label">⌘K</kbd>
      </button>
      <div className="flex-1" />
      {data?.isSample && <Link to="/welcome" className="relative rounded-[12px] border border-line-strong px-2.5 py-0.5 text-chip font-semibold text-ink-2 hover:border-accent hover:text-accent" title={`Invented sample data, frozen at ${data.now.slice(0, 10)}. Select to switch to your own.`}>Sample data</Link>}
      <div className="flex items-center gap-3.5 text-caption text-muted">
        {(['stated', 'inferred', 'entered'] as const).map((b) => <span key={b} className="flex items-center gap-1.5 whitespace-nowrap"><Mark basis={b} silent />{BASIS_WORD[b]}</span>)}
      </div>
      <button type="button" className="btn btn-primary" onClick={() => open({ kind: 'choose' })}>Add account or person</button>
    </header>
  );
}

const GO: Record<string, string> = { h: '/', a: '/accounts', t: '/teams', p: '/people', r: '/review' };
function Shortcuts() {
  const open = useOpen(), go = useNavigate(), tell = useNotice(), g = useRef(0);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase(), command = e.metaKey || e.ctrlKey;
      if (command && !e.altKey && !e.shiftKey && key === 'k') { e.preventDefault(); open({ kind: 'palette' }); return; }
      if (command && e.shiftKey && key === 'v') { e.preventDefault(); tell(laterText('Pasting a profile', 2)); return; }
      const t = e.target as HTMLElement;
      if (command || e.altKey || t.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      if (key === 'g') { g.current = Date.now(); return; }
      const to = GO[key];
      if (to && Date.now() - g.current < 1200) { e.preventDefault(); void go({ to }); }
      g.current = 0;
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [open, go, tell]);
  return null;
}

/** The first run starts on the Welcome page. */
function Body() {
  const { data } = useQuery(shellQuery), path = useRouterState({ select: (s) => s.location.pathname });
  return data?.welcome && path !== '/welcome' && path !== '/settings' ? <Navigate to="/welcome" replace /> : <Outlet />;
}

export const Shell = () => (
  <NoticeProvider>
   <ActionsProvider>
    <Shortcuts />
    <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:p-3">Skip to content</a>
    <div className="flex min-h-screen flex-col bg-ground rail:flex-row">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col"><TopBar /><main id="content" tabIndex={-1} className="outline-none"><Body /></main></div>
    </div>
   </ActionsProvider>
  </NoticeProvider>
);
