import { cn } from '@/lib/cn';

export type Column<T> = { key: string; header: string; cell: (row: T) => React.ReactNode; numeric?: boolean; className?: string };

/** Desktop table, horizontally scrollable on small screens. Below 700px pass `cardBelow` to render cards instead. */
export function Table<T>({ columns, rows, rowKey, onRowClick, cardBelow, caption }: {
  columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void; cardBelow?: (r: T) => React.ReactNode; caption?: string;
}) {
  return (
    <>
      <div className={cn('overflow-x-auto', cardBelow && 'max-[699px]:hidden')}>
        <table className="w-full border-collapse">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn('px-3 py-2.5 text-left text-xs font-bold text-mut', c.numeric && 'text-right')}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cn(onRowClick && 'cursor-pointer hover:bg-tile')}>
                {columns.map((c) => (
                  <td key={c.key} className={cn('border-t border-sep px-3 py-2.5 align-middle text-sm', c.numeric && 'text-right whitespace-nowrap', c.className)}>{c.cell(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cardBelow && (
        <div className="divide-y divide-sep min-[700px]:hidden">
          {rows.map((r) => (
            <div key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}>{cardBelow(r)}</div>
          ))}
        </div>
      )}
    </>
  );
}
