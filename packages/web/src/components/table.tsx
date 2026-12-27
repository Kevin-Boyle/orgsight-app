import { useState, type ReactNode } from 'react';

export interface Column<T> { key: string; head: string; width: string; cell: (row: T) => ReactNode; sort?: (row: T) => string | number; rowHead?: boolean }

export function DataTable<T extends { id: string }>({ label, columns, rows, minWidth, initial, limit = Infinity }: {
  label: string; columns: Column<T>[]; rows: T[]; minWidth: number; limit?: number; initial?: { key: string; desc: boolean };
}) {
  const [sort, setSort] = useState(initial);
  const by = columns.find((c) => c.key === sort?.key)?.sort;
  const sorted = by ? [...rows].sort((a, b) => {
    const x = by(a), y = by(b);
    return (x < y ? -1 : x > y ? 1 : 0) * (sort!.desc ? -1 : 1);
  }) : rows;
  const cell = 'border-b border-[#e6e8ee] px-3 py-2.5 text-left align-top group-last:border-b-0';
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full border-separate border-spacing-0 text-control" style={{ minWidth }}>
        <thead>
          <tr>
            {columns.map((c) => {
              const on = sort?.key === c.key;
              return (
                <th key={c.key} scope="col" style={{ width: c.width }} aria-sort={on ? (sort!.desc ? 'descending' : 'ascending') : undefined} className="border-b border-[#e6e8ee] bg-thead px-3 py-0 text-left text-label font-semibold tracking-[0.04em] text-muted uppercase">
                  {c.sort ? (
                    <button type="button" className="-mx-1 flex min-h-[37px] items-center gap-1 px-1 text-left uppercase tracking-[0.04em] hover:text-ink" onClick={() => setSort({ key: c.key, desc: on ? !sort!.desc : typeof rows[0] !== 'undefined' && typeof c.sort!(rows[0]) === 'number' })}>
                      {c.head}<span aria-hidden className="w-2">{on ? (sort!.desc ? '↓' : '↑') : ''}</span>
                    </button>
                  ) : <span className="flex min-h-[37px] items-center">{c.head}</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((r) => (
            <tr key={r.id} className="group hover:bg-thead">
              {columns.map((c) => c.rowHead
                ? <th key={c.key} scope="row" className={`${cell} font-semibold`}>{c.cell(r)}</th>
                : <td key={c.key} className={cell}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
