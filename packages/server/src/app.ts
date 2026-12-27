import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import type { Store } from './db/store.ts';
import { fetchFeed } from './agents/alerts.ts';
import { registerAgents } from './agents/routes.ts';
import type { Deps } from './agents/run.ts';
import { localNow } from './domain/clock.ts';
import { registerApi } from './routes/api.ts';
import { registerMcp } from './routes/mcp.ts';
import type { Secrets } from './secrets.ts';
import { checkToken } from './tokens.ts';

export const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
export interface AppOptions { port: number; secrets: Secrets; dist?: string; /** Development only: the page comes from Vite, which cannot hand out the session cookie. */ noSession?: boolean; agents?: Deps }
export const liveDeps: Deps = { fetchFeed, now: localNow };

export async function buildApp(store: Store, opts: AppOptions) {
  const app = Fastify({ logger: false });
  const host = `127.0.0.1:${opts.port}`;
  const origins = new Set([`http://${host}`, ...(opts.noSession ? ['http://127.0.0.1:4311'] : [])]);
  const cookie = `orgsight_${opts.port}`, session = store.get<string>('session')!;
  const signedIn = (header: string | undefined) => {
    const sent = header?.split(/;\s*/).find((c) => c.startsWith(`${cookie}=`))?.slice(cookie.length + 1) ?? '';
    return sent.length === session.length && timingSafeEqual(Buffer.from(sent), Buffer.from(session));
  };

  // Another site, or another machine, must not be able to read or change this data.
  // The Host check also stops a hostile web page that points its own name at 127.0.0.1.
  app.addHook('onRequest', async (req, reply) => {
    if (req.headers.host !== host || (req.headers.origin && !origins.has(req.headers.origin))) {
      return reply.code(403).type('text/plain').send(`Orgsight only answers at http://${host}`);
    }
    reply.header('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    if (req.url.startsWith('/api/') || /^\/mcp(\?|$)/.test(req.url)) {
      reply.header('cache-control', 'no-store');
      // Another program sends its own key. The Claude connection takes nothing else, so a web page can never use it.
      if (req.headers.authorization !== undefined || !req.url.startsWith('/api/')) {
        const no = checkToken(store, req.headers.authorization ?? '', req.method, req.url);
        if (no) return reply.code(no.status).send({ error: no.error });
      } else if (!opts.noSession && !signedIn(req.headers.cookie)) return reply.code(401).send({ error: 'Reload this page to connect to Orgsight again.', code: 'session' });
    } else if (req.url !== '/health') reply.header('set-cookie', `${cookie}=${session}; Path=/; HttpOnly; SameSite=Strict`);
  });
  // Forms on other sites can only send these types, so the API takes JSON alone.
  app.removeContentTypeParser('text/plain');
  // A DELETE or an action without a body is fine.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => { try { done(null, body ? JSON.parse(body as string) : undefined); } catch { done(Object.assign(new Error('Bad JSON'), { statusCode: 400 })); } });

  app.get('/health', async () => ({ app: 'orgsight', pid: process.pid }));
  await app.register(async (api) => { registerApi(api, store, opts.secrets); registerAgents(api, store, opts.agents ?? liveDeps); }, { prefix: '/api/v1' });

  registerMcp(app, store);

  const dist = opts.dist ?? webDist;
  if (existsSync(join(dist, 'index.html'))) {
    await app.register(fastifyStatic, { root: dist });
    app.setNotFoundHandler((req, reply) =>
      req.method === 'GET' && !req.url.startsWith('/api/') ? reply.sendFile('index.html') : reply.code(404).send({ error: 'Not found.' }));
  }
  return app;
}
