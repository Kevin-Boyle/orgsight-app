/** Access keys for other programs on this Mac. Only a hash is stored, so a key can be shown once and never again. */
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import * as s from './db/schema.ts';
import type { Store } from './db/store.ts';
import { localNow } from './domain/clock.ts';

export type Scope = 'read' | 'read_write';
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const row = (id: string) => ({ id, workspaceId: 'own', createdAt: localNow(), updatedAt: localNow() });

export function createToken(store: Store, label: string, scope: Scope) {
  const token = `orgsight_${randomBytes(32).toString('base64url')}`;
  store.own.insert(s.apiToken).values({ ...row(randomBytes(8).toString('hex')), label, scope, tokenHash: hash(token) }).run();
  return token;
}
export const listTokens = (store: Store) => store.own.select().from(s.apiToken).orderBy(s.apiToken.createdAt).all().map((t) => ({ id: t.id, label: t.label, scope: t.scope, createdAt: t.createdAt, lastUsedAt: t.lastUsedAt }));
export const removeToken = (store: Store, id: string) => store.own.delete(s.apiToken).where(eq(s.apiToken.id, id)).run().changes > 0;

/** Keys, settings, undo and the choice of workspace stay with the person at the app, whatever a key's scope is. */
const PERSON_ONLY = /^\/api\/v1\/(settings|tokens|workspace|backups|edits)(\/|\?|$)/;

/** Null means allowed. */
export function checkToken(store: Store, header: string, method: string, url: string): { status: number; error: string } | null {
  const sent = /^Bearer (orgsight_[\w-]{43})$/.exec(header)?.[1];
  const t = sent && store.own.select().from(s.apiToken).where(eq(s.apiToken.tokenHash, hash(sent))).get();
  if (!t) return { status: 401, error: 'This access key is not valid. Create one in Orgsight, under Settings.' };
  if (PERSON_ONLY.test(decodeURI(url))) return { status: 403, error: 'Access keys cannot reach settings.' };
  // The Claude connection only reads, so a read key is enough for its POST requests.
  if (t.scope === 'read' && method !== 'GET' && method !== 'HEAD' && url !== '/mcp') return { status: 403, error: 'This access key can only read.' };
  if (t.lastUsedAt?.slice(0, 16) !== localNow().slice(0, 16)) store.own.update(s.apiToken).set({ lastUsedAt: localNow() }).where(eq(s.apiToken.id, t.id)).run();
  return null;
}
