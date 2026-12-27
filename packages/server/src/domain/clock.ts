import type { Db } from '../db/client.ts';
import * as s from '../db/schema.ts';

export const localNow = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
};
/** The sample workspace is frozen in time, so its ages stay true. */
export function clock(db: Db) {
  const w = db.select().from(s.workspace).get();
  if (!w) throw new Error('The database has no workspace. Start the app again.');
  return { now: w.asOf ?? localNow(), isSample: w.isSample, workspaceId: w.id };
}
