/** What the forms send. The same schema checks it in the browser and on the server. */
import { z } from 'zod';
import { OPENNESS, RELATIONSHIP, SENTIMENT, TEAM_STATUS, TOOL_USE } from './constants.ts';
import { REGIONS } from './regions.ts';

const keys = <T extends Record<string, string>>(o: T) => z.enum(Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]);
const id = z.string().min(1).max(120).regex(/^[a-z0-9-]+$/);
const need = (what: string, max = 200) => z.string().trim().min(1, `Enter ${what}.`).max(max, `Keep ${what} under ${max} characters.`);
/** Optional text. An empty box clears the value. */
const maybe = (max = 200) => z.string().trim().max(max, `Keep this under ${max} characters.`).nullable().transform((v) => v || null).optional();
/** A year, a month or a day. */
export const looseDate = z.string().trim().regex(/^(\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?)?$/, 'Write the date as 2024, 2024-03 or 2024-03-15.').nullable().transform((v) => v || null).optional();
const webLink = z.string().trim().max(500).regex(/^https?:\/\/[^\s]+\.[^\s]+$/i, 'Paste a full web address that starts with https://.');

export const accountInput = z.object({ name: need('a name'), website: maybe(), owner: maybe(), parent: maybe(), headquarters: maybe(), size: maybe(), leaderId: id.nullable().optional() });
export type AccountInput = z.input<typeof accountInput>;
export const accountPatch = accountInput.partial();

export const teamInput = z.object({
  name: need('a name'), function: maybe(60), status: keys(TEAM_STATUS).optional(),
  /** The group it sits in, by name. A new name makes a new group. */
  group: maybe(), summary: maybe(2000),
});
export type TeamInput = z.input<typeof teamInput>;
export const teamPatch = teamInput.partial();
export const groupPatch = z.object({ name: need('a name').optional(), leaderId: id.nullable().optional() });

export const personInput = z.object({
  accountId: id, name: need('a name'), title: maybe(), location: maybe(), teamId: id.nullable().optional(), startDate: looseDate, profileUrl: webLink.nullable().or(z.literal('').transform(() => null)).optional(),
  /** Set after the user is told that they deleted this person before. */
  addAgain: z.boolean().optional(),
});
export type PersonInput = z.input<typeof personInput>;
export const personPatch = personInput.omit({ accountId: true, addAgain: true, profileUrl: true }).partial().extend({ left: z.boolean().optional() });

export const itemInput = z.object({ kind: z.enum(['responsibility', 'priority']), text: need('some text', 400) });
export const toolInput = z.object({ name: need('a tool', 80), use: keys(TOOL_USE) });
export const relationshipInput = z.object({
  relationship: keys(RELATIONSHIP), sentiment: keys(SENTIMENT), openness: keys(OPENNESS),
  lastContactAt: looseDate, contactPersonId: id.nullable().optional(), note: maybe(2000),
});
export type RelationshipInput = z.input<typeof relationshipInput>;
export const noteInput = z.object({ subjectType: z.enum(['team', 'person']), subjectId: id, body: need('a note', 5000) });
export const leadInput = z.object({ personId: id.nullable() });
export const linkInput = z.object({ kind: need('a kind', 40), url: webLink });

export const IMPORT_FIELDS = {
  accounts: { name: 'Account name', website: 'Website', parent: 'Parent company', headquarters: 'Headquarters', size: 'Engineering size', owner: 'Owner' },
  contacts: { name: 'Full name', firstName: 'First name', lastName: 'Last name', account: 'Account', title: 'Title', team: 'Team', startDate: 'Start date', city: 'City or location', country: 'Country', profileUrl: 'Profile link' },
} as const;
export type ImportKind = keyof typeof IMPORT_FIELDS;
export const importInput = z.object({
  kind: z.enum(['accounts', 'contacts']), filename: z.string().max(200), csv: z.string().min(1, 'The file is empty.').max(8_000_000, 'The file is larger than 8 MB. Split it and import the parts.'),
  /** Field to column number. Left out on the first call, which suggests one. */
  mapping: z.record(z.string(), z.number().int().min(0)).optional(),
});
export type ImportInput = z.infer<typeof importInput>;

export const settingsInput = z.object({
  monthlyCapUsd: z.number().min(0, 'Enter 0 or more.').max(10_000, 'Enter 10,000 or less.').optional(),
  excludedRegions: z.array(keys(REGIONS)).optional(),
});
export const keyInput = z.object({ key: z.string().trim().regex(/^sk-ant-[A-Za-z0-9_-]{20,300}$/, 'This does not look like a Claude API key. It starts with sk-ant-.') });
export const tokenInput = z.object({ label: z.string().trim().min(1, 'Name the program that will use it.').max(60, 'Keep the name under 60 characters.'), scope: z.enum(['read', 'read_write']) });
export const workspaceInput = z.object({ active: z.enum(['own', 'sample']) });
