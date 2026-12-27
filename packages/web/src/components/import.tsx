import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { IMPORT_FIELDS, type ImportKind, type ImportView } from '@orgsight/shared';
import { plural, previewImport } from '../lib.ts';
import { Modal, Problem } from './dialog.tsx';
import { useSave, wordsFor } from './save.tsx';
import { Chip, type Tone } from './ui.tsx';

const WORD: Record<'new' | 'changed' | 'same' | 'skipped', [string, Tone]> = { new: ['New', 'green'], changed: ['Changed', 'indigo'], same: ['No change', 'grey'], skipped: ['Skipped', 'amber'] };

/** Choose a file, match its columns, see every row that would change, then import. */
export function ImportDialog({ what, close }: { what: ImportKind; close: () => void }) {
  const [kind, setKind] = useState<ImportKind>(what);
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [view, setView] = useState<ImportView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const { save, busy } = useSave(), go = useNavigate(), client = useQueryClient(), latest = useRef(0);

  const look = async (k: ImportKind, f: { name: string; csv: string }, mapping?: Record<string, number>) => {
    const turn = ++latest.current;
    setProblem(null); setReading(true);
    try {
      const v = await previewImport({ kind: k, filename: f.name, csv: f.csv, ...(mapping ? { mapping } : {}) });
      if (turn === latest.current) setView(v);
    } catch (e) { if (turn === latest.current) { setProblem(wordsFor(e)); if (!mapping) setView(null); } } finally { if (turn === latest.current) setReading(false); }
  };
  const choose = async (f: File | undefined) => { if (!f) return; const next = { name: f.name, csv: await f.text() }; setFile(next); await look(kind, next); };
  const p = view?.preview, change = p ? p.counts.new + p.counts.changed : 0;
  const send = async () => {
    try { await save('POST', '/import', { kind, filename: file!.name, csv: file!.csv, mapping: view!.mapping }); close(); await client.invalidateQueries(); void go({ to: kind === 'accounts' ? '/accounts' : '/people' }); } catch (e) { setProblem(wordsFor(e)); }
  };

  return (
    <Modal wide title="Import a CSV file" intro="Nothing is saved until you select Import. Values you entered yourself always stay." onClose={close}>
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="What the file holds" className="flex overflow-hidden rounded-[8px] border border-line-strong">
          {(['contacts', 'accounts'] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} className={`min-h-10 px-4 text-control -outline-offset-2 ${kind === k ? 'bg-ink font-semibold text-white' : 'font-medium hover:bg-field'}`} onClick={() => { setKind(k); if (file) void look(k, file); }}>{k === 'contacts' ? 'Contacts' : 'Accounts'}</button>)}
        </div>
        <label className="btn min-h-10 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">{file ? 'Choose another file' : 'Choose a file'}<input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => void choose(e.target.files?.[0])} /></label>
        {file && <span className="min-w-0 truncate text-muted">{file.name}{view && `, ${plural(view.rowCount, 'row')}`}</span>}
      </div>
      {!file && <p className="text-ink-2">{kind === 'contacts' ? 'The file needs a name and an account on each row. Title, team, location, start date and profile link are used when they are there. Other columns, such as email and phone, are not kept.' : 'The file needs an account name on each row. Website, headquarters, parent company, engineering size and owner are used when they are there.'}</p>}
      {problem && <Problem>{problem}</Problem>}
      {view && (
        <>
          <section aria-label="Columns" className="flex flex-col gap-2">
            <h3 className="text-[15px]">Match the columns</h3>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(230px,100%),1fr))] gap-x-3 gap-y-2.5">
              {Object.entries(IMPORT_FIELDS[kind]).map(([field, label]) => {
                const at = view.mapping[field];
                return (
                  <label key={field} className="flex flex-col gap-1"><span className="text-control font-semibold">{label}</span>
                    <select value={at ?? ''} className="min-h-9 rounded-[8px] border border-line-strong bg-surface px-2" onChange={(e) => { const m = { ...view.mapping }; if (e.target.value === '') delete m[field]; else m[field] = Number(e.target.value); setView({ ...view, mapping: m }); void look(kind, file!, m); }}>
                      <option value="">Not in this file</option>{view.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                    </select>
                    <span className="truncate text-caption text-muted">{at === undefined ? '\u00a0' : view.examples.map((r) => r[at]).filter(Boolean).slice(0, 2).join(', ') || 'Empty'}</span>
                  </label>
                );
              })}
            </div>
          </section>
          {view.missing.length > 0 && <p className="rounded-[8px] bg-inferred-chip px-3 py-2 text-inferred-text">Choose the column for: {view.missing.join('; ')}.</p>}
          {p && (
            <section aria-label="Preview" aria-busy={reading} className="flex flex-col gap-2">
              <h3 className="text-[15px]">What will happen</h3>
              <p className="text-ink-2">Adds {plural(p.made.accounts, 'account')}, {plural(p.made.teams, 'team')} and {plural(p.made.people, 'person', 'people')}. Changes {plural(p.counts.changed, 'record')}. Skips {plural(p.counts.skipped, 'row')}.{p.keptYours > 0 && ` Keeps ${plural(p.keptYours, 'value')} you entered.`}</p>
              <div tabIndex={0} role="region" aria-label="Rows" className="max-h-[260px] overflow-auto rounded-[10px] border border-line">
                <table className="w-full text-control"><thead><tr className="text-left text-label text-muted uppercase"><th scope="col" className="w-14 px-3 py-2">Row</th><th scope="col" className="w-28 px-3 py-2">Result</th><th scope="col" className="px-3 py-2">Name</th><th scope="col" className="px-3 py-2">Detail</th></tr></thead>
                  <tbody>{p.rows.map((r) => <tr key={r.line} className="border-t border-line-soft align-top"><td className="px-3 py-2 text-muted">{r.line}</td><td className="px-3 py-2"><Chip tone={WORD[r.action][1]}>{WORD[r.action][0]}</Chip></td><td className="px-3 py-2 font-semibold">{r.name}</td><td className="px-3 py-2 text-ink-2">{r.detail.charAt(0).toUpperCase() + r.detail.slice(1)}</td></tr>)}</tbody></table>
              </div>
              {view.rowCount > p.rows.length && <p className="text-caption text-muted">Showing the first {p.rows.length} rows, skipped ones first. All {view.rowCount} are imported.</p>}
            </section>
          )}
          <div className="sticky -bottom-5 -mx-5 -mb-5 border-t border-line bg-surface px-5 py-3"><button type="button" className="btn btn-primary min-h-11 px-5" disabled={!change || busy || reading} onClick={() => void send()}>{busy ? 'Importing…' : !p ? 'Import' : change ? `Import ${plural(change, 'row')}` : 'Nothing to import'}</button></div>
        </>
      )}
    </Modal>
  );
}
