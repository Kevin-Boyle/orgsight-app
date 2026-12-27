import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { OPENNESS, RELATIONSHIP, SENTIMENT, TEAM_STATUS, TOOL_USE, type AccountView, type PersonView, type TeamView } from '@orgsight/shared';
import { docQuery, fullDate, optionsQuery, shellQuery } from '../lib.ts';
import { Area, Modal, Pair, Pick, SaveForm, Text } from './dialog.tsx';
import { ImportDialog } from './import.tsx';
import { Palette } from './palette.tsx';
import { useNotice, laterText } from './ui.tsx';

const list = (o: Record<string, string>) => Object.entries(o);
const none = (t: string) => ['', t] as const;
const orNull = (v: string | undefined) => v || null;
const names = (rows: { id: string; name: string }[] | undefined) => (rows ?? []).map((r) => [r.id, r.name] as const);

// ------------------------------------------------- which window is open
type Open =
  | { kind: 'account'; edit?: AccountView } | { kind: 'team'; accountId?: string; edit?: TeamView } | { kind: 'group'; accountId: string; group: { id: string; name: string; leaderId: string | null } }
  | { kind: 'person'; accountId?: string; teamId?: string; edit?: PersonView } | { kind: 'import'; what?: 'accounts' | 'contacts' } | { kind: 'palette' } | { kind: 'choose' }
  | { kind: 'relationship'; team: TeamView } | { kind: 'lead'; team: TeamView } | { kind: 'item'; teamId: string; item: 'responsibility' | 'priority' } | { kind: 'tool'; teamId: string; tool?: { name: string; use: string } }
  | { kind: 'note'; subjectType: 'team' | 'person'; subjectId: string; name: string } | { kind: 'link'; personId: string }
  | { kind: 'doc'; id: string; quote: string }
  | { kind: 'delete'; what: 'account' | 'team' | 'person'; id: string; name: string; leaveTo: string; detail: string };
const Actions = createContext<(o: Open) => void>(() => {});
export const useOpen = () => useContext(Actions);

export function ActionsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  return <Actions.Provider value={setOpen}>{children}{open && <Window key={open.kind} o={open} close={close} />}</Actions.Provider>;
}

function Window({ o, close }: { o: Open; close: () => void }) {
  switch (o.kind) {
    case 'choose': return <Choose close={close} />;
    case 'account': return <AccountForm edit={o.edit} close={close} />;
    case 'team': return <TeamForm edit={o.edit} accountId={o.accountId} close={close} />;
    case 'group': return <GroupForm {...o} close={close} />;
    case 'person': return <PersonForm edit={o.edit} accountId={o.accountId} teamId={o.teamId} close={close} />;
    case 'import': return <ImportDialog what={o.what ?? 'contacts'} close={close} />;
    case 'doc': return <SavedPage {...o} close={close} />;
    case 'palette': return <Palette close={close} />;
    case 'relationship': return <RelationshipForm d={o.team} close={close} />;
    case 'lead': return <LeadForm d={o.team} close={close} />;
    case 'item': return (
      <Modal title={o.item === 'priority' ? 'Add a priority' : 'Add a responsibility'} onClose={close}>
        <SaveForm submit="Add" onDone={close} action={(v) => ['POST', `/teams/${o.teamId}/items`, { kind: o.item, text: v.text }]}><Text name="text" label={o.item === 'priority' ? 'What the team is trying to do' : 'What the team is responsible for'} autoFocus required /></SaveForm>
      </Modal>
    );
    case 'tool': return <ToolForm o={o} close={close} />;
    case 'note': return (
      <Modal title={`Add a note on ${o.name}`} intro="Only you see this. It stays on this Mac." onClose={close}>
        <SaveForm submit="Add note" onDone={close} action={(v) => ['POST', '/notes', { subjectType: o.subjectType, subjectId: o.subjectId, body: v.body }]}><Area name="body" label="Note" rows={5} autoFocus /></SaveForm>
      </Modal>
    );
    case 'link': return (
      <Modal title="Add a profile link" intro="The app keeps the link. It does not open or read the page." onClose={close}>
        <SaveForm submit="Add link" onDone={close} action={(v) => ['POST', `/people/${o.personId}/links`, v]}><Pick name="kind" label="Kind" options={['LinkedIn', 'GitHub', 'Website', 'Company page', 'Other'].map((k) => [k, k] as const)} /><Text name="url" label="Web address" placeholder="https://" autoFocus required /></SaveForm>
      </Modal>
    );
    case 'delete': return (
      <Modal title={`Delete ${o.name}?`} intro={o.detail} onClose={close}>
        <SaveForm submit={`Delete ${o.what === 'person' ? 'for good' : o.what}`} danger onDone={close} action={() => ['DELETE', `/${o.what === 'person' ? 'people' : `${o.what}s`}/${o.id}`, undefined, o.leaveTo]} extra={<button type="button" className="btn min-h-11" onClick={close}>Keep</button>} />
      </Modal>
    );
  }
}

/** The page as it was saved, with the quote marked. */
function SavedPage({ id, quote, close }: { id: string; quote: string; close: () => void }) {
  const q = useQuery(docQuery(id)), text = q.data?.text ?? '', at = text.indexOf(quote);
  return (
    <Modal wide title={q.data?.title ?? 'Saved page'} intro={q.data ? `${q.data.sourceKind}. Saved ${fullDate(q.data.fetchedAt)}.` : 'Loading…'} onClose={close}>
      {q.isError && <p role="alert">{q.error.message}</p>}
      {q.data && <div tabIndex={0} role="region" aria-label="Saved text" className="max-h-[60vh] overflow-auto rounded-[10px] border border-line bg-inset p-4 font-quote text-caption leading-[1.7] break-words whitespace-pre-wrap">
        {!text ? 'The saved text was deleted under the 90 day rule. The quotes are kept.' : at < 0 ? text : <>{text.slice(0, at)}<mark ref={(el) => el?.scrollIntoView({ block: 'center' })} className="bg-inferred-chip text-ink">{quote}</mark>{text.slice(at + quote.length)}</>}
      </div>}
    </Modal>
  );
}

function Choose({ close }: { close: () => void }) {
  const open = useOpen(), tell = useNotice();
  const item = (title: string, text: string, onClick: () => void) => <button type="button" onClick={onClick} className="flex flex-col gap-0.5 rounded-[10px] border border-line-strong px-4 py-3 text-left hover:border-accent hover:bg-accent-wash"><span className="font-semibold">{title}</span><span className="text-caption text-muted">{text}</span></button>;
  return (
    <Modal title="What do you want to add?" onClose={close}>
      <div className="flex flex-col gap-2">
        {item('An account', 'A company you sell to.', () => open({ kind: 'account' }))}
        {item('A team', 'A team inside one of your accounts.', () => open({ kind: 'team' }))}
        {item('A person', 'Someone at one of your accounts.', () => open({ kind: 'person' }))}
        {item('A list from a CSV file', 'Accounts or contacts, with a preview first.', () => open({ kind: 'import' }))}
        {item('A pasted profile', 'Comes with the next milestone.', () => { close(); tell(laterText('Pasting a profile', 2)); })}
      </div>
    </Modal>
  );
}

function AccountForm({ edit: d, close }: { edit?: AccountView | undefined; close: () => void }) {
  const go = useNavigate(), sample = useQuery(shellQuery).data?.isSample, options = useQuery({ ...optionsQuery(d?.id), enabled: !!d }).data;
  const fact = (label: string) => d?.facts.find((f) => f.label === label)?.value ?? '';
  if (d && !options) return null;
  return (
    <Modal title={d ? `Edit ${d.name}` : 'Add an account'} intro={!d && sample ? 'This goes into your own workspace, not the sample. The app switches to it when you save.' : undefined} onClose={close}>
      <SaveForm submit={d ? 'Save' : 'Add account'} onDone={(r) => { close(); if (!d && r.id) void go({ to: '/accounts/$id', params: { id: r.id } }); }}
        action={(v) => { const body = { name: v.name, website: orNull(v.website), owner: orNull(v.owner), parent: orNull(v.parent), headquarters: orNull(v.headquarters), size: orNull(v.size), ...(d ? { leaderId: orNull(v.leaderId) } : {}) }; return d ? ['PATCH', `/accounts/${d.id}`, body] : ['POST', '/accounts', body]; }}
        extra={d && <Remove what="account" id={d.id} name={d.name} leaveTo="/" detail={`This also deletes its ${d.counts.teams} teams and everyone filed under it. You can undo it for 30 days from Settings.`} />}>
        <Text name="name" label="Name" value={d?.name} autoFocus required />
        <Pair><Text name="website" label="Website" value={d?.website} placeholder="example.com" /><Text name="headquarters" label="Headquarters" value={fact('Headquarters')} /></Pair>
        <Pair><Text name="parent" label="Parent company" value={fact('Parent')} /><Text name="size" label="Engineering size" value={fact('Engineering size')} /></Pair>
        <Text name="owner" label="Account owner" value={d ? d.owner : 'you'} />
        {d && <Pick name="leaderId" label="Top technical leader" value={d.leader?.id} options={[none('Not known'), ...names(options?.people)]} hint="Shown at the top of the org map. Add the person first if they are not listed." />}
      </SaveForm>
    </Modal>
  );
}
const Remove = (p: { what: 'account' | 'team' | 'person'; id: string; name: string; leaveTo: string; detail: string }) => { const open = useOpen(); return <button type="button" className="btn btn-danger ml-auto min-h-11" onClick={() => open({ kind: 'delete', ...p })}>Delete</button>; };

/** Most forms need an account. This asks for one when the page does not already say. */
function WhichAccount({ value, onPick }: { value: string | undefined; onPick: (id: string) => void }) {
  const all = useQuery(optionsQuery()).data, open = useOpen();
  if (!all) return null;
  if (!all.accounts.length) return <div className="flex flex-col items-start gap-2.5"><p>Add an account first. Teams and people belong to one.</p><button type="button" className="btn btn-primary" onClick={() => open({ kind: 'account' })}>Add an account</button></div>;
  return <Pick name="accountId" label="Account" value={value} onChange={onPick} options={[none('Choose an account'), ...names(all.accounts)]} />;
}

function TeamForm({ edit: d, accountId, close }: { edit?: TeamView | undefined; accountId?: string | undefined; close: () => void }) {
  const go = useNavigate(), [account, setAccount] = useState(d?.account.id ?? accountId), options = useQuery(optionsQuery(account)).data;
  return (
    <Modal title={d ? `Edit ${d.name}` : 'Add a team'} onClose={close}>
      {!d && !accountId && <WhichAccount value={account} onPick={setAccount} />}
      {account && options && (
        <SaveForm key={account} submit={d ? 'Save' : 'Add team'} onDone={(r) => { close(); if (!d && r.id) void go({ to: '/teams/$id', params: { id: r.id } }); }}
          action={(v) => { const body = { name: v.name, function: orNull(v.function), status: v.status, group: orNull(v.group), summary: orNull(v.summary) }; return d ? ['PATCH', `/teams/${d.id}`, body] : ['POST', `/accounts/${account}/teams`, body]; }}
          extra={d && <Remove what="team" id={d.id} name={d.name} leaveTo={`/accounts/${d.account.id}`} detail="Its work, tools, notes and relationship history go with it. Its people stay in the account. You can undo it for 30 days from Settings." />}>
          <Text name="name" label="Team name" value={d?.name} autoFocus required />
          <Pair><Text name="group" label="Group it sits in" value={d?.parent?.name} list={options.groups.map((g) => g.name)} hint="Type a new name to make a new group." /><Text name="function" label="Function" value={d ? (d.function === 'Not set' ? '' : d.function) : 'Engineering'} list={options.functions} /></Pair>
          <Pick name="status" label="Status" value={d?.status ?? 'active'} options={list(TEAM_STATUS)} />
          <Area name="summary" label="What they work on" value={d?.summary?.text} hint="A sentence or two." />
        </SaveForm>
      )}
    </Modal>
  );
}

function GroupForm({ accountId, group: g, close }: { accountId: string; group: { id: string; name: string; leaderId: string | null }; close: () => void }) {
  const options = useQuery(optionsQuery(accountId)).data;
  if (!options) return null;
  return (
    <Modal title={`Edit ${g.name}`} onClose={close}>
      <SaveForm submit="Save" onDone={close} action={(v) => ['PATCH', `/groups/${g.id}`, { name: v.name, ...((v.leaderId || null) !== g.leaderId ? { leaderId: orNull(v.leaderId) } : {}) }]}
        extra={<Remove what="team" id={g.id} name={g.name} leaveTo={`/accounts/${accountId}`} detail="Its teams stay and move to Ungrouped. You can undo it for 30 days from Settings." />}>
        <Text name="name" label="Group name" value={g.name} autoFocus required /><Pick name="leaderId" label="Who runs it" value={g.leaderId} options={[none('Not known'), ...names(options.people)]} />
      </SaveForm>
    </Modal>
  );
}

function PersonForm({ edit: d, accountId, teamId, close }: { edit?: PersonView | undefined; accountId?: string | undefined; teamId?: string | undefined; close: () => void }) {
  const go = useNavigate(), [account, setAccount] = useState(d?.account.id ?? accountId), options = useQuery(optionsQuery(account)).data;
  return (
    <Modal title={d ? `Edit ${d.name}` : 'Add a person'} onClose={close}>
      {!d && !accountId && <WhichAccount value={account} onPick={setAccount} />}
      {account && options && (
        <SaveForm key={account} submit={d ? 'Save' : 'Add person'} onDone={(r) => { close(); if (!d && !teamId && r.id) void go({ to: '/people/$id', params: { id: r.id } }); }}
          action={(v, again) => {
            const body = { name: v.name, title: orNull(v.title), location: orNull(v.location), teamId: orNull(v.teamId), startDate: orNull(v.startDate) };
            return d ? ['PATCH', `/people/${d.id}`, { ...body, left: v.left === 'yes' }] : ['POST', '/people', { ...body, accountId: account, profileUrl: orNull(v.profileUrl), ...(again ? { addAgain: true } : {}) }];
          }}>
          <Text name="name" label="Name" value={d?.name} autoFocus required /><Text name="title" label="Title" value={d?.plainTitle} />
          <Pair><Pick name="teamId" label="Team" value={d ? d.team?.id : teamId} options={[none('Not known'), ...names(options.teams)]} {...(d?.team ? { hint: 'Choosing another team ends this one today.' } : {})} /><Text name="startDate" label="On the team since" value={d?.startDate} placeholder="2024-03" hint="A year, month or day." /></Pair>
          <Text name="location" label="Location" value={d?.location} placeholder="Austin, TX" />
          {!d && <Text name="profileUrl" label="Profile link" placeholder="https://" hint="Kept as a link. The app does not open or read it." />}
          {d && <Pick name="left" label="Still at the company?" value={d.current ? 'no' : 'yes'} options={[['no', 'Yes'], ['yes', `No, left ${d.account.name}`]]} />}
        </SaveForm>
      )}
    </Modal>
  );
}

function RelationshipForm({ d, close }: { d: TeamView; close: () => void }) {
  const people = useQuery(optionsQuery(d.account.id)).data?.people, r = d.relationship;
  if (!people) return null;
  return (
    <Modal title={`Where we stand with ${d.name}`} intro={r ? 'Your earlier entry is kept as history.' : undefined} onClose={close}>
      <SaveForm submit="Save" onDone={close} action={(v) => ['POST', `/teams/${d.id}/relationship`, { ...v, lastContactAt: orNull(v.lastContactAt), contactPersonId: orNull(v.contactPersonId), note: orNull(v.note) }]}>
        <Pick name="relationship" label="Relationship" value={r?.relationship ?? 'none'} options={list(RELATIONSHIP)} />
        <Pair><Pick name="sentiment" label="Sentiment toward us" value={r?.sentiment ?? 'unknown'} options={list(SENTIMENT)} /><Pick name="openness" label="Openness" value={r?.openness ?? 'unknown'} options={list(OPENNESS)} /></Pair>
        <Pair><Text name="lastContactAt" label="Last contact" type="date" value={r?.lastContactAt?.slice(0, 10)} /><Pick name="contactPersonId" label="Who gave the impression" value={r?.contactId} options={[none('Nobody in particular'), ...names(people)]} /></Pair>
        <Area name="note" label="Note" value={r?.note} />
      </SaveForm>
    </Modal>
  );
}

function LeadForm({ d, close }: { d: TeamView; close: () => void }) {
  const open = useOpen(), first = d.leads[0];
  if (!d.members.length) return <Modal title="Confirm a lead" intro="Nobody is on this team yet. Add the lead as a person first." onClose={close}><button type="button" className="btn btn-primary self-start" onClick={() => open({ kind: 'person', accountId: d.account.id, teamId: d.id })}>Add a person</button></Modal>;
  return (
    <Modal title={`Who leads ${d.name}?`} intro="This is recorded as your entry. Research will not change it." onClose={close}>
      <SaveForm submit="Save lead" onDone={close} action={(v) => ['POST', `/teams/${d.id}/lead`, { personId: orNull(v.personId) }]}>
        <Pick name="personId" label="Lead" value={first?.personId} options={[...(first?.confirmed ? [none('Nobody confirmed')] : []), ...d.members.map((m) => [m.personId, m.title ? `${m.name}, ${m.title}` : m.name] as const)]} />
      </SaveForm>
    </Modal>
  );
}

function ToolForm({ o, close }: { o: { teamId: string; tool?: { name: string; use: string } }; close: () => void }) {
  const tools = useQuery(optionsQuery()).data?.tools;
  if (!tools) return null;
  return (
    <Modal title={o.tool ? `Change ${o.tool.name}` : 'Add a tool or system'} onClose={close}>
      <SaveForm submit="Save" onDone={close} action={(v) => ['POST', `/teams/${o.teamId}/tools`, { name: o.tool?.name ?? v.name, use: v.use }]}>
        {!o.tool && <Text name="name" label="Tool" list={tools} autoFocus required />}<Pick name="use" label="How the team uses it" value={o.tool?.use ?? 'in_use'} options={list(TOOL_USE)} />
      </SaveForm>
    </Modal>
  );
}
