import { DEFAULT_PORT } from '@orgsight/shared';
import { buildApp } from './app.ts';
import { reset } from './db/cli.ts';
import { openDb } from './db/client.ts';

const port = Number(process.env.ORGSIGHT_PORT ?? DEFAULT_PORT);
const db = openDb();
// First run: nothing there yet, so load the sample workspace.
if (!(db.sqlite.prepare('select count(*) n from workspace').get() as { n: number }).n) reset(db);

const app = await buildApp(db, { port });
await app.listen({ host: '127.0.0.1', port });
console.log(`Orgsight is running at http://127.0.0.1:${port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => { await app.close(); db.sqlite.close(); process.exit(0); });
}
