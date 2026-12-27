/** Every change the user makes goes through here, so every change can be undone. */
import { randomUUID } from 'node:crypto';
import { eq, getTableName, type SQL } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';
import { noteChanges } from './changes.ts';
import { clock, localNow } from './clock.ts';

/** A refusal in words the user can act on. */
export class Refusal extends Error {
  status: number;
  code: string | undefined;
  constructor(message: string, status = 400, code?: string) { super(message); this.status = status; this.code = code; }
}
export const notHere = (what: string) => new Refusal(`This ${what} is not in the workspace.`, 404);

type Raw = Record<string, unknown>;
type Table = SQLiteTable & { id: any };
export const HISTORY_DAYS = 30;

export class Tx {
  readonly db: Db;
  readonly now: string;
  readonly by: string;
  readonly #workspaceId: string;
  readonly changes: s.RowChange[] = [];
  constructor(db: Db, by: string) {
    this.db = db; this.by = by;
    const c = clock(db);
    this.now = c.now; this.#workspaceId = c.workspaceId;
  }
  #raw(table: string, id: string) { return (this.db.sqlite.prepare(`select * from "${table}" where id = ?`).get(id) as Raw | undefined) ?? null; }

  insert(table: Table, values: Raw, id: string = randomUUID()): string {
    this.db.insert(table).values({ id, workspaceId: this.#workspaceId, createdAt: this.now, updatedAt: this.now, ...values } as never).run();
    const name = getTableName(table);
    this.changes.push({ table: name, id, before: null, after: this.#raw(name, id) });
    return id;
  }
  update(table: Table, id: string, values: Raw) {
    const name = getTableName(table), before = this.#raw(name, id);
    if (!before) return;
    this.db.update(table).set({ ...values, updatedAt: this.now } as never).where(eq(table.id, id)).run();
    this.changes.push({ table: name, id, before, after: this.#raw(name, id) });
  }
  remove(table: Table, id: string) {
    const name = getTableName(table), before = this.#raw(name, id);
    if (!before) return;
    this.db.delete(table).where(eq(table.id, id)).run();
    this.changes.push({ table: name, id, before, after: null });
  }
  /** Rows matching a condition, removed one by one so each can come back. */
  removeWhere(table: Table, where: SQL | undefined) {
    for (const r of this.db.select({ id: table.id }).from(table).where(where).all() as { id: string }[]) this.remove(table, r.id);
  }
}

export interface Edited<T> { editId: string | null; label: string; result: T }

/** Runs one change as a unit. Nothing is saved if any part of it is refused. */
export function edit<T>(db: Db, label: string | ((r: T) => string), run: (tx: Tx) => T, by = 'user'): Edited<T> {
  return db.sqlite.transaction(() => {
    db.sqlite.pragma('defer_foreign_keys = ON');
    const tx = new Tx(db, by);
    const result = run(tx);
    if (by !== 'agent') noteChanges(tx);
    db.searchStale = true;
    const text = typeof label === 'string' ? label : label(result);
    if (!tx.changes.length) return { editId: null, label: text, result };
    const editId = randomUUID();
    db.insert(s.editLog).values({ id: editId, workspaceId: 'log', createdAt: localNow(), updatedAt: localNow(), label: text, changes: tx.changes }).run();
    return { editId, label: text, result };
  }).immediate();
}

/** Runs a change, returns what it would do, and saves none of it. */
export function rehearse<T>(db: Db, run: (tx: Tx) => T): T {
  const stop = Symbol('stop');
  let result: T;
  try {
    db.sqlite.transaction(() => { db.sqlite.pragma('defer_foreign_keys = ON'); result = run(new Tx(db, 'preview')); throw stop; })();
  } catch (e) { if (e !== stop) throw e; }
  return result!;
}

const same = (a: Raw | null, b: Raw | null) => JSON.stringify(a) === JSON.stringify(b);
const TABLES = new Set<string>((Object.values(s) as unknown[]).filter((t): t is Table => typeof t === 'object' && t !== null && Symbol.for('drizzle:IsDrizzleTable') in t).map((t) => getTableName(t)));

export function undo(db: Db, editId: string): string {
  const entry = db.select().from(s.editLog).where(eq(s.editLog.id, editId)).get();
  if (!entry) throw new Refusal('This change can no longer be undone.', 404);
  if (entry.undoneAt) throw new Refusal('This change was already undone.', 409);
  const later = new Refusal('Something you did later depends on this. Undo the later change first, in Settings under Recent changes.', 409);
  const q = (n: string) => `"${n.replaceAll('"', '')}"`;
  try {
    db.sqlite.transaction(() => {
      db.sqlite.pragma('defer_foreign_keys = ON');
      for (const c of [...entry.changes].reverse()) {
        if (!TABLES.has(c.table)) throw later;
        const now = (db.sqlite.prepare(`select * from ${q(c.table)} where id = ?`).get(c.id) as Raw | undefined) ?? null;
        if (!same(now, c.after)) throw later;
        if (!c.before) db.sqlite.prepare(`delete from ${q(c.table)} where id = ?`).run(c.id);
        else if (!c.after) {
          const cols = Object.keys(c.before);
          db.sqlite.prepare(`insert into ${q(c.table)} (${cols.map(q)}) values (${cols.map(() => '?')})`).run(...cols.map((k) => c.before![k]));
        } else {
          const cols = Object.keys(c.before);
          db.sqlite.prepare(`update ${q(c.table)} set ${cols.map((k) => `${q(k)} = ?`)} where id = ?`).run(...cols.map((k) => c.before![k]), c.id);
        }
      }
      db.update(s.editLog).set({ undoneAt: localNow(), updatedAt: localNow() }).where(eq(s.editLog.id, editId)).run();
    }).immediate();
  } catch (e) {
    if (String((e as { code?: string }).code).startsWith('SQLITE_CONSTRAINT')) throw later;
    throw e;
  }
  db.searchStale = true;
  return entry.label;
}

/** Old rows, including deleted ones, are kept only this long. */
export function clearOldHistory(db: Db) {
  const limit = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 19);
  db.sqlite.prepare('delete from edit_log where created_at < ?').run(limit);
}
export const recentEdits = (db: Db, limit = 50) =>
  db.sqlite.prepare('select id, label, created_at as at, undone_at as undoneAt from edit_log order by created_at desc, rowid desc limit ?').all(limit) as { id: string; label: string; at: string; undoneAt: string | null }[];
