import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Modal } from '../components/dialog.tsx';
import { useSave } from '../components/save.tsx';
import { Access } from '../components/access.tsx';
import { CapForm, KeyForm, RegionForm } from '../components/setup.tsx';
import { Card, Columns, Empty, Failed, Loading, Page, Row } from '../components/ui.tsx';
import { clockTime, editsQuery, fullDate, plural, settingsQuery } from '../lib.ts';

const when = (d: string) => `${fullDate(d)}, ${clockTime(d)}`;

export function Settings() {
  const q = useQuery(settingsQuery), edits = useQuery(editsQuery), { act, undo, busy } = useSave();
  const [asking, setAsking] = useState(false), [all, setAll] = useState(false);
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="settings" error={q.error} retry={() => q.refetch()} />;
  const d = q.data, list = edits.data?.edits ?? [];
  return (
    <Page>
      <h1 className="text-[30px] leading-[1.15]">Settings</h1>
      <Columns
        main={
          <>
            <Card title="Claude API key"><KeyForm d={d} /></Card>
            <Card title="Spending"><CapForm d={d} /></Card>
            <Card title="Excluded regions"><RegionForm d={d} /></Card>
            <Card title="Recent changes" aside="Kept for 30 days">
              {(all ? list : list.slice(0, 10)).map((e) => <Row key={e.id}><div className="flex min-w-0 flex-1 flex-col"><span className="break-words">{e.label}</span><span className="text-caption text-muted">{when(e.at)}</span></div>{e.undoneAt ? <span className="text-caption text-muted">Undone</span> : <button type="button" disabled={busy} aria-label={`Undo: ${e.label}`} className="btn" onClick={() => void undo(e.id)}>Undo</button>}</Row>)}
              {!list.length && <Empty>Every change you make will be listed here with an Undo button. Deleting a person is the one change that cannot be undone.</Empty>}
              {list.length > 10 && <button type="button" className="btn mt-2 self-start" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
            </Card>
          </>
        }
        side={
          <>
            <Card title="Workspace">
              <p className="pb-2.5 text-ink-2">{d.workspace === 'sample' ? 'You are looking at invented sample data.' : 'You are in your own workspace.'} Yours holds {plural(d.own.accounts, 'account')}, {plural(d.own.teams, 'team')} and {plural(d.own.people, 'person', 'people')}.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} className="btn" onClick={() => void act('POST', '/workspace', { active: d.workspace === 'sample' ? 'own' : 'sample' })}>{d.workspace === 'sample' ? 'Switch to my own data' : 'Open the sample'}</button>
                {d.hasSample && <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>Remove sample data</button>}
              </div>
            </Card>
            <Card title="Backups" aside={<button type="button" disabled={busy} className="btn" onClick={() => void act('POST', '/backups')}>Back up now</button>}>
              <p className="pb-2 text-ink-2">One encrypted copy a day, made when the app starts. The newest seven are kept. The key is in the Mac Keychain, so a backup opens only on this Mac.</p>
              {d.backups.map((b) => <Row key={b.name}><span className="flex-1">{when(b.at)}</span><span className="text-caption text-muted">{b.sizeKb} KB</span></Row>)}
              {!d.backups.length && <Empty>No backup yet.</Empty>}
              <p className="pt-2 text-caption break-words text-muted">In {d.backupFolder}. A person you delete stays in older backups until those are replaced.</p>
            </Card>
            <Card title="Kept on this Mac"><p className="text-ink-2">Saved page text is deleted {d.retentionDays} days after it was fetched. The quotes behind facts are kept.</p><p className="pt-2 text-caption break-words text-muted">Your data is in {d.dataFile}</p></Card>
            <Access />
            <Card title="Take your data out"><p className="pb-2.5 text-ink-2">Spreadsheet files of what is open now{d.workspace === 'sample' ? ', which is the sample' : ''}.</p><div className="flex flex-wrap gap-2">{(['accounts', 'teams', 'people'] as const).map((k) => <a key={k} className="btn" href={`/api/v1/export/${k}`} download>{k.charAt(0).toUpperCase() + k.slice(1)} CSV</a>)}</div></Card>
            <Link to="/welcome" className="link self-start">Open the Welcome page</Link>
          </>
        }
      />
      {asking && <Modal title="Remove the sample data?" intro="Your own workspace is not touched. You can load the sample again from here." onClose={() => setAsking(false)}><div className="flex gap-2"><button type="button" disabled={busy} className="btn btn-danger min-h-11" onClick={() => void act('DELETE', '/workspace/sample').then(() => setAsking(false))}>Remove sample data</button><button type="button" className="btn min-h-11" onClick={() => setAsking(false)}>Keep</button></div></Modal>}
    </Page>
  );
}
