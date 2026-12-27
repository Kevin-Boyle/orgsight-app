import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { accountView, homeView, personView, teamView } from '@orgsight/shared';
import { buildApp } from '../src/app.ts';
import { reset } from '../src/db/cli.ts';
import type { Db } from '../src/db/client.ts';
import { Store } from '../src/db/store.ts';
import { inMemory } from '../src/secrets.ts';

const dir = mkdtempSync(join(tmpdir(), 'orgsight-'));
const file = join(dir, 'test.db');
const host = '127.0.0.1:4310';
let store: Store;
let db: Db;
let app: Awaited<ReturnType<typeof buildApp>>;
const get = (url: string, headers: Record<string, string> = {}) => app.inject({ url, headers: { host, cookie: `orgsight_4310=${store.get('session')}`, ...headers } });

beforeAll(async () => { store = new Store(file); reset(store); db = store.sample!; app = await buildApp(store, { port: 4310, secrets: inMemory() }); });
afterAll(async () => { await app.close(); store.close(); rmSync(dir, { recursive: true }); });

describe('sample workspace', () => {
  it('has the counts on the drawn Home screen', async () => {
    const h = homeView.parse((await get('/api/v1/home')).json());
    expect(h.counts).toEqual({ accounts: 6, teams: 41, people: 388 });
    expect(Object.fromEntries(h.accounts.map((a) => [a.id, [a.teams, a.people]]))).toEqual({
      'kestrel-logistics': [9, 96], 'northgate-freight': [7, 71], 'alder-bank': [11, 120], 'juniper-health-systems': [6, 44], 'corvid-robotics': [5, 38], 'tessel-energy': [3, 19],
    });
    expect(h.review).toEqual({ total: 12, personMatches: 5, teamMerges: 4, conflicts: 3 });
    expect(h.oldRelationships).toHaveLength(3);
    expect(h.salesforce).toEqual({ ready: 7, conflicts: 1 });
  });
  it('gives every stated or inferred fact a quote that is in its saved page', () => {
    const n = (sql: string) => (db.sqlite.prepare(sql).get() as { n: number }).n;
    expect(n("select count(*) n from claim c where basis <> 'entered' and not exists (select 1 from evidence e where e.claim_id = c.id)")).toBe(0);
    expect(n('select count(*) n from evidence e join source_doc d on d.id = e.source_doc_id where e.quote_verified = 0 or instr(d.text, e.quote) = 0')).toBe(0);
  });
  it('fills 5 of 7 parts for Storage Platform and lists its gaps in order', async () => {
    const t = teamView.parse((await get('/api/v1/teams/kestrel-logistics-storage-platform')).json());
    expect(t.coverage.filter((c) => !c.met).map((c) => c.part)).toEqual(['lead', 'reporting']);
    expect(t.gaps.map((g) => g.part)).toEqual(['lead', 'members', 'reporting']);
    expect(t.members).toHaveLength(14);
    expect(t.pastMembers).toHaveLength(3);
  });
  it('can show every account, team and person', async () => {
    const ids = (t: string, where = '') => (db.sqlite.prepare(`select id from ${t} ${where}`).all() as { id: string }[]).map((r) => r.id);
    for (const id of ids('account')) accountView.parse((await get(`/api/v1/accounts/${id}`)).json());
    for (const id of ids('team', "where kind = 'team'")) teamView.parse((await get(`/api/v1/teams/${id}`)).json());
    for (const id of ids('person')) personView.parse((await get(`/api/v1/people/${id}`)).json());
  }, 60_000);
});

describe('security', () => {
  it.each([['another name', { host: 'evil.example:4310' }], ['another address', { host: '192.168.1.20:4310' }], ['another port', { host: '127.0.0.1:80' }], ['another origin', { origin: 'http://evil.example' }]])('refuses %s', async (_n, headers) => {
    const res = await get('/api/v1/home', headers);
    expect(res.statusCode).toBe(403);
    expect(res.body).not.toContain('Kestrel');
  });
  it('refuses the API without its own cookie, and hands the cookie out with the page only', async () => {
    expect((await get('/api/v1/home', { cookie: '' })).statusCode).toBe(401);
    expect((await get('/api/v1/home', { cookie: 'orgsight_4310=guess' })).statusCode).toBe(401);
    expect((await get('/health', { cookie: '' })).headers['set-cookie']).toBeUndefined();
    expect((await get('/', { cookie: '' })).headers['set-cookie']).toMatch(/HttpOnly; SameSite=Strict/);
  });
  it('accepts its own address and origin', async () => expect((await get('/api/v1/home', { origin: `http://${host}` })).statusCode).toBe(200));
  it('keeps the database readable by its owner only', () => expect(statSync(file).mode & 0o777).toBe(0o600));
  it('answers 404 in words for an unknown record', async () => {
    const res = await get('/api/v1/teams/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'This team is not in the workspace.' });
  });
});

describe('db:reset', () => {
  it('refuses once the sample was changed, unless forced', () => {
    db.sqlite.prepare("update claim set created_by = 'user' where id = (select id from claim limit 1)").run();
    expect(() => reset(store)).toThrow(/--force/);
    expect(() => reset(store, true)).not.toThrow();
  });
});
