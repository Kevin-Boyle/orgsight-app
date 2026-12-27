/** Builds what each screen shows. Read-only. */
import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  COVERAGE_PARTS, GAP_ORDER, RELATIONSHIP, daysBetween,
  type AccountView, type CoveragePart, type EvidenceView, type HomeView, type PersonView, type Relationship, type ShellView, type TeamView, type WorkType,
} from '@orgsight/shared';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import { evidenceOf, evidenceShort, evidenceSummary, every, factOf, loadClaims, newestSourceDate, sourceCount, SOURCE_LABEL, winner, type ClaimRow } from './facts.ts';
import { fullDate, listWords, monthYear, plural, upper } from './format.ts';
import { latestRelationships, loadTeams, type TeamFacts } from './teams.ts';

/** The sample workspace is frozen in time, so its ages stay true. */
const clock = (db: Db) => {
  const w = db.select().from(s.workspace).get();
  if (!w) throw new Error('The database is empty. Run db:reset to load the sample workspace.');
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
  return { now: w.asOf ?? local, isSample: w.isSample };
};
const RUNNING = ['running', 'queued', 'paused', 'cap_reached'] as const;

export function shell(db: Db): ShellView {
  const { now, isSample } = clock(db);
  const month = now.slice(0, 7);
  const used = db.select().from(s.requestLog).all().filter((r) => r.at.startsWith(month)).reduce((t, r) => t + r.costUsd, 0);
  return {
    now, isSample,
    reviewCount: db.select().from(s.reviewItem).where(eq(s.reviewItem.status, 'open')).all().length,
    jobsRunning: db.select().from(s.job).where(inArray(s.job.state, [...RUNNING])).all().length,
    spend: { used, cap: db.select().from(s.budget).where(eq(s.budget.scope, 'month')).get()?.monthlyCapUsd ?? 0 },
  };
}

export function home(db: Db): HomeView {
  const { now } = clock(db);
  const accounts = db.select().from(s.account).orderBy(s.account.name).all();
  const teams = loadTeams(db, now);
  const people = db.select({ accountId: s.person.accountId }).from(s.person).where(eq(s.person.current, true)).all();
  const changes = db.select().from(s.changeEvent).orderBy(desc(s.changeEvent.occurredAt)).all();
  const jobs = db.select().from(s.job).where(inArray(s.job.state, [...RUNNING])).orderBy(desc(s.job.progress)).all();
  const accountRel = latestRelationships(db, 'account');
  const review = db.select().from(s.reviewItem).where(eq(s.reviewItem.status, 'open')).all();
  const sf = db.select().from(s.sfChange).all();
  const teamName = new Map(teams.map((t) => [t.team.id, t.team.name]));
  const short = new Map(accounts.map((a) => [a.id, a.shortName]));

  return {
    now,
    counts: { accounts: accounts.length, teams: teams.length, people: people.length },
    lastRefreshAt: accounts.map((a) => a.refreshedAt ?? '').sort().at(-1) || null,
    review: {
      total: review.length, personMatches: review.filter((r) => r.type === 'person_match').length,
      teamMerges: review.filter((r) => r.type === 'team_merge').length, conflicts: review.filter((r) => r.type === 'conflict').length,
    },
    oldRelationships: teams.filter((t) => t.relationshipOld)
      .sort((a, b) => a.relationship!.enteredAt.localeCompare(b.relationship!.enteredAt))
      .map((t) => ({ teamId: t.team.id, label: `${short.get(t.team.accountId)} ${t.team.name}` })),
    salesforce: { ready: sf.filter((c) => c.state === 'ready').length, conflicts: sf.filter((c) => c.state === 'conflict').length },
    accounts: accounts.map((a) => {
      const mine = teams.filter((t) => t.team.accountId === a.id);
      const counts = new Map<Relationship, number>();
      for (const t of mine) if (t.relationship && t.relationship.relationship !== 'none') counts.set(t.relationship.relationship, (counts.get(t.relationship.relationship) ?? 0) + 1);
      const last = changes.find((c) => c.accountId === a.id);
      const rank = Object.keys(RELATIONSHIP);
      return {
        id: a.id, name: a.name, teams: mine.length, people: people.filter((p) => p.accountId === a.id).length,
        coveragePct: mine.length ? Math.round(mine.reduce((t, m) => t + m.coveragePct, 0) / mine.length) : 0,
        accountRelationship: accountRel.get(a.id)?.relationship ?? null,
        relationships: [...counts].map(([relationship, count]) => ({ relationship, count })).sort((x, y) => y.count - x.count || rank.indexOf(y.relationship) - rank.indexOf(x.relationship)),
        lastChange: last ? { at: last.occurredAt, text: last.shortText } : null,
        researching: jobs.some((j) => j.accountId === a.id && j.type === 'research_account'),
      };
    }),
    changes: changes.slice(0, 5).map((c) => ({ id: c.id, type: c.type, text: c.text, at: c.occurredAt, teamId: c.teamId, teamName: c.teamId ? teamName.get(c.teamId) ?? null : null, accountId: c.accountId })),
    jobs: jobs.map((j) => ({ id: j.id, label: j.label, state: j.state, progress: j.progress, stepText: j.stepText, costUsd: j.costUsd })),
  };
}

const leadOf = (t: TeamFacts, names: Map<string, string>) => {
  const first = t.members.filter((m) => m.leadRank).sort((a, b) => Number(b.leadConfirmed) - Number(a.leadConfirmed) || a.leadRank! - b.leadRank!)[0];
  return first ? { name: names.get(first.personId)!, confirmed: first.leadConfirmed } : null;
};

export function account(db: Db, id: string): AccountView | null {
  const a = db.select().from(s.account).where(eq(s.account.id, id)).get();
  if (!a) return null;
  const { now } = clock(db);
  const claims = loadClaims(db, 'account', [id]).get(id);
  const people = db.select().from(s.person).where(eq(s.person.accountId, id)).all();
  const names = new Map(people.map((p) => [p.id, p.name]));
  const teams = loadTeams(db, now, id);
  const toolNames = new Map(db.select().from(s.tool).all().map((t) => [t.id, t.name]));
  const changes = db.select().from(s.changeEvent).where(eq(s.changeEvent.accountId, id)).orderBy(desc(s.changeEvent.occurredAt)).all();

  const card = (t: TeamFacts): AccountView['groups'][number]['teams'][number] => {
    const change = changes.find((c) => c.teamId === t.team.id);
    return {
      id: t.team.id, name: t.team.name, function: t.team.function, status: t.team.status, basis: winner(t.claims, 'name')?.basis ?? 'inferred',
      people: t.members.length, pastPeople: t.past.length, lead: leadOf(t, names),
      relationship: t.relationship?.relationship ?? 'none', sentiment: t.relationship?.sentiment ?? 'unknown', openness: t.relationship?.openness ?? 'unknown',
      coveragePct: t.coveragePct, tools: t.tools.map((x) => toolNames.get(x.toolId)!), lastChange: change ? { at: change.occurredAt, text: upper(change.shortText) } : null,
    };
  };

  const groupRows = db.select().from(s.team).where(and(eq(s.team.accountId, id), eq(s.team.kind, 'group'))).orderBy(s.team.sortOrder).all();
  const lines = db.select().from(s.reportingLine).where(inArray(s.reportingLine.groupTeamId, groupRows.map((g) => g.id))).all();
  const lineClaims = loadClaims(db, 'reporting_line', lines.map((l) => l.id));
  const groups: AccountView['groups'] = groupRows.map((g) => {
    const line = lines.find((l) => l.groupTeamId === g.id);
    const manager = people.find((p) => p.id === line?.managerPersonId);
    return {
      id: g.id, name: g.name, caption: manager ? `${manager.name}, ${manager.title}` : line?.managerLabel ?? null,
      fact: line ? factOf(winner(lineClaims.get(line.id), 'manager')) : null, teams: teams.filter((t) => t.team.parentTeamId === g.id).map(card),
    };
  });
  const loose = teams.filter((t) => !t.team.parentTeamId);
  if (loose.length) groups.push({ id: null, name: 'Ungrouped', caption: 'No parent group known', fact: null, teams: loose.map(card) });

  const leaderClaim = winner(claims, 'leader');
  const boss = people.find((p) => p.id === leaderClaim?.value);

  const use = new Map<string, { teams: number; replacing: number }>();
  for (const t of teams) for (const x of t.tools) {
    const u = use.get(x.toolId) ?? { teams: 0, replacing: 0 };
    u.teams++; if (x.use === 'being_replaced') u.replacing++;
    use.set(x.toolId, u);
  }

  // Where to look next: unread postings for teams with no known lead, else the thinnest pages.
  const unread = db.select().from(s.posting).where(eq(s.posting.accountId, id)).all().filter((p) => p.open && !p.sourceDocId);
  const leaderless = teams.filter((t) => !leadOf(t, names) && unread.some((p) => p.teamId === t.team.id));
  let next: AccountView['next'] = null;
  if (leaderless.length) {
    const n = unread.filter((p) => leaderless.some((t) => t.team.id === p.teamId)).length;
    next = {
      text: `${listWords(leaderless.map((t) => t.team.name))} ${leaderless.length === 1 ? 'has' : 'have'} no known lead. ${a.shortName} lists ${plural(n, 'open role')} for ${leaderless.length === 1 ? 'it' : 'them'} on its job board that ${n === 1 ? 'has' : 'have'} not been read.`,
      action: `Read ${plural(n, 'posting')}, about $${(n * 0.0133).toFixed(2)}`,
    };
  } else if (teams.length) {
    const thin = [...teams].sort((x, y) => x.coveragePct - y.coveragePct).slice(0, 2);
    next = { text: `${listWords(thin.map((t) => t.team.name))} ${thin.length === 1 ? 'has' : 'have'} the least filled-in team ${thin.length === 1 ? 'page' : 'pages'} at ${a.shortName}.`, action: 'Look for more sources' };
  }

  return {
    now, id: a.id, name: a.name, website: a.website, owner: a.owner, refreshedAt: a.refreshedAt,
    counts: { teams: teams.length, people: people.filter((p) => p.current).length },
    leader: boss && leaderClaim ? { id: boss.id, name: boss.name, title: boss.title ?? '', note: `${upper(leaderClaim.basis)} on the ${leaderClaim.evidence[0]?.title.toLowerCase() ?? 'record'}.`, fact: factOf(leaderClaim) } : null,
    groups,
    facts: ['Parent', 'Headquarters', 'Engineering size', 'Salesforce'].flatMap((label) => {
      const c = winner(claims, label);
      return c ? [{ label, value: String(c.value), fact: factOf(c) }] : [];
    }),
    tools: [...use].map(([toolId, u]) => ({ name: toolNames.get(toolId)!, ...u })).sort((x, y) => y.teams - x.teams || y.replacing - x.replacing || x.name.localeCompare(y.name)).slice(0, 4),
    next,
  };
}

const workMeta = (w: typeof s.publishedWork.$inferSelect, lead: string) => {
  const when = w.updatedOn ? `updated ${monthYear(w.updatedOn)}` : w.publishedAt ? monthYear(w.publishedAt) : 'no date';
  return w.type === 'code' ? `${lead}, ${w.summary ? `${w.summary}, ` : ''}${when}.` : `${lead}, ${when}.`;
};

export function team(db: Db, id: string): TeamView | null {
  const row = db.select().from(s.team).where(eq(s.team.id, id)).get();
  if (!row || row.kind !== 'team') return null;
  const { now } = clock(db);
  const t = loadTeams(db, now, row.accountId).find((x) => x.team.id === id)!;
  const a = db.select().from(s.account).where(eq(s.account.id, row.accountId)).get()!;
  const parent = row.parentTeamId ? db.select().from(s.team).where(eq(s.team.id, row.parentTeamId)).get() : undefined;
  const people = new Map(db.select().from(s.person).where(eq(s.person.accountId, row.accountId)).all().map((p) => [p.id, p]));
  const memberClaims = loadClaims(db, 'membership', [...t.members, ...t.past].map((m) => m.id));
  const toolNames = new Map(db.select().from(s.tool).all().map((x) => [x.id, x.name]));
  const toolClaims = loadClaims(db, 'team_tool', t.tools.map((x) => x.id));
  const roles = db.select().from(s.posting).where(and(eq(s.posting.teamId, id), eq(s.posting.open, true))).orderBy(desc(s.posting.postedAt)).all();
  const works = db.select({ w: s.publishedWork }).from(s.publishedWorkTeam).innerJoin(s.publishedWork, eq(s.publishedWork.id, s.publishedWorkTeam.workId))
    .where(eq(s.publishedWorkTeam.teamId, id)).orderBy(s.publishedWorkTeam.sortOrder).all().map((r) => r.w);
  const authors = db.select().from(s.publishedWorkPerson).all();
  const changes = db.select().from(s.changeEvent).where(eq(s.changeEvent.teamId, id)).orderBy(desc(s.changeEvent.occurredAt)).all()
    .filter((c) => daysBetween(c.detectedAt, now) <= 30);
  const summary = winner(t.claims, 'summary');
  const candidates = t.members.filter((m) => m.leadRank).sort((x, y) => x.leadRank! - y.leadRank!);
  const confirmed = candidates.find((m) => m.leadConfirmed);
  const r = t.relationship;
  const toMember = (m: TeamFacts['members'][number]) => ({
    personId: m.personId, name: people.get(m.personId)!.name, title: m.title, since: m.startDate, until: m.endDate, fact: factOf(winner(memberClaims.get(m.id), 'member')),
  });

  const count = (type: WorkType) => works.filter((w) => w.type === type).length;
  const published = ([['talk', 'talk'], ['article', 'article'], ['code', 'repository', 'repositories'], ['podcast', 'podcast'], ['paper', 'paper'], ['press', 'press mention'], ['video', 'video']] as [WorkType, string, string?][])
    .filter(([type]) => count(type)).map(([type, one, many]) => plural(count(type), one, many)).join(', ');

  // What is missing, most valuable first.
  const undated = t.members.filter((m) => !m.startDate).length;
  const gap: Record<CoveragePart, { title: string; how: string; action: string } | null> = {
    lead: candidates.length
      ? { title: 'Lead is not confirmed', how: `Paste ${people.get(candidates[0]!.personId)!.name}’s profile, or confirm from what you know.`, action: 'Paste profile' }
      : { title: 'No likely lead yet', how: 'Paste the profile of a manager on this team.', action: 'Paste profile' },
    members: { title: t.members.length ? `Only ${plural(t.members.length, 'member')} known` : 'No current members known', how: 'Paste a profile of someone on this team.', action: 'Paste profile' },
    priorities: { title: 'No recent priorities found', how: 'Postings and talks usually name them.', action: 'Read postings' },
    tools: { title: t.tools.length ? 'Fewer than three tools known' : 'No tools known', how: 'Postings usually name them.', action: 'Read postings' },
    reporting: { title: 'No reporting line above the team', how: parent ? 'The parent group is inferred. No source states it yet.' : 'No parent group has been found.', action: 'Look for a page' },
    work: { title: 'No description of the work', how: 'Postings and the engineering blog usually have one.', action: 'Read postings' },
    relationship: r ? { title: 'Your relationship entry is old', how: `You entered it on ${fullDate(r.enteredAt)}.`, action: 'Update' } : { title: 'You have not said where you stand', how: 'Enter it even if the answer is none.', action: 'Update' },
  };
  const gaps = GAP_ORDER.flatMap((part) => {
    if (!t.coverage[part]) return [{ part, ...gap[part]! }];
    if (part === 'members' && undated) return [{ part, title: `${plural(undated, 'member')} ${undated === 1 ? 'has' : 'have'} no start date`, how: `A Sumble lookup would cost about $${(undated * 0.01).toFixed(2)}.`, action: 'Look up' }];
    return [];
  });

  const priorityMeta = (c: ClaimRow) => {
    if (c.basis === 'entered') return 'Entered by you';
    const e = c.evidence[0]!;
    if (c.basis === 'inferred') return `Inferred from ${evidenceShort(c)}`;
    const kind = e.source === 'talk' ? 'Conference talk' : upper(SOURCE_LABEL[e.source]?.one ?? e.source);
    return `Stated. ${kind}${e.publishedAt ? `, ${e.source === 'talk' ? monthYear(e.publishedAt) : fullDate(e.publishedAt)}` : ''}`;
  };

  return {
    now, id, name: row.name, function: row.function, status: row.status, isGroup: false,
    account: { id: a.id, name: a.name }, parent: parent ? { id: parent.id, name: parent.name } : null,
    aliases: db.select().from(s.teamAlias).where(eq(s.teamAlias.teamId, id)).all().map((x) => x.name), refreshedAt: row.refreshedAt,
    counts: { members: t.members.length, pastMembers: t.past.length, openRoles: roles.length },
    coverage: COVERAGE_PARTS.map((part) => ({ part, met: t.coverage[part] })),
    relationship: r ? {
      relationship: r.relationship, sentiment: r.sentiment, openness: r.openness, lastContactAt: r.lastContactAt,
      contact: r.contactPersonId ? people.get(r.contactPersonId)?.name ?? null : null, note: r.note, enteredAt: r.enteredAt, old: t.relationshipOld,
    } : null,
    summary: summary ? { text: String(summary.value), sources: sourceCount(summary), fact: factOf(summary) } : null,
    responsibilities: every(t.claims, 'responsibility').map((c) => ({ text: String(c.value), sources: sourceCount(c), fact: factOf(c) })),
    priorities: every(t.claims, 'priority').map((c) => ({ text: String(c.value), meta: priorityMeta(c), fact: factOf(c), evidence: evidenceOf(c) })),
    tools: t.tools.map((x) => {
      const c = winner(toolClaims.get(x.id), 'use');
      return { name: toolNames.get(x.toolId)!, use: x.use, evidence: evidenceSummary(c), lastSeenAt: (c && newestSourceDate(c)) ?? x.lastSeenAt, claimId: c?.id ?? null };
    }),
    toolsTotal: t.tools.length,
    published: works.map((w) => {
      const by = authors.filter((x) => x.workId === w.id).map((x) => people.get(x.personId)?.name).filter((x): x is string => !!x);
      const lead = w.type === 'talk' && by.length ? listWords(by) : w.venue ?? '';
      return { id: w.id, type: w.type, title: w.title, meta: `${workMeta(w, lead)}${w.type !== 'code' && w.summary ? ` ${w.summary}` : ''}` };
    }),
    publishedCounts: published,
    openRoles: roles.map((p) => ({ id: p.id, title: p.title, names: p.names ?? (p.sourceDocId ? null : 'Not read yet.'), postedAt: p.postedAt })),
    leads: (confirmed ? [confirmed] : candidates.slice(0, 3)).map((m) => {
      const p = people.get(m.personId)!;
      return { personId: p.id, name: p.name, title: /manager$/i.test(m.title ?? '') ? `${m.title}, ${row.name}` : m.title ?? '', reason: m.leadReason ?? '', confirmed: m.leadConfirmed };
    }),
    gaps, members: t.members.map(toMember), pastMembers: t.past.map(toMember),
    changes: changes.map((c) => ({ id: c.id, at: c.occurredAt, text: c.type === 'new_posting' ? `New posting: ${roles.find((p) => p.postedAt === c.occurredAt)?.title ?? row.name}` : upper(c.shortText) })),
  };
}

export function person(db: Db, id: string): PersonView | null {
  const p = db.select().from(s.person).where(eq(s.person.id, id)).get();
  if (!p) return null;
  const { now } = clock(db);
  const a = db.select().from(s.account).where(eq(s.account.id, p.accountId)).get()!;
  const memberships = db.select({ m: s.membership, t: s.team }).from(s.membership).innerJoin(s.team, eq(s.team.id, s.membership.teamId)).where(eq(s.membership.personId, id)).all();
  const now_ = memberships.find((x) => x.m.current);
  const roles = db.select().from(s.role).where(eq(s.role.personId, id)).all().sort((x, y) => (y.startDate ?? '').localeCompare(x.startDate ?? ''));
  const roleClaims = loadClaims(db, 'role', roles.map((r) => r.id));
  const links = db.select().from(s.profileLink).where(eq(s.profileLink.personId, id)).all();
  const linkClaims = loadClaims(db, 'profile_link', links.map((l) => l.id));
  const works = db.select({ w: s.publishedWork, by: s.publishedWorkPerson }).from(s.publishedWorkPerson)
    .innerJoin(s.publishedWork, eq(s.publishedWork.id, s.publishedWorkPerson.workId)).where(eq(s.publishedWorkPerson.personId, id)).all();
  const toolNames = new Map(db.select().from(s.tool).all().map((t) => [t.id, t.name]));
  const workTools = db.select().from(s.publishedWorkTool).all();
  const workTeams = db.select({ workId: s.publishedWorkTeam.workId, name: s.team.name }).from(s.publishedWorkTeam).innerJoin(s.team, eq(s.team.id, s.publishedWorkTeam.teamId)).all();

  const seen = new Map<string, string>();
  for (const r of roles) for (const c of every(roleClaims.get(r.id), 'role')) for (const e of c.evidence) seen.set(e.docId, e.source === 'company_page' ? `the company ${e.title.toLowerCase()}` : e.source);
  const kinds = [...seen.values()];
  const career = [...new Set(kinds)].map((k) => (SOURCE_LABEL[k] ? plural(kinds.filter((x) => x === k).length, SOURCE_LABEL[k].one, SOURCE_LABEL[k].many) : k));

  const byType = new Map<WorkType, number>();
  for (const { w } of works) byType.set(w.type, (byType.get(w.type) ?? 0) + 1);
  const [top, second] = [...byType].sort((x, y) => y[1] - x[1]);
  const PLACE: Record<WorkType, string> = { talk: 'conference talks', article: 'articles', code: 'code', podcast: 'podcasts', paper: 'papers', press: 'press mentions', video: 'videos' };
  const lead = now_?.m.leadRank && (now_.m.leadConfirmed || now_.m.leadRank === 1) ? { name: now_.t.name, confirmed: now_.m.leadConfirmed } : null;

  return {
    now, id, name: p.name, title: lead && !p.title?.includes(lead.name) ? `${p.title}, ${lead.name}` : p.title, location: p.location, current: p.current,
    identity: p.identity, lastCheckedAt: p.lastCheckedAt, account: { id: a.id, name: a.name },
    team: now_ ? { id: now_.t.id, name: now_.t.name } : null, leadOf: lead,
    careerSource: career.length ? `From ${listWords(career)}` : null,
    roles: roles.map((r) => ({
      id: r.id, title: r.title, employer: r.employer, start: r.startDate, end: r.endDate, description: r.description,
      team: r.teamName ? { id: r.teamId, name: r.teamName, note: r.teamNote, fact: factOf(winner(roleClaims.get(r.id), 'team')) } : null,
    })),
    work: works.map(({ w, by }) => {
      const mentions = w.type === 'talk' ? [...workTools.filter((x) => x.workId === w.id).map((x) => toolNames.get(x.toolId)!), ...workTeams.filter((x) => x.workId === w.id).map((x) => x.name)] : [];
      const when = w.updatedOn ? `updated ${monthYear(w.updatedOn)}` : w.publishedAt ? monthYear(w.publishedAt) : 'no date';
      return {
        id: w.id, type: w.type, title: w.title,
        meta: [`${w.venue}, ${when}.`, w.type === 'code' && w.summary && `${w.summary}.`, mentions.length && `Mentions ${mentions.join(', ')}.`,
          w.notForOutreach ? 'Not for outreach, under GitHub rules.' : `Matched by ${by.howMatched}.`].filter(Boolean).join(' '),
      };
    }),
    publishesMost: top && top[1] > (second?.[1] ?? 0) && works.length > 1 ? `Publishes most as ${PLACE[top[0]]}` : null,
    notes: db.select().from(s.note).where(and(eq(s.note.subjectType, 'person'), eq(s.note.subjectId, id))).orderBy(desc(s.note.notedAt)).all().map((x) => ({ id: x.id, at: x.notedAt, body: x.body })),
    match: p.matchScore !== null && p.matchSignals ? { score: p.matchScore, signals: p.matchSignals } : null,
    links: links.map((l) => ({ id: l.id, kind: l.kind, how: l.howConfirmed, fact: factOf(winner(linkClaims.get(l.id), 'link')) })),
  };
}

export function evidence(db: Db, claimId: string): EvidenceView | null {
  const c = db.select().from(s.claim).where(eq(s.claim.id, claimId)).get();
  const row = c && loadClaims(db, c.subjectType, [c.subjectId]).get(c.subjectId)?.find((x) => x.id === claimId);
  return row ? evidenceOf(row) : null;
}
