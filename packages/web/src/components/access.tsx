import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { createToken, fullDate, tokensQuery } from '../lib.ts';
import { inputBox, Modal, Problem } from './dialog.tsx';
import { useSave, wordsFor } from './save.tsx';
import { Card, Empty, Row, useNotice } from './ui.tsx';

const SCOPE = { read: 'Can read', read_write: 'Can read and change' } as const;
type Scope = keyof typeof SCOPE;

export function Access() {
  const q = useQuery(tokensQuery), { act, busy } = useSave(), [adding, setAdding] = useState(false), list = q.data?.tokens ?? [];
  return (
    <Card title="Access for other programs" aside={<button type="button" className="btn" onClick={() => setAdding(true)}>Create a key</button>}>
      <p className="pb-2 text-ink-2">A key lets a program on this Mac, such as Claude Code, read your workspace. What Claude reads this way is sent to Anthropic, including names.</p>
      {list.map((t) => <Row key={t.id}><div className="flex min-w-0 flex-1 flex-col"><span className="break-words">{t.label}</span><span className="text-caption text-muted">{SCOPE[t.scope]}. {t.lastUsedAt ? `Last used ${fullDate(t.lastUsedAt)}` : 'Never used'}</span></div><button type="button" disabled={busy} aria-label={`Remove the key for ${t.label}`} className="btn" onClick={() => void act('DELETE', `/tokens/${t.id}`)}>Remove</button></Row>)}
      {q.isError ? <Problem>The keys could not be shown.</Problem> : !list.length && <Empty>No program has access.</Empty>}
      {adding && <NewKey close={() => setAdding(false)} />}
    </Card>
  );
}

function NewKey({ close }: { close: () => void }) {
  const [label, setLabel] = useState(''), [scope, setScope] = useState<Scope>('read'), [token, setToken] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const client = useQueryClient(), tell = useNotice();
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); tell('Copied'); } catch { tell('The browser did not allow copying. Select the text instead.'); } };
  if (token) {
    const command = `claude mcp add --transport http orgsight ${location.origin}/mcp --header "Authorization: Bearer ${token}"`;
    return (
      <Modal title="Copy the key now" intro="It is not shown again. If you lose it, remove it and create another." onClose={close}>
        <div className="flex flex-col gap-3">
          {[['The key', token], ['To connect Claude Code, run this in Terminal', command]].map(([name, text]) => (
            <div key={name} className="flex flex-col gap-1.5"><span className="text-control font-semibold">{name}</span><code className="rounded-[8px] border border-line bg-inset p-3 font-quote text-caption break-all">{text}</code><button type="button" className="btn self-start" aria-label={`Copy: ${name}`} onClick={() => void copy(text!)}>Copy</button></div>
          ))}
          <button type="button" className="btn btn-primary min-h-11 self-start px-5" onClick={close}>Done</button>
        </div>
      </Modal>
    );
  }
  const create = async () => {
    setBusy(true); setProblem(null);
    try { setToken((await createToken(label, scope)).token); void client.invalidateQueries({ queryKey: ['tokens'] }); } catch (e) { setProblem(wordsFor(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Create an access key" onClose={close}>
      <form className="flex flex-col gap-3.5" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <label className="flex flex-col gap-1"><span className="text-control font-semibold">Which program is it for?</span><input autoFocus value={label} placeholder="Claude Code" onChange={(e) => setLabel(e.target.value)} className={`${inputBox} min-h-10`} /></label>
        <label className="flex flex-col gap-1"><span className="text-control font-semibold">What may it do?</span><select value={scope} onChange={(e) => setScope(e.target.value as Scope)} className={`${inputBox} min-h-10`}><option value="read">Read only</option><option value="read_write">Read and change</option></select></label>
        {problem && <Problem>{problem}</Problem>}
        <button type="submit" disabled={busy} className="btn btn-primary min-h-11 self-start px-5">Create key</button>
      </form>
    </Modal>
  );
}
