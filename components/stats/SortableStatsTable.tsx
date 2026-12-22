'use client'

import type { ReactNode } from 'react'
import { useLocale, useMessages } from 'next-intl'
import SortableTh from '@/components/ui/SortableTh'
import { useTableSort } from '@/hooks/useTableSort'
import type { StatsColumn } from '@/lib/stats/columns'

const COLUMN_LABELS: Record<'es' | 'en', Record<string, string>> = {
  es: {
    player: 'Jugador', rival: 'Rival', games: 'PJ', minutes: 'MIN', points: 'PTS',
    rebounds: 'REB', assists: 'AST', steals: 'ROB', blocks: 'TAP', turnovers: 'PER',
    fouls: 'FC', fgPercent: '%TC', plusMinus: '+/-', attended: 'Asistencias',
    totalSessions: 'Sesiones', attendancePercent: '% Asistencia', rating: 'Valoración',
  },
  en: {
    player: 'Player', rival: 'Rival', games: 'GP', minutes: 'MIN', points: 'PTS',
    rebounds: 'REB', assists: 'AST', steals: 'STL', blocks: 'BLK', turnovers: 'TO',
    fouls: 'PF', fgPercent: 'FG%', plusMinus: '+/-', attended: 'Attended',
    totalSessions: 'Sessions', attendancePercent: 'Attendance %', rating: 'Rating',
  },
}

function readMessage(messages: unknown, path: readonly string[]): string | undefined {
  let cur: unknown = messages
  for (const seg of path) {
    if (typeof cur !== 'object' || cur === null) return undefined
    cur = (cur as Record<string, unknown>)[seg]
  }
  return typeof cur === 'string' ? cur : undefined
}

const ALIGN = { left: 'text-left', center: 'text-center', right: 'text-right' } as const

export interface SortableStatsTableProps<T> {
  rows: T[]
  columns: StatsColumn<T>[]
  getRowKey?: (row: T, index: number) => string | number
  emptyText?: string
  /** Fila de totales/media: se renderiza en tfoot, fuera de la ordenación. */
  footer?: ReactNode
  initialSortKey?: string
  className?: string
}

export default function SortableStatsTable<T>({
  rows,
  columns,
  getRowKey,
  emptyText = '—',
  footer,
  initialSortKey,
  className = '',
}: SortableStatsTableProps<T>) {
  const locale = useLocale()
  const messages = useMessages()
  const lang = locale.toLowerCase().startsWith('en') ? 'en' : 'es'
  const { sortedRows, sortKey, direction, toggleSort } = useTableSort(rows, columns, {
    initialKey: initialSortKey ?? null,
  })

  const label = (key: string) =>
    readMessage(messages, ['TableSort', 'columns', key]) ?? COLUMN_LABELS[lang][key] ?? key

  return (
    <div
      className={`max-h-[70vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700 [scrollbar-width:thin] [scrollbar-color:#f59e0b_#e2e8f0] dark:[scrollbar-color:#f59e0b_#1e293b] [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate-100 dark:[&::-webkit-scrollbar-track]:bg-slate-800 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-amber-500/70 hover:[&::-webkit-scrollbar-thumb]:bg-amber-500 ${className}`}
    >
      <table className="w-full border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-white/95 backdrop-blur dark:bg-slate-900/95">
          <tr className="border-b border-slate-200 dark:border-slate-700">
            {columns.map((col) => (
              <SortableTh
                key={col.key}
                label={label(col.labelKey)}
                sortKey={col.key}
                activeKey={sortKey}
                direction={direction}
                onSort={toggleSort}
                align={col.align ?? 'left'}
              />
            ))}
          </tr>
        </thead>
        <tbody>
          {sortedRows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-10 text-center text-slate-500 dark:text-slate-400">
                {emptyText}
              </td>
            </tr>
          ) : (
            sortedRows.map((row, i) => (
              <tr
                key={getRowKey ? getRowKey(row, i) : i}
                className="border-b border-slate-100 transition-colors last:border-0 odd:bg-slate-50/60 hover:bg-amber-50/70 dark:border-slate-800 dark:odd:bg-slate-800/30 dark:hover:bg-amber-500/5"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`whitespace-nowrap px-3 py-2 tabular-nums text-slate-700 dark:text-slate-200 ${ALIGN[col.align ?? 'left']}`}
                  >
                    {col.render
                      ? col.render(row)
                      : String((row as Record<string, unknown>)[col.key] ?? '—')}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
        {footer ? (
          <tfoot className="sticky bottom-0 bg-slate-100/95 font-semibold backdrop-blur dark:bg-slate-800/95">
            {footer}
          </tfoot>
        ) : null}
      </table>
    </div>
  )
}