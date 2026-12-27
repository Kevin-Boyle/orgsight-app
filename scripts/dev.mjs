// Server and web app with reload. Open http://127.0.0.1:4311
import { run } from './lib.mjs';
const children = [run(['--watch', 'packages/server/src/main.ts'], { env: { ...process.env, ORGSIGHT_DEV: '1' } }), run(['node_modules/vite/bin/vite.js', 'packages/web'])];
const stop = () => { for (const c of children) c.kill(); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, stop);
for (const c of children) c.once('exit', stop);
