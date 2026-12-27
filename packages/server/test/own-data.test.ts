import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { regionOf } from '@orgsight/shared';
import { buildApp } from '../src/app.ts';
import { backUp, listBackups, restore } from '../src/backup.ts';
import { openDb } from '../src/db/client.ts';
import { seed } from '../src/db/seed.ts';
import { samplePathFor, Store } from '../src/db/store.ts';
import { parseCsv, readDate } from '../src/domain/csv.ts';
import { rankLeads } from '../src/domain/leads.ts';
import { foldCompany, foldTeam, tidyWebsite } from '../src/domain/names.ts';
import { inMemory } from '../src/secrets.ts';

let dir: string, store: Store, app: Awaited<ReturnType<typeof buildApp>>;
const secrets = inMemory();
beforeEach(async () => { dir = mkdtempSync(join(tmpdir(), 'orgsight-own-')); store = new Store(join(dir, 'orgsight.db')); app = await buildApp(store, { port: 4310, secrets }); });
afterEach(async () => { await app.close(); store.close(); rmSync(dir, { recursive: true }); });

const call = async (method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', url: string, body?: unknown) => {
  const res = await app.inject({ method, url: `/api/v1${url}`, headers: { host: '127.0.0.1:4310', cookie: `orgsight_4310=${store.get('session')}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { payload: JSON.stringify(body) } : {}) });
  return { status: res.statusCode, body: res.json(), raw: res.body };
};
const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); if (r.status !== 200) throw new Error(`${a[0]} ${a[1]}: ${r.status} ${r.raw}`); return r.body; };
/** Every row of every table except the undo history. */
const dump = () => {
  const tables = (store.own.sqlite.prepare("select name from sqlite_master where type='table' and name not in ('edit_log','setting','__drizzle_migrations')").all() as { name: string }[]).map((t) => t.name).sort();
  return JSON.stringify(tables.map((t) => [t, store.own.sqlite.prepare(`select * from "${t}" order by id`).all()]));
};
const account = async (name = 'Larkfield Foods') => (await ok('POST', '/accounts', { name, ...(name === 'Larkfield Foods' ? { website: 'https://www.larkfield.example/about' } : {}) })).id as string;
const team = async (a: string, name = 'Ordering') => (await ok('POST', `/accounts/${a}/teams`, { name, group: 'Platform', function: 'Engineering' })).id as string;
const person = async (accountId: string, name: string, more = {}) => (await ok('POST', '/people', { accountId, name, ...more })).id as string;

describe('two workspaces', () => {
  it('starts empty and asks for a choice', async () => expect(await ok('GET', '/shell')).toMatchObject({ welcome: true, isSample: false, hasSample: false }));
  it('puts a new account in the user’s own workspace even while the sample is open', async () => {
    await ok('POST', '/workspace', { active: 'sample' });
    const r = await ok('POST', '/accounts', { name: 'Larkfield Foods' });
    expect(r.switched).toBe(true);
    expect((await ok('GET', '/home')).counts).toEqual({ accounts: 1, teams: 0, people: 0 });
    expect(store.sample!.sqlite.prepare("select count(*) n from account where name = 'Larkfield Foods'").get()).toEqual({ n: 0 });
  });
  it('removes the sample without touching the user’s records', async () => {
    await account(); await ok('POST', '/workspace', { active: 'sample' });
    const before = dump();
    await ok('DELETE', '/workspace/sample');
    expect(existsSync(samplePathFor(store.path))).toBe(false);
    expect(dump()).toBe(before);
    expect(await ok('GET', '/shell')).toMatchObject({ isSample: false, hasSample: false, welcome: false });
  });
  it('moves the first build’s file aside as the sample', () => {
    const path = join(dir, 'old.db'), old = openDb(path);
    old.sqlite.pragma('foreign_keys = OFF'); old.sqlite.transaction(() => seed(old))(); old.sqlite.close();
    const s = new Store(path);
    expect(s.active).toBe('sample');
    expect(s.own.sqlite.prepare('select count(*) n from account').get()).toEqual({ n: 0 });
    expect(s.sample!.sqlite.prepare('select count(*) n from account').get()).toEqual({ n: 6 });
    s.close();
  });
});

describe('every edit can be undone', () => {
  it('returns the database to exactly what it was', async () => {
    const a = await account(), t = await team(a), p = await person(a, 'Nadia Orlow', { title: 'Engineering Manager, Ordering', teamId: t, startDate: '2024-03' });
    await ok('POST', `/teams/${t}/items`, { kind: 'priority', text: 'Fewer late orders' });
    const claim = (await ok('GET', `/teams/${t}`)).priorities[0].fact.claimId;
    await ok('POST', `/teams/${t}/tools`, { name: 'Kafka', use: 'in_use' });
    const tool = (await ok('GET', `/teams/${t}`)).tools[0].id;
    const note = (await ok('POST', '/notes', { subjectType: 'person', subjectId: p, body: 'Met at a conference' })).id;
    const edits: [Parameters<typeof call>[0], string, unknown?][] = [
      ['POST', '/accounts', { name: 'Ostler Mining', parent: 'Ostler Group' }], ['PATCH', `/accounts/${a}`, { name: 'Larkfield', website: 'lf.example', headquarters: 'Austin, TX', leaderId: p }],
      ['POST', `/accounts/${a}/teams`, { name: 'Billing', group: 'New group', summary: 'Sends bills' }], ['PATCH', `/teams/${t}`, { name: 'Order Flow', status: 'unclear', group: null }],
      ['POST', '/people', { accountId: a, name: 'Omar Tiede', teamId: t, profileUrl: 'https://omar.example/me' }], ['PATCH', `/people/${p}`, { title: 'Director', teamId: null, left: true }],
      ['POST', `/teams/${t}/items`, { kind: 'responsibility', text: 'Order intake' }], ['POST', `/teams/${t}/tools`, { name: 'Kafka', use: 'being_replaced' }], ['DELETE', `/team-tools/${tool}`],
      ['POST', `/teams/${t}/relationship`, { relationship: 'active', sentiment: 'positive', openness: 'open', contactPersonId: p, note: 'Good call' }], ['POST', `/teams/${t}/lead`, { personId: p }],
      ['DELETE', `/notes/${note}`], ['POST', `/claims/${claim}/remove`], ['DELETE', `/teams/${t}`], ['DELETE', `/accounts/${a}`],
      ['POST', '/import', { kind: 'contacts', filename: 'c.csv', csv: 'Name,Account,Team,Title\nIvo Brandt,Larkfield Foods,Ordering,Staff Engineer\nUna Reyes,New Co,Search,Engineer' }],
    ];
    for (const [m, url, body] of edits) {
      const before = dump(), r = await ok(m, url, body);
      expect(dump(), url).not.toBe(before);
      await ok('POST', `/edits/${r.editId}/undo`);
      expect(dump(), `undo ${m} ${url}`).toBe(before);
      expect((await call('POST', `/edits/${r.editId}/undo`)).status).toBe(409);
    }
  });
  it('undoes a run of edits from last to first, and refuses to undo one that later edits depend on', async () => {
    const empty = dump();
    const a = await ok('POST', '/accounts', { name: 'Larkfield Foods' });
    const t = await ok('POST', `/accounts/${a.id}/teams`, { name: 'Ordering' });
    const p = await ok('POST', '/people', { accountId: a.id, name: 'Nadia Orlow', teamId: t.id });
    const refused = await call('POST', `/edits/${a.editId}/undo`);
    expect(refused).toMatchObject({ status: 409, body: { error: expect.stringContaining('later') } });
    for (const e of [p, t, a]) await ok('POST', `/edits/${e.editId}/undo`);
    expect(dump()).toBe(empty);
  });
  it('saves nothing when any part of a change is refused', async () => {
    const a = await account(), b = await account('Ostler Mining'), p = await person(b, 'Omar Tiede'), before = dump();
    expect((await call('PATCH', `/accounts/${a}`, { name: 'Changed', leaderId: p })).status).toBe(400);
    expect(dump()).toBe(before);
  });
});

describe('records', () => {
  it('writes an entered claim for each value and keeps the earlier one as history', async () => {
    const a = await account();
    await ok('PATCH', `/accounts/${a}`, { headquarters: 'Austin, TX' });
    await ok('PATCH', `/accounts/${a}`, { headquarters: 'Denver, CO' });
    expect(store.own.sqlite.prepare("select value, basis, status from claim where field = 'Headquarters' order by rowid").all()).toEqual([{ value: '"Austin, TX"', basis: 'entered', status: 'superseded' }, { value: '"Denver, CO"', basis: 'entered', status: 'active' }]);
    expect((await ok('GET', `/accounts/${a}`)).facts).toMatchObject([{ label: 'Headquarters', value: 'Denver, CO', fact: { basis: 'entered' } }]);
  });
  it('fills all seven parts of a team page by hand', async () => {
    const a = await account(), t = await team(a);
    const [lead] = await Promise.all(['Nadia Orlow', 'Omar Tiede', 'Una Reyes'].map((n) => person(a, n, { teamId: t })));
    await ok('PATCH', `/teams/${t}`, { summary: 'Takes orders.' });
    for (const text of ['Order intake', 'Order status']) await ok('POST', `/teams/${t}/items`, { kind: 'responsibility', text });
    await ok('POST', `/teams/${t}/items`, { kind: 'priority', text: 'Fewer late orders' });
    for (const name of ['Go', 'Kafka', 'Redis']) await ok('POST', `/teams/${t}/tools`, { name, use: 'in_use' });
    await ok('POST', `/teams/${t}/lead`, { personId: lead });
    await ok('POST', `/teams/${t}/relationship`, { relationship: 'none', sentiment: 'unknown', openness: 'unknown' });
    const v = await ok('GET', `/teams/${t}`);
    expect(v.coverage.every((c: { met: boolean }) => c.met)).toBe(true);
    expect((await ok('GET', '/home')).accounts[0].coveragePct).toBe(100);
    expect(v.leads).toMatchObject([{ name: 'Nadia Orlow', confirmed: true }]);
  });
  it('keeps every relationship entry as history', async () => {
    const t = await team(await account());
    for (const relationship of ['aware', 'active', 'customer']) await ok('POST', `/teams/${t}/relationship`, { relationship, sentiment: 'neutral', openness: 'open' });
    const v = await ok('GET', `/teams/${t}`);
    expect(v.relationship.relationship).toBe('customer');
    expect(v.relationshipHistory.map((h: { relationship: string }) => h.relationship)).toEqual(['active', 'aware']);
  });
  it('refuses duplicates and people from another account', async () => {
    const a = await account(), b = await account('Ostler Mining'), t = await team(a);
    expect((await call('POST', '/accounts', { name: 'larkfield foods inc.' })).status).toBe(409);
    expect((await call('POST', `/accounts/${a}/teams`, { name: 'The Ordering Team'.replace('The ', '') })).status).toBe(409);
    expect((await call('POST', '/people', { accountId: b, name: 'Omar Tiede', teamId: t })).status).toBe(400);
    await person(a, 'Una Reyes');
    expect((await call('POST', '/people', { accountId: a, name: 'Una  Reyes' })).body.code).toBe('same_name');
    expect((await call('POST', '/people', { accountId: a, name: 'Una Reyes', addAgain: true })).status).toBe(200);
  });
  it('ranks a title that names the team above a more senior title', () => {
    expect(rankLeads('Ordering', [{ id: 'dir', title: 'Director of Engineering' }, { id: 'mgr', title: 'Engineering Manager, Ordering' }, { id: 'eng', title: 'Software Engineer' }]).map((x) => x.id)).toEqual(['mgr', 'dir']);
  });
});

describe('facts from sources', () => {
  beforeEach(async () => { await ok('POST', '/workspace', { active: 'sample' }); });
  const SP = '/teams/kestrel-logistics-storage-platform';
  it('marks a fact wrong, takes it off the page and can bring it back', async () => {
    const v = await ok('GET', SP), r = await ok('POST', `/claims/${v.priorities[1].fact.claimId}/reject`);
    expect((await ok('GET', SP)).priorities).toHaveLength(v.priorities.length - 1);
    await ok('POST', `/edits/${r.editId}/undo`);
    expect(await ok('GET', SP)).toEqual(v);
  });
  it('confirming an inferred parent fills the reporting line', async () => {
    const claim = store.sample!.sqlite.prepare("select id from claim where subject_id = 'kestrel-logistics-storage-platform' and field = 'parent'").get() as { id: string };
    await ok('POST', `/claims/${claim.id}/confirm`);
    expect((await ok('GET', SP)).coverage.find((c: { part: string }) => c.part === 'reporting').met).toBe(true);
  });
  it('does not turn an untouched value into the user’s own', async () => {
    const v = await ok('GET', SP);
    const r = await ok('PATCH', SP, { name: v.name, function: v.function, status: v.status, summary: v.summary.text, group: v.parent.name });
    expect(r.editId).toBeNull();
  });
});

describe('CSV import', () => {
  const contacts = 'First Name,Last Name,Account Name,Title,Team,Mailing City,Mailing Country,Start Date\n"Nadia","Orlow","Larkfield Foods","Engineering Manager, Ordering",Ordering,Austin,United States,3/15/2024\nOmar,Tiede,Larkfield Foods,Staff Engineer,Ordering Team,Denver,USA,Mar 2023\nLena,Falk,Larkfield Foods,Engineer,Ordering,Berlin,Germany,\n,,Larkfield Foods,Engineer,,,,\n';
  const send = (csv: string, kind = 'contacts') => ({ kind, filename: 'list.csv', csv });
  it('previews exactly what it then does, and changes nothing before that', async () => {
    const before = dump(), v = await ok('POST', '/import/preview', send(contacts));
    expect(dump()).toBe(before);
    expect(v.mapping).toEqual({ firstName: 0, lastName: 1, account: 2, title: 3, team: 4, city: 5, country: 6, startDate: 7 });
    expect(v.preview).toMatchObject({ counts: { new: 2, changed: 0, same: 0, skipped: 2 }, made: { accounts: 1, teams: 1, people: 2 } });
    await ok('POST', '/import', send(contacts));
    expect((await ok('GET', '/home')).counts).toEqual({ accounts: 1, teams: 1, people: 2 });
    const t = (await ok('GET', '/teams')).teams[0], page = await ok('GET', `/teams/${t.id}`);
    expect(page.members.map((m: { name: string; since: string; fact: { basis: string } }) => [m.name, m.since, m.fact.basis])).toEqual([['Nadia Orlow', '2024-03-15', 'stated'], ['Omar Tiede', '2023-03', 'stated']]);
    expect(page.leads[0].name).toBe('Nadia Orlow');
  });
  it('does not keep anything about a person it skipped', async () => {
    await ok('POST', '/import', send(contacts));
    expect(dump()).not.toContain('Falk');
  });
  it('changes nothing the second time', async () => {
    await ok('POST', '/import', send(contacts));
    const before = dump(), r = await ok('POST', '/import', send(contacts));
    expect(r.editId).toBeNull();
    expect(dump()).toBe(before);
  });
  it('keeps an entered value when a later import disagrees, and says so first', async () => {
    await ok('POST', '/import', send(contacts));
    const p = (await ok('GET', '/people')).people.find((x: { name: string }) => x.name === 'Omar Tiede');
    await ok('PATCH', `/people/${p.id}`, { title: 'Principal Engineer' });
    const again = contacts.replace('Staff Engineer', 'Senior Engineer');
    const v = await ok('POST', '/import/preview', send(again));
    expect(v.preview.keptYours).toBe(1);
    expect(JSON.stringify(v.preview.rows)).toContain('your title stays “Principal Engineer”');
    await ok('POST', '/import', send(again));
    expect((await ok('GET', `/people/${p.id}`)).plainTitle).toBe('Principal Engineer');
  });
  it('updates a value the user has not entered', async () => {
    await ok('POST', '/import', send('Account Name,Website,Billing City\nLarkfield Foods,larkfield.example,Austin', 'accounts'));
    await ok('POST', '/import', send('Account Name,Website,Billing City\nLarkfield Foods Inc,https://www.larkfield.example,Denver', 'accounts'));
    const h = await ok('GET', '/accounts');
    expect(h.accounts).toHaveLength(1);
    expect((await ok('GET', `/accounts/${h.accounts[0].id}`)).facts).toMatchObject([{ label: 'Headquarters', value: 'Denver', fact: { basis: 'stated' } }]);
  });
  it('asks for a column it needs', async () => {
    const v = await ok('POST', '/import/preview', send('Full name,Title\nNadia Orlow,Engineer'));
    expect(v).toMatchObject({ missing: ['Account'], preview: null });
    expect((await call('POST', '/import', send('Full name,Title\nNadia Orlow,Engineer'))).status).toBe(400);
  });
  it('reads quotes, line breaks, semicolons and dates', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, ""y""","two\nlines"\r\n\r\n')).toEqual([['a', 'b'], ['x, "y"', 'two\nlines']]);
    expect(parseCsv('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']]);
    expect(['2024', '2024-3', '3/15/2024', '25/12/2023', 'March 2024', 'Mar 5, 2024', '13/13/2024', 'soon'].map(readDate)).toEqual(['2024', '2024-03', '2024-03-15', '2023-12-25', '2024-03', '2024-03-05', null, null]);
  });
});

describe('privacy', () => {
  it('deletes a person everywhere, keeps only a coded marker and does not collect them again', async () => {
    await ok('POST', '/import', { kind: 'contacts', filename: 'l.csv', csv: 'Name,Account,Team,Title,LinkedIn\nNadia Orlow,Larkfield Foods,Ordering,Engineering Manager,https://www.linkedin.com/in/nadia-orlow-example\nOmar Tiede,Larkfield Foods,Ordering,Engineer,' });
    const p = (await ok('GET', '/people')).people.find((x: { name: string }) => x.name === 'Nadia Orlow'), t = (await ok('GET', '/teams')).teams[0];
    await ok('POST', `/teams/${t.id}/lead`, { personId: p.id });
    await ok('POST', `/teams/${t.id}/relationship`, { relationship: 'aware', sentiment: 'neutral', openness: 'open', contactPersonId: p.id, note: 'Nadia Orlow is keen' });
    await ok('POST', '/notes', { subjectType: 'person', subjectId: p.id, body: 'Likes tea' });
    const held = await ok('GET', `/people/${p.id}/export`);
    expect(held).toMatchObject({ person: { name: 'Nadia Orlow' }, notes: [{ body: 'Likes tea' }], memberships: [{ team: 'Ordering' }] });
    await ok('GET', '/search?q=nadia');
    await ok('DELETE', `/people/${p.id}`);
    for (const f of [store.path, `${store.path}-wal`]) if (existsSync(f)) { const raw = readFileSync(f, 'latin1'); for (const s of ['Orlow', 'nadia-orlow', 'Likes tea', p.id]) expect(raw.includes(s), `${s} in ${f}`).toBe(false); }
    expect(store.own.sqlite.prepare('select count(*) n from tombstone').get()).toEqual({ n: 1 });
    expect((await ok('GET', '/search?q=nadia')).hits).toEqual([]);
    expect((await ok('GET', `/teams/${t.id}`)).members).toMatchObject([{ name: 'Omar Tiede' }]);
    const v = await ok('POST', '/import/preview', { kind: 'contacts', filename: 'l.csv', csv: 'Name,Account\nnadia orlow,"Larkfield Foods, Inc."' });
    expect(v.preview.rows[0]).toMatchObject({ action: 'skipped', detail: 'You deleted this person before' });
    const a = (await ok('GET', '/accounts')).accounts[0].id;
    expect((await call('POST', '/people', { accountId: a, name: 'Nadia Orlow' })).body.code).toBe('deleted_before');
  });
  it('refuses people in excluded regions until the user changes the setting', async () => {
    const a = await account();
    expect((await call('POST', '/people', { accountId: a, name: 'Lena Falk', location: 'Berlin, Germany' })).status).toBe(422);
    await ok('PATCH', '/settings', { excludedRegions: ['uk'] });
    expect((await call('POST', '/people', { accountId: a, name: 'Lena Falk', location: 'Berlin, Germany' })).status).toBe(200);
  });
  it.each([['Berlin', 'eu_eea'], ['Greater London, England, United Kingdom', 'uk'], ['Zürich, Switzerland', 'ch'], ['Dublin, OH', null], ['Paris, Texas', null], ['London, Ontario, Canada', null], ['Cambridge, Massachusetts, United States', null], ['Reston, VA', null], ['Greater Paris Metropolitan Region', 'eu_eea'], [null, null]])('places %s', (l, r) => expect(regionOf(l)).toBe(r));
});

describe('search', () => {
  it('finds any record by the start of any word, across accents, and follows edits', async () => {
    const a = await account(), t = await team(a); await person(a, 'Zoë Lindqvist', { title: 'Data Engineer', teamId: t });
    await ok('POST', `/teams/${t}/tools`, { name: 'FoundationDB', use: 'in_use' });
    const kinds = async (q: string) => (await ok('GET', `/search?q=${encodeURIComponent(q)}`)).hits.map((h: { kind: string }) => h.kind);
    expect(await kinds('lark')).toEqual(['account', 'team', 'person']);
    expect(await kinds('zoe lin')).toEqual(['person']);
    expect(await kinds('found')).toEqual(['tool']);
    expect(await kinds('"* OR')).toEqual(['team']);
    await ok('PATCH', `/teams/${t}`, { name: 'Checkout' });
    expect(await kinds('checkout')).toEqual(['team']);
    expect(await kinds('ordering')).toEqual(['team']);
  });
});

describe('keys, backups and names', () => {
  it('never returns the Claude key and never writes it to the database', async () => {
    const key = `sk-ant-${'x'.repeat(40)}`;
    expect((await call('PUT', '/settings/claude-key', { key: 'hello' })).status).toBe(400);
    await ok('PUT', '/settings/claude-key', { key });
    const v = await call('GET', '/settings');
    expect(v.body.hasClaudeKey).toBe(true);
    expect(v.raw + dump() + JSON.stringify(store.own.sqlite.prepare('select * from setting').all())).not.toContain(key);
  });
  it('writes an encrypted backup that restores', async () => {
    await account();
    const before = dump(), file = await backUp(store, secrets);
    expect(readFileSync(file, 'latin1')).not.toContain('Larkfield');
    await ok('POST', '/accounts', { name: 'Ostler Mining' });
    store.close();
    await restore(store.path, listBackups(store)[0]!.name, secrets);
    store = new Store(store.path);
    expect(dump()).toBe(before);
  });
  it('folds names', () => {
    expect([foldTeam('Storage Eng'), foldTeam('Storage Engineering Team'), foldTeam('Team')]).toEqual(['storage engineering', 'storage engineering', 'team']);
    expect(foldCompany('The Larkfield Co., Inc.')).toBe('larkfield');
    expect(tidyWebsite('HTTPS://www.Example.com/a?b')).toBe('example.com');
  });
});
