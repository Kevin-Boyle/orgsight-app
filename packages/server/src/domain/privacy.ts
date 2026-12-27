import { createHash, randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import { clock } from './clock.ts';
import { notHere, Tx } from './edit.ts';
import { foldCompany, foldName } from './names.ts';
import { removeOrphans, removePersonRows } from './records.ts';

const code = (name: string, employer: string) => createHash('sha256').update(`orgsight|${foldName(name)}|${foldCompany(employer)}`).digest('hex');
/** The id of the coded marker left when this person was deleted, or null. */
export const tombstoneFor = (db: Db, name: string, employer: string) =>
  db.select().from(s.tombstone).where(eq(s.tombstone.identifierHash, code(name, employer))).get()?.id ?? null;

/** Free text that can name a person. */
const TEXT: [string, string][] = [
  ['source_doc', 'text'], ['source_doc', 'title'], ['evidence', 'quote'], ['change_event', 'text'], ['change_event', 'short_text'], ['relationship_entry', 'note'], ['note', 'body'],
  ['claim', 'value'], ['posting', 'names'], ['posting', 'title'], ['published_work', 'summary'], ['published_work', 'title'], ['published_work', 'venue'], ['job', 'label'], ['job', 'step_text'], ['request_log', 'sent_in_words'], ['membership', 'lead_reason'], ['reporting_line', 'manager_label'], ['review_item', 'payload'], ['agent_run', 'summary'], ['agent_run', 'findings'],
];

/**
 * Removes a person everywhere and leaves only a coded marker. This is the one change that cannot be undone:
 * keeping what undo would need would mean keeping the person.
 */
export function forgetPerson(db: Db, id: string): string {
  const p = db.select().from(s.person).where(eq(s.person.id, id)).get();
  if (!p) throw notHere('person');
  const a = db.select().from(s.account).where(eq(s.account.id, p.accountId)).get()!;
  const { now, workspaceId } = clock(db);
  const twin = db.select().from(s.person).where(eq(s.person.name, p.name)).all().some((x) => x.id !== id);
  db.sqlite.transaction(() => {
    db.sqlite.pragma('defer_foreign_keys = ON');
    const tx = new Tx(db, 'user');
    // The quotes that support facts about this person come out of the saved pages they were found in.
    const owned: string[] = [];
    const add = (type: string, ids: string[]) => { for (const list of loadAll(db, type, ids).values()) owned.push(...list); };
    add('person', [id]);
    for (const [table, type] of [[s.membership, 'membership'], [s.role, 'role'], [s.profileLink, 'profile_link']] as const) add(type, db.select({ id: table.id }).from(table).where(eq(table.personId, id)).all().map((r) => r.id));
    const quotes = owned.length ? db.select({ q: s.evidence.quote, d: s.evidence.sourceDocId }).from(s.evidence).where(inArray(s.evidence.claimId, owned)).all() : [];
    removePersonRows(tx, id);
    removeOrphans(tx);
    const kept = new Set(db.select({ q: s.evidence.quote }).from(s.evidence).all().map((r) => r.q));
    for (const { q, d } of quotes) if (!kept.has(q)) db.sqlite.prepare("update source_doc set text = replace(text, ?, '[removed]') where id = ?").run(q, d);
    // Any other mention by full name. Skipped when someone else on file has the same name.
    if (!twin) for (const [table, column] of TEXT) db.sqlite.prepare(`update "${table}" set "${column}" = replace("${column}", ?, '[removed]') where instr("${column}", ?) > 0`).run(p.name, p.name);
    for (const r of db.select().from(s.agentRun).all()) if (r.findings?.some((f) => f.on?.id === id)) db.update(s.agentRun).set({ findings: r.findings.filter((f) => f.on?.id !== id) }).where(eq(s.agentRun.id, r.id)).run();
    // The undo history must not keep them either, so edits that touched this person can no longer be undone.
    for (const e of db.select().from(s.editLog).all()) {
      const text = JSON.stringify(e.changes);
      if (!text.includes(id) && !text.includes(p.name) && !e.label.includes(p.name)) continue;
      db.delete(s.editLog).where(eq(s.editLog.id, e.id)).run();
    }
    db.insert(s.tombstone).values({ id: randomUUID(), workspaceId, createdAt: now, updatedAt: now, identifierHash: code(p.name, a.name) }).run();
  }).immediate();
  db.searchStale = true;
  db.sqlite.pragma('wal_checkpoint(TRUNCATE)');
  return p.name;
}
function loadAll(db: Db, type: string, ids: string[]) {
  const out = new Map<string, string[]>();
  if (ids.length) for (const c of db.select({ id: s.claim.id, on: s.claim.subjectId, t: s.claim.subjectType }).from(s.claim).where(inArray(s.claim.subjectId, ids)).all()) if (c.t === type) out.set(c.on, [...(out.get(c.on) ?? []), c.id]);
  return out;
}

/** Everything held about one person, in case they ask. */
export function exportPerson(db: Db, id: string) {
  const p = db.select().from(s.person).where(eq(s.person.id, id)).get();
  if (!p) throw notHere('person');
  const rows = <T extends { personId: unknown }>(t: any): T[] => db.select().from(t).where(eq(t.personId, id)).all() as T[];
  const memberships = rows<typeof s.membership.$inferSelect>(s.membership), roles = rows<typeof s.role.$inferSelect>(s.role), links = rows<typeof s.profileLink.$inferSelect>(s.profileLink);
  const ids = [id, ...memberships.map((m) => m.id), ...roles.map((r) => r.id), ...links.map((l) => l.id)];
  const claims = db.select().from(s.claim).where(inArray(s.claim.subjectId, ids)).all();
  const evidence = claims.length ? db.select({ e: s.evidence, d: { source: s.sourceDoc.source, title: s.sourceDoc.title, url: s.sourceDoc.url } }).from(s.evidence).innerJoin(s.sourceDoc, eq(s.sourceDoc.id, s.evidence.sourceDocId)).where(inArray(s.evidence.claimId, claims.map((c) => c.id))).all() : [];
  const works = db.select({ w: s.publishedWork, how: s.publishedWorkPerson.howMatched }).from(s.publishedWorkPerson).innerJoin(s.publishedWork, eq(s.publishedWork.id, s.publishedWorkPerson.workId)).where(eq(s.publishedWorkPerson.personId, id)).all();
  return {
    exportedAt: clock(db).now, person: p, account: db.select({ name: s.account.name }).from(s.account).where(eq(s.account.id, p.accountId)).get()?.name,
    aliases: rows(s.personAlias), roles, memberships: memberships.map((m) => ({ ...m, team: db.select().from(s.team).where(eq(s.team.id, m.teamId)).get()?.name })), profileLinks: links,
    publishedWork: works.map((x) => ({ ...x.w, howMatched: x.how })), notes: db.select().from(s.note).where(eq(s.note.subjectId, id)).all(),
    changes: db.select().from(s.changeEvent).where(eq(s.changeEvent.personId, id)).all(),
    reportingLines: db.select().from(s.reportingLine).where(or(eq(s.reportingLine.personId, id), eq(s.reportingLine.managerPersonId, id))).all(),
    facts: claims.map((c) => ({ ...c, evidence: evidence.filter((x) => x.e.claimId === c.id).map((x) => ({ quote: x.e.quote, publishedAt: x.e.publishedAt, foundAt: x.e.foundAt, ...x.d })) })),
  };
}
