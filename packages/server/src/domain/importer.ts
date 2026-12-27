import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { IMPORT_FIELDS, type ImportInput, type ImportKind, type Region } from '@orgsight/shared';
import * as s from '../db/schema.ts';
import { parseCsv, readDate } from './csv.ts';
import { Refusal, type Tx } from './edit.ts';
import { loadClaims, winner } from './facts.ts';
import { rerank } from './leads.ts';
import { foldName, shortName, tidyWebsite } from './names.ts';
import { tombstoneFor } from './privacy.ts';
import { cite, findAccount, findTeam, join, linkKind, newTeam, one, peopleNamed, regionRefusal } from './records.ts';

export const MAX_ROWS = 5000;
const ALSO: Record<string, string[]> = {
  'accounts.name': ['account', 'company', 'company name', 'name', 'organization', 'organisation'], 'accounts.website': ['url', 'domain', 'web site', 'company domain', 'company website'],
  'accounts.parent': ['parent', 'parent account', 'parent account name'], 'accounts.headquarters': ['hq', 'billing city', 'city', 'location'], 'accounts.size': ['engineers', 'engineering headcount'], 'accounts.owner': ['account owner', 'rep', 'owner name'],
  'contacts.name': ['name', 'contact', 'contact name'], 'contacts.firstName': ['first', 'given name'], 'contacts.lastName': ['last', 'surname', 'family name'], 'contacts.account': ['account name', 'company', 'company name', 'employer', 'organization', 'organisation'],
  'contacts.title': ['job title', 'position', 'role'], 'contacts.team': ['team name', 'department', 'group'], 'contacts.startDate': ['started', 'joined', 'start'],
  'contacts.city': ['city', 'location', 'mailing city', 'region'], 'contacts.country': ['mailing country', 'country code'], 'contacts.profileUrl': ['linkedin', 'linkedin url', 'linkedin profile', 'profile url', 'profile'],
};
export function guess(kind: ImportKind, header: string[]): Record<string, number> {
  const heads = header.map(foldName), out: Record<string, number> = {};
  for (const [field, label] of Object.entries(IMPORT_FIELDS[kind])) {
    for (const want of [foldName(label), ...(ALSO[`${kind}.${field}`] ?? [])]) {
      const i = heads.findIndex((h, n) => h === want && !Object.values(out).includes(n));
      if (i >= 0) { out[field] = i; break; }
    }
  }
  return out;
}

export type RowAction = 'new' | 'changed' | 'same' | 'skipped';
export interface ImportRow { line: number; name: string; action: RowAction; detail: string }
export interface ImportResult { counts: Record<RowAction, number>; made: { accounts: number; teams: number; people: number }; rows: ImportRow[]; keptYours: number }

const WORD: Record<string, string> = { Parent: 'parent', Headquarters: 'headquarters', 'Engineering size': 'engineering size' };

export function readFile(input: ImportInput) {
  const rows = parseCsv(input.csv), header = rows[0] ?? [];
  if (rows.length < 2) throw new Refusal('This file has no rows under its header.');
  if (rows.length - 1 > MAX_ROWS) throw new Refusal(`This file has ${rows.length - 1} rows. Import at most ${MAX_ROWS} at a time.`);
  return { header, body: rows.slice(1), mapping: input.mapping ?? guess(input.kind, header) };
}
export const missingFields = (kind: ImportKind, mapping: Record<string, number>) => {
  if (kind === 'accounts') return mapping.name === undefined ? ['Account name'] : [];
  return [...(mapping.name === undefined && (mapping.firstName === undefined || mapping.lastName === undefined) ? ['Full name, or First name and Last name'] : []), ...(mapping.account === undefined ? ['Account'] : [])];
};

/**
 * Reads a file into the workspace. The preview runs this same code and discards the result, so it cannot differ from the import.
 * Values from a file are stated facts with the row as their quote. The user's own entries stay on top.
 */
export function runImport(tx: Tx, input: ImportInput, excluded: Region[]): ImportResult {
  const { header, body, mapping } = readFile(input);
  const missing = missingFields(input.kind, mapping);
  if (missing.length) throw new Refusal(`Choose the column for: ${missing.join('; ')}.`);
  const known = Object.keys(IMPORT_FIELDS[input.kind]);
  const used = [...new Set(Object.entries(mapping).filter(([k, i]) => known.includes(k) && i < header.length).map(([, i]) => i))].sort((a, b) => a - b);
  const quoteOf = (r: string[], only?: (number | undefined)[]) => used.filter((i) => r[i] && (!only || only.includes(i))).map((i) => `${header[i]}: ${r[i]}`).join('; ');
  const out: ImportResult = { counts: { new: 0, changed: 0, same: 0, skipped: 0 }, made: { accounts: 0, teams: 0, people: 0 }, rows: [], keptYours: 0 };

  // Only the columns that were mapped, and only rows that are kept, go into the saved copy.
  const docId = tx.insert(s.sourceDoc, { source: 'csv', title: input.filename || 'Imported file', fetchedAt: tx.now, contentHash: createHash('sha256').update(input.csv).digest('hex'), text: '' });
  const kept: string[] = [];
  const touched = new Set<string>();

  const put = (type: string, id: string, field: string, value: string | null, quote: string, notes: string[]) => {
    if (!value) return;
    const before = winner(loadClaims(tx.db, type, [id]).get(id), field);
    const did = cite(tx, type, id, field, value, 'csv', { docId, quote });
    if (before?.basis === 'entered' && before.value !== value) { notes.push(`your ${WORD[field] ?? field} stays “${before.value}”`); out.keptYours++; }
    else if (did === 'rejected') notes.push(`${WORD[field] ?? field} “${value}” skipped, you marked it wrong`);
    else if (did === 'added' && before && before.value !== value) notes.push(`${WORD[field] ?? field} becomes “${value}”`);
    else if (did === 'added' && !before) notes.push(`adds ${WORD[field] ?? field}`);
  };
  const newAccount = (name: string, website: string | null, quote: string) => {
    const id = tx.insert(s.account, { name, shortName: shortName(name), website: null, owner: 'you' });
    cite(tx, 'account', id, 'name', name, 'csv', { docId, quote });
    if (website) cite(tx, 'account', id, 'website', website, 'csv', { docId, quote });
    out.made.accounts++;
    return one.account(tx, id);
  };

  body.forEach((r, n) => {
    const v = (f: string) => { const i = mapping[f]; return i === undefined ? '' : (r[i] ?? '').replace(/\s+/g, ' ').slice(0, 300); };
    const name = input.kind === 'accounts' ? v('name') : v('name') || `${v('firstName')} ${v('lastName')}`.trim();
    const row = (action: RowAction, detail: string) => { out.counts[action]++; out.rows.push({ line: n + 2, name: name || '(no name)', action, detail }); };
    if (!name) return row('skipped', 'No name');
    // A company or team made from a contact's row quotes only its own columns, so its evidence never names the person.
    const part = (...fields: string[]) => { const q = quoteOf(r, fields.map((f) => mapping[f])); kept.push(q); return q; };
    const quote = quoteOf(r), changes = tx.changes.length, notes: string[] = [];

    if (input.kind === 'accounts') {
      const site = tidyWebsite(v('website'));
      const there = findAccount(tx, name, site);
      const a = there ?? newAccount(name, site, quote);
      if (there) { put('account', a.id, 'name', name, quote, notes); put('account', a.id, 'website', site, quote, notes); }
      put('account', a.id, 'owner', v('owner'), quote, notes);
      for (const [f, field] of [['parent', 'Parent'], ['headquarters', 'Headquarters'], ['size', 'Engineering size']] as const) put('account', a.id, field, v(f), quote, notes);
      kept.push(quote);
      return there ? row(tx.changes.length > changes ? (notes.some((x) => !x.startsWith('your')) ? 'changed' : 'same') : 'same', notes.join('; ') || 'Already here') : row('new', 'New account');
    }

    const company = v('account');
    if (!company) return row('skipped', 'No account');
    const place = [v('city'), v('country')].filter(Boolean).join(', ') || null;
    if (regionRefusal(place, excluded)) return row('skipped', `In an excluded region (${place})`);
    if (tombstoneFor(tx.db, name, company)) return row('skipped', 'You deleted this person before');
    const url = /^https?:\/\/\S+\.\S+$/i.test(v('profileUrl')) ? v('profileUrl') : v('profileUrl').includes('.') && !v('profileUrl').includes(' ') ? `https://${v('profileUrl')}` : null;
    const account = findAccount(tx, company) ?? newAccount(company, null, part('account'));
    const same = peopleNamed(tx, account.id, name);
    if (same.length > 1) return row('skipped', `${same.length} people here have this name. Add this one by hand`);
    kept.push(quote);
    const title = v('title') || null, p = same[0];
    const id = p?.id ?? tx.insert(s.person, { accountId: account.id, name, title: null, location: null, identity: 'entered', current: true, lastCheckedAt: tx.now.slice(0, 10) });
    if (!p) { out.made.people++; cite(tx, 'person', id, 'name', name, 'csv', { docId, quote }); }
    put('person', id, 'title', title, quote, notes);
    put('person', id, 'location', place, quote, notes);
    const shown = one.person(tx, id).title;

    const start = readDate(v('startDate')), teamName = v('team');
    const on = tx.db.select().from(s.membership).where(and(eq(s.membership.personId, id), eq(s.membership.current, true))).all();
    let team: { id: string; name: string } | undefined = on[0] && one.team(tx, on[0].teamId);
    if (teamName) {
      let wanted: { id: string; name: string } | undefined = findTeam(tx, account.id, teamName);
      if (!wanted && !on.length) {
        const teamId = newTeam(tx, account.id, teamName);
        cite(tx, 'team', teamId, 'name', teamName, 'csv', { docId, quote: part('account', 'team') });
        out.made.teams++;
        wanted = one.team(tx, teamId);
      }
      if (on.length && !on.some((m) => m.teamId === wanted?.id)) { notes.push(`stays on ${team!.name}, the file says “${teamName}”`); }
      else if (!on.length && wanted && p?.current !== false) {
        const m = join(tx, id, wanted.id, shown, start);
        if (cite(tx, 'membership', m, 'member', { personId: id, teamId: wanted.id }, 'csv', { docId, quote }) === 'added') { notes.push(`joins ${wanted.name}`); team = wanted; touched.add(wanted.id); }
      }
    }
    for (const m of on) {
      const change = { ...(shown !== m.title ? { title: shown } : {}), ...(start && !m.startDate ? { startDate: start } : {}) };
      if (Object.keys(change).length) { tx.update(s.membership, m.id, change); touched.add(m.teamId); if (change.startDate) notes.push('adds start date'); }
    }
    if (p?.current !== false) {
      const role = tx.db.select().from(s.role).where(eq(s.role.personId, id)).all().find((x) => !x.endDate && x.employer === account.name);
      const next = { title: shown ?? 'Title not known', teamId: team?.id ?? null, teamName: team?.name ?? null };
      const roleId = role?.id ?? tx.insert(s.role, { personId: id, employer: account.name, ...next, startDate: start });
      if (role && (role.title !== next.title || role.teamId !== next.teamId)) tx.update(s.role, roleId, next);
      if (!role) { cite(tx, 'role', roleId, 'role', { employer: account.name, title: next.title }, 'csv', { docId, quote }); if (team) cite(tx, 'role', roleId, 'team', team.name, 'csv', { docId, quote }); }
    }
    if (url && !tx.db.select().from(s.profileLink).where(eq(s.profileLink.personId, id)).all().some((l) => l.url === url)) {
      const l = tx.insert(s.profileLink, { personId: id, kind: linkKind(url), url, howConfirmed: `From ${input.filename || 'your file'}` });
      cite(tx, 'profile_link', l, 'link', linkKind(url), 'csv', { docId, quote });
      if (p) notes.push('adds a profile link');
    }
    if (v('startDate') && !start) notes.push(`start date “${v('startDate')}” was not understood`);
    if (!p) return row('new', [`New person at ${account.name}`, ...(team ? [team.name] : []), ...notes.filter((x) => /not understood/.test(x))].join(', '));
    return row(notes.some((x) => /^(adds|joins)|becomes/.test(x)) ? 'changed' : 'same', notes.join('; ') || 'Already here');
  });
  for (const t of touched) rerank(tx, t);
  tx.update(s.sourceDoc, docId, { text: kept.join('\n') });
  // Nothing new came from this file, so there is nothing to keep it for.
  if (!tx.db.select().from(s.evidence).where(eq(s.evidence.sourceDocId, docId)).get()) { tx.remove(s.sourceDoc, docId); }
  if (out.rows.every((r) => r.action === 'same' || r.action === 'skipped') && !tx.db.select().from(s.evidence).where(eq(s.evidence.sourceDocId, docId)).get()) tx.changes.length = 0;
  return out;
}
