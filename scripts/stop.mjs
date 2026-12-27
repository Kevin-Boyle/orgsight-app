import { running, url } from './lib.mjs';
const now = await running();
if (now?.app !== 'orgsight') console.log('Orgsight is not running.');
else {
  process.kill(now.pid, 'SIGTERM');
  for (let i = 0; i < 40 && (await running()); i++) await new Promise((r) => setTimeout(r, 100));
  console.log((await running()) ? `Orgsight is still answering at ${url}.` : 'Orgsight stopped.');
}
