import type { Basis } from './constants.ts';
import { RELATIONSHIP_OLD_AFTER_DAYS } from './constants.ts';

export const COVERAGE_PARTS = ['work', 'priorities', 'tools', 'members', 'lead', 'reporting', 'relationship'] as const;
export type CoveragePart = (typeof COVERAGE_PARTS)[number];

export const COVERAGE_LABEL: Record<CoveragePart, string> = {
  work: 'Work', priorities: 'Priorities', tools: 'Tools', members: 'Members',
  lead: 'Lead', reporting: 'Reporting line', relationship: 'Relationship',
};

/** The order gaps are listed in: most valuable to fill first. */
export const GAP_ORDER: CoveragePart[] = ['lead', 'members', 'priorities', 'tools', 'reporting', 'work', 'relationship'];

export interface CoverageInput {
  hasSummary: boolean;
  responsibilities: number;
  /** Newest source date of each priority. */
  priorityDates: (string | null)[];
  tools: number;
  currentMembers: number;
  leadBasis: Basis | null;
  parentBasis: Basis | null;
  relationshipEnteredAt: string | null;
}

export const daysBetween = (from: string, to: string) =>
  Math.floor((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);

const firm = (b: Basis | null) => b === 'stated' || b === 'entered';

export function coverage(i: CoverageInput, now: string): Record<CoveragePart, boolean> {
  return {
    work: i.hasSummary && i.responsibilities >= 2,
    priorities: i.priorityDates.some((d) => d !== null && daysBetween(d, now) <= 365),
    tools: i.tools >= 3,
    members: i.currentMembers >= 3,
    lead: firm(i.leadBasis),
    reporting: firm(i.parentBasis),
    relationship: i.relationshipEnteredAt !== null && daysBetween(i.relationshipEnteredAt, now) <= RELATIONSHIP_OLD_AFTER_DAYS,
  };
}
