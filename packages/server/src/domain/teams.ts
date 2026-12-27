import { COVERAGE_PARTS, coverage, daysBetween, RELATIONSHIP_OLD_AFTER_DAYS, type CoveragePart } from '@orgsight/shared';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import { every, loadClaims, newestSourceDate, winner, type ClaimRow } from './facts.ts';

type Team = typeof s.team.$inferSelect;
type Entry = typeof s.relationshipEntry.$inferSelect;
type Membership = typeof s.membership.$inferSelect;

export interface TeamFacts {
  team: Team; claims: ClaimRow[] | undefined; members: Membership[]; past: Membership[];
  tools: (typeof s.teamTool.$inferSelect)[]; relationship: Entry | undefined;
  coverage: Record<CoveragePart, boolean>; coveragePct: number; relationshipOld: boolean;
}

/** An entry of "nobody" or "none" does not count as known. */
const basisIf = (c: ClaimRow | undefined) => (c && c.value !== null ? c.basis : null);
const groupBy = <T>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = key(r); const l = m.get(k); if (l) l.push(r); else m.set(k, [r]); }
  return m;
};

/** The newest relationship entry per account or team. */
export function latestRelationships(db: Db, type: 'account' | 'team') {
  const out = new Map<string, Entry>();
  for (const e of db.select().from(s.relationshipEntry).orderBy(s.relationshipEntry.enteredAt, sql`rowid`).all()) if (e.subjectType === type) out.set(e.subjectId, e);
  return out;
}

export function loadTeams(db: Db, now: string, accountId?: string): TeamFacts[] {
  const teams = db.select().from(s.team).orderBy(s.team.sortOrder).all().filter((t) => t.kind === 'team' && (!accountId || t.accountId === accountId));
  const claims = loadClaims(db, 'team', teams.map((t) => t.id));
  const members = groupBy(db.select().from(s.membership).orderBy(s.membership.sortOrder).all(), (m) => m.teamId);
  const tools = groupBy(db.select().from(s.teamTool).orderBy(s.teamTool.sortOrder).all(), (t) => t.teamId);
  const relationships = latestRelationships(db, 'team');
  return teams.map((team) => {
    const c = claims.get(team.id);
    const all = members.get(team.id) ?? [];
    const current = all.filter((m) => m.current);
    const relationship = relationships.get(team.id);
    const met = coverage({
      hasSummary: !!winner(c, 'summary')?.value, responsibilities: every(c, 'responsibility').length,
      priorityDates: every(c, 'priority').map((p) => (p.basis === 'entered' ? p.createdAt : newestSourceDate(p))), tools: tools.get(team.id)?.length ?? 0, currentMembers: current.length,
      leadBasis: basisIf(winner(c, 'lead')), parentBasis: basisIf(winner(c, 'parent')), relationshipEnteredAt: relationship?.enteredAt ?? null,
    }, now);
    return {
      team, claims: c, members: current, past: all.filter((m) => !m.current), tools: tools.get(team.id) ?? [], relationship,
      coverage: met, coveragePct: Math.round((COVERAGE_PARTS.filter((p) => met[p]).length / COVERAGE_PARTS.length) * 100),
      relationshipOld: !!relationship && daysBetween(relationship.enteredAt, now) > RELATIONSHIP_OLD_AFTER_DAYS,
    };
  });
}
