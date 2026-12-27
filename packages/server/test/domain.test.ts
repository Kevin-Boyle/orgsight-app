import { describe, expect, it } from 'vitest';
import { coverage, type CoverageInput } from '@orgsight/shared';
import { rankClaims, type ClaimRow } from '../src/domain/facts.ts';
import { quoteFound } from '../src/domain/quote.ts';

const NOW = '2026-12-26T09:00:00';
const full: CoverageInput = { hasSummary: true, responsibilities: 2, priorityDates: ['2026-01-10'], tools: 3, currentMembers: 3, leadBasis: 'entered', parentBasis: 'stated', relationshipEnteredAt: '2026-09-27' };
const met = (change: Partial<CoverageInput>) => Object.entries(coverage({ ...full, ...change }, NOW)).filter(([, v]) => !v).map(([k]) => k);

describe('coverage', () => {
  it('fills all seven parts when every rule is met', () => expect(met({})).toEqual([]));
  it.each([
    ['work', { responsibilities: 1 }], ['work', { hasSummary: false }], ['priorities', { priorityDates: ['2025-11-01', null] }], ['tools', { tools: 2 }],
    ['members', { currentMembers: 2 }], ['lead', { leadBasis: 'inferred' }], ['lead', { leadBasis: null }], ['reporting', { parentBasis: 'inferred' }],
    ['relationship', { relationshipEnteredAt: '2026-09-26' }], ['relationship', { relationshipEnteredAt: null }],
  ] as [string, Partial<CoverageInput>][])('leaves %s empty for %o', (part, change) => expect(met(change)).toEqual([part]));
});

describe('claim ranking', () => {
  const c = (id: string, basis: ClaimRow['basis'], ...dates: string[]): ClaimRow => ({
    id, basis, subjectId: 'x', field: 'f', value: id, createdAt: '2026-01-01',
    evidence: dates.map((d, i) => ({ docId: `${id}${i}`, source: 'talk', title: '', quote: '', verified: true, publishedAt: d, foundAt: d, savedPage: true })),
  });
  it('puts entered first, then stated, then more sources, then newer', () => {
    const order = rankClaims([c('inferred', 'inferred', '2026-12-01', '2026-12-01', '2026-12-01'), c('old', 'stated', '2026-01-01'), c('new', 'stated', '2026-06-01'), c('two', 'stated', '2025-01-01', '2025-02-01'), c('mine', 'entered')]);
    expect(order.map((x) => x.id)).toEqual(['mine', 'two', 'new', 'old', 'inferred']);
  });
});

describe('quote check', () => {
  it('ignores differences in white space', () => expect(quoteFound('one  two\nthree', 'zero one two three four')).toBe(true));
  it('rejects a changed or empty quote', () => { expect(quoteFound('one two four', 'one two three')).toBe(false); expect(quoteFound('  ', 'text')).toBe(false); });
});
