import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import type { Db } from './db/client.ts';
import { registerApi } from './routes/api.ts';

export const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));

export async function buildApp(db: Db, opts: { port: number; dist?: string }) {
  const app = Fastify({ logger: false });
  const host = `127.0.0.1:${opts.port}`;
  const origins = new Set([`http://${host}`]);

  // Another site, or another machine, must not be able to read this data.
  // The Host check also stops a hostile web page that points its own name at 127.0.0.1.
  app.addHook('onRequest', async (req, reply) => {
    if (req.headers.host !== host || (req.headers.origin && !origins.has(req.headers.origin))) {
      return reply.code(403).type('text/plain').send(`Orgsight only answers at http://${host}`);
    }
    reply.header('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
  });

  app.get('/health', async () => ({ app: 'orgsight', pid: process.pid }));
  await app.register(async (api) => registerApi(api, db), { prefix: '/api/v1' });

  const dist = opts.dist ?? webDist;
  if (existsSync(join(dist, 'index.html'))) {
    await app.register(fastifyStatic, { root: dist });
    app.setNotFoundHandler((req, reply) =>
      req.method === 'GET' && !req.url.startsWith('/api/') ? reply.sendFile('index.html') : reply.code(404).send({ error: 'Not found.' }));
  }
  return app;
}
