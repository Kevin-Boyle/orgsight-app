import { and, eq } from 'drizzle-orm';
import * as s from '../db/schema.ts';
import type { Tx } from './edit.ts';
import { foldTeam } from './names.ts';

const LEVELS: [RegExp, number][] = [
  [/\b(chief|cto|cio)\b/i, 9], [/\b(vp|vice president|svp|evp)\b/i, 8], [/\bdirector\b/i, 7], [/\bhead\b/i, 7], [/\bmanager\b/i, 6], [/\b(tech(nical)? lead|team lead|lead)\b/i, 5],
  [/\bprincipal\b/i, 4], [/\bstaff\b/i, 3], [/\bsenior\b|\bsr\b/i, 2],
];
export const level = (title: string | null) => LEVELS.find(([re]) => title && re.test(title))?.[1] ?? 0;
const RULE_REASON = ['Title names the team and a management level.', 'Most senior known member, going by title.'];

/** Ranks by the first design: a title that names the team and a management level, then the most senior known member. */
export function rankLeads(teamName: string, members: { id: string; title: string | null }[]) {
  const team = foldTeam(teamName);
  return members.map((m) => {
    const l = level(m.title), names = l >= 5 && !!m.title && ` ${foldTeam(m.title)} `.includes(` ${team} `);
    return { id: m.id, score: l + (names ? 100 : 0), reason: RULE_REASON[names ? 0 : 1]! };
  }).filter((m) => m.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
}

/** Ranks a team again after its members change. Reasons that came from a source, and a confirmed lead, stay first. */
export function rerank(tx: Tx, teamId: string) {
  const team = tx.db.select().from(s.team).where(eq(s.team.id, teamId)).get();
  if (!team || team.kind !== 'team') return;
  const members = tx.db.select().from(s.membership).where(and(eq(s.membership.teamId, teamId), eq(s.membership.current, true))).orderBy(s.membership.sortOrder).all();
  const given = members.filter((m) => m.leadConfirmed || (m.leadRank && !RULE_REASON.includes(m.leadReason ?? '')));
  const ranked = rankLeads(team.name, members.filter((m) => !given.includes(m)));
  const next = Math.max(0, ...given.map((m) => m.leadRank ?? 0));
  for (const m of members.filter((x) => !given.includes(x))) {
    const i = ranked.findIndex((r) => r.id === m.id);
    const leadRank = i < 0 ? null : next + i + 1, leadReason = i < 0 ? null : ranked[i]!.reason;
    if (leadRank !== m.leadRank || leadReason !== m.leadReason) tx.update(s.membership, m.id, { leadRank, leadReason });
  }
}
