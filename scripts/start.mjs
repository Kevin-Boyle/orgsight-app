// Builds the web app, starts the server and opens the browser.
//   --background  keep running after this terminal closes (stop with: npm stop)
//   --no-open     do not open the browser
import { mkdirSync, openSync } from 'node:fs';
import { join } from 'node:path';
import { finished, openBrowser, port, ready, root, run, running, url } from './lib.mjs';

const has = (f) => process.argv.includes(f);
const now = await running();
if (now?.app === 'orgsight') {
  console.log(`Orgsight is already running at ${url}`);
  if (!has('--no-open')) openBrowser();
  process.exit(0);
}
if (now) {
  console.error(`Another program is using port ${port}. Close it, or start with a different port: ORGSIGHT_PORT=4320 npm start`);
  process.exit(1);
}

const built = await finished(run([join(root, 'node_modules/vite/bin/vite.js'), 'build', 'packages/web', '--logLevel', 'warn']));
if (built !== 0) process.exit(built);

const background = has('--background');
let stdio = 'inherit';
if (background) {
  mkdirSync(join(root, '.run'), { recursive: true });
  const log = openSync(join(root, '.run/server.log'), 'a');
  stdio = ['ignore', log, log];
}
const server = run(['packages/server/src/main.ts'], { stdio, detached: background });
if (!background) for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.kill(s));
server.once('exit', (code) => process.exit(code ?? 0));

if (!(await ready())) {
  console.error(`Orgsight did not start.${background ? ' See .run/server.log.' : ''}`);
  server.kill();
  process.exit(1);
}
if (!has('--no-open')) openBrowser();
if (background) {
  console.log(`Orgsight is running at ${url}\nStop it with: npm stop`);
  server.unref();
  process.exit(0);
}
