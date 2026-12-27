import type { FastifyInstance, FastifyReply } from 'fastify';
import { eq } from 'drizzle-orm';
import {
  accountInput, accountPatch, newTokenView, tokenInput, tokensView, briefQuery, briefView, changesQuery, changesView, accountsView, accountView, docView, editsView, evidenceView, groupPatch, homeView, idParams, importInput, importView, itemInput, keyInput, leadInput, linkInput, noteInput, optionsView, peopleView, personInput, personPatch,
  personView, savedView, searchView, settingsInput, settingsView, shellView, teamInput, teamPatch, teamsView, teamView, toolInput, relationshipInput, workspaceInput, type Region, type SavedView,
} from '@orgsight/shared';
import { z, ZodError, type ZodType } from 'zod';
import { RETENTION_DAYS } from '../agents/run.ts';
import { backUp, backupFolder, listBackups } from '../backup.ts';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import type { Store } from '../db/store.ts';
import { accountBrief, teamBrief } from '../domain/brief.ts';
import { clock } from '../domain/clock.ts';
import { edit, notHere, recentEdits, Refusal, rehearse, undo, type Edited } from '../domain/edit.ts';
import { type ImportResult, missingFields, readFile, runImport } from '../domain/importer.ts';
import { EXPORTS } from '../domain/export.ts';
import { exportPerson, forgetPerson } from '../domain/privacy.ts';
import * as r from '../domain/records.ts';
import { search } from '../domain/search.ts';
import * as views from '../domain/views.ts';
import { createToken, listTokens, removeToken } from '../tokens.ts';
import { CLAUDE_KEY, type Secrets } from '../secrets.ts';

export const DEFAULT_EXCLUDED: Region[] = ['eu_eea', 'uk', 'ch'];
const monthCap = (db: Db) => db.select().from(s.budget).where(eq(s.budget.scope, 'month')).get();

export function registerApi(api: FastifyInstance, store: Store, secrets: Secrets) {
  api.setErrorHandler((err, _req, reply) => {
    if (err instanceof Refusal) return reply.code(err.status).send({ error: err.message, code: err.code });
    if (err instanceof ZodError) return reply.code(400).send({ error: err.issues[0]?.message ?? 'Something in this form is not right.' });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: status === 413 ? 'This file is too large. Split it and import the parts.' : 'The app could not read this request.' });
    console.error(err);
    reply.code(500).send({ error: 'Something went wrong. Nothing was changed.' });
  });
  const idOf = (params: unknown, what: string) => { const p = idParams.safeParse(params); if (!p.success) throw notHere(what); return p.data.id; };
  const page = <T>(path: string, schema: ZodType<T>, build: () => T | Promise<T>) => api.get(path, async () => schema.parse(await build()));
  const record = <T>(path: string, schema: ZodType<T>, what: string, build: (id: string) => T | null) =>
    api.get(path, async (req) => { const found = build(idOf(req.params, what)); if (!found) throw notHere(what); return schema.parse(found); });
  const excluded = () => store.get<Region[]>('excluded_regions') ?? DEFAULT_EXCLUDED;

  // ------------------------------------------------------------ reading
  page('/shell', shellView, () => views.shell(store.db, { welcome: store.active === null, hasSample: !!store.sample }));
  page('/home', homeView, () => views.home(store.db));
  page('/accounts', accountsView, () => { const h = views.home(store.db); return { now: h.now, accounts: h.accounts }; });
  page('/teams', teamsView, () => ({ now: clock(store.db).now, teams: views.teamRows(store.db) }));
  page('/people', peopleView, () => ({ now: clock(store.db).now, people: views.peopleRows(store.db) }));
  record('/accounts/:id', accountView, 'account', (id) => views.account(store.db, id));
  record('/teams/:id', teamView, 'team', (id) => views.team(store.db, id));
  record('/people/:id', personView, 'person', (id) => views.person(store.db, id));
  for (const [path, what, build] of [['/teams/:id/brief', 'team', teamBrief], ['/accounts/:id/brief', 'account', accountBrief]] as const)
    api.get(path, async (req) => { const b = build(store.db, idOf(req.params, what), briefQuery.parse(req.query).mine === 'yes'); if (!b) throw notHere(what); return briefView.parse(b); });
  record('/claims/:id/evidence', evidenceView, 'fact', (id) => views.evidence(store.db, id));
  record('/docs/:id', docView, 'page', (id) => views.savedPage(store.db, id));
  api.get('/options', async (req) => optionsView.parse(views.options(store.db, z.object({ account: z.string().max(120).optional() }).parse(req.query).account)));
  api.get('/changes', async (req) => changesView.parse(views.changes(store.db, changesQuery.parse(req.query))));
  api.get('/search', async (req) => searchView.parse({ hits: search(store.db, z.object({ q: z.string().max(200) }).parse(req.query).q) }));
  page('/edits', editsView, () => ({ edits: recentEdits(store.db) }));
  api.get('/people/:id/export', async (req, reply: FastifyReply) => {
    const id = idOf(req.params, 'person'), data = exportPerson(store.db, id);
    return reply.header('content-disposition', `attachment; filename="person-${id.slice(0, 40)}.json"`).type('application/json').send(JSON.stringify(data, null, 2));
  });

  // ------------------------------------------------------------ changing
  const saved = (message: string, e: Partial<Edited<unknown>> & { id?: string | null } = {}, switched = false): SavedView =>
    savedView.parse({ message, editId: e.editId ?? null, id: e.id ?? (typeof e.result === 'string' ? e.result : null), switched });
  /** One route that makes one change. The words it returns are what the user sees and what Recent changes lists. */
  const change = <I, T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, input: ZodType<I> | null, label: string | ((x: T) => string), run: (tx: Parameters<Parameters<typeof edit>[2]>[0], id: string, body: I) => T, words: { what: string; own?: boolean; id?: (x: T) => string | null }) =>
    api.route({ method, url: path, handler: async (req) => {
      const id = path.includes(':id') ? idOf(req.params, words.what) : '';
      const body = input ? input.parse(req.body) : (undefined as I);
      // A new account is always the user's own. It never goes into the sample.
      const switched = !!words.own && store.active !== 'own', db = words.own ? store.own : store.db;
      const e = edit(db, label, (tx) => run(tx, id, body));
      if (switched) store.use('own');
      return saved(e.label, { ...e, id: words.id ? words.id(e.result) : null }, switched);
    } });
  const idAndName = <T extends 'account' | 'team' | 'person'>(tx: Parameters<Parameters<typeof edit>[2]>[0], what: T, id: string) => ({ id, name: r.one[what](tx, id).name });
  type Named = { id: string; name: string };
  const theId = (x: Named) => x.id;

  change('POST', '/accounts', accountInput, (x: Named) => `Added ${x.name}`, (tx, _id, v) => idAndName(tx, 'account', r.addAccount(tx, v)), { what: 'account', own: true, id: theId });
  change('PATCH', '/accounts/:id', accountPatch, (x: Named) => `Changed ${x.name}`, (tx, id, v) => { r.changeAccount(tx, id, v); return idAndName(tx, 'account', id); }, { what: 'account', id: theId });
  change('DELETE', '/accounts/:id', null, (name: string) => `Deleted ${name}`, (tx, id) => r.deleteAccount(tx, id), { what: 'account' });
  change('POST', '/accounts/:id/teams', teamInput, (x: Named) => `Added ${x.name}`, (tx, id, v) => idAndName(tx, 'team', r.addTeam(tx, id, v)), { what: 'account', id: theId });
  change('PATCH', '/teams/:id', teamPatch, (x: Named) => `Changed ${x.name}`, (tx, id, v) => { r.changeTeam(tx, id, v); return idAndName(tx, 'team', id); }, { what: 'team', id: theId });
  change('PATCH', '/groups/:id', groupPatch, (x: Named) => `Changed ${x.name}`, (tx, id, v) => { r.changeGroup(tx, id, v); return idAndName(tx, 'team', id); }, { what: 'group', id: theId });
  change('DELETE', '/teams/:id', null, (name: string) => `Deleted ${name}`, (tx, id) => r.deleteTeam(tx, id), { what: 'team' });
  change('POST', '/people', personInput, (x: Named) => `Added ${x.name}`, (tx, _id, v) => idAndName(tx, 'person', r.addPerson(tx, v, excluded())), { what: 'person', id: theId });
  change('PATCH', '/people/:id', personPatch, (x: Named) => `Changed ${x.name}`, (tx, id, v) => { r.changePerson(tx, id, v, excluded()); return idAndName(tx, 'person', id); }, { what: 'person', id: theId });
  change('POST', '/people/:id/links', linkInput, 'Added a profile link', (tx, id, v) => r.addLink(tx, id, v), { what: 'person' });
  change('POST', '/teams/:id/items', itemInput, 'Added to the team page', (tx, id, v) => r.addItem(tx, id, v), { what: 'team' });
  change('POST', '/teams/:id/tools', toolInput, (name: string) => `Saved ${name}`, (tx, id, v) => r.setTool(tx, id, v), { what: 'team' });
  change('DELETE', '/team-tools/:id', null, 'Removed the tool', (tx, id) => r.removeTool(tx, id), { what: 'tool' });
  change('POST', '/teams/:id/relationship', relationshipInput, (t: string) => `Saved where you stand. ${t}`, (tx, id, v) => r.setRelationship(tx, id, v), { what: 'team' });
  change('POST', '/teams/:id/lead', leadInput, 'Saved the lead', (tx, id, v) => r.setLead(tx, id, v.personId), { what: 'team' });
  change('POST', '/notes', noteInput, 'Added a note', (tx, _id, v) => r.addNote(tx, v), { what: 'note' });
  change('DELETE', '/notes/:id', null, 'Deleted the note', (tx, id) => { if (!tx.db.select().from(s.note).where(eq(s.note.id, id)).get()) throw notHere('note'); tx.remove(s.note, id); }, { what: 'note' });
  change('POST', '/claims/:id/confirm', null, 'Confirmed. It is now your entry', (tx, id) => r.confirm(tx, id), { what: 'fact' });
  change('POST', '/claims/:id/reject', null, 'Marked wrong. The same source will not bring it back', (tx, id) => r.reject(tx, id), { what: 'fact' });
  change('POST', '/claims/:id/remove', null, 'Removed your entry', (tx, id) => r.reject(tx, id), { what: 'fact' });

  // Deleting a person is final, so it is not an undoable edit.
  api.delete('/people/:id', async (req) => { const name = forgetPerson(store.db, idOf(req.params, 'person')); return saved(`Deleted ${name} everywhere`); });
  api.delete('/changes/:id', async (req) => {
    const id = idOf(req.params, 'change'), there = store.db.select().from(s.changeEvent).where(eq(s.changeEvent.id, id)).get();
    if (!there || there.hiddenAt) throw notHere('change');
    const e = edit(store.db, `Removed from Changes: ${there.shortText}`, (tx) => tx.update(s.changeEvent, id, { hiddenAt: tx.now }));
    return saved(e.label, e);
  });
  api.post('/edits/:id/undo', async (req) => saved(`Undone: ${undo(store.db, idOf(req.params, 'change'))}`));

  // -------------------------------------------------------------- import
  const big = { bodyLimit: 20_000_000 };
  api.post('/import/preview', big, async (req) => {
    const input = importInput.parse(req.body), { header, body, mapping } = readFile(input), missing = missingFields(input.kind, mapping);
    const preview = missing.length ? null : rehearse(store.own, (tx) => runImport(tx, { ...input, mapping }, excluded()));
    const order = { skipped: 0, changed: 1, new: 2, same: 3 };
    return importView.parse({ header, mapping, examples: body.slice(0, 3), rowCount: body.length, missing, preview: preview && { ...preview, rows: preview.rows.sort((a, b) => order[a.action] - order[b.action] || a.line - b.line).slice(0, 200) } });
  });
  api.post('/import', big, async (req) => {
    const input = importInput.parse(req.body), switched = store.active !== 'own';
    const e = edit(store.own, (x: ImportResult) => `Imported ${input.filename || 'a file'}: ${x.counts.new} new, ${x.counts.changed} changed`, (tx) => runImport(tx, input, excluded()), 'import');
    if (switched) store.use('own');
    return saved(e.label, { editId: e.editId }, switched);
  });

  // ------------------------------------------------ settings, workspaces
  page('/settings', settingsView, async () => {
    const n = (t: string) => (store.own.sqlite.prepare(`select count(*) n from ${t}`).get() as { n: number }).n;
    return {
      monthlyCapUsd: monthCap(store.own)?.monthlyCapUsd ?? 0, excludedRegions: excluded(), hasClaudeKey: await secrets.has(CLAUDE_KEY), retentionDays: RETENTION_DAYS, dataFile: store.path,
      workspace: store.active ?? 'own', hasSample: !!store.sample, own: { accounts: n('account'), teams: n("team where kind = 'team'"), people: n('person where current = 1') }, backups: listBackups(store), backupFolder: backupFolder(store),
    };
  });
  api.patch('/settings', async (req) => {
    const v = settingsInput.parse(req.body);
    if (v.excludedRegions) store.set('excluded_regions', v.excludedRegions);
    if (v.monthlyCapUsd !== undefined) {
      const { now, workspaceId } = clock(store.own), row = monthCap(store.own);
      if (row) store.own.update(s.budget).set({ monthlyCapUsd: v.monthlyCapUsd, updatedAt: now }).where(eq(s.budget.id, row.id)).run();
      else store.own.insert(s.budget).values({ id: 'budget-month', workspaceId, createdAt: now, updatedAt: now, scope: 'month', monthlyCapUsd: v.monthlyCapUsd }).run();
    }
    return saved('Settings saved');
  });
  api.put('/settings/claude-key', async (req) => { await secrets.set(CLAUDE_KEY, keyInput.parse(req.body).key); return saved('Key saved in the Mac Keychain'); });
  api.delete('/settings/claude-key', async () => { await secrets.remove(CLAUDE_KEY); return saved('Key removed from the Mac Keychain'); });
  page('/tokens', tokensView, () => ({ tokens: listTokens(store) }));
  api.post('/tokens', async (req) => { const v = tokenInput.parse(req.body); return newTokenView.parse({ token: createToken(store, v.label, v.scope) }); });
  api.delete('/tokens/:id', async (req) => { if (!removeToken(store, idOf(req.params, 'access key'))) throw notHere('access key'); return saved('Access key removed. The program that used it can no longer connect.'); });
  api.get('/export/:kind', async (req, reply: FastifyReply) => {
    const { kind } = z.object({ kind: z.enum(['accounts', 'teams', 'people']) }).parse(req.params);
    return reply.type('text/csv; charset=utf-8').header('content-disposition', `attachment; filename="orgsight-${kind}.csv"`).send(EXPORTS[kind](store.db));
  });
  api.post('/backups', async () => { await backUp(store, secrets); return saved('Backup saved'); });
  api.post('/workspace', async (req) => { const { active } = workspaceInput.parse(req.body); store.use(active); return saved(active === 'own' ? 'This is your own workspace' : 'This is the sample workspace'); });
  api.delete('/workspace/sample', async () => { store.use('own'); store.removeSample(); return saved('Sample data removed'); });
}
