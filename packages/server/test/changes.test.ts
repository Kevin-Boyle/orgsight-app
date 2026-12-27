import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { localNow } from '../src/domain/clock.ts';
import { inMemory } from '../src/secrets.ts';

let dir: string, store: Store, app: Awaited<ReturnType<typeof buildApp>>, a: string, ordering: string, billing: string;
const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers: { host: '127.0.0.1:4310', cookie: `orgsight_4310=${store.get('session')}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { payload: JSON.stringify(body) } : {}) });
  return { status: res.statusCode, body: res.json() };
};
const ok = async (...x: Parameters<typeof call>) => { const r = await call(...x); if (r.status !== 200) throw new Error(JSON.stringify(r)); return r.body; };
const feed = async (q = '') => (await ok('GET', `/changes${q}`)).changes as { id: string; type: string; text: string; at: string; fact: unknown; teamName: string | null }[];
const texts = async (q = '') => (await feed(q)).map((c) => `${c.type}: ${c.text}`);
const person = async (name: string, more = {}) => (await ok('POST', '/people', { accountId: a, name, ...more })).id as string;
const daysAgo = (n: number) => new Date(Date.parse(`${localNow().slice(0, 10)}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'orgsight-changes-')); store = new Store(join(dir, 'orgsight.db')); store.use('own');
  app = await buildApp(store, { port: 4310, secrets: inMemory() });
  a = (await ok('POST', '/accounts', { name: 'Larkfield Foods' })).id;
  ordering = (await ok('POST', `/accounts/${a}/teams`, { name: 'Ordering' })).id; billing = (await ok('POST', `/accounts/${a}/teams`, { name: 'Billing' })).id;
});
afterEach(async () => { await app.close(); store.close(); rmSync(dir, { recursive: true }); });

describe('what counts as a change', () => {
  it('does not report records you are only now writing down', async () => {
    await person('Una Reyes', { teamId: ordering, title: 'Director', startDate: '2019-04' });
    await person('Ivo Brandt', { teamId: ordering });
    await ok('POST', '/import', { kind: 'contacts', filename: 'c.csv', csv: 'Name,Account,Title,Team\nMara Lind,Larkfield Foods,Engineer,Search' });
    expect(await texts()).toEqual([]);
  });
  it('reports an arrival on its start date when that is recent, and not when it is in the future', async () => {
    await person('Una Reyes', { teamId: ordering, startDate: daysAgo(20) });
    await person('Ivo Brandt', { teamId: ordering, startDate: daysAgo(-20) });
    expect(await feed()).toMatchObject([{ type: 'arrival', text: 'Una Reyes joined Ordering at Larkfield', at: daysAgo(20) }]);
  });
  it('reports a move once, a departure once and a promotion', async () => {
    const p = await person('Una Reyes', { teamId: ordering, title: 'Engineer' });
    await ok('PATCH', `/people/${p}`, { teamId: billing });
    await ok('PATCH', `/people/${p}`, { title: 'Engineering Manager' });
    await ok('PATCH', `/people/${p}`, { title: 'Senior Engineer' });
    await ok('PATCH', `/people/${p}`, { left: true });
    expect((await texts()).reverse()).toEqual([
      'arrival: Una Reyes moved from Ordering to Billing at Larkfield', 'promotion: Una Reyes at Larkfield is now Engineering Manager, was Engineer', 'departure: Una Reyes left Billing at Larkfield',
    ]);
    expect((await feed('?type=promotion'))[0]!.fact).toBeNull();
  });
  it('reports a promotion found in an imported file, with the file as its source', async () => {
    const file = (title: string) => ({ kind: 'contacts', filename: 'c.csv', csv: `Name,Account,Title\nMara Lind,Larkfield Foods,${title}` });
    await ok('POST', '/import', file('Engineer')); await ok('POST', '/import/preview', file('Staff Engineer'));
    expect(await texts()).toEqual([]);
    await ok('POST', '/import', file('Staff Engineer'));
    expect(await feed()).toMatchObject([{ type: 'promotion', fact: { basis: 'stated' } }]);
  });
  it('reports a new name and a disbanded team, but not a change of capitals', async () => {
    await ok('PATCH', `/teams/${ordering}`, { name: 'ORDERING team' });
    expect(await texts()).toEqual([]);
    await ok('PATCH', `/teams/${ordering}`, { name: 'Checkout' });
    await ok('PATCH', `/teams/${billing}`, { status: 'disbanded' });
    expect((await texts()).sort()).toEqual(['may_be_disbanded: Billing at Larkfield was disbanded', 'renamed: ORDERING team at Larkfield is now Checkout']);
  });
});

describe('the feed', () => {
  it('goes away with an undo, and an item can be removed and brought back', async () => {
    const { editId } = await ok('PATCH', `/teams/${ordering}`, { name: 'Checkout' });
    const [c] = await feed(), gone = await ok('DELETE', `/changes/${c!.id}`);
    expect(await feed()).toEqual([]);
    expect((await call('DELETE', `/changes/${c!.id}`)).status).toBe(404);
    expect((await ok('GET', `/teams/${ordering}`)).changes).toEqual([]);
    await ok('POST', `/edits/${gone.editId}/undo`);
    expect(await feed()).toHaveLength(1);
    await ok('POST', `/edits/${editId}/undo`);
    expect(await feed()).toEqual([]);
  });
  it('filters by account, type and date', async () => {
    const b = (await ok('POST', '/accounts', { name: 'Ostler Mining' })).id;
    await ok('PATCH', `/teams/${ordering}`, { name: 'Checkout' });
    await person('Una Reyes', { startDate: daysAgo(40) });
    await ok('POST', '/people', { accountId: b, name: 'Ivo Brandt', startDate: daysAgo(3) });
    expect(await feed()).toHaveLength(3);
    expect(await feed(`?account=${b}`)).toHaveLength(1);
    expect(await feed(`?account=${a}&type=arrival`)).toHaveLength(1);
    expect(await feed('?days=30')).toHaveLength(2);
    expect(await feed(`?since=${daysAgo(2)}`)).toHaveLength(1);
    expect((await call('GET', '/changes?type=nonsense')).status).toBe(400);
  });
  it('forgets a deleted person', async () => {
    const p = await person('Una Reyes', { teamId: ordering, startDate: daysAgo(5) });
    await ok('DELETE', `/people/${p}`);
    expect(JSON.stringify(store.own.sqlite.prepare('select * from change_event').all())).not.toContain('Una');
  });
});
