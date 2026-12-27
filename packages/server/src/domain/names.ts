/** Folding names so that two spellings of one name compare equal. */
const plain = (t: string) => t.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const foldName = (t: string) => plain(t).replace(/ /g, ' ');
/** From the spec: drop team, group and org, and read eng as engineering. */
export const foldTeam = (t: string) => {
  const words = plain(t).split(' ').map((w) => (w === 'eng' ? 'engineering' : w));
  const kept = words.filter((w) => !['team', 'group', 'org'].includes(w));
  return (kept.length ? kept : words).join(' ');
};
const COMPANY = new Set(['inc', 'incorporated', 'llc', 'ltd', 'limited', 'corp', 'corporation', 'co', 'company', 'plc', 'gmbh', 'ag', 'sa', 'the']);
export const foldCompany = (t: string) => {
  const words = plain(t).split(' ');
  const kept = words.filter((w) => !COMPANY.has(w));
  return (kept.length ? kept : words).join(' ');
};
export const tidyWebsite = (t: string | null | undefined) => (t ? t.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#].*$/, '').toLowerCase() || null : null);
/** "Kestrel" for Kestrel Logistics. Used where space is short. */
export const shortName = (name: string) => {
  if (name.length <= 14) return name;
  const words = name.split(/\s+/).filter((w, i) => !(i === 0 && /^the$/i.test(w)));
  return words[0]!.length >= 4 ? words[0]!.replace(/,$/, '') : words.slice(0, 2).join(' ').replace(/,$/, '');
};
