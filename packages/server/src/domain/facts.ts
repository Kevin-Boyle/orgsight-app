import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Basis, EvidenceView, FactRef } from '@orgsight/shared';
import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';

export const SOURCE_LABEL: Record<string, { full: string; one: string; many: string; short: string; shortMany: string }> = {
  greenhouse: { full: 'Job posting on Greenhouse', one: 'job posting', many: 'job postings', short: 'posting', shortMany: 'postings' },
  talk: { full: 'Talk transcript', one: 'talk', many: 'talks', short: 'talk', shortMany: 'talks' },
  pasted_profile: { full: 'Pasted profile', one: 'pasted profile', many: 'pasted profiles', short: 'profile', shortMany: 'profiles' },
  company_page: { full: 'Company page', one: 'company page', many: 'company pages', short: 'page', shortMany: 'pages' },
  company_blog: { full: 'Company engineering blog', one: 'article', many: 'articles', short: 'article', shortMany: 'articles' },
  csv: { full: 'Your imported file', one: 'imported file', many: 'imported files', short: 'file', shortMany: 'files' },
  github: { full: 'GitHub', one: 'GitHub page', many: 'GitHub pages', short: 'page', shortMany: 'pages' },
};
const label = (source: string) => SOURCE_LABEL[source] ?? { full: source, one: source, many: source, short: source, shortMany: source };

export interface ClaimRow { id: string; subjectId: string; field: string; value: unknown; basis: Basis; createdAt: string; evidence: EvidenceRow[] }
export interface EvidenceRow { docId: string; source: string; title: string; quote: string; verified: boolean; publishedAt: string | null; foundAt: string; savedPage: boolean }

const BASIS_RANK: Record<Basis, number> = { entered: 0, stated: 1, inferred: 2 };
const newest = (c: ClaimRow) => c.evidence.map((e) => e.publishedAt ?? e.foundAt).sort().at(-1) ?? c.createdAt;
const sources = (c: ClaimRow) => new Set(c.evidence.map((e) => e.docId)).size;

/** Entered first, then stated before inferred, then more sources, then newer. */
export const rankClaims = (claims: ClaimRow[]) =>
  [...claims].sort((a, b) => BASIS_RANK[a.basis] - BASIS_RANK[b.basis] || sources(b) - sources(a) || newest(b).localeCompare(newest(a)));

export function loadClaims(db: Db, type: string, ids: string[]): Map<string, ClaimRow[]> {
  const out = new Map<string, ClaimRow[]>();
  for (let i = 0; i < ids.length; i += 500) {
    const found = db.select().from(s.claim)
      .where(and(eq(s.claim.subjectType, type), inArray(s.claim.subjectId, ids.slice(i, i + 500)), eq(s.claim.status, 'active')))
      .orderBy(s.claim.createdAt, sql`rowid`).all();
    const ev = new Map<string, EvidenceRow[]>();
    for (let j = 0; j < found.length; j += 500) {
      const batch = found.slice(j, j + 500).map((c) => c.id);
      for (const r of db.select({ e: s.evidence, d: s.sourceDoc }).from(s.evidence)
        .innerJoin(s.sourceDoc, eq(s.sourceDoc.id, s.evidence.sourceDocId)).where(inArray(s.evidence.claimId, batch)).all()) {
        const list = ev.get(r.e.claimId) ?? [];
        list.push({ docId: r.d.id, source: r.d.source, title: r.d.title, quote: r.e.quote, verified: r.e.quoteVerified, publishedAt: r.e.publishedAt, foundAt: r.e.foundAt, savedPage: r.d.text !== null });
        ev.set(r.e.claimId, list);
      }
    }
    for (const c of found) {
      const list = out.get(c.subjectId) ?? [];
      list.push({ id: c.id, subjectId: c.subjectId, field: c.field, value: c.value, basis: c.basis, createdAt: c.createdAt, evidence: ev.get(c.id) ?? [] });
      out.set(c.subjectId, list);
    }
  }
  return out;
}

export const winner = (claims: ClaimRow[] | undefined, field: string) => rankClaims((claims ?? []).filter((c) => c.field === field))[0];
export const every = (claims: ClaimRow[] | undefined, field: string) => (claims ?? []).filter((c) => c.field === field);
export const factOf = (c: ClaimRow | undefined, fallback: Basis = 'inferred'): FactRef => ({ basis: c?.basis ?? fallback, claimId: c?.id ?? null });
export const sourceCount = sources;

export function evidenceOf(c: ClaimRow): EvidenceView {
  return {
    claimId: c.id, basis: c.basis, enteredAt: c.basis === 'entered' ? c.createdAt : null,
    items: c.evidence.map((e) => ({ quote: e.quote, verified: e.verified, sourceKind: label(e.source).full, sourceTitle: e.title, publishedAt: e.publishedAt, foundAt: e.foundAt, docId: e.docId, savedPage: e.savedPage })),
  };
}

const tally = (c: ClaimRow) => {
  const seen = new Map<string, Set<string>>();
  for (const e of c.evidence) seen.set(e.source, (seen.get(e.source) ?? new Set()).add(e.docId));
  return [...seen].map(([source, docs]) => ({ source, n: docs.size }));
};
/** "2 job postings, 1 talk" */
export const evidenceSummary = (c: ClaimRow | undefined) =>
  !c || !c.evidence.length ? 'Entered by you' : tally(c).map(({ source, n }) => `${n} ${n === 1 ? label(source).one : label(source).many}`).join(', ');
/** "2 postings and 1 talk" */
export const evidenceShort = (c: ClaimRow) =>
  tally(c).map(({ source, n }) => `${n} ${n === 1 ? label(source).short : label(source).shortMany}`).join(' and ');
export const newestSourceDate = (c: ClaimRow) => c.evidence.map((e) => e.publishedAt).filter((d): d is string => !!d).sort().at(-1) ?? null;
