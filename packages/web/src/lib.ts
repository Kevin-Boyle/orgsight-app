import { queryOptions } from '@tanstack/react-query';
import {
  accountView, evidenceView, homeView, personView, shellView, teamView, daysBetween, type AccountView, type HomeView, type PersonView, type TeamView,
} from '@orgsight/shared';
import type { ZodType } from 'zod';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function get<T>(path: string, schema: ZodType<T>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`);
  } catch {
    throw new ApiError(0, 'Orgsight is not answering. Start it again in the terminal, then retry.');
  }
  const body = await res.json().catch(() => null) as { error?: string } | null;
  if (!res.ok) throw new ApiError(res.status, body?.error ?? 'The app could not read this from its database.');
  return schema.parse(body);
}

export const shellQuery = queryOptions({ queryKey: ['shell'], queryFn: () => get('/shell', shellView) });
export const homeQuery = queryOptions<HomeView>({ queryKey: ['home'], queryFn: () => get('/home', homeView) });
export const accountQuery = (id: string) => queryOptions<AccountView>({ queryKey: ['account', id], queryFn: () => get(`/accounts/${id}`, accountView) });
export const teamQuery = (id: string) => queryOptions<TeamView>({ queryKey: ['team', id], queryFn: () => get(`/teams/${id}`, teamView) });
export const personQuery = (id: string) => queryOptions<PersonView>({ queryKey: ['person', id], queryFn: () => get(`/people/${id}`, personView) });
export const evidenceQuery = (id: string) => queryOptions({ queryKey: ['evidence', id], queryFn: () => get(`/claims/${id}/evidence`, evidenceView) });

// Dates are plain local dates, so they are read from the text and never shifted by a time zone.
const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (d: string) => M[Number(d.slice(5, 7)) - 1];
export const shortDate = (d: string, now?: string) => `${month(d)} ${Number(d.slice(8, 10))}${now && d.slice(0, 4) !== now.slice(0, 4) ? `, ${d.slice(0, 4)}` : ''}`;
export const fullDate = (d: string) => `${month(d)} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
export const monthYear = (d: string) => `${month(d)} ${d.slice(0, 4)}`;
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
