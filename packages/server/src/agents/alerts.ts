import { FEED } from '@orgsight/shared';

export interface AlertItem { id: string; title: string; url: string | null; at: string | null }
export type FetchFeed = (url: string) => Promise<string>;
const LIMIT = 2_000_000;

/** Reads one Google Alerts feed. Only that one kind of address is ever asked for, and redirects are refused. */
export const fetchFeed: FetchFeed = async (url) => {
  if (!FEED.test(url)) throw new Error('This is not a Google Alerts feed link.');
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { accept: 'application/atom+xml' } });
  if (!res.ok) throw new Error(res.status === 404 ? 'Google has no feed at this link. The alert may have been deleted.' : `Google answered with error ${res.status}.`);
  let size = 0; const parts: Uint8Array[] = [];
  for await (const p of res.body!) { size += p.length; if (size > LIMIT) throw new Error('The feed is larger than expected.'); parts.push(p); }
  return Buffer.concat(parts).toString('utf8');
};

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (t: string) => t.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, h, n) => {
  if (n) return NAMED[n.toLowerCase()] ?? all;
  const code = d ? Number(d) : parseInt(h, 16);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});
/** Titles arrive as escaped HTML. Only their plain words are kept. */
const words = (t: string) => decode(decode(t.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '')).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim().slice(0, 300);
const tag = (xml: string, name: string) => new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? '';

/** Google wraps each result in its own redirect link. The real address is inside it. */
function realLink(href: string): string | null {
  try {
    const u = new URL(href), inner = u.hostname === 'www.google.com' && u.pathname === '/url' ? new URL(u.searchParams.get('url') ?? u.searchParams.get('q') ?? '') : u;
    return ['http:', 'https:'].includes(inner.protocol) ? inner.href : null;
  } catch { return null; }
}
export function readFeed(xml: string): AlertItem[] {
  if (!/<feed\b/.test(xml)) throw new Error('Google did not send an alert feed.');
  return [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: words(tag(e!, 'id')), title: words(tag(e!, 'title')), url: realLink(decode(/<link\b[^>]*\bhref="([^"]*)"/.exec(e!)?.[1] ?? '')), at: /^\d{4}-\d\d-\d\d/.exec(tag(e!, 'published').trim())?.[0] ?? null,
  })).filter((i) => i.title);
}
