import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { Store } from '../src/db/store.ts';
import { inMemory } from '../src/secrets.ts';
import { createToken, listTokens, removeToken } from '../src/tokens.ts';

let dir: string, store: Store, app: Awaited<ReturnType<typeof buildApp>>, read: string, write: string;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'orgsight-access-')); store = new Store(join(dir, 'orgsight.db')); store.use('sample');
  app = await buildApp(store, { port: 4310, secrets: inMemory() });
  read = createToken(store, 'Reader', 'read'); write = createToken(store, 'Writer', 'read_write');
});
afterEach(async () => { await app.close(); store.close(); rmSync(dir, { recursive: true }); });
const call = async (token: string | null, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, body?: unknown, headers = {}) => {
  const res = await app.inject({ method, url, headers: { host: '127.0.0.1:4310', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { payload: JSON.stringify(body) } : {}) });
  return { status: res.statusCode, raw: res.body, json: () => res.json() };
};
const TEAM = 'kestrel-logistics-storage-platform';

describe('access keys', () => {
  it('lets a read key read and never write', async () => {
    expect((await call(read, 'GET', '/api/v1/teams')).status).toBe(200);
    const before = store.db.sqlite.prepare('select total_changes() n').get();
    for (const [m, u, b] of [['POST', '/api/v1/accounts', { name: 'X' }], ['PATCH', `/api/v1/teams/${TEAM}`, { name: 'X' }], ['DELETE', `/api/v1/teams/${TEAM}`], ['POST', '/api/v1/people', {}], ['DELETE', '/api/v1/people/priya-raman'], ['POST', '/api/v1/import', {}], ['POST', '/api/v1/agents/x/run']] as const)
      expect((await call(read, m, u, b)).status).toBe(403);
    expect(store.db.sqlite.prepare('select total_changes() n').get()).toEqual(before);
  });
  it('lets a write key change records but not settings, keys, undo or the workspace', async () => {
    expect((await call(write, 'PATCH', `/api/v1/teams/${TEAM}`, { name: 'Storage' })).status).toBe(200);
    for (const [m, u] of [['GET', '/api/v1/settings'], ['PATCH', '/api/v1/settings'], ['PUT', '/api/v1/settings/claude-key'], ['GET', '/api/v1/tokens'], ['POST', '/api/v1/tokens'], ['GET', '/api/v1/%74okens'], ['POST', '/api/v1/workspace'], ['DELETE', '/api/v1/workspace/sample'], ['GET', '/api/v1/edits'], ['POST', '/api/v1/backups']] as const)
      expect([u, (await call(write, m, u)).status]).toEqual([u, 403]);
  });
  it('refuses a missing, wrong or removed key, and a key sent from a web page elsewhere', async () => {
    expect((await call(null, 'GET', '/api/v1/teams')).status).toBe(401);
    expect((await call(`orgsight_${'a'.repeat(43)}`, 'GET', '/api/v1/teams')).status).toBe(401);
    expect((await call(read, 'GET', '/api/v1/teams', undefined, { origin: 'https://evil.example' })).status).toBe(403);
    removeToken(store, listTokens(store)[0]!.id);
    expect([(await call(read, 'GET', '/api/v1/teams')).status, (await call(write, 'GET', '/api/v1/teams')).status]).toContain(401);
  });
  it('stores only a hash', () => expect(JSON.stringify(store.own.sqlite.prepare('select * from api_token').all())).not.toContain(read));
});

describe('the Claude connection', () => {
  const rpc = async (method: string, params?: unknown, token: string | null = read) => call(token, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method, params });
  const tool = async (name: string, args = {}) => (await rpc('tools/call', { name, arguments: args })).json().result;
  it('needs a key, and the page’s own cookie is not enough', async () => {
    expect((await rpc('ping', {}, null)).status).toBe(401);
    expect((await call(null, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }, { cookie: `orgsight_4310=${store.get('session')}` })).status).toBe(401);
    expect((await call(null, 'POST', '/mcp?x=1', { jsonrpc: '2.0', id: 1, method: 'ping' })).status).toBe(401);
  });
  it('introduces itself and lists tools that only read', async () => {
    expect((await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } })).json().result).toMatchObject({ protocolVersion: '2025-03-26', serverInfo: { name: 'orgsight' } });
    expect((await call(read, 'POST', '/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
    const { tools } = (await rpc('tools/list')).json().result;
    expect(tools).toHaveLength(7);
    for (const t of tools) { expect(t.annotations.readOnlyHint).toBe(true); expect(t.inputSchema.type).toBe('object'); }
  });
  it('answers from the open workspace, says when that is the sample, and changes nothing', async () => {
    const count = () => store.sample!.sqlite.prepare('select (select count(*) from claim) + (select count(*) from edit_log) n').get();
    const before = count(), hit = await tool('search', { query: 'storage pl' });
    expect(hit.content[0].text).toMatch(/sample open.*\n.*kestrel-logistics-storage-platform/);
    for (const [n, a] of [['list_accounts', {}], ['get_account', { id: 'kestrel-logistics' }], ['get_team', { id: TEAM }], ['get_person', { id: 'priya-raman' }], ['list_changes', { days: 30 }], ['get_brief', { id: TEAM, kind: 'team' }]] as const) expect([n, (await tool(n, a)).isError]).toEqual([n, false]);
    expect(count()).toEqual(before);
  });
  it('explains a wrong id, input, tool or method', async () => {
    expect(await tool('get_team', { id: 'nope' })).toMatchObject({ isError: true });
    expect(await tool('get_team', {})).toMatchObject({ isError: true });
    expect((await rpc('tools/call', { name: 'constructor' })).json().error.code).toBe(-32602);
    expect((await rpc('resources/list')).json().error.code).toBe(-32601);
  });
});

it('exports CSV that a spreadsheet will not run as a formula', async () => {
  await call(write, 'PATCH', `/api/v1/teams/${TEAM}`, { name: '=HYPERLINK("http://evil.example","x")' });
  const { status, raw } = await call(read, 'GET', '/api/v1/export/teams');
  expect(status).toBe(200);
  expect(raw).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")",Kestrel Logistics`);
  for (const k of ['accounts', 'people']) expect((await call(read, 'GET', `/api/v1/export/${k}`)).status).toBe(200);
});
