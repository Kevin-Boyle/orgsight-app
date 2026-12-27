import { RELATIONSHIP, TEAM_STATUS } from '@orgsight/shared';
import type { Db } from '../db/client.ts';
import * as views from './views.ts';

/** A cell that starts like a formula is given a quote mark first, so a spreadsheet shows it and does not run it. */
const cell = (v: unknown) => { const t = v === null || v === undefined ? '' : String(v), safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe; };
const file = (head: string[], rows: unknown[][]) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

export const EXPORTS = {
  accounts: (db: Db) => file(['Account', 'Website', 'Owner', 'Teams', 'People', 'Coverage %'], views.home(db).accounts.map((a) => { const x = views.account(db, a.id)!; return [a.name, x.website, x.owner, a.teams, a.people, a.coveragePct]; })),
  teams: (db: Db) => file(['Team', 'Account', 'Function', 'Status', 'Lead', 'Lead confirmed', 'People', 'Relationship', 'Coverage %', 'Tools'], views.teamRows(db).map((t) => [t.name, t.accountName, t.function, TEAM_STATUS[t.status], t.lead?.name, t.lead ? (t.lead.confirmed ? 'yes' : 'no') : '', t.people, RELATIONSHIP[t.relationship], t.coveragePct, t.tools.join('; ')])),
  people: (db: Db) => file(['Full name', 'Account', 'Title', 'Team', 'Start date', 'Still there'], views.peopleRows(db).map((p) => [p.name, p.accountName, p.title, p.teamName, p.since, p.current ? 'yes' : 'no'])),
};
