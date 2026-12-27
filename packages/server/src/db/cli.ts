import { dbPath, type Db } from './client.ts';
import { samplePathFor, Store } from './store.ts';

/** False once the user has changed anything in the sample. */
export function isUntouchedSample(db: Db): boolean {
  const n = (sql: string) => (db.sqlite.prepare(sql).get() as { n: number }).n;
  return n('select count(*) n from workspace where is_sample = 0') === 0 && n("select count(*) n from claim where created_by <> 'sample'") === 0 && n('select count(*) n from edit_log') === 0;
}

/** Restores the sample. The user's own workspace is in another file and is never touched. */
export function reset(store: Store, force = false) {
  if (!force && store.sample && !isUntouchedSample(store.sample)) {
    throw new Error('You have made changes in the sample workspace, so it was left alone. Run again with --force to replace it. Your own workspace is not affected either way.');
  }
  store.loadSample();
  store.use('sample');
}

if (import.meta.main) {
  const [command, ...flags] = process.argv.slice(2);
  try {
    const store = new Store();
    if (command === 'reset') reset(store, flags.includes('--force'));
    else if (command === 'seed') {
      if (store.sample) throw new Error('The sample workspace is already there. Use db:reset to replace it.');
      store.use('sample');
    } else if (command !== 'migrate') throw new Error('Use migrate, seed or reset.');
    console.log(`Database ready: ${dbPath()}${store.sample ? `\nSample workspace: ${samplePathFor(dbPath())}` : ''}`);
    store.close();
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  }
}
