// Puts a backup in place: npm run db:restore -- orgsight-2026-12-27-091500.db.enc
import { running } from './lib.mjs';
import { restore } from '../packages/server/src/backup.ts';
import { dbPath } from '../packages/server/src/db/client.ts';
import { keychain } from '../packages/server/src/secrets.ts';

try {
  const name = process.argv[2];
  if (!name) throw new Error('Name the backup to restore. Settings lists them.');
  if ((await running())?.app === 'orgsight') throw new Error('Stop Orgsight first, with npm stop.');
  const aside = await restore(dbPath(), name, keychain());
  console.log(`Restored ${name}. What was there before is kept at ${aside}`);
} catch (e) { console.error(e.message); process.exitCode = 1; }
