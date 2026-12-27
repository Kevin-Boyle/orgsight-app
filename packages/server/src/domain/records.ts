/** Adding, changing and removing accounts, teams and people. Each function runs inside one edit. */
import { and, eq, inArray, like, or } from 'drizzle-orm';
import { regionOf, REGIONS, type accountInput, type accountPatch, type Basis, type groupPatch, type itemInput, type linkInput, type noteInput, type personInput, type personPatch, type Region, type relationshipInput, type teamInput, type teamPatch, type toolInput, RELATIONSHIP } from '@orgsight/shared';
import type { z } from 'zod';
import * as s from '../db/schema.ts';
import { notHere, Refusal, type Tx } from './edit.ts';
import { loadClaims, winner } from './facts.ts';
import { rerank } from './leads.ts';
import { foldCompany, foldName, foldTeam, shortName, tidyWebsite } from './names.ts';
import { tombstoneFor } from './privacy.ts';

type Out<T extends z.ZodType> = z.output<T>;
const SUBJECTS = { account: s.account, team: s.team, person: s.person } as const;
type Subject = keyof typeof SUBJECTS;
/** Facts that are also copied onto the record for fast reading. */
const COPIED: Record<Subject, Record<string, string>> = {
  account: { name: 'name', website: 'website', owner: 'owner' },
  team: { name: 'name', function: 'function', status: 'status', parent: 'parentTeamId' },
  person: { name: 'name', title: 'title', location: 'location' },
};
const WHEN_EMPTY: Record<string, unknown> = { 'team.function': 'Not set', 'team.status': 'unclear' };

export interface Cited { docId: string; quote: string; publishedAt?: string | null }

/** Copies the winning value of a fact onto its record. */
export function applyWinner(tx: Tx, type: string, id: string, field: string) {
  if (!(type in SUBJECTS)) return;
  const column = COPIED[type as Subject][field];
  if (!column) return;
  const table = SUBJECTS[type as Subject];
  const row = tx.db.select().from(table).where(eq(table.id, id)).get() as Record<string, unknown> | undefined;
  if (!row) return;
  const value = winner(loadClaims(tx.db, type, [id]).get(id), field)?.value ?? WHEN_EMPTY[`${type}.${field}`] ?? null;
  if (row[column] === value) return;
  tx.update(table, id, { [column]: value, ...(type === 'account' && field === 'name' ? { shortName: shortName(String(value)) } : {}) });
}

const claimsOf = (tx: Tx, type: string, id: string, field: string) =>
  tx.db.select().from(s.claim).where(and(eq(s.claim.subjectType, type), eq(s.claim.subjectId, id), eq(s.claim.field, field), eq(s.claim.status, 'active'))).all();

/** Records what the user says. Their earlier entry is kept as history, and sourced claims stay underneath. */
export function enter(tx: Tx, type: string, id: string, field: string, value: unknown) {
  const active = claimsOf(tx, type, id, field);
  const mine = active.find((c) => c.basis === 'entered');
  if (mine && JSON.stringify(mine.value) === JSON.stringify(value)) return;
  if (!mine && (value === null || value === undefined) && !active.length) return;
  if (!mine && active.length) {
    const shown = winner(loadClaims(tx.db, type, [id]).get(id), field);
    // Saving a form without touching a sourced value must not turn it into the user's own.
    if (shown && JSON.stringify(shown.value) === JSON.stringify(value)) return;
  }
  if (mine) tx.update(s.claim, mine.id, { status: 'superseded', validTo: tx.now });
  if (value !== null && value !== undefined || active.some((c) => c.basis !== 'entered')) {
    tx.insert(s.claim, { subjectType: type, subjectId: id, field, value: value ?? null, basis: 'entered', status: 'active', confidence: 1, createdBy: tx.by, validFrom: tx.now });
  }
  applyWinner(tx, type, id, field);
}
export function addEntered(tx: Tx, type: string, id: string, field: string, value: unknown) {
  return tx.insert(s.claim, { subjectType: type, subjectId: id, field, value, basis: 'entered', status: 'active', confidence: 1, createdBy: tx.by, validFrom: tx.now });
}
/** Records what a source says. Returns false when the user has already rejected this value from this kind of source. */
export function cite(tx: Tx, type: string, id: string, field: string, value: unknown, source: string, by: Cited, basis: Basis = 'stated'): 'added' | 'same' | 'rejected' {
  const all = tx.db.select({ c: s.claim, source: s.sourceDoc.source }).from(s.claim).innerJoin(s.evidence, eq(s.evidence.claimId, s.claim.id)).innerJoin(s.sourceDoc, eq(s.sourceDoc.id, s.evidence.sourceDocId))
    .where(and(eq(s.claim.subjectType, type), eq(s.claim.subjectId, id), eq(s.claim.field, field), eq(s.sourceDoc.source, source))).all();
  const hit = all.find((x) => JSON.stringify(x.c.value) === JSON.stringify(value) && (x.c.status === 'active' || x.c.status === 'rejected'));
  if (hit) return hit.c.status === 'rejected' ? 'rejected' : 'same';
  for (const x of all) if (x.c.status === 'active') tx.update(s.claim, x.c.id, { status: 'superseded', validTo: tx.now });
  const claimId = tx.insert(s.claim, { subjectType: type, subjectId: id, field, value, basis, status: 'active', confidence: 1, createdBy: tx.by, validFrom: tx.now });
  tx.insert(s.evidence, { claimId, sourceDocId: by.docId, quote: by.quote, quoteVerified: true, publishedAt: by.publishedAt ?? null, foundAt: tx.now });
  applyWinner(tx, type, id, field);
  return 'added';
}

export const one = {
  account: (tx: Tx, id: string) => { const r = tx.db.select().from(s.account).where(eq(s.account.id, id)).get(); if (!r) throw notHere('account'); return r; },
  team: (tx: Tx, id: string) => { const r = tx.db.select().from(s.team).where(eq(s.team.id, id)).get(); if (!r) throw notHere('team'); return r; },
  person: (tx: Tx, id: string) => { const r = tx.db.select().from(s.person).where(eq(s.person.id, id)).get(); if (!r) throw notHere('person'); return r; },
};

// ------------------------------------------------------------ accounts
export const findAccount = (tx: Tx, name: string, website?: string | null) => {
  const site = tidyWebsite(website), folded = foldCompany(name);
  const all = tx.db.select().from(s.account).all();
  return (site ? all.find((a) => tidyWebsite(a.website) === site) : undefined) ?? all.find((a) => foldCompany(a.name) === folded && !(site && a.website));
};
const FACTS = { parent: 'Parent', headquarters: 'Headquarters', size: 'Engineering size' } as const;

export function addAccount(tx: Tx, v: Out<typeof accountInput>) {
  const there = findAccount(tx, v.name, v.website);
  if (there) throw new Refusal(`${there.name} is already in your accounts.`, 409);
  const id = tx.insert(s.account, { name: v.name, shortName: shortName(v.name), website: null, owner: null });
  changeAccount(tx, id, { ...v, owner: v.owner ?? 'you' });
  return id;
}
export function changeAccount(tx: Tx, id: string, v: Out<typeof accountPatch>) {
  one.account(tx, id);
  if (v.name !== undefined) {
    const clash = findAccount(tx, v.name);
    if (clash && clash.id !== id) throw new Refusal(`Another account is already called ${clash.name}.`, 409);
    enter(tx, 'account', id, 'name', v.name);
  }
  if (v.website !== undefined) enter(tx, 'account', id, 'website', tidyWebsite(v.website));
  if (v.owner !== undefined) enter(tx, 'account', id, 'owner', v.owner);
  for (const k of ['parent', 'headquarters', 'size'] as const) if (v[k] !== undefined) enter(tx, 'account', id, FACTS[k], v[k]);
  if (v.leaderId !== undefined) {
    if (v.leaderId && one.person(tx, v.leaderId).accountId !== id) throw new Refusal('That person is at another account.');
    enter(tx, 'account', id, 'leader', v.leaderId);
  }
}

// --------------------------------------------------------------- teams
export const teamsAt = (tx: Tx, accountId: string, kind: 'team' | 'group') => tx.db.select().from(s.team).where(and(eq(s.team.accountId, accountId), eq(s.team.kind, kind))).all();
export function findTeam(tx: Tx, accountId: string, name: string, kind: 'team' | 'group' = 'team') {
  const folded = foldTeam(name), all = teamsAt(tx, accountId, kind);
  const direct = all.find((t) => foldTeam(t.name) === folded);
  if (direct || !all.length) return direct;
  const alias = tx.db.select().from(s.teamAlias).where(inArray(s.teamAlias.teamId, all.map((t) => t.id))).all().find((a) => foldTeam(a.name) === folded);
  return alias && all.find((t) => t.id === alias.teamId);
}
export function newTeam(tx: Tx, accountId: string, name: string, kind: 'team' | 'group' = 'team') {
  return tx.insert(s.team, { accountId, kind, name, function: 'Not set', status: kind === 'group' ? 'active' : 'unclear', sortOrder: teamsAt(tx, accountId, kind).length });
}
const groupNamed = (tx: Tx, accountId: string, name: string) => {
  const there = findTeam(tx, accountId, name, 'group');
  if (there) return there.id;
  const id = newTeam(tx, accountId, name, 'group');
  enter(tx, 'team', id, 'name', name);
  return id;
};
export function addTeam(tx: Tx, accountId: string, v: Out<typeof teamInput>) {
  one.account(tx, accountId);
  const there = findTeam(tx, accountId, v.name);
  if (there) throw new Refusal(`This account already has a team called ${there.name}.`, 409);
  const id = newTeam(tx, accountId, v.name);
  changeTeam(tx, id, { ...v, status: v.status ?? 'active' });
  return id;
}
export function changeTeam(tx: Tx, id: string, v: Out<typeof teamPatch>) {
  const t = one.team(tx, id);
  if (v.name !== undefined && v.name !== t.name) {
    const clash = findTeam(tx, t.accountId, v.name, t.kind);
    if (clash && clash.id !== id) throw new Refusal(`This account already has a ${t.kind} called ${clash.name}.`, 409);
    if (tx.changes.length === 0 && foldTeam(v.name) !== foldTeam(t.name)) tx.insert(s.teamAlias, { teamId: id, name: t.name });
  }
  if (v.name !== undefined) enter(tx, 'team', id, 'name', v.name);
  if (v.function !== undefined && (v.function ?? 'Not set') !== t.function) enter(tx, 'team', id, 'function', v.function);
  if (v.status !== undefined && v.status !== t.status) enter(tx, 'team', id, 'status', v.status);
  if (v.summary !== undefined) enter(tx, 'team', id, 'summary', v.summary);
  if (v.group !== undefined) enter(tx, 'team', id, 'parent', v.group ? groupNamed(tx, t.accountId, v.group) : null);
  if (v.name !== undefined && v.name !== t.name) rerank(tx, id);
}
export function changeGroup(tx: Tx, id: string, v: Out<typeof groupPatch>) {
  const g = one.team(tx, id);
  if (g.kind !== 'group') throw notHere('group');
  if (v.name !== undefined) changeTeam(tx, id, { name: v.name });
  if (v.leaderId !== undefined) {
    if (v.leaderId && one.person(tx, v.leaderId).accountId !== g.accountId) throw new Refusal('That person is at another account.');
    const line = tx.db.select().from(s.reportingLine).where(eq(s.reportingLine.groupTeamId, id)).get();
    if (!line && !v.leaderId) return;
    const lineId = line?.id ?? tx.insert(s.reportingLine, { groupTeamId: id });
    tx.update(s.reportingLine, lineId, { managerPersonId: v.leaderId, managerLabel: v.leaderId ? null : 'Nobody known to run it' });
    enter(tx, 'reporting_line', lineId, 'manager', v.leaderId);
  }
}
export function removeClaims(tx: Tx, type: string, ids: string[]) {
  if (!ids.length) return;
  for (const c of tx.db.select({ id: s.claim.id }).from(s.claim).where(and(eq(s.claim.subjectType, type), inArray(s.claim.subjectId, ids))).all()) {
    tx.removeWhere(s.evidence, eq(s.evidence.claimId, c.id));
    tx.remove(s.claim, c.id);
  }
}
const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id);
export function removeMembership(tx: Tx, id: string) { removeClaims(tx, 'membership', [id]); tx.remove(s.membership, id); }

export function deleteTeam(tx: Tx, id: string) {
  const t = one.team(tx, id);
  for (const child of tx.db.select().from(s.team).where(eq(s.team.parentTeamId, id)).all()) {
    for (const c of claimsOf(tx, 'team', child.id, 'parent')) tx.update(s.claim, c.id, { status: 'superseded', validTo: tx.now });
    tx.update(s.team, child.id, { parentTeamId: null });
  }
  for (const m of tx.db.select().from(s.membership).where(eq(s.membership.teamId, id)).all()) removeMembership(tx, m.id);
  const tools = idsOf(tx.db.select().from(s.teamTool).where(eq(s.teamTool.teamId, id)).all());
  removeClaims(tx, 'team_tool', tools);
  for (const x of tools) tx.remove(s.teamTool, x);
  for (const l of tx.db.select().from(s.reportingLine).where(eq(s.reportingLine.groupTeamId, id)).all()) { removeClaims(tx, 'reporting_line', [l.id]); tx.remove(s.reportingLine, l.id); }
  tx.removeWhere(s.teamAlias, eq(s.teamAlias.teamId, id));
  tx.removeWhere(s.relationshipEntry, and(eq(s.relationshipEntry.subjectType, 'team'), eq(s.relationshipEntry.subjectId, id)));
  tx.removeWhere(s.note, and(eq(s.note.subjectType, 'team'), eq(s.note.subjectId, id)));
  tx.removeWhere(s.publishedWorkTeam, eq(s.publishedWorkTeam.teamId, id));
  tx.removeWhere(s.changeEvent, eq(s.changeEvent.teamId, id));
  tx.removeWhere(s.sfChange, eq(s.sfChange.subjectId, id));
  tx.removeWhere(s.sfLink, eq(s.sfLink.subjectId, id));
  tx.removeWhere(s.goldenFact, eq(s.goldenFact.subjectId, id));
  tx.removeWhere(s.reviewItem, like(s.reviewItem.payload, `%"${id}"%`));
  for (const p of tx.db.select().from(s.posting).where(eq(s.posting.teamId, id)).all()) tx.update(s.posting, p.id, { teamId: null });
  for (const r of tx.db.select().from(s.role).where(eq(s.role.teamId, id)).all()) tx.update(s.role, r.id, { teamId: null });
  for (const x of tx.db.select().from(s.team).where(eq(s.team.successorTeamId, id)).all()) tx.update(s.team, x.id, { successorTeamId: null });
  removeClaims(tx, 'team', [id]);
  tx.remove(s.team, id);
  return t.name;
}

// -------------------------------------------------------------- people
export const peopleNamed = (tx: Tx, accountId: string, name: string) => {
  const folded = foldName(name);
  return tx.db.select().from(s.person).where(eq(s.person.accountId, accountId)).all().filter((p) => foldName(p.name) === folded);
};
export function regionRefusal(location: string | null | undefined, excluded: Region[]) {
  const r = regionOf(location);
  return r && excluded.includes(r) ? `${location} is in a region you have excluded (${REGIONS[r]}), so this person is not saved. You can change excluded regions in Settings.` : null;
}

/** The person's role at the account they are filed under. It backs the career timeline. */
function syncRole(tx: Tx, personId: string, start?: string | null) {
  const p = one.person(tx, personId), a = one.account(tx, p.accountId);
  const m = tx.db.select().from(s.membership).where(and(eq(s.membership.personId, personId), eq(s.membership.current, true))).get();
  const t = m && one.team(tx, m.teamId);
  const here = tx.db.select().from(s.role).where(eq(s.role.personId, personId)).all().find((r) => !r.endDate && foldCompany(r.employer) === foldCompany(a.name));
  if (!here && !p.current) return;
  const roleId = here?.id ?? tx.insert(s.role, { personId, employer: a.name, title: p.title ?? 'Title not known', startDate: start ?? m?.startDate ?? null });
  const next = { title: p.title ?? here?.title ?? 'Title not known', teamId: t?.id ?? null, teamName: t?.name ?? null, teamNote: here?.teamId === t?.id ? here?.teamNote ?? null : null, ...(start !== undefined ? { startDate: start } : {}), ...(p.current ? {} : { endDate: tx.now.slice(0, 10) }) };
  tx.update(s.role, roleId, next);
  enter(tx, 'role', roleId, 'role', { employer: here?.employer ?? a.name, title: next.title });
  if (here?.teamName !== next.teamName) enter(tx, 'role', roleId, 'team', next.teamName);
}

export function join(tx: Tx, personId: string, teamId: string, title: string | null, startDate: string | null) {
  return tx.insert(s.membership, { personId, teamId, title, startDate, current: true });
}
export function addPerson(tx: Tx, v: Out<typeof personInput>, excluded: Region[]) {
  const a = one.account(tx, v.accountId);
  const region = regionRefusal(v.location, excluded);
  if (region) throw new Refusal(region, 422);
  const mark = tombstoneFor(tx.db, v.name, a.name);
  if (mark && !v.addAgain) throw new Refusal(`You deleted ${v.name} from this app before. Add them again only if you mean to.`, 409, 'deleted_before');
  if (mark) tx.remove(s.tombstone, mark);
  if (peopleNamed(tx, a.id, v.name).length && !v.addAgain) throw new Refusal(`${v.name} is already at ${a.name}. Add another person with the same name only if they are two people.`, 409, 'same_name');
  const id = tx.insert(s.person, { accountId: a.id, name: v.name, title: null, location: null, identity: 'entered', current: true, lastCheckedAt: tx.now.slice(0, 10) });
  enter(tx, 'person', id, 'name', v.name);
  if (v.title) enter(tx, 'person', id, 'title', v.title);
  if (v.location) enter(tx, 'person', id, 'location', v.location);
  if (v.teamId) putOnTeam(tx, id, v.teamId, v.startDate ?? null);
  syncRole(tx, id, v.startDate ?? null);
  if (v.profileUrl) addLink(tx, id, { kind: linkKind(v.profileUrl), url: v.profileUrl });
  return id;
}
function putOnTeam(tx: Tx, personId: string, teamId: string, startDate: string | null) {
  const p = one.person(tx, personId), t = one.team(tx, teamId);
  if (t.accountId !== p.accountId || t.kind !== 'team') throw new Refusal('That team is at another account.');
  enter(tx, 'membership', join(tx, personId, teamId, p.title, startDate), 'member', { personId, teamId });
  rerank(tx, teamId);
}
export function endMembership(tx: Tx, m: typeof s.membership.$inferSelect) {
  if (m.leadConfirmed) for (const c of claimsOf(tx, 'team', m.teamId, 'lead')) if (c.value === m.personId) tx.update(s.claim, c.id, { status: 'superseded', validTo: tx.now });
  tx.update(s.membership, m.id, { current: false, endDate: tx.now.slice(0, 10), leadRank: null, leadReason: null, leadConfirmed: false });
  rerank(tx, m.teamId);
}
export function changePerson(tx: Tx, id: string, v: Out<typeof personPatch>, excluded: Region[]) {
  const p = one.person(tx, id);
  if (v.location !== undefined && v.location !== p.location) { const no = regionRefusal(v.location, excluded); if (no) throw new Refusal(no, 422); }
  if (v.name !== undefined) enter(tx, 'person', id, 'name', v.name);
  if (v.title !== undefined) enter(tx, 'person', id, 'title', v.title);
  if (v.location !== undefined) enter(tx, 'person', id, 'location', v.location);
  const on = tx.db.select().from(s.membership).where(and(eq(s.membership.personId, id), eq(s.membership.current, true))).all();
  const title = one.person(tx, id).title;
  if (v.teamId !== undefined && !on.some((m) => m.teamId === v.teamId)) {
    for (const m of on) endMembership(tx, m);
    if (v.teamId) putOnTeam(tx, id, v.teamId, v.startDate !== undefined && v.startDate !== (on[0]?.startDate ?? null) ? v.startDate : null);
  } else for (const m of on) {
    const change = { ...(m.title !== title && v.title !== undefined ? { title } : {}), ...(v.startDate !== undefined && v.startDate !== m.startDate ? { startDate: v.startDate } : {}) };
    if (Object.keys(change).length) { tx.update(s.membership, m.id, change); rerank(tx, m.teamId); }
  }
  if (v.left !== undefined && v.left === p.current) {
    tx.update(s.person, id, { current: !v.left });
    if (v.left) for (const m of tx.db.select().from(s.membership).where(and(eq(s.membership.personId, id), eq(s.membership.current, true))).all()) endMembership(tx, m);
  }
  if (v.title !== undefined || v.teamId !== undefined || v.left !== undefined) if (tx.changes.length) syncRole(tx, id);
}

export function deleteAccount(tx: Tx, id: string) {
  const a = one.account(tx, id);
  // Changes and postings first: they point at teams and people.
  dropFromAgents(tx, id);
  tx.removeWhere(s.changeEvent, eq(s.changeEvent.accountId, id));
  tx.removeWhere(s.posting, eq(s.posting.accountId, id));
  for (const t of tx.db.select().from(s.team).where(eq(s.team.accountId, id)).all()) deleteTeam(tx, t.id);
  for (const p of tx.db.select().from(s.person).where(eq(s.person.accountId, id)).all()) removePersonRows(tx, p.id);
  tx.removeWhere(s.relationshipEntry, eq(s.relationshipEntry.subjectId, id));
  tx.removeWhere(s.note, eq(s.note.subjectId, id));
  tx.removeWhere(s.sfLink, eq(s.sfLink.subjectId, id));
  tx.removeWhere(s.sfChange, eq(s.sfChange.subjectId, id));
  for (const j of tx.db.select().from(s.job).where(eq(s.job.accountId, id)).all()) { tx.removeWhere(s.jobStep, eq(s.jobStep.jobId, j.id)); tx.remove(s.job, j.id); }
  removeClaims(tx, 'account', [id]);
  tx.remove(s.account, id);
  removeOrphans(tx);
  return a.name;
}
/** An agent that worked on a deleted account must not go on naming it. */
export function dropFromAgents(tx: Tx, accountId: string) {
  for (const a of tx.db.select().from(s.agent).all()) {
    const feeds = a.plan.feeds?.filter((f) => f.accountId !== accountId), only = a.accountIds?.filter((x) => x !== accountId) ?? null;
    if (feeds?.length === a.plan.feeds?.length && only?.length === a.accountIds?.length) continue;
    // With no account left, it is paused. It must not fall back to every account.
    const idle = only?.length === 0;
    tx.update(s.agent, a.id, { plan: { ...a.plan, ...(feeds ? { feeds } : {}) }, accountIds: only, ...(idle ? { enabled: false, nextRunAt: null } : {}) });
  }
}

/** Saved pages and published work that nothing points at any more. */
export function removeOrphans(tx: Tx) {
  for (const r of tx.db.sqlite.prepare('select id from source_doc where id not in (select source_doc_id from evidence) and id not in (select source_doc_id from posting where source_doc_id is not null)').all() as { id: string }[]) tx.remove(s.sourceDoc, r.id);
  for (const r of tx.db.sqlite.prepare('select id from published_work where id not in (select work_id from published_work_person) and id not in (select work_id from published_work_team)').all() as { id: string }[]) {
    tx.removeWhere(s.publishedWorkTool, eq(s.publishedWorkTool.workId, r.id));
    tx.remove(s.publishedWork, r.id);
  }
}
export function removePersonRows(tx: Tx, id: string) {
  for (const m of tx.db.select().from(s.membership).where(eq(s.membership.personId, id)).all()) removeMembership(tx, m.id);
  for (const [table, type] of [[s.role, 'role'], [s.profileLink, 'profile_link']] as const) {
    const ids = idsOf(tx.db.select({ id: table.id }).from(table).where(eq(table.personId, id)).all());
    removeClaims(tx, type, ids);
    for (const x of ids) tx.remove(table, x);
  }
  for (const l of tx.db.select().from(s.reportingLine).where(or(eq(s.reportingLine.personId, id), eq(s.reportingLine.managerPersonId, id))).all()) { removeClaims(tx, 'reporting_line', [l.id]); tx.remove(s.reportingLine, l.id); }
  tx.removeWhere(s.personAlias, eq(s.personAlias.personId, id));
  tx.removeWhere(s.publishedWorkPerson, eq(s.publishedWorkPerson.personId, id));
  tx.removeWhere(s.note, and(eq(s.note.subjectType, 'person'), eq(s.note.subjectId, id)));
  tx.removeWhere(s.changeEvent, eq(s.changeEvent.personId, id));
  tx.removeWhere(s.sfLink, eq(s.sfLink.subjectId, id));
  tx.removeWhere(s.sfChange, eq(s.sfChange.subjectId, id));
  tx.removeWhere(s.goldenFact, eq(s.goldenFact.subjectId, id));
  tx.removeWhere(s.reviewItem, like(s.reviewItem.payload, `%"${id}"%`));
  tx.removeWhere(s.mergeLog, or(eq(s.mergeLog.keptId, id), eq(s.mergeLog.mergedId, id)));
  for (const r of tx.db.select().from(s.relationshipEntry).where(eq(s.relationshipEntry.contactPersonId, id)).all()) tx.update(s.relationshipEntry, r.id, { contactPersonId: null });
  // Facts about a team or account whose value is this person: who leads it.
  for (const c of tx.db.select().from(s.claim).where(like(s.claim.value, `%"${id}"%`)).all()) { tx.removeWhere(s.evidence, eq(s.evidence.claimId, c.id)); tx.remove(s.claim, c.id); }
  removeClaims(tx, 'person', [id]);
  tx.remove(s.person, id);
}

// ------------------------------------------------- what the user knows
export function addItem(tx: Tx, teamId: string, v: Out<typeof itemInput>) {
  one.team(tx, teamId);
  if (claimsOf(tx, 'team', teamId, v.kind).some((c) => foldName(String(c.value)) === foldName(v.text))) throw new Refusal('This is already on the page.', 409);
  return addEntered(tx, 'team', teamId, v.kind, v.text);
}
export function setTool(tx: Tx, teamId: string, v: Out<typeof toolInput>) {
  one.team(tx, teamId);
  const known = tx.db.select().from(s.tool).all().find((t) => foldName(t.name) === foldName(v.name) && t.name.replace(/\W/g, '').length === v.name.replace(/\W/g, '').length);
  const toolId = known?.id ?? tx.insert(s.tool, { name: v.name });
  const there = tx.db.select().from(s.teamTool).where(and(eq(s.teamTool.teamId, teamId), eq(s.teamTool.toolId, toolId))).get();
  const id = there?.id ?? tx.insert(s.teamTool, { teamId, toolId, use: v.use });
  if (there && there.use !== v.use) tx.update(s.teamTool, id, { use: v.use });
  enter(tx, 'team_tool', id, 'use', v.use);
  return known?.name ?? v.name;
}
export function removeTool(tx: Tx, id: string) {
  const t = tx.db.select().from(s.teamTool).where(eq(s.teamTool.id, id)).get();
  if (!t) throw notHere('tool');
  removeClaims(tx, 'team_tool', [id]);
  tx.remove(s.teamTool, id);
}
export function setRelationship(tx: Tx, teamId: string, v: Out<typeof relationshipInput>) {
  const t = one.team(tx, teamId);
  if (v.contactPersonId && one.person(tx, v.contactPersonId).accountId !== t.accountId) throw new Refusal('That person is at another account.');
  tx.insert(s.relationshipEntry, { subjectType: 'team', subjectId: teamId, enteredAt: tx.now, ...v });
  return `${t.name}: ${RELATIONSHIP[v.relationship].toLowerCase()}`;
}
export function addNote(tx: Tx, v: Out<typeof noteInput>) {
  one[v.subjectType](tx, v.subjectId);
  return tx.insert(s.note, { ...v, notedAt: tx.now });
}
export function setLead(tx: Tx, teamId: string, personId: string | null) {
  const t = one.team(tx, teamId);
  const members = tx.db.select().from(s.membership).where(and(eq(s.membership.teamId, teamId), eq(s.membership.current, true))).all();
  if (personId && !members.some((m) => m.personId === personId)) throw new Refusal(`Put this person on ${t.name} first, then confirm them as its lead.`);
  for (const m of members) {
    if (m.personId === personId) tx.update(s.membership, m.id, { leadConfirmed: true, leadRank: 1, leadReason: 'You confirmed this.' });
    else if (m.leadConfirmed) tx.update(s.membership, m.id, { leadConfirmed: false, leadRank: null, leadReason: null });
  }
  enter(tx, 'team', teamId, 'lead', personId);
  rerank(tx, teamId);
}
export const linkKind = (url: string) => (/(^|\.)linkedin\.com$/i.test(new URL(url).hostname) ? 'LinkedIn' : /(^|\.)github\.com$/i.test(new URL(url).hostname) ? 'GitHub' : 'Website');
export function addLink(tx: Tx, personId: string, v: Out<typeof linkInput>) {
  one.person(tx, personId);
  const id = tx.insert(s.profileLink, { personId, kind: v.kind, url: v.url, howConfirmed: 'You added this link' });
  enter(tx, 'profile_link', id, 'link', v.kind);
  return id;
}

/** What happens to the record when its only supporting fact goes. */
function factGone(tx: Tx, c: typeof s.claim.$inferSelect) {
  const { subjectType: type, subjectId: id, field } = c;
  if (claimsOf(tx, type, id, field).length) { applyWinner(tx, type, id, field); if (type === 'team_tool') tx.update(s.teamTool, id, { use: winner(loadClaims(tx.db, type, [id]).get(id), 'use')!.value }); return; }
  if (type === 'membership') { const m = tx.db.select().from(s.membership).where(eq(s.membership.id, id)).get(); tx.remove(s.membership, id); if (m) rerank(tx, m.teamId); }
  else if (type === 'team_tool') tx.remove(s.teamTool, id);
  else if (type === 'profile_link') tx.remove(s.profileLink, id);
  else if (type === 'reporting_line') tx.update(s.reportingLine, id, { managerPersonId: null, managerLabel: null });
  else if (type === 'role' && field === 'role') tx.remove(s.role, id);
  else if (type === 'role' && field === 'team') tx.update(s.role, id, { teamId: null, teamName: null, teamNote: null });
  else if (type === 'team' && field === 'lead') {
    for (const m of tx.db.select().from(s.membership).where(and(eq(s.membership.teamId, id), eq(s.membership.leadConfirmed, true))).all()) tx.update(s.membership, m.id, { leadConfirmed: false, leadRank: null, leadReason: null });
    rerank(tx, id);
  } else applyWinner(tx, type, id, field);
}
const activeClaim = (tx: Tx, id: string) => {
  const c = tx.db.select().from(s.claim).where(eq(s.claim.id, id)).get();
  if (!c || c.status !== 'active') throw notHere('fact');
  return c;
};
/** Mark wrong. The claim is kept as rejected, so the same source cannot bring it back. */
export function reject(tx: Tx, claimId: string) {
  const c = activeClaim(tx, claimId);
  if (c.field === 'name' && claimsOf(tx, c.subjectType, c.subjectId, 'name').length === 1) throw new Refusal(`A ${c.subjectType} needs a name. Edit the name, or delete the ${c.subjectType}.`, 409);
  tx.update(s.claim, c.id, { status: c.basis === 'entered' ? 'superseded' : 'rejected', validTo: tx.now });
  factGone(tx, c);
}
/** Confirm. The user now says it too, so research can no longer change it. */
export function confirm(tx: Tx, claimId: string) {
  const c = activeClaim(tx, claimId);
  if (c.basis === 'entered') return;
  if (['responsibility', 'priority'].includes(c.field)) {
    tx.update(s.claim, c.id, { status: 'superseded', validTo: tx.now });
    addEntered(tx, c.subjectType, c.subjectId, c.field, c.value);
  } else {
    for (const mine of claimsOf(tx, c.subjectType, c.subjectId, c.field).filter((x) => x.basis === 'entered')) tx.update(s.claim, mine.id, { status: 'superseded', validTo: tx.now });
    addEntered(tx, c.subjectType, c.subjectId, c.field, c.value);
    applyWinner(tx, c.subjectType, c.subjectId, c.field);
  }
}
