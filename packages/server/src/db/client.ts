import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.ts';

export const dbPath = () =>
  process.env.ORGSIGHT_DB ?? join(homedir(), 'Library', 'Application Support', 'Orgsight', 'orgsight.db');

export function openDb(path = dbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const sqlite = new Database(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  // Overwrite deleted rows, so a deleted person does not linger in the file.
  sqlite.pragma('secure_delete = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: join(dirname(fileURLToPath(import.meta.url)), 'migrations') });
  if (path !== ':memory:') for (const s of ['-wal', '-shm']) if (existsSync(path + s)) chmodSync(path + s, 0o600);
  return Object.assign(db, { sqlite, searchStale: true });
}
export type Db = ReturnType<typeof openDb>;
