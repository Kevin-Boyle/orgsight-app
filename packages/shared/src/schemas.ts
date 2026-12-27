import { z } from 'zod';
import { BASES, CHANGE_TYPE, OPENNESS, RELATIONSHIP, SENTIMENT, TEAM_STATUS, TOOL_USE, WORK_TYPE } from './constants.ts';
import { COVERAGE_PARTS } from './coverage.ts';

// The page's content security policy blocks eval, so Zod must not try to compile its parsers.
z.config({ jitless: true });

const keys = <T extends Record<string, string>>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);

export const basis = z.enum(BASES);
const date = z.string();
/** A marker for one fact. claimId opens its evidence. */
export const factRef = z.object({ basis, claimId: z.string().nullable() });
export type FactRef = z.infer<typeof factRef>;

export const idParams = z.object({ id: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/) });

export const shellView = z.object({
  isSample: z.boolean(),
  /** True until the user has chosen a workspace on the Welcome page. */
  welcome: z.boolean(), hasSample: z.boolean(),
  now: date,
  reviewCount: z.number(),
  jobsRunning: z.number(),
  spend: z.object({ used: z.number(), cap: z.number() }),
});
export type ShellView = z.infer<typeof shellView>;

const relationshipCount = z.object({ relationship: keys(RELATIONSHIP), count: z.number() });

export const accountRow = z.object({
  id: z.string(), name: z.string(), teams: z.number(), people: z.number(), coveragePct: z.number(),
  accountRelationship: keys(RELATIONSHIP).nullable(),
  relationships: z.array(relationshipCount),
  lastChange: z.object({ at: date, text: z.string() }).nullable(),
  researching: z.boolean(),
});
export type AccountRow = z.infer<typeof accountRow>;

export const changeRow = z.object({
  id: z.string(), type: keys(CHANGE_TYPE), text: z.string(), at: date,
  teamId: z.string().nullable(), teamName: z.string().nullable(), accountId: z.string(),
});
export type ChangeRow = z.infer<typeof changeRow>;
export const changesQuery = z.object({
  account: z.string().max(120).optional(), type: keys(CHANGE_TYPE).optional(), days: z.coerce.number().int().min(1).max(3660).optional(), since: z.string().regex(/^\d{4}-\d\d-\d\d$/, 'Give the date as YYYY-MM-DD.').optional(),
});
export type ChangesQuery = z.infer<typeof changesQuery>;
export const changesView = z.object({
  now: date, total: z.number(), any: z.boolean(), accounts: z.array(z.object({ id: z.string(), name: z.string() })),
  changes: z.array(changeRow.extend({ accountName: z.string(), personId: z.string().nullable(), personName: z.string().nullable(), fact: factRef.nullable() })),
});
export type ChangesView = z.infer<typeof changesView>;

export const jobRow = z.object({
  id: z.string(), label: z.string(), state: z.string(), progress: z.number(), stepText: z.string(), costUsd: z.number(),
});
export type JobRow = z.infer<typeof jobRow>;

export const homeView = z.object({
  now: date,
  counts: z.object({ accounts: z.number(), teams: z.number(), people: z.number() }),
  lastRefreshAt: date.nullable(),
  review: z.object({ total: z.number(), personMatches: z.number(), teamMerges: z.number(), conflicts: z.number() }),
  oldRelationships: z.array(z.object({ teamId: z.string(), label: z.string() })),
  salesforce: z.object({ ready: z.number(), conflicts: z.number() }),
  accounts: z.array(accountRow),
  changes: z.array(changeRow),
  jobs: z.array(jobRow),
});
export type HomeView = z.infer<typeof homeView>;

export const noteRow = z.object({ id: z.string(), at: date, body: z.string() });
export const personRow = z.object({
  id: z.string(), name: z.string(), title: z.string().nullable(), current: z.boolean(), since: date.nullable(),
  accountId: z.string(), accountName: z.string(), teamId: z.string().nullable(), teamName: z.string().nullable(),
});
export type PersonRow = z.infer<typeof personRow>;

const leadLabel = z.object({ name: z.string(), confirmed: z.boolean() }).nullable();

export const teamCard = z.object({
  id: z.string(), name: z.string(), function: z.string(), status: keys(TEAM_STATUS),
  /** Basis of the claim that this team exists where it is drawn. */
  basis, people: z.number(), pastPeople: z.number(), lead: leadLabel,
  relationship: keys(RELATIONSHIP), sentiment: keys(SENTIMENT), openness: keys(OPENNESS),
  coveragePct: z.number(), tools: z.array(z.string()),
  lastChange: z.object({ at: date, text: z.string() }).nullable(),
});
export type TeamCardData = z.infer<typeof teamCard>;

export const accountView = z.object({
  now: date,
  id: z.string(), name: z.string(), website: z.string().nullable(), owner: z.string().nullable(), refreshedAt: date.nullable(),
  counts: z.object({ teams: z.number(), people: z.number() }),
  leader: z.object({ id: z.string(), name: z.string(), title: z.string(), note: z.string(), fact: factRef }).nullable(),
  groups: z.array(z.object({
    id: z.string().nullable(), name: z.string(), leaderId: z.string().nullable(), caption: z.string().nullable(), fact: factRef.nullable(), teams: z.array(teamCard),
  })),
  facts: z.array(z.object({ label: z.string(), value: z.string(), fact: factRef })),
  tools: z.array(z.object({ name: z.string(), teams: z.number(), replacing: z.number() })),
  next: z.object({ text: z.string(), action: z.string() }).nullable(),
  people: z.array(z.lazy(() => personRow)),
});
export type AccountView = z.infer<typeof accountView>;

export const evidenceItem = z.object({
  quote: z.string(), verified: z.boolean(), sourceKind: z.string(), sourceTitle: z.string(),
  publishedAt: date.nullable(), foundAt: date, docId: z.string(), savedPage: z.boolean(),
});
export const evidenceView = z.object({
  claimId: z.string(), basis, items: z.array(evidenceItem), enteredAt: date.nullable(),
});
export type EvidenceView = z.infer<typeof evidenceView>;

const teamMember = z.object({
  personId: z.string(), name: z.string(), title: z.string().nullable(), since: date.nullable(), until: date.nullable(), fact: factRef,
});

export const teamView = z.object({
  now: date,
  id: z.string(), name: z.string(), function: z.string(), status: keys(TEAM_STATUS), isGroup: z.boolean(),
  account: z.object({ id: z.string(), name: z.string() }),
  parent: z.object({ id: z.string(), name: z.string() }).nullable(),
  aliases: z.array(z.string()), refreshedAt: date.nullable(),
  counts: z.object({ members: z.number(), pastMembers: z.number(), openRoles: z.number() }),
  coverage: z.array(z.object({ part: z.enum(COVERAGE_PARTS), met: z.boolean() })),
  relationship: z.object({
    relationship: keys(RELATIONSHIP), sentiment: keys(SENTIMENT), openness: keys(OPENNESS),
    lastContactAt: date.nullable(), contact: z.string().nullable(), contactId: z.string().nullable(), note: z.string().nullable(),
    enteredAt: date, old: z.boolean(),
  }).nullable(),
  relationshipHistory: z.array(z.object({ id: z.string(), enteredAt: date, relationship: keys(RELATIONSHIP), sentiment: keys(SENTIMENT), openness: keys(OPENNESS), note: z.string().nullable() })),
  notes: z.array(z.lazy(() => noteRow)),
  summary: z.object({ text: z.string(), sources: z.number(), fact: factRef }).nullable(),
  responsibilities: z.array(z.object({ text: z.string(), sources: z.number(), fact: factRef })),
  priorities: z.array(z.object({ text: z.string(), meta: z.string(), fact: factRef, evidence: evidenceView })),
  tools: z.array(z.object({ id: z.string(), basis, name: z.string(), use: keys(TOOL_USE), evidence: z.string(), lastSeenAt: date.nullable(), claimId: z.string().nullable() })),
  toolsTotal: z.number(),
  published: z.array(z.object({ id: z.string(), type: keys(WORK_TYPE), title: z.string(), meta: z.string() })),
  publishedCounts: z.string(),
  openRoles: z.array(z.object({ id: z.string(), title: z.string(), names: z.string().nullable(), postedAt: date })),
  leads: z.array(z.object({
    personId: z.string(), name: z.string(), title: z.string(), reason: z.string(), confirmed: z.boolean(),
  })),
  gaps: z.array(z.object({ part: z.enum(COVERAGE_PARTS), title: z.string(), how: z.string(), action: z.string() })),
  members: z.array(teamMember),
  pastMembers: z.array(teamMember),
  changes: z.array(z.object({ id: z.string(), at: date, text: z.string() })),
});
export type TeamView = z.infer<typeof teamView>;

export const personView = z.object({
  now: date,
  id: z.string(), name: z.string(), title: z.string().nullable(), plainTitle: z.string().nullable(), location: z.string().nullable(), current: z.boolean(), startDate: date.nullable(),
  identity: z.enum(['confirmed', 'needs_review', 'entered']), lastCheckedAt: date.nullable(),
  account: z.object({ id: z.string(), name: z.string() }),
  team: z.object({ id: z.string(), name: z.string() }).nullable(),
  leadOf: z.object({ name: z.string(), confirmed: z.boolean() }).nullable(),
  careerSource: z.string().nullable(),
  roles: z.array(z.object({
    id: z.string(), title: z.string(), employer: z.string(), start: date.nullable(), end: date.nullable(), description: z.string().nullable(),
    team: z.object({ id: z.string().nullable(), name: z.string(), note: z.string().nullable(), fact: factRef }).nullable(),
  })),
  work: z.array(z.object({ id: z.string(), type: keys(WORK_TYPE), title: z.string(), meta: z.string() })),
  publishesMost: z.string().nullable(),
  notes: z.array(z.lazy(() => noteRow)),
  match: z.object({ score: z.number(), signals: z.array(z.object({ label: z.string(), weight: z.number() })) }).nullable(),
  links: z.array(z.object({ id: z.string(), kind: z.string(), url: z.string().nullable(), how: z.string(), fact: factRef })),
});
export type PersonView = z.infer<typeof personView>;

export const accountsView = z.object({ now: date, accounts: z.array(accountRow) });
export const teamRow = teamCard.extend({ accountId: z.string(), accountName: z.string() });
export type TeamRow = z.infer<typeof teamRow>;
export const teamsView = z.object({ now: date, teams: z.array(teamRow) });
export const peopleView = z.object({ now: date, people: z.array(personRow) });

/** Names for the choices in forms. */
export const optionsView = z.object({
  accounts: z.array(z.object({ id: z.string(), name: z.string() })), functions: z.array(z.string()), tools: z.array(z.string()),
  groups: z.array(z.object({ id: z.string(), name: z.string() })), teams: z.array(z.object({ id: z.string(), name: z.string() })), people: z.array(z.object({ id: z.string(), name: z.string(), title: z.string().nullable() })),
});

export const docView = z.object({ id: z.string(), title: z.string(), sourceKind: z.string(), url: z.string().nullable(), fetchedAt: date, publishedAt: date.nullable(), text: z.string().nullable() });
export const searchHit = z.object({ kind: z.enum(['account', 'team', 'person', 'tool']), id: z.string(), name: z.string(), detail: z.string() });
export type SearchHit = z.infer<typeof searchHit>;
export const searchView = z.object({ hits: z.array(searchHit) });

/** What every change answers with. editId is what Undo needs. */
export const savedView = z.object({ message: z.string(), editId: z.string().nullable(), id: z.string().nullable(), switched: z.boolean() });
export type SavedView = z.infer<typeof savedView>;
export const editsView = z.object({ edits: z.array(z.object({ id: z.string(), label: z.string(), at: date, undoneAt: date.nullable() })) });

export const importView = z.object({
  header: z.array(z.string()), mapping: z.record(z.string(), z.number()), examples: z.array(z.array(z.string())), rowCount: z.number(), missing: z.array(z.string()),
  preview: z.object({
    counts: z.object({ new: z.number(), changed: z.number(), same: z.number(), skipped: z.number() }), made: z.object({ accounts: z.number(), teams: z.number(), people: z.number() }), keptYours: z.number(),
    rows: z.array(z.object({ line: z.number(), name: z.string(), action: z.enum(['new', 'changed', 'same', 'skipped']), detail: z.string() })),
  }).nullable(),
});
export type ImportView = z.infer<typeof importView>;

export const settingsView = z.object({
  monthlyCapUsd: z.number(), excludedRegions: z.array(z.string()), hasClaudeKey: z.boolean(), retentionDays: z.number(), dataFile: z.string(),
  workspace: z.enum(['own', 'sample']), hasSample: z.boolean(), own: z.object({ accounts: z.number(), teams: z.number(), people: z.number() }),
  backups: z.array(z.object({ name: z.string(), at: date, sizeKb: z.number() })), backupFolder: z.string(),
});
export const tokensView = z.object({ tokens: z.array(z.object({ id: z.string(), label: z.string(), scope: z.enum(['read', 'read_write']), createdAt: date, lastUsedAt: date.nullable() })) });
export const newTokenView = z.object({ token: z.string() });
export type SettingsView = z.infer<typeof settingsView>;
