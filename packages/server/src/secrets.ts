import { spawn } from 'node:child_process';

/** Where keys live. Never a file and never the database. */
export interface Secrets { has(name: string): Promise<boolean>; get(name: string): Promise<string | null>; set(name: string, value: string): Promise<void>; remove(name: string): Promise<void> }

const ACCOUNT = 'orgsight';
/** Commands go to `security` on its standard input, so a key never shows in the list of running programs. */
const security = (args: string[], input?: string) => new Promise<{ code: number; out: string }>((ok, fail) => {
  const p = spawn('/usr/bin/security', args, { stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.once('error', fail);
  p.once('close', (code) => ok({ code: code ?? 1, out }));
  p.stdin.end(input);
});
export const keychain = (prefix = 'Orgsight'): Secrets => {
  const service = (n: string) => `${prefix} ${n}`;
  const self: Secrets = {
    has: async (n) => (await security(['find-generic-password', '-a', ACCOUNT, '-s', service(n)])).code === 0,
    get: async (n) => { const r = await security(['find-generic-password', '-a', ACCOUNT, '-s', service(n), '-w']); return r.code === 0 ? r.out.trim() : null; },
    set: async (n, v) => {
      if (!/^[\w.-]+$/.test(v)) throw new Error('This key has characters that a key does not have.');
      await security(['-i'], `add-generic-password -U -a ${ACCOUNT} -s "${service(n)}" -w "${v}"\n`);
      if ((await self.get(n)) !== v) throw new Error('The Mac Keychain did not save the key. Unlock the Keychain and try again.');
    },
    remove: async (n) => { await security(['delete-generic-password', '-a', ACCOUNT, '-s', service(n)]); },
  };
  return self;
};
/** For tests, so a test run never touches the real Keychain. */
export const inMemory = (): Secrets => {
  const m = new Map<string, string>();
  return { has: async (n) => m.has(n), get: async (n) => m.get(n) ?? null, set: async (n, v) => { m.set(n, v); }, remove: async (n) => { m.delete(n); } };
};
export const CLAUDE_KEY = 'Claude API key';
