import type { Schedule } from '@orgsight/shared';

const pad = (n: number) => String(n).padStart(2, '0');
/** The first time after `after` that the schedule falls on. Both are plain local times. */
export function nextRun(sc: Schedule, after: string): string | null {
  if (sc.every === 'manual') return null;
  const d = new Date(`${after.slice(0, 10)}T00:00:00Z`);
  for (let i = 0; i < 63; i++, d.setUTCDate(d.getUTCDate() + 1)) {
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    // The 31st of a shorter month is its last day.
    const fits = sc.every === 'day' || (sc.every === 'week' ? d.getUTCDay() === sc.weekday : d.getUTCDate() === Math.min(sc.day, last));
    const at = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${sc.time}:00`;
    if (fits && at > after) return at;
  }
  return null;
}
