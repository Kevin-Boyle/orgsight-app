import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb, type Db } from '../src/db/client.ts';
import { seed } from '../src/db/seed.ts';
import * as s from '../src/db/schema.ts';
import { accountBrief, teamBrief } from '../src/domain/brief.ts';

let db: Db;
beforeAll(() => { db = openDb(':memory:'); seed(db); });
afterAll(() => { db.sqlite.close(); });
const SP = 'kestrel-logistics-storage-platform';

describe('briefs', () => {
  it('gives every statement a source that is listed, for every sample team and account', () => {
    const all = [...db.select().from(s.team).all().filter((t) => t.kind === 'team').map((t) => teamBrief(db, t.id, true)!), ...db.select().from(s.account).all().map((a) => accountBrief(db, a.id, true)!)];
    expect(all.length).toBeGreaterThan(40);
    for (const b of all) for (const l of b.sections.flatMap((x) => x.lines)) { expect(l.refs.length).toBeGreaterThan(0); for (const r of l.refs) expect(b.sources[r - 1]).toBeTruthy(); }
  });
  it('covers work, priorities, people, tools and where the user stands', () => {
    expect(teamBrief(db, SP, true)!.sections.map((x) => x.title)).toEqual(['What they do', 'What matters to them now', 'People', 'Tools', 'Where you stand']);
  });
  it('leaves out the user’s own view and its sources when asked', () => {
    const b = teamBrief(db, SP, false)!;
    expect(b.sections.map((x) => x.title)).not.toContain('Where you stand');
    expect(b.markdown).not.toMatch(/Your (note|relationship)/);
  });
  it('drops a statement with no source, and keeps formatting in names from acting', () => {
    const d = openDb(':memory:'); seed(d);
    d.sqlite.prepare("update claim set value = ? where subject_id = ? and field = 'summary'").run(JSON.stringify('<img src=x> [click](http://evil.example) *now*'), SP);
    expect(teamBrief(d, SP, true)!.markdown).toContain('\\<img src=x\\> \\[click\\](http://evil.example) \\*now\\*');
    d.sqlite.prepare('delete from evidence').run();
    expect(JSON.stringify(teamBrief(d, SP, false)!.sections)).not.toContain('evil.example');
    d.sqlite.close();
  });
});

it('cites a team’s group in the account brief, and marks it when it is inferred', () => {
  const line = accountBrief(db, 'kestrel-logistics', true)!.sections.find((x) => x.title === 'Teams')!.lines.find((l) => l.text.startsWith('Storage Platform'))!;
  expect(line).toMatchObject({ text: 'Storage Platform, in Infrastructure.', inferred: true });
});
