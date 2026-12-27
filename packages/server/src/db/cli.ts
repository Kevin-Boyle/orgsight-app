import { dbPath, openDb, type Db } from './client.ts';
import { seed } from './seed.ts';

/** True when every row came from the sample workspace. */
export function holdsOnlySampleData(db: Db): boolean {
  const n = (sql: string) => (db.sqlite.prepare(sql).get() as { n: number }).n;
  return n('select count(*) n from workspace where is_sample = 0') === 0
    && n("select count(*) n from claim where created_by <> 'sample'") === 0;
}

export function reset(db: Db, force = false) {
  if (!force && !holdsOnlySampleData(db)) {
    throw new Error('This database holds data that is not part of the sample workspace, so it was left alone. Run again with --force to erase it.');
  }
  const tables = db.sqlite
    .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '\\_\\_%' escape '\\'")
    .all() as { name: string }[];
  db.sqlite.pragma('foreign_keys = OFF');
  try {
    db.sqlite.transaction(() => {
      for (const t of tables) db.sqlite.prepare(`delete from "${t.name}"`).run();
      seed(db);
    })();
  } finally {
    db.sqlite.pragma('foreign_keys = ON');
  }
  const broken = db.sqlite.pragma('foreign_key_check') as unknown[];
  if (broken.length) throw new Error(`Sample data has ${broken.length} broken links.`);
}

if (import.meta.main) {
  const [command, ...flags] = process.argv.slice(2);
  try {
    const db = openDb();
    if (command === 'reset') reset(db, flags.includes('--force'));
    else if (command === 'seed') {
      const { n } = db.sqlite.prepare('select count(*) n from workspace').get() as { n: number };
      if (n) throw new Error('The database already has a workspace. Use db:reset to start again.');
      seed(db);
    } else if (command !== 'migrate') throw new Error('Use migrate, seed or reset.');
    console.log(`Database ready: ${dbPath()}`);
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  }
}
