/** Reads comma, semicolon or tab separated text, with quoted cells and line breaks inside them. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const head = text.slice(0, text.search(/\r?\n|$/));
  const sep = [',', ';', '\t'].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n: string | number) => String(n).padStart(2, '0');
/** "2024-03-15", "3/15/2024", "Mar 2024" or "2024". Null when it is not a date. */
export function readDate(t: string): string | null {
  const v = t.trim();
  let m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?(?:[T ].*)?$/.exec(v);
  if (m) return check(m[1]!, m[2], m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v);
  if (m) return Number(m[1]) > 12 ? check(m[3]!, m[2], m[1]) : check(m[3]!, m[1], m[2]);
  m = /^(?:(\d{1,2}) )?([a-z]{3})[a-z]*\.?,? (?:(\d{1,2}),? )?(\d{4})$/i.exec(v);
  const i = m ? MONTHS.indexOf(m[2]!.toLowerCase()) : -1;
  return m && i >= 0 ? check(m[4]!, String(i + 1), m[1] ?? m[3]) : null;
}
const check = (y: string, m?: string, d?: string) =>
  m && (Number(m) < 1 || Number(m) > 12) || d && (Number(d) < 1 || Number(d) > 31) ? null : [y, m && two(m), d && two(d)].filter(Boolean).join('-');
