import { queryOptions } from '@tanstack/react-query';
import { accountsView, newTokenView, tokensView, briefView, agentsView, changesView, type ChangesQuery, docView, editsView, importView, optionsView, peopleView, savedView, searchView, settingsView, teamsView, type ImportInput } from '@orgsight/shared';
import {
  accountView, evidenceView, homeView, personView, shellView, teamView, daysBetween, type AccountView, type HomeView, type PersonView, type TeamView,
} from '@orgsight/shared';
import type { ZodType } from 'zod';

export class ApiError extends Error {
  status: number;
  code: string | undefined;
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code; }
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
export async function call<T>(method: Method, path: string, schema: ZodType<T>, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  } catch {
    throw new ApiError(0, 'Orgsight is not answering. Start it again in the terminal, then retry.');
  }
  const data = await res.json().catch(() => null) as { error?: string; code?: string } | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'The app could not read this from its database.', data?.code);
  return schema.parse(data);
}

const get = <T,>(path: string, schema: ZodType<T>) => call('GET', path, schema);
export const send = (method: Method, path: string, body?: unknown) => call(method, path, savedView, body);
export const previewImport = (input: ImportInput) => call('POST', '/import/preview', importView, input);

export const accountsQuery = queryOptions({ queryKey: ['accounts'], queryFn: () => get('/accounts', accountsView) });
export const teamsQuery = queryOptions({ queryKey: ['teams'], queryFn: () => get('/teams', teamsView) });
export const peopleQuery = queryOptions({ queryKey: ['people'], queryFn: () => get('/people', peopleView) });
export const optionsQuery = (account?: string) => queryOptions({ queryKey: ['options', account ?? ''], queryFn: () => get(`/options${account ? `?account=${encodeURIComponent(account)}` : ''}`, optionsView) });
export const searchQuery = (q: string) => queryOptions({ queryKey: ['search', q], queryFn: () => get(`/search?q=${encodeURIComponent(q)}`, searchView) });
export const settingsQuery = queryOptions({ queryKey: ['settings'], queryFn: () => get('/settings', settingsView) });
export const agentsQuery = queryOptions({ queryKey: ['agents'], queryFn: () => get('/agents', agentsView), refetchInterval: 30_000 });
export const changesQueryOf = (f: ChangesQuery) => { const q = new URLSearchParams(Object.entries(f).flatMap(([k, v]) => (v ? [[k, String(v)]] : []))).toString(); return queryOptions({ queryKey: ['changes', q], queryFn: () => get(`/changes${q ? `?${q}` : ''}`, changesView) }); };
export const briefQueryOf = (kind: 'teams' | 'accounts', id: string, mine: boolean) => queryOptions({ queryKey: ['brief', kind, id, mine], queryFn: () => get(`/${kind}/${id}/brief${mine ? '' : '?mine=no'}`, briefView) });
export const tokensQuery = queryOptions({ queryKey: ['tokens'], queryFn: () => get('/tokens', tokensView) });
export const createToken = (label: string, scope: 'read' | 'read_write') => call('POST', '/tokens', newTokenView, { label, scope });
export const editsQuery = queryOptions({ queryKey: ['edits'], queryFn: () => get('/edits', editsView) });
export const docQuery = (id: string) => queryOptions({ queryKey: ['doc', id], queryFn: () => get(`/docs/${id}`, docView) });
export const shellQuery = queryOptions({ queryKey: ['shell'], queryFn: () => get('/shell', shellView) });
export const homeQuery = queryOptions<HomeView>({ queryKey: ['home'], queryFn: () => get('/home', homeView) });
export const accountQuery = (id: string) => queryOptions<AccountView>({ queryKey: ['account', id], queryFn: () => get(`/accounts/${id}`, accountView) });
export const teamQuery = (id: string) => queryOptions<TeamView>({ queryKey: ['team', id], queryFn: () => get(`/teams/${id}`, teamView) });
export const personQuery = (id: string) => queryOptions<PersonView>({ queryKey: ['person', id], queryFn: () => get(`/people/${id}`, personView) });
export const evidenceQuery = (id: string) => queryOptions({ queryKey: ['evidence', id], queryFn: () => get(`/claims/${id}/evidence`, evidenceView) });

// Dates are plain local dates, so they are read from the text and never shifted by a time zone.
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (d: string) => M[Number(d.slice(5, 7)) - 1];
export const shortDate = (d: string, now?: string) => (d.length < 8 ? monthYear(d) : `${month(d)} ${Number(d.slice(8, 10))}${now && d.slice(0, 4) !== now.slice(0, 4) ? `, ${d.slice(0, 4)}` : ''}`);
export const fullDate = (d: string) => (d.length < 8 ? monthYear(d) : `${month(d)} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`);
export const monthYear = (d: string) => (d.length < 7 ? d : `${month(d)} ${d.slice(0, 4)}`);
export const year = (d: string) => d.slice(0, 4);
export const clockTime = (d: string) => {
  const h = Number(d.slice(11, 13));
  return `${h % 12 || 12}:${d.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`;
};
export const age = (d: string, now: string) => {
  const n = daysBetween(d, now);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const initials = (name: string) => name.split(' ').map((w) => w[0]).slice(0, 2).join('');
