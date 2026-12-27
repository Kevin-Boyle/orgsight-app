import { useState } from 'react';
import { REGIONS, type SettingsView } from '@orgsight/shared';
import { SaveForm, Text } from './dialog.tsx';
import { useSave } from './save.tsx';

/** The key goes straight to the Mac Keychain. The app never shows it again. */
export function KeyForm({ d }: { d: SettingsView }) {
  const { act, busy } = useSave(), [turn, setTurn] = useState(0);
  if (d.hasClaudeKey) return <div className="flex flex-wrap items-center gap-3"><p className="flex-1">A Claude API key is saved in the Mac Keychain.</p><button type="button" disabled={busy} className="btn btn-danger" onClick={() => void act('DELETE', '/settings/claude-key')}>Remove key</button></div>;
  return (
    <SaveForm key={turn} submit="Save key" onDone={() => setTurn(turn + 1)} action={(v) => ['PUT', '/settings/claude-key', { key: v.key }]}>
      <Text name="key" type="password" label="Claude API key" placeholder="sk-ant-" hint="Used from milestone 2, to read pasted text and pages. Kept in the Mac Keychain, never in the database." />
    </SaveForm>
  );
}
export const CapForm = ({ d }: { d: SettingsView }) => (
  <SaveForm key={d.monthlyCapUsd} submit="Save cap" onDone={() => {}} action={(v) => ['PATCH', '/settings', { monthlyCapUsd: Number(v.cap) }]}>
    <Text name="cap" type="number" label="Monthly spending cap, in US dollars" value={String(d.monthlyCapUsd)} hint="Paid calls stop when the month reaches this. At 0, nothing can be spent." />
  </SaveForm>
);
export function RegionForm({ d }: { d: SettingsView }) {
  const { act } = useSave(), [picked, setPicked] = useState(d.excludedRegions);
  const flip = async (r: string, on: boolean) => {
    const next = on ? [...picked, r] : picked.filter((x) => x !== r);
    setPicked(next);
    if (!(await act('PATCH', '/settings', { excludedRegions: next }))) setPicked(picked);
  };
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="pb-1 text-ink-2">People whose location is in a region you tick are not saved.</legend>
      {Object.entries(REGIONS).map(([r, name]) => <label key={r} className="flex min-h-9 items-center gap-2.5"><input type="checkbox" className="size-[18px] accent-accent" checked={picked.includes(r)} onChange={(e) => void flip(r, e.target.checked)} />{name}</label>)}
      <p className="text-caption text-muted">The app goes by the place written on the record. A person with no location is saved.</p>
    </fieldset>
  );
}
