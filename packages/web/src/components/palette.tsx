import * as Dialog from '@radix-ui/react-dialog';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useState, type KeyboardEvent } from 'react';
import type { SearchHit } from '@orgsight/shared';
import { searchQuery } from '../lib.ts';
import { useOpen } from './forms.tsx';

const GROUP: Record<SearchHit['kind'], string> = { account: 'Accounts', team: 'Teams', person: 'People', tool: 'Tools' };
interface Item { key: string; group: string; name: string; detail: string; run: () => void }

/** Search and commands in one box: Cmd+K, type, arrow keys, Return. */
export function Palette({ close }: { close: () => void }) {
  const [text, setText] = useState(''), [at, setAt] = useState(0);
  const go = useNavigate(), open = useOpen(), q = text.trim();
  const found = useQuery({ ...searchQuery(q), enabled: q.length > 0, placeholderData: keepPreviousData, staleTime: 0 });
  const to = (path: string) => { close(); void go({ to: path }); };
  const here = useRouterState({ select: (s) => /^\/(teams|accounts)\/[^/]+$/.exec(s.location.pathname)?.[0] });
  const commands: Item[] = ([
    ...(here ? [['Export brief for this page', () => to(`${here}/brief`)]] : []),
    ['Add an account', () => open({ kind: 'account' })], ['Add a team', () => open({ kind: 'team' })], ['Add a person', () => open({ kind: 'person' })], ['Import a CSV file', () => open({ kind: 'import' })],
    ['Go to Home', () => to('/')], ['Go to Teams', () => to('/teams')], ['Go to People', () => to('/people')], ['Go to Agents', () => to('/agents')], ['Go to Settings', () => to('/settings')],
  ] as [string, () => void][]).filter(([name]) => name.toLowerCase().includes(q.toLowerCase())).map(([name, run]) => ({ key: name, group: 'Commands', name, detail: '', run }));
  const hits: Item[] = (q ? found.data?.hits ?? [] : []).map((h) => ({
    key: `${h.kind}-${h.id}`, group: GROUP[h.kind], name: h.name, detail: h.detail,
    run: () => { if (h.kind === 'tool') { close(); void go({ to: '/teams', search: { tool: h.name } }); } else to(`/${h.kind === 'person' ? 'people' : `${h.kind}s`}/${h.id}`); },
  }));
  const items = [...hits, ...commands], on = Math.min(at, items.length - 1);
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((on + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % Math.max(1, items.length)); }
    else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); items[on]?.run(); }
  };
  return (
    <Dialog.Root open onOpenChange={(o) => { if (!o) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(16_20_27/0.45)]" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[10vh] left-1/2 z-40 flex max-h-[70vh] w-[calc(100vw-24px)] max-w-[620px] -translate-x-1/2 flex-col overflow-hidden rounded-[12px] border border-line-strong bg-surface text-body">
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <input role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={items[on] ? `palette-${on}` : undefined} aria-label="Search accounts, teams, people and tools" autoFocus value={text} placeholder="Search accounts, teams, people, tools" onKeyDown={key}
            onChange={(e) => { setText(e.target.value); setAt(0); }} className="min-h-14 flex-none border-b border-line px-5 text-[16px] outline-none placeholder:text-muted" />
          <div id="palette-list" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
            {items.map((i, n) => (
              <div key={i.key} role="presentation">
                {i.group !== items[n - 1]?.group && <div role="presentation" className="label px-3 pt-2.5 pb-1">{i.group}</div>}
                <div id={`palette-${n}`} role="option" aria-selected={n === on} ref={(el) => { if (el && n === on) el.scrollIntoView({ block: 'nearest' }); }} onMouseMove={() => { if (n !== on) setAt(n); }} onClick={i.run}
                  className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-[8px] px-3 ${n === on ? 'bg-accent-tint' : ''}`}><span className="font-semibold">{i.name}</span><span className="min-w-0 flex-1 truncate text-caption text-ink-2">{i.detail}</span></div>
              </div>
            ))}
          </div>
          {q && found.isSuccess && !found.isPlaceholderData && !hits.length && <p role="status" className="px-5 pb-4 text-ink-2">Nothing on file matches “{q}”.</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
