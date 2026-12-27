import { existsSync, renameSync, rmSync } from 'node:fs';
import Database from 'better-sqlite3';
import { eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { dbPath, openDb, type Db } from './client.ts';
import * as s from './schema.ts';
import { seed } from './seed.ts';

export type Mode = 'own' | 'sample';
const stamp = () => new Date().toISOString().slice(0, 19);
export const samplePathFor = (own: string) => (own === ':memory:' ? own : own.replace(/(\.db)?$/, '-sample.db'));

/**
 * The user's data and the sample data are two files, so neither can leak into the other
 * and removing the sample can never touch a real record.
 */
export class Store {
  readonly path: string;
  readonly own: Db;
  #sample: Db | null = null;

  constructor(path = dbPath()) {
    this.path = path;
    const samplePath = samplePathFor(path);
    let moved = false;
    // The first build kept the sample in the main file. Move that file aside as the sample.
    if (path !== ':memory:' && existsSync(path) && !existsSync(samplePath) && isSampleFile(path)) {
      renameSync(path, samplePath);
      moved = true;
    }
    this.own = openDb(path);
    if (!this.own.select().from(s.workspace).get()) {
      this.own.insert(s.workspace).values({ id: 'own', name: 'My workspace', isSample: false, createdAt: stamp(), updatedAt: stamp() }).run();
    }
    if (path !== ':memory:' && existsSync(samplePath)) this.#sample = openDb(samplePath);
    if (moved) this.use('sample');
    if (!this.get('session')) this.set('session', randomBytes(24).toString('hex'));
  }

  get<T>(key: string): T | null {
    return (this.own.select().from(s.setting).where(eq(s.setting.key, key)).get()?.value as T) ?? null;
  }
  set(key: string, value: unknown) {
    const row = this.own.select().from(s.setting).where(eq(s.setting.key, key)).get();
    if (row) this.own.update(s.setting).set({ value, updatedAt: stamp() }).where(eq(s.setting.id, row.id)).run();
    else this.own.insert(s.setting).values({ id: `setting-${key.replace(/[^a-z0-9]+/gi, '-')}`, workspaceId: 'own', createdAt: stamp(), updatedAt: stamp(), key, value }).run();
  }

  /** Null until the user has chosen on the Welcome page. */
  get active(): Mode | null {
    const a = this.get<Mode>('active');
    return a === 'sample' && !this.#sample ? 'own' : a;
  }
  get db(): Db { return this.active === 'sample' ? this.#sample! : this.own; }
  get sample(): Db | null { return this.#sample; }
  use(mode: Mode) {
    if (mode === 'sample' && !this.#sample) this.loadSample();
    this.set('active', mode);
  }

  /** Writes a fresh copy of the sample workspace. */
  loadSample() {
    this.removeSample();
    const db = openDb(samplePathFor(this.path));
    db.sqlite.pragma('foreign_keys = OFF');
    try { db.sqlite.transaction(() => seed(db))(); } finally { db.sqlite.pragma('foreign_keys = ON'); }
    const broken = db.sqlite.pragma('foreign_key_check') as unknown[];
    if (broken.length) throw new Error(`Sample data has ${broken.length} broken links.`);
    this.#sample = db;
  }
  removeSample() {
    this.#sample?.sqlite.close();
    this.#sample = null;
    const path = samplePathFor(this.path);
    if (path !== ':memory:') for (const end of ['', '-wal', '-shm']) rmSync(path + end, { force: true });
  }
  close() { this.#sample?.sqlite.close(); this.own.sqlite.close(); }
}

function isSampleFile(path: string) {
  const raw = new Database(path);
  try { return !!raw.prepare('select 1 from workspace where is_sample = 1').get(); } catch { return false; } finally { raw.close(); }
}
