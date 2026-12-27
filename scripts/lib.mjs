import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const port = Number(process.env.ORGSIGHT_PORT ?? 4310);
export const url = `http://127.0.0.1:${port}`;

/** The running Orgsight on this port, or null. Says so if another program has the port. */
export async function running() {
  try {
    const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
    const body = await res.json().catch(() => null);
    return body?.app === 'orgsight' ? body : { app: 'other' };
  } catch (e) {
    return e.name === 'TimeoutError' ? { app: 'other' } : null;
  }
}
export const run = (args, opts = {}) => spawn(process.execPath, args, { cwd: root, stdio: 'inherit', ...opts });
export const finished = (child) => new Promise((ok) => child.once('exit', (code) => ok(code ?? 1)));
export const openBrowser = () => { if (!process.env.CI && process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref(); };
export async function ready(tries = 60) {
  for (let i = 0; i < tries; i++) {
    if ((await running())?.app === 'orgsight') return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}
