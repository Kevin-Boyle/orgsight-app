import * as Popover from '@radix-ui/react-popover';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { EvidenceView, FactRef } from '@orgsight/shared';
import { evidenceQuery, fullDate, plural } from '../lib.ts';
import { BASIS_WORD, Later, Mark } from './ui.tsx';

/** The quotes behind one fact, where they came from, and whether they were found in the saved page. */
export function EvidencePanel({ data, all = false }: { data: EvidenceView; all?: boolean }) {
  const [open, setOpen] = useState(all);
  const { items } = data;
  if (!items.length) {
    return <div className="flex flex-col gap-1.5"><span className="label">{BASIS_WORD[data.basis]}</span><p className="text-ink-2">You entered this. It has no outside source, and research never overwrites it.</p></div>;
  }
  const verified = items.every((i) => i.verified);
  const shown = open ? items : items.slice(0, 1);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-2">
        <span className="label flex-1">Evidence</span>
        <span className={`inline-flex items-center gap-[5px] text-chip font-semibold ${verified ? 'text-stated-text' : 'text-risk-text'}`}>
          {verified && <svg aria-hidden width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 7.5l3 3 6-7" /></svg>}
          {!verified ? 'Quote missing from saved page' : items.length === 1 ? 'Quote found in saved page' : `${items.length} quotes found in saved pages`}
        </span>
      </div>
      {shown.map((e, i) => (
        <div key={i} className="flex flex-col gap-2">
          <blockquote className="border-l-2 border-line-dashed pl-3 font-quote text-caption leading-[1.6] text-pretty">“{e.quote}”</blockquote>
          <div className="text-caption text-ink-2">{e.sourceKind}: {e.sourceTitle}</div>
          <div className="text-caption text-muted">{e.publishedAt ? `Published ${fullDate(e.publishedAt)}. ` : ''}Found {fullDate(e.foundAt)}.</div>
        </div>
      ))}
      {items.length > 1 && (
        <button type="button" className="link min-h-6 self-start text-caption" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Show the first source only' : `Show ${plural(items.length - 1, 'more source')}`}
        </button>
      )}
      <div className="flex flex-wrap gap-2"><Later m={2}>Open saved page</Later><Later m={2}>Confirm</Later><Later m={2}>Mark wrong</Later></div>
    </div>
  );
}

const Lookup = ({ id }: { id: string }) => {
  const q = useQuery(evidenceQuery(id));
  if (q.isPending) return <p className="text-muted">Loading the source…</p>;
  if (q.isError) return <div role="alert" className="flex flex-col items-start gap-2"><p>{q.error.message}</p><button type="button" className="btn" onClick={() => q.refetch()}>Retry</button></div>;
  return <EvidencePanel data={q.data} />;
};

/** The shape before a fact. Selecting it opens the evidence. */
export function FactMarker({ fact, about }: { fact: FactRef; about: string }) {
  if (!fact.claimId) return <Mark basis={fact.basis} />;
  return (
    <Popover.Root>
      <Popover.Trigger aria-label={`${BASIS_WORD[fact.basis]}. Show the source for ${about}`} className="-m-[9px] inline-flex size-[27px] flex-none items-center justify-center rounded-full hover:bg-neutral-chip">
        <Mark basis={fact.basis} silent />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content aria-label={`Source for ${about}`} align="start" sideOffset={6} collisionPadding={12} className="z-40 max-h-[70vh] w-[380px] max-w-[calc(100vw-24px)] overflow-y-auto rounded-[12px] border border-line-strong bg-surface p-4 text-body">
          <Lookup id={fact.claimId} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
