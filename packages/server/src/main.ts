import { DEFAULT_PORT } from '@orgsight/shared';
import { startScheduler } from './agents/run.ts';
import { buildApp, liveDeps } from './app.ts';
import { backUpDaily } from './backup.ts';
import { Store } from './db/store.ts';
import { clearOldHistory } from './domain/edit.ts';
import { inMemory, keychain } from './secrets.ts';

const port = Number(process.env.ORGSIGHT_PORT ?? DEFAULT_PORT);
const store = new Store();
clearOldHistory(store.own);
if (store.sample) clearOldHistory(store.sample);

const secrets = process.env.ORGSIGHT_SECRETS === 'memory' ? inMemory() : keychain();
const app = await buildApp(store, {
  port, noSession: process.env.ORGSIGHT_DEV === '1', secrets,
});
await app.listen({ host: '127.0.0.1', port });
console.log(`Orgsight is running at http://127.0.0.1:${port}`);
backUpDaily(store, secrets).catch((e) => console.error('The daily backup did not run.', e));

const stopScheduler = startScheduler(store.own, liveDeps);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => { stopScheduler(); await app.close(); store.close(); process.exit(0); });
}
