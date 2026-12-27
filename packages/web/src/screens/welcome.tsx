import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useOpen } from '../components/forms.tsx';
import { useSave } from '../components/save.tsx';
import { CapForm, KeyForm, RegionForm } from '../components/setup.tsx';
import { Failed, Loading, Page } from '../components/ui.tsx';
import { settingsQuery } from '../lib.ts';

const Step = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <li className="card flex gap-4 p-[18px]"><span aria-hidden className="flex size-8 flex-none items-center justify-center rounded-full bg-accent-tint font-head font-semibold text-accent-deep">{n}</span><div className="flex min-w-0 flex-1 flex-col gap-3"><h2 className="pt-1 text-[17px]">{title}</h2>{children}</div></li>
);

export function Welcome() {
  const q = useQuery(settingsQuery), { act, busy } = useSave(), open = useOpen();
  if (q.isPending) return <Loading />;
  if (q.isError) return <Failed what="Welcome page" error={q.error} retry={() => q.refetch()} />;
  const mine = async (then: () => void) => { if (await act('POST', '/workspace', { active: 'own' })) then(); };
  return (
    <Page>
      <div className="flex max-w-[760px] flex-col gap-[18px]">
        <div className="flex flex-col gap-1.5"><h1 className="text-[30px] leading-[1.15]">Welcome to Orgsight</h1><p className="text-ink-2">Everything stays on this Mac. Steps 1 and 2 can wait, so you can start at step 3.</p></div>
        <ol className="flex flex-col gap-3.5">
          <Step n={1} title="Claude key and monthly cap"><KeyForm d={q.data} /><CapForm d={q.data} /></Step>
          <Step n={2} title="Regions to leave out"><RegionForm d={q.data} /></Step>
          <Step n={3} title="Start">
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className="btn btn-primary min-h-11" onClick={() => void mine(() => open({ kind: 'account' }))}>Add my first account</button>
              <button type="button" disabled={busy} className="btn min-h-11" onClick={() => void mine(() => open({ kind: 'import' }))}>Import a CSV file</button>
              <button type="button" disabled={busy} className="btn min-h-11" onClick={() => void act('POST', '/workspace', { active: 'sample' }, '/')}>Look around the sample</button>
              {q.data.own.accounts > 0 && <button type="button" disabled={busy} className="btn min-h-11" onClick={() => void act('POST', '/workspace', { active: 'own' }, '/')}>Open my accounts</button>}
            </div>
            <p className="text-caption text-muted">The sample is six invented companies in a separate file. It never mixes with your own data.</p>
          </Step>
        </ol>
      </div>
    </Page>
  );
}
