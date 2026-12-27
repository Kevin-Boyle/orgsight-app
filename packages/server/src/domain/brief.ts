/** Briefs to read before a call. A statement goes in only when something on file supports it, and it says what. */
import { eq, inArray } from 'drizzle-orm';
import { OPENNESS, RELATIONSHIP, SENTIMENT, TEAM_STATUS, TOOL_USE, type BriefView } from '@orgsight/shared';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import { loadClaims, SOURCE_LABEL, winner, type ClaimRow } from './facts.ts';
import { fullDate, listWords, monthYear, plural } from './format.ts';
import * as views from './views.ts';

const MAX_REFS = 2;
const day = (d: string) => (d.length < 7 ? d : d.length < 10 ? monthYear(d) : fullDate(d));
const stop = (t: string) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

class Writer {
  readonly sources: string[] = [];
  readonly sections: BriefView['sections'] = [];
  #at = new Map<string, number>();
  source(text: string) {
    if (!this.#at.has(text)) this.#at.set(text, this.sources.push(text));
    return this.#at.get(text)!;
  }
  refs(claims: (ClaimRow | undefined)[]) {
    const out = new Set<number>();
    for (const c of claims) {
      if (!c) continue;
      if (c.basis === 'entered') out.add(this.source('Entered by you.'));
      const docs = [...new Map([...c.evidence].sort((a, b) => (b.publishedAt ?? b.foundAt).localeCompare(a.publishedAt ?? a.foundAt)).map((e) => [e.docId, e])).values()];
      if (c.basis !== 'entered') for (const e of docs.slice(0, MAX_REFS)) out.add(this.source(`${SOURCE_LABEL[e.source]?.full ?? e.source}: “${e.title}”, ${e.publishedAt ? day(e.publishedAt) : `found ${day(e.foundAt)}`}.`));
    }
    return [...out].sort((a, b) => a - b);
  }
  section(title: string, lines: { text: string; claims?: (ClaimRow | undefined)[]; own?: string }[]) {
    const kept = lines.flatMap(({ text, claims = [], own }) => {
      const refs = own ? [this.source(own)] : this.refs(claims);
      return refs.length ? [{ text: stop(text), refs, inferred: claims.some((c) => c?.basis === 'inferred') }] : [];
    });
    if (kept.length) this.sections.push({ title, lines: kept });
  }
}
const more = (n: number, shown: number, what: string) => (n > shown ? `, and ${n - shown} more ${what}` : '');

function done(w: Writer, id: string, kind: BriefView['kind'], title: string, subtitle: string, now: string): BriefView {
  // Names and quotes come from other people's pages, so nothing in them may act as formatting.
  const safe = (t: string) => t.replace(/([\\`*_[\]<>#|~])/g, '\\$1').replace(/\s+/g, ' ');
  const markdown = [
    `# ${safe(title)}`, '', `${safe(subtitle)}. Prepared ${fullDate(now)}.`,
    ...w.sections.flatMap((x) => ['', `## ${x.title}`, '', ...x.lines.map((l) => `- ${safe(l.text)}${l.inferred ? ' (inferred)' : ''} ${l.refs.map((r) => `\\[${r}\\]`).join('')}`)]),
    '', '## Sources', '', ...w.sources.map((t, i) => `${i + 1}. ${safe(t)}`), '',
  ].join('\n');
  return { id, kind, title, subtitle, preparedAt: now, sections: w.sections, sources: w.sources, markdown };
}

export function teamBrief(db: Db, id: string, mine: boolean): BriefView | null {
  const t = views.team(db, id);
  if (!t) return null;
  const w = new Writer();
  const own = loadClaims(db, 'team', [id]).get(id), byId = new Map((own ?? []).map((c) => [c.id, c]));
  const memberships = db.select().from(s.membership).where(eq(s.membership.teamId, id)).all().filter((m) => m.current);
  const inTeam = loadClaims(db, 'membership', memberships.map((m) => m.id));
  const member = (personId: string) => winner(inTeam.get(memberships.find((m) => m.personId === personId)?.id ?? ''), 'member');
  const tools = loadClaims(db, 'team_tool', t.tools.map((x) => x.id));
  const fact = (f: { claimId: string | null }) => (f.claimId ? byId.get(f.claimId) : undefined);

  w.section('What they do', [
    ...(t.summary ? [{ text: t.summary.text, claims: [fact(t.summary.fact)] }] : []),
    ...t.responsibilities.slice(0, 4).map((r) => ({ text: r.text, claims: [fact(r.fact)] })),
    ...(t.parent ? [{ text: `Sits in ${t.parent.name}`, claims: [winner(own, 'parent')] }] : []),
    ...(t.status !== 'active' ? [{ text: `Status: ${TEAM_STATUS[t.status].toLowerCase()}`, claims: [winner(own, 'status')] }] : []),
  ]);
  w.section('What matters to them now', t.priorities.slice(0, 4).map((p) => ({ text: p.text, claims: [fact(p.fact)] })));
  const lead = t.leads[0];
  const rest = t.members.filter((m) => m.personId !== lead?.personId);
  w.section('People', [
    ...(lead ? [{ text: `${lead.confirmed ? 'Lead' : 'Likely lead'}: ${[lead.name, lead.title].filter(Boolean).join(', ')}`, claims: [lead.confirmed ? winner(own, 'lead') ?? member(lead.personId) : member(lead.personId)] }] : []),
    ...rest.slice(0, 5).map((m) => ({ text: `${[m.name, m.title].filter(Boolean).join(', ')}${m.since ? `, since ${day(m.since)}` : ''}`, claims: [member(m.personId)] })),
  ]);
  w.section('Tools', Object.entries(TOOL_USE).flatMap(([use, label]) => {
    const all = t.tools.filter((x) => x.use === use), shown = all.slice(0, 6);
    return all.length ? [{ text: `${label}: ${shown.length < all.length ? shown.map((x) => x.name).join(', ') : listWords(shown.map((x) => x.name))}${more(all.length, 6, 'on the team page')}`, claims: shown.map((x) => winner(tools.get(x.id), 'use')) }] : [];
  }));
  if (mine) {
    const r = t.relationship;
    w.section('Where you stand', [
      ...(r ? [{
        text: `${RELATIONSHIP[r.relationship]}. Sentiment: ${SENTIMENT[r.sentiment].toLowerCase()}. Openness: ${OPENNESS[r.openness].toLowerCase()}${r.contact ? `. Impression from ${r.contact}` : ''}${r.lastContactAt ? `. Last contact ${day(r.lastContactAt)}` : ''}${r.old ? '. This entry is over 90 days old' : ''}`, own: `Your relationship entry, ${fullDate(r.enteredAt)}.`,
      }, ...(r.note ? [{ text: r.note, own: `Your relationship entry, ${fullDate(r.enteredAt)}.` }] : [])] : []),
      ...t.notes.slice(0, 2).map((n) => ({ text: n.body.length > 280 ? `${n.body.slice(0, 280).trimEnd()}…` : n.body, own: `Your note, ${fullDate(n.at)}.` })),
    ]);
  }
  return done(w, id, 'team', t.name, `Team at ${t.account.name}`, t.now);
}

export function accountBrief(db: Db, id: string, mine: boolean): BriefView | null {
  const a = views.account(db, id);
  if (!a) return null;
  const w = new Writer(), own = loadClaims(db, 'account', [id]).get(id), teams = a.groups.flatMap((g) => g.teams.map((t) => ({ ...t, group: g.name })));
  const facts = loadClaims(db, 'team', teams.map((t) => t.id));
  const links = teams.length ? db.select().from(s.teamTool).where(inArray(s.teamTool.teamId, teams.map((t) => t.id))).all() : [];
  const names = new Map(db.select().from(s.tool).all().map((t) => [t.id, t.name])), uses = loadClaims(db, 'team_tool', links.map((l) => l.id));

  w.section('The company', [
    ...(a.website ? [{ text: `Website: ${a.website}`, claims: [winner(own, 'website')] }] : []),
    ...a.facts.map((f) => ({ text: `${f.label}: ${f.value}`, claims: [own?.find((c) => c.id === f.fact.claimId)] })),
    ...(a.leader ? [{ text: `Technical leader: ${[a.leader.name, a.leader.title].filter(Boolean).join(', ')}`, claims: [own?.find((c) => c.id === a.leader!.fact.claimId)] }] : []),
  ]);
  w.section('Teams', teams.map((t) => {
    const own = facts.get(t.id), group = winner(own, 'parent'), status = winner(own, 'status');
    // The group and the status are statements of their own, so each needs its own source.
    const inGroup = !!group?.value && t.group !== 'Ungrouped', odd = t.status !== 'active' && !!status;
    return { text: `${t.name}${inGroup ? `, in ${t.group}` : ''}${odd ? `. ${TEAM_STATUS[t.status]}` : ''}`, claims: [winner(own, 'name'), ...(inGroup ? [group] : []), ...(odd ? [status] : [])] };
  }));
  w.section('Tools', a.tools.map((t) => ({
    text: `${t.name}: ${plural(t.teams, 'team')}${t.replacing ? `, ${t.replacing} replacing it` : ''}`, claims: links.filter((l) => names.get(l.toolId) === t.name).slice(0, 3).map((l) => winner(uses.get(l.id), 'use')),
  })));
  if (mine) w.section('Where you stand', teams.filter((t) => t.relationship !== 'none').map((t) => {
    const e = views.team(db, t.id)!.relationship!;
    return { text: `${t.name}: ${RELATIONSHIP[t.relationship].toLowerCase()}, sentiment ${SENTIMENT[t.sentiment].toLowerCase()}${e.old ? ', entry over 90 days old' : ''}`, own: `Your relationship entry, ${fullDate(e.enteredAt)}.` };
  }));
  return done(w, id, 'account', a.name, `Account, ${plural(a.counts.teams, 'team')} and ${plural(a.counts.people, 'person', 'people')} on file`, a.now);
}
