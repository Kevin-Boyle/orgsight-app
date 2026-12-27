import { randomUUID } from 'node:crypto';
import { and, desc, eq, isNotNull, lte } from 'drizzle-orm';
import { COVERAGE_LABEL, COVERAGE_PARTS, daysBetween, RELATIONSHIP_OLD_AFTER_DAYS, type AgentStep } from '@orgsight/shared';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import { edit, Refusal } from '../domain/edit.ts';
import { foldCompany, foldName, foldTeam } from '../domain/names.ts';
import { loadTeams } from '../domain/teams.ts';
import { readFeed, type FetchFeed } from './alerts.ts';
import { nextRun } from './schedule.ts';

type Agent = typeof s.agent.$inferSelect;
type Finding = s.AgentFinding;
export interface Deps { fetchFeed: FetchFeed; now: () => string }
interface Context { db: Db; agent: Agent; now: string; covers: (accountId: string) => boolean; deps: Deps; problems: string[] }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const reason = (e: unknown) => (e instanceof Error && !/fetch failed|redirect|aborted|timeout/i.test(e.message) ? e.message : 'Google could not be reached.');

const STEPS: Record<AgentStep, (c: Context) => Promise<Finding[]> | Finding[]> = {
  async google_alerts({ db, agent, now, covers, deps, problems }) {
    const seen = new Set(db.select().from(s.agentRun).where(eq(s.agentRun.agentId, agent.id)).all().flatMap((r) => r.findings ?? []).map((f) => f.key));
    const names = new Map(db.select().from(s.account).all().map((a) => [a.id, a.name])), out: Finding[] = [];
    for (const feed of agent.plan.feeds ?? []) {
      if (!covers(feed.accountId) || !names.has(feed.accountId)) continue;
      db.insert(s.requestLog).values({ id: randomUUID(), workspaceId: 'own', createdAt: now, updatedAt: now, at: now, service: 'Google Alerts', purpose: `Read the alert feed for ${names.get(feed.accountId)}`, sentInWords: 'The feed link only', personalData: false, agentId: agent.id }).run();
      try {
        for (const i of readFeed(await deps.fetchFeed(feed.url))) {
          const key = `alert:${feed.accountId}:${i.url ?? i.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ key, step: 'google_alerts', text: i.title, on: { type: 'account', id: feed.accountId }, url: i.url, at: i.at });
        }
      } catch (e) { problems.push(`The feed for ${names.get(feed.accountId)} was not read. ${reason(e)}`); }
    }
    return out;
  },

  relationships_old({ db, agent, now, covers }) {
    const old = loadTeams(db, now).filter((t) => t.relationshipOld && covers(t.team.accountId)), out: Finding[] = [];
    edit(db, (n: number) => `${agent.name}: ${plural(n, 'relationship')} became old`, (tx) => {
      let n = 0;
      for (const t of old) {
        const since = t.relationship!.enteredAt;
        const told = tx.db.select().from(s.changeEvent).where(and(eq(s.changeEvent.type, 'relationship_old'), eq(s.changeEvent.teamId, t.team.id))).all().some((e) => e.occurredAt > since);
        out.push({ key: `old:${t.team.id}`, step: 'relationships_old', text: `${t.team.name}: you last said where you stand ${daysBetween(since, now)} days ago.`, on: { type: 'team', id: t.team.id }, url: null, at: null });
        if (told) continue;
        const day = new Date(Date.parse(`${since.slice(0, 10)}T00:00:00Z`) + (RELATIONSHIP_OLD_AFTER_DAYS + 1) * 86_400_000).toISOString().slice(0, 10);
        tx.insert(s.changeEvent, { type: 'relationship_old', accountId: t.team.accountId, teamId: t.team.id, text: `Your relationship entry for ${t.team.name} is over 90 days old`, shortText: 'Relationship entry is old', occurredAt: day, detectedAt: now });
        n++;
      }
      return n;
    }, 'agent');
    return out;
  },

  duplicates({ db, covers }) {
    const out: Finding[] = [];
    const accounts = db.select().from(s.account).all().filter((a) => covers(a.id)), where = new Map(accounts.map((a) => [a.id, a.name]));
    const look = <T extends { id: string; name: string }>(type: 'account' | 'team' | 'person', rows: T[], key: (r: T) => string, say: (r: T, n: number) => string) => {
      const groups = new Map<string, T[]>();
      for (const r of rows) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
      for (const g of groups.values()) if (g.length > 1) out.push({ key: `duplicate:${g.map((r) => r.id).sort().join('+')}`, step: 'duplicates', text: say(g[1]!, g.length), on: { type, id: g[1]!.id }, url: null, at: null });
    };
    look('account', accounts, (a) => foldCompany(a.name), (a, n) => `${plural(n, 'account')} look like ${a.name}.`);
    look('account', accounts.filter((a) => a.website), (a) => a.website!, (a, n) => `${plural(n, 'account')} use the website ${a.website}.`);
    look('team', db.select().from(s.team).all().filter((t) => t.kind === 'team' && covers(t.accountId)), (t) => `${t.accountId} ${foldTeam(t.name)}`, (t, n) => `${plural(n, 'team')} at ${where.get(t.accountId)} look like ${t.name}.`);
    look('person', db.select().from(s.person).all().filter((p) => covers(p.accountId)), (p) => `${p.accountId} ${foldName(p.name)}`, (p, n) => `${plural(n, 'person', 'people')} at ${where.get(p.accountId)} are called ${p.name}.`);
    return out;
  },

  gaps({ db, now, covers }) {
    return loadTeams(db, now).filter((t) => covers(t.team.accountId) && t.team.status !== 'disbanded' && t.coveragePct < 100).sort((a, b) => a.coveragePct - b.coveragePct || a.team.name.localeCompare(b.team.name)).slice(0, 10)
      .map((t) => ({ key: `gap:${t.team.id}`, step: 'gaps', text: `${t.team.name} is ${t.coveragePct}% filled in. Missing: ${COVERAGE_PARTS.filter((p) => !t.coverage[p]).map((p) => COVERAGE_LABEL[p].toLowerCase()).join(', ')}.`, on: { type: 'team' as const, id: t.team.id }, url: null, at: null }));
  },
};
const SUMMARY: Record<AgentStep, (n: number) => string> = {
  google_alerts: (n) => plural(n, 'new alert result'), relationships_old: (n) => plural(n, 'old relationship'), duplicates: (n) => plural(n, 'possible duplicate'), gaps: (n) => plural(n, 'thin team page'),
};

const busy = new WeakMap<Db, Set<string>>();
/** Runs one agent now. An agent never runs twice at once. */
export async function runAgent(db: Db, agentId: string, deps: Deps, dueAt = deps.now()): Promise<typeof s.agentRun.$inferSelect> {
  const agent = db.select().from(s.agent).where(eq(s.agent.id, agentId)).get();
  if (!agent) throw new Refusal('This agent is not in the workspace.', 404);
  const running = busy.get(db) ?? new Set<string>();
  busy.set(db, running);
  if (running.has(agentId)) throw new Refusal(`${agent.name} is already running.`, 409);
  running.add(agentId);
  const now = deps.now(), id = randomUUID();
  try {
    db.insert(s.agentRun).values({ id, workspaceId: 'own', createdAt: now, updatedAt: now, agentId, dueAt, startedAt: now, state: 'running' }).run();
    const only = agent.accountIds && new Set(agent.accountIds), problems: string[] = [], findings: Finding[] = [], said: string[] = [];
    for (const step of agent.plan.steps as AgentStep[]) {
      try {
        const found = await STEPS[step]({ db, agent, now, covers: (a) => !only || only.has(a), deps, problems });
        findings.push(...found); said.push(SUMMARY[step](found.length));
      } catch (e) { console.error(e); problems.push('One step stopped because of an error in the app.'); }
    }
    const at = deps.now(), text = said.length ? `${said.join(', ')}.` : '';
    // The agent can have been deleted while a feed was being read.
    if (db.select().from(s.agent).where(eq(s.agent.id, agentId)).get()) db.update(s.agent).set({ lastRunAt: at }).where(eq(s.agent.id, agentId)).run();
    db.update(s.agentRun).set({ state: problems.length ? 'failed' : 'done', finishedAt: at, updatedAt: at, findings, summary: [text, ...problems].filter(Boolean).join(' ') }).where(eq(s.agentRun.id, id)).run();
    return db.select().from(s.agentRun).where(eq(s.agentRun.id, id)).get()!;
  } finally { running.delete(agentId); }
}

/** Runs what is due. Several missed times count as one run, and the next time is always in the future. */
export async function runDue(db: Db, deps: Deps) {
  const now = deps.now();
  const due = db.select().from(s.agent).where(and(eq(s.agent.enabled, true), isNotNull(s.agent.nextRunAt), lte(s.agent.nextRunAt, now))).orderBy(s.agent.nextRunAt).all();
  for (const a of due) {
    // Set before the run, so a run that fails is not tried again and again.
    db.update(s.agent).set({ nextRunAt: nextRun(a.schedule as Parameters<typeof nextRun>[0], now) }).where(eq(s.agent.id, a.id)).run();
    try { await runAgent(db, a.id, deps, a.nextRunAt!); } catch (e) { if (!(e instanceof Refusal)) throw e; }
  }
  return due.length;
}
/** A run that was going when the app closed did not finish. */
export const closeInterrupted = (db: Db, now: string) =>
  db.update(s.agentRun).set({ state: 'stopped', finishedAt: now, summary: 'Orgsight closed during this run.' }).where(eq(s.agentRun.state, 'running')).run();

export const RETENTION_DAYS = 90;
/** The retention rule: saved page text and what agents found go after 90 days. Quotes behind facts stay. */
export function clearOldText(db: Db, now: string) {
  const limit = new Date(Date.parse(`${now}Z`) - RETENTION_DAYS * 86_400_000).toISOString().slice(0, 19);
  db.sqlite.prepare('update source_doc set text = null where text is not null and fetched_at < ?').run(limit);
  db.sqlite.prepare('update agent_run set findings = null where findings is not null and due_at < ?').run(limit);
}

/** While the app is open: look for due agents every half minute, and clear old text once a day. */
export function startScheduler(db: Db, deps: Deps) {
  let working = false, cleared = '';
  const tick = async () => {
    if (working) return;
    working = true;
    try {
      const now = deps.now();
      if (cleared !== now.slice(0, 10)) { clearOldText(db, now); cleared = now.slice(0, 10); }
      await runDue(db, deps);
    } catch (e) { console.error('An agent could not run.', e); } finally { working = false; }
  };
  closeInterrupted(db, deps.now());
  void tick();
  const timer = setInterval(() => void tick(), 30_000);
  return () => clearInterval(timer);
}

export const lastRuns = (db: Db, agentId: string, limit = 10) => db.select().from(s.agentRun).where(eq(s.agentRun.agentId, agentId)).orderBy(desc(s.agentRun.startedAt)).limit(limit).all();
