import type { FastifyInstance } from 'fastify';
import { accountView, evidenceView, homeView, idParams, personView, shellView, teamView } from '@orgsight/shared';
import type { ZodType } from 'zod';
import type { Db } from '../db/client.ts';
import * as views from '../domain/views.ts';

export function registerApi(api: FastifyInstance, db: Db) {
  api.setErrorHandler((err, _req, reply) => {
    console.error(err);
    reply.code(500).send({ error: err instanceof Error ? err.message : 'Something went wrong.' });
  });
  const page = <T>(path: string, schema: ZodType<T>, build: () => T) => api.get(path, async () => schema.parse(build()));
  const record = <T>(path: string, schema: ZodType<T>, what: string, build: (id: string) => T | null) =>
    api.get(path, async (req, reply) => {
      const params = idParams.safeParse(req.params);
      const found = params.success ? build(params.data.id) : null;
      return found ? schema.parse(found) : reply.code(404).send({ error: `This ${what} is not in the workspace.` });
    });

  page('/shell', shellView, () => views.shell(db));
  page('/home', homeView, () => views.home(db));
  record('/accounts/:id', accountView, 'account', (id) => views.account(db, id));
  record('/teams/:id', teamView, 'team', (id) => views.team(db, id));
  record('/people/:id', personView, 'person', (id) => views.person(db, id));
  record('/claims/:id/evidence', evidenceView, 'fact', (id) => views.evidence(db, id));
}
