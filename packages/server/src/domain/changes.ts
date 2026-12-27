/** Reads a finished edit and records what it says has happened at the account. */
import { eq } from 'drizzle-orm';
import { daysBetween, type ChangeType } from '@orgsight/shared';
import * as s from '../db/schema.ts';
import type { Tx } from './edit.ts';
import { loadClaims, winner } from './facts.ts';
import { level } from './leads.ts';
import { foldTeam } from './names.ts';

type Raw = Record<string, unknown>;
interface Net { id: string; before: Raw | null; after: Raw | null }
const RECENT_DAYS = 90;

/** The first and last state of each row the edit touched. */
function net(tx: Tx, table: string): Net[] {
  const out = new Map<string, Net>();
  for (const c of tx.changes) {
    if (c.table !== table) continue;
    const had = out.get(c.id);
    if (had) had.after = c.after; else out.set(c.id, { id: c.id, before: c.before, after: c.after });
  }
  return [...out.values()];
}

/**
 * Typing in what you already know is not a change at the account, so a new record alone is never reported.
 * A person counts as an arrival only when their start date is recent.
 */
export function noteChanges(tx: Tx) {
  const { db, now } = tx, today = now.slice(0, 10);
  const accounts = new Map(db.select().from(s.account).all().map((a) => [a.id, a.shortName]));
  const claim = (type: string, id: string, field: string) => winner(loadClaims(db, type, [id]).get(id), field)?.id ?? null;
  const add = (type: ChangeType, accountId: string, text: string, shortText: string, more: { teamId?: string | null; personId?: string; claimId?: string | null; at?: string } = {}) =>
    tx.insert(s.changeEvent, { type, accountId, text, shortText, occurredAt: more.at ?? today, detectedAt: now, teamId: more.teamId ?? null, personId: more.personId ?? null, claimId: more.claimId ?? null });

  for (const { id, before, after } of net(tx, 'team')) {
    if (!before || !after) continue;
    const at = accounts.get(String(after.account_id)), name = String(after.name), old = String(before.name);
    if (foldTeam(old) !== foldTeam(name)) add('renamed', String(after.account_id), `${old} at ${at} is now ${name}`, `renamed from ${old}`, { teamId: id, claimId: claim('team', id, 'name') });
    if (before.status !== after.status && ['possibly_disbanded', 'disbanded'].includes(String(after.status))) {
      const gone = after.status === 'disbanded';
      add('may_be_disbanded', String(after.account_id), `${name} at ${at} ${gone ? 'was disbanded' : 'may be disbanded'}`, gone ? 'team disbanded' : 'may be disbanded', { teamId: id, claimId: claim('team', id, 'status') });
    }
  }

  const people = new Map(net(tx, 'person').map((p) => [p.id, p])), memberships = net(tx, 'membership'), roles = net(tx, 'role');
  const touched = new Set([...people.keys(), ...memberships.map((m) => String((m.after ?? m.before)!.person_id))]);
  for (const id of touched) {
    const p = db.select().from(s.person).where(eq(s.person.id, id)).get();
    if (!p) continue;
    const was = people.get(id), at = accounts.get(p.accountId), mine = memberships.filter((m) => m.after?.person_id === id);
    const ended = mine.find((m) => m.before?.current && !m.after!.current), joined = mine.find((m) => !m.before && m.after!.current);
    const team = (m: Net | undefined) => (m ? db.select().from(s.team).where(eq(s.team.id, String(m.after!.team_id))).get() : undefined);
    const from = team(ended), to = team(joined);
    if (was && !was.before) {
      const role = roles.find((r) => !r.before && r.after?.person_id === id), start = String(role?.after?.start_date ?? '');
      const day = start.length === 7 ? `${start}-01` : start;
      if (/^\d{4}-\d\d-\d\d$/.test(day) && day <= today && daysBetween(day, now) <= RECENT_DAYS)
        add('arrival', p.accountId, `${p.name} joined ${to ? `${to.name} at ${at}` : at}`, `${p.name} joined`, { teamId: to?.id ?? null, personId: id, at: start, claimId: claim('role', role!.id, 'role') });
      continue;
    }
    if (was?.before?.current && !p.current) { add('departure', p.accountId, `${p.name} left ${from ? `${from.name} at ${at}` : at}`, `${p.name} left`, { teamId: from?.id ?? null, personId: id }); continue; }
    if (from && to) add('arrival', p.accountId, `${p.name} moved from ${from.name} to ${to.name} at ${at}`, `${p.name} moved from ${from.name}`, { teamId: to.id, personId: id, claimId: claim('membership', joined!.id, 'member') });
    else if (from) add('departure', p.accountId, `${p.name} left ${from.name}, still at ${at}`, `${p.name} left the team`, { teamId: from.id, personId: id });
    const old = was?.before?.title as string | null | undefined;
    if (old && p.title && level(p.title) > level(old)) {
      const on = db.select().from(s.membership).where(eq(s.membership.personId, id)).all().find((m) => m.current);
      add('promotion', p.accountId, `${p.name} at ${at} is now ${p.title}, was ${old}`, `${p.name} is now ${p.title}`, { teamId: on?.teamId ?? null, personId: id, claimId: claim('person', id, 'title') });
    }
  }
}
