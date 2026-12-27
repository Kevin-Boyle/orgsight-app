import type { Db } from '../db/client.ts';
import type { SearchHit } from '@orgsight/shared';

/**
 * Full-text search over names, held in memory and rebuilt after a change.
 * Keeping it out of the database file means a deleted person cannot linger in an index.
 */
function build(db: Db) {
  const run = (sql: string) => db.sqlite.exec(sql);
  run(`create virtual table if not exists temp.finder using fts5(kind unindexed, ref unindexed, name, more, prefix='1 2 3', tokenize='unicode61 remove_diacritics 2');
    delete from temp.finder;
    insert into temp.finder select 'account', id, name, coalesce(website, '') from account;
    insert into temp.finder select 'team', t.id, t.name, a.name || ' ' || t.function || coalesce((select ' ' || group_concat(name, ' ') from team_alias where team_id = t.id), '') from team t join account a on a.id = t.account_id where t.kind = 'team';
    insert into temp.finder select 'person', p.id, p.name, coalesce(p.title, '') || ' ' || a.name from person p join account a on a.id = p.account_id;
    insert into temp.finder select 'tool', id, name, '' from tool where id in (select tool_id from team_tool);`);
  db.searchStale = false;
}

export function search(db: Db, text: string, perKind = 6): SearchHit[] {
  const words = text.normalize('NFKC').match(/[\p{L}\p{N}]+/gu)?.slice(0, 8);
  if (!words) return [];
  if (db.searchStale) build(db);
  const found = db.sqlite.prepare(`select kind, ref from (select kind, ref, row_number() over (partition by kind order by score, name) n from (select kind, ref, name, bm25(finder, 0, 0, 8.0, 1.0) score from temp.finder where finder match ?)) where n <= ?`)
    .all(words.map((w) => `"${w}"*`).join(' '), perKind) as { kind: SearchHit['kind']; ref: string }[];
  const detail = {
    account: db.sqlite.prepare("select name, coalesce(website, '') detail from account where id = ?"),
    team: db.sqlite.prepare('select t.name, a.name detail from team t join account a on a.id = t.account_id where t.id = ?'),
    person: db.sqlite.prepare("select p.name, coalesce(p.title || ', ', '') || a.name detail from person p join account a on a.id = p.account_id where p.id = ?"),
    tool: db.sqlite.prepare("select name, (select count(*) from team_tool where tool_id = tool.id) || ' teams' detail from tool where id = ?"),
  };
  const order = ['account', 'team', 'person', 'tool'];
  return found.map((f) => ({ kind: f.kind, id: f.ref, ...(detail[f.kind].get(f.ref) as { name: string; detail: string }) }))
    .map((h) => (h.kind === 'tool' && h.detail === '1 teams' ? { ...h, detail: '1 team' } : h)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
