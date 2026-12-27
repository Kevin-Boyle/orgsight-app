import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Basis, ChangeType, Relationship, TeamStatus, ToolUse, WorkType } from '@orgsight/shared';
import { ApiError, fullDate } from '../lib.ts';

// ------------------------------------------------------------- marker
export const BASIS_WORD: Record<Basis, string> = { stated: 'Stated', inferred: 'Inferred', entered: 'Entered by you' };
const MARK: Record<Basis, string> = {
  stated: 'rounded-full bg-stated',
  inferred: 'rounded-full border-[1.5px] border-dashed border-inferred',
  entered: 'rounded-[2px] bg-accent',
};
export const Mark = ({ basis, silent = false }: { basis: Basis; silent?: boolean }) => (
  <span className={`inline-block size-[9px] flex-none ${MARK[basis]}`} {...(silent ? { 'aria-hidden': true } : { role: 'img', 'aria-label': BASIS_WORD[basis] })} />
);

// --------------------------------------------------------------- chip
const TONE = {
  green: 'bg-stated-chip text-stated-text', amber: 'bg-inferred-chip text-inferred-text', indigo: 'bg-accent-chip text-accent-deep',
  grey: 'bg-neutral-chip text-ink-2', red: 'bg-risk-chip text-risk-text', violet: 'bg-evaluating-chip text-evaluating-text',
} as const;
export type Tone = keyof typeof TONE;
export const Chip = ({ tone, children, large = false }: { tone: Tone; children: ReactNode; large?: boolean }) => (
  <span className={`inline-block whitespace-nowrap rounded-[12px] text-chip font-semibold ${large ? 'px-2.5 py-[3px]' : 'px-[9px] py-0.5'} ${TONE[tone]}`}>{children}</span>
);
export const STATUS_TONE: Record<TeamStatus, Tone> = { active: 'green', unclear: 'grey', possibly_disbanded: 'red', disbanded: 'red' };
export const RELATIONSHIP_TONE: Record<Relationship, Tone> = { none: 'grey', aware: 'grey', former_customer: 'grey', in_conversation: 'indigo', active: 'indigo', customer: 'green' };
export const TOOL_TONE: Record<ToolUse, Tone> = { adopting: 'indigo', being_replaced: 'amber', in_use: 'grey', built_with: 'grey', evaluating: 'violet' };
export const WORK_TONE: Record<WorkType, Tone> = { talk: 'indigo', article: 'violet', code: 'grey', podcast: 'green', paper: 'amber', press: 'grey', video: 'indigo' };
export const CHANGE_TONE: Record<ChangeType, Tone> = {
  new_team: 'indigo', renamed: 'grey', departure: 'amber', arrival: 'green', promotion: 'green', new_posting: 'indigo', tool_added: 'indigo', tool_removed: 'grey', may_be_disbanded: 'red', relationship_old: 'amber',
};

// ----------------------------------------------------------- coverage
export const CoverageBar = ({ pct, width = 90, label = false }: { pct: number; width?: number; label?: boolean }) => (
  <div className="flex items-center gap-2">
    <div role="img" aria-label={`Coverage ${pct}%`} className="h-[5px] flex-1 rounded-[3px] bg-track" style={{ maxWidth: width, minWidth: Math.min(width, 54) }}>
      <div className="h-[5px] rounded-[3px] bg-stated" style={{ width: `${pct}%` }} />
    </div>
    {label && <span aria-hidden>{pct}%</span>}
  </div>
);

// -------------------------------------------------------------- cards
export const Notes = ({ notes, name, add, remove }: { notes: { id: string; at: string; body: string }[]; name: string; add: () => void; remove: (id: string) => void }) => (
  <section aria-label="Your notes" className="card flex flex-col gap-2.5 p-[18px]">
    <div className="flex items-center gap-2.5"><Mark basis="entered" /><h2 className="flex-1 text-[16px]">Your notes</h2><button type="button" className="btn" onClick={add}>Add note</button></div>
    {notes.map((n) => <div key={n.id} className="rounded-[10px] border border-accent-border bg-accent-wash px-3.5 py-3"><div className="flex items-center gap-2 text-caption text-ink-2"><span className="flex-1">{fullDate(n.at)}</span><button type="button" aria-label={`Delete the note from ${fullDate(n.at)}`} className="link min-h-6" onClick={() => remove(n.id)}>Delete</button></div><p className="break-words whitespace-pre-wrap">{n.body}</p></div>)}
    {!notes.length && <p className="text-ink-2">You have no notes on {name} yet.</p>}
  </section>
);
export const Card = ({ title, aside, children, className = '' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) => (
  <section aria-label={title} className={`card flex flex-col p-[18px] ${className}`}>
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pb-2">
      <h2 className="flex-1 text-[16px] leading-normal">{title}</h2>
      {typeof aside === 'string' ? <span className="text-caption text-muted">{aside}</span> : aside}
    </div>
    {children}
  </section>
);
export const Row = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`flex items-center gap-2.5 border-t border-line-soft py-2 ${className}`}>{children}</div>
);
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-start gap-2.5 border-t border-line-soft pt-3 text-ink-2">{children}{action}</div>
);
export const Avatar = ({ text, tone = 'accent', large = false }: { text: string; tone?: 'accent' | 'grey'; large?: boolean }) => (
  <div aria-hidden className={`flex flex-none items-center justify-center rounded-full font-semibold text-white ${tone === 'accent' ? 'bg-accent-deep' : 'bg-muted'} ${large ? 'size-[60px] font-head text-[22px]' : 'size-[38px]'}`}>{text}</div>
);

// ------------------------------------- controls that arrive later on
type Tell = (text: string, undo?: () => void) => void;
const Notice = createContext<Tell>(() => {});
export const useNotice = () => useContext(Notice);
export function NoticeProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback<Tell>((t, undo) => {
    setText({ text: t, ...(undo ? { undo } : {}) });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setText(null), undo ? 10_000 : 6000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Notice.Provider value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed print:hidden inset-x-4 bottom-5 z-50 flex justify-center">
        {text && <div className="on-rail pointer-events-auto flex items-center gap-3 rounded-[10px] bg-ink py-1.5 pr-1.5 pl-4 text-control text-white"><span className="py-1">{text.text}</span>{text.undo ? <button type="button" className="min-h-9 rounded-[7px] px-3 font-semibold text-rail-accent hover:bg-rail-active" onClick={() => { const { undo } = text; setText(null); undo!(); }}>Undo</button> : <span className="w-2" />}</div>}
      </div>
    </Notice.Provider>
  );
}
const MILESTONE: Record<number, string> = {
  1: 'Your own data', 2: 'Paste, extraction and review', 3: 'Public team sources', 4: 'Changes and refresh', 5: 'Person research', 6: 'Briefs, Ask and API', 7: 'Salesforce',
};
export const laterText = (what: string, m: number) => `${what} is not built yet. It comes with milestone ${m}: ${MILESTONE[m]}.`;
/** A control from the design whose feature is not built yet. It says so when used. */
export function Later({ m, what, primary, danger, className = '', children }: { m: number; what?: string; primary?: boolean; danger?: boolean; className?: string; children: string }) {
  const notify = useContext(Notice);
  return (
    <button type="button" className={`btn ${primary ? 'btn-primary' : ''} ${danger ? 'btn-danger' : ''} ${className}`} onClick={() => notify(laterText(what ?? `“${children}”`, m))}>{children}</button>
  );
}

// ------------------------------------------------------ screen states
export const Page = ({ children }: { children: ReactNode }) => (
  <div className="flex w-full max-w-[1320px] flex-col gap-[18px] px-4 pt-[22px] pb-10 rail:px-7 print:p-0">{children}</div>
);
export const Columns = ({ main, side }: { main: ReactNode; side: ReactNode }) => (
  <div className="flex flex-wrap items-start gap-[18px]">
    <div className="flex min-w-0 flex-[999_1_min(560px,100%)] flex-col gap-[18px]">{main}</div>
    <aside aria-label="More details" className="flex min-w-0 flex-[1_1_min(340px,100%)] flex-col gap-[18px]">{side}</aside>
  </div>
);
const Bone = ({ h, className = '' }: { h: number; className?: string }) => <div className={`bone ${className}`} style={{ height: h }} />;
export const Loading = ({ top = 0 }: { top?: number }) => (
  <Page>
    <div role="status" className="sr-only">Loading</div>
    <Bone h={34} className="w-72 max-w-full" /><Bone h={18} className="w-96 max-w-full" />
    {top > 0 && <Bone h={top} />}
    <Columns main={<><Bone h={220} /><Bone h={260} /></>} side={<><Bone h={200} /><Bone h={180} /></>} />
  </Page>
);
export function Failed({ error, retry, what }: { error: Error; retry: () => void; what: string }) {
  const missing = error instanceof ApiError && error.status === 404;
  return (
    <Page>
      <div role="alert" className="card flex flex-col items-start gap-3 p-[18px]">
        <h1 className="text-[20px]">{missing ? `This ${what} was not found` : `The ${what} could not be shown`}</h1>
        <p className="text-ink-2">{error instanceof ApiError ? error.message : 'The app received data it did not expect.'}</p>
        <div className="flex gap-2"><button type="button" className="btn btn-primary" onClick={retry}>Retry</button><a className="btn" href="/">Go to Home</a></div>
      </div>
    </Page>
  );
}
