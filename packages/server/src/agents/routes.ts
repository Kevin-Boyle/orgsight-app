import type { FastifyInstance } from 'fastify';
import { agentInput, agentsView, idParams, savedView, type AgentInput } from '@orgsight/shared';
import { eq } from 'drizzle-orm';
import * as s from '../db/schema.ts';
import type { Store } from '../db/store.ts';
import { edit, notHere, Refusal, type Tx } from '../domain/edit.ts';
import { lastRuns, runAgent, type Deps } from './run.ts';
import { nextRun } from './schedule.ts';

/** Agents work on the user's own workspace only. The sample is frozen in time. */
export function registerAgents(api: FastifyInstance, store: Store, deps: Deps) {
  const db = store.own;
  const row = (tx: Tx, v: AgentInput) => {
    const known = new Set(tx.db.select({ id: s.account.id }).from(s.account).all().map((a) => a.id));
    if ([...(v.accountIds ?? []), ...v.feeds.map((f) => f.accountId)].some((x) => !known.has(x))) throw new Refusal('One of the accounts is no longer in your workspace.');
    if (v.accountIds && v.feeds.some((f) => !v.accountIds!.includes(f.accountId))) throw new Refusal('A feed is for an account this agent does not cover. Add the account, or remove the feed.');
    return {
      name: v.name, kind: v.steps.some((x) => x === 'google_alerts' || x === 'relationships_old') ? 'scan' : 'cleanup', plan: { steps: v.steps, guidance: null, feeds: v.feeds }, accountIds: v.accountIds,
      schedule: v.schedule, monthlyCapUsd: v.monthlyCapUsd, runCapUsd: v.runCapUsd, enabled: v.enabled, nextRunAt: v.enabled ? nextRun(v.schedule, deps.now()) : null,
    };
  };
  const target = (params: unknown) => {
    const p = idParams.safeParse(params), a = p.success && db.select().from(s.agent).where(eq(s.agent.id, p.data.id)).get();
    if (!a) throw notHere('agent');
    return a;
  };
  const saved = (message: string, editId: string | null = null, id: string | null = null) => savedView.parse({ message, editId, id, switched: false });

  api.get('/agents', async () => {
    const now = deps.now(), here = { account: new Set<string>(), team: new Set<string>(), person: new Set<string>() };
    for (const t of ['account', 'team', 'person'] as const) for (const r of db.select({ id: s[t].id }).from(s[t]).all()) here[t].add(r.id);
    const spent = (id: string) => (db.sqlite.prepare('select coalesce(sum(cost_usd), 0) n from request_log where agent_id = ? and at >= ?').get(id, now.slice(0, 7)) as { n: number }).n;
    return agentsView.parse({
      now, isSample: store.active === 'sample', monthlyCapUsd: db.select().from(s.budget).where(eq(s.budget.scope, 'month')).get()?.monthlyCapUsd ?? 0,
      accounts: db.select({ id: s.account.id, name: s.account.name }).from(s.account).orderBy(s.account.name).all(),
      agents: db.select().from(s.agent).orderBy(s.agent.name).all().map((a) => ({
        ...a, steps: a.plan.steps, feeds: a.plan.feeds ?? [], spentThisMonth: spent(a.id),
        // A record can have been deleted since the run, so a dead link is never offered.
        runs: lastRuns(db, a.id).map((r) => ({ ...r, findings: (r.findings ?? []).map((f) => ({ ...f, on: f.on && here[f.on.type].has(f.on.id) ? f.on : null })) })),
      })),
    });
  });
  api.post('/agents', async (req) => {
    const v = agentInput.parse(req.body), e = edit(db, `Added the agent ${v.name}`, (tx) => tx.insert(s.agent, row(tx, v)));
    return saved(e.label, e.editId, e.result);
  });
  api.put('/agents/:id', async (req) => {
    const a = target(req.params), v = agentInput.parse(req.body), e = edit(db, `Changed the agent ${v.name}`, (tx) => tx.update(s.agent, a.id, row(tx, v)));
    return saved(e.label, e.editId, a.id);
  });
  api.delete('/agents/:id', async (req) => {
    const a = target(req.params), e = edit(db, `Deleted the agent ${a.name}`, (tx) => { tx.removeWhere(s.agentRun, eq(s.agentRun.agentId, a.id)); tx.remove(s.agent, a.id); });
    return saved(e.label, e.editId);
  });
  api.post('/agents/:id/run', async (req) => { const a = target(req.params), r = await runAgent(db, a.id, deps); return saved(`${a.name}: ${r.summary}`); });
}
