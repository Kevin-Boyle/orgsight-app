import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import type { BriefView } from '@orgsight/shared';
import { Failed, Loading, Page, useNotice } from '../components/ui.tsx';
import { briefQueryOf, fullDate } from '../lib.ts';

const fileName = (b: BriefView) => `${b.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'team'}-brief-${b.preparedAt.slice(0, 10)}.md`;

export function Brief() {
  const { id } = useParams({ strict: false }) as { id: string };
  const kind = useRouterState({ select: (s) => (s.location.pathname.startsWith('/accounts') ? 'accounts' : 'teams') } as const);
  const [mine, setMine] = useState(true), tell = useNotice(), q = useQuery(briefQueryOf(kind, id, mine));
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="brief" error={q.error} retry={() => q.refetch()} />;
  const b = q.data;
  const download = () => {
    const url = URL.createObjectURL(new Blob([b.markdown], { type: 'text/markdown' })), a = document.createElement('a');
    a.href = url; a.download = fileName(b); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => { try { await navigator.clipboard.writeText(b.markdown); tell('Brief copied'); } catch { tell('The browser did not allow copying. Download the file instead.'); } };
  return (
    <Page>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {kind === 'teams' ? <Link to="/teams/$id" params={{ id }} className="btn">Back to the team</Link> : <Link to="/accounts/$id" params={{ id }} className="btn">Back to the account</Link>}
        <label className="flex min-h-9 items-center gap-2 px-1"><input type="checkbox" className="size-[18px] accent-accent" checked={mine} onChange={(e) => setMine(e.target.checked)} />Include where I stand and my notes</label>
        <div className="flex-1" />
        <button type="button" className="btn" onClick={() => void copy()}>Copy as Markdown</button>
        <button type="button" className="btn" onClick={download}>Download Markdown</button>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      <article className="card flex max-w-[820px] flex-col gap-4 p-7 print:max-w-none print:gap-2.5 print:border-0 print:p-0">
        <header><h1 className="text-[26px] leading-[1.2] print:text-[20px]">{b.title}</h1><p className="text-ink-2">{b.subtitle}. Prepared {fullDate(b.preparedAt)}.</p></header>
        {b.sections.map((s) => (
          <section key={s.title} aria-label={s.title}>
            <h2 className="pb-1 text-[16px] print:pb-0 print:text-[13px]">{s.title}</h2>
            <ul className="flex list-disc flex-col gap-1 pl-5 print:gap-0">
              {s.lines.map((l, i) => <li key={i} className="break-words">{l.text}{l.inferred && <span className="text-ink-2"> (inferred)</span>} <span className="text-caption text-muted print:text-[10px]">[{l.refs.join(', ')}]</span></li>)}
            </ul>
          </section>
        ))}
        {b.sections.length ? (
          <section aria-label="Sources" className="border-t border-line pt-3 print:pt-1.5"><h2 className="pb-1 text-[16px] print:pb-0 print:text-[13px]">Sources</h2><ol className="flex list-decimal flex-col gap-0.5 pl-6 text-caption text-ink-2 print:gap-0 print:text-[10px]">{b.sources.map((t) => <li key={t} className="break-words">{t}</li>)}</ol></section>
        ) : <p>Nothing with a source is on file yet, so the brief is empty. Add what you know first.</p>}
      </article>
    </Page>
  );
}
