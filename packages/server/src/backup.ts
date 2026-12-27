import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Store } from './db/store.ts';
import { localNow } from './domain/clock.ts';
import type { Secrets } from './secrets.ts';

/** The newest seven are kept, so a deleted person is gone from backups after seven more of them. */
export const KEEP = 7;
const BACKUP_KEY = 'backup key';
export const backupFolder = (store: { path: string }) => join(dirname(store.path), 'backups');
const NAME = /^orgsight-\d{4}-\d{2}-\d{2}-\d{6}\.db\.enc$/;
export function listBackups(store: { path: string }) {
  try {
    return readdirSync(backupFolder(store)).filter((n) => NAME.test(n)).sort().reverse()
      .map((name) => ({ name, at: `${name.slice(9, 19)}T${name.slice(20, 22)}:${name.slice(22, 24)}:${name.slice(24, 26)}`, sizeKb: Math.ceil(statSync(join(backupFolder(store), name)).size / 1024) }));
  } catch { return []; }
}
const stamp = () => { const now = localNow(); return `${now.slice(0, 10)}-${now.slice(11).replaceAll(':', '')}`; };

/** An encrypted copy of the user's own workspace. Its key is in the Mac Keychain. */
export async function backUp(store: Store, secrets: Secrets) {
  const folder = backupFolder(store);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  let key = await secrets.get(BACKUP_KEY);
  if (!key) await secrets.set(BACKUP_KEY, key = randomBytes(32).toString('hex'));
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  const body = Buffer.concat([cipher.update(store.own.sqlite.serialize()), cipher.final()]);
  const file = join(folder, `orgsight-${stamp()}.db.enc`);
  writeFileSync(file, Buffer.concat([iv, cipher.getAuthTag(), body]), { mode: 0o600 });
  for (const old of listBackups(store).slice(KEEP)) rmSync(join(folder, old.name));
  return file;
}
/** One a day, when the app starts and there is something to lose. */
export async function backUpDaily(store: Store, secrets: Secrets) {
  const { n } = store.own.sqlite.prepare('select count(*) n from account').get() as { n: number };
  if (n && !listBackups(store).some((b) => b.at.slice(0, 10) === localNow().slice(0, 10))) await backUp(store, secrets);
}
/** Puts a backup in place. The current file is kept beside it. Only for when the app is stopped. */
export async function restore(path: string, name: string, secrets: Secrets) {
  const file = join(backupFolder({ path }), basename(name));
  if (!NAME.test(basename(name)) || !existsSync(file)) throw new Error(`There is no backup called ${name}.`);
  const key = await secrets.get(BACKUP_KEY);
  if (!key) throw new Error('The key for this backup is not in the Mac Keychain.');
  const data = readFileSync(file), open = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), data.subarray(0, 12));
  open.setAuthTag(data.subarray(12, 28));
  const plain = Buffer.concat([open.update(data.subarray(28)), open.final()]);
  const aside = `${path}.before-restore-${stamp()}`;
  for (const end of ['', '-wal', '-shm']) if (existsSync(path + end)) renameSync(path + end, aside + end);
  writeFileSync(path, plain, { mode: 0o600 });
  return aside;
}
