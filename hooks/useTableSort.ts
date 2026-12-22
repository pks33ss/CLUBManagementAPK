'use client'

import { useCallback, useMemo, useState } from 'react'
import { useLocale } from 'next-intl'

export type SortDirection = 'asc' | 'desc'
export type SortColumnType = 'string' | 'number' | 'date' | 'duration'

export interface SortableColumn<T> {
  key: string
  type?: SortColumnType
  accessor?: (row: T) => unknown
  defaultDirection?: SortDirection
  /** Comparación custom en semántica ascendente; el hook aplica el signo. */
  compare?: (a: T, b: T) => number
}

export interface UseTableSortResult<T> {
  sortedRows: T[]
  sortKey: string | null
  direction: SortDirection
  toggleSort: (key: string) => void
  resetSort: () => void
  ariaSort: (key: string) => 'ascending' | 'descending' | 'none'
  isActive: (key: string) => boolean
}

const DEFAULT_DIRECTION: Record<SortColumnType, SortDirection> = {
  string: 'asc',
  number: 'desc',
  date: 'desc',
  duration: 'desc',
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isNaN(v) ? null : v
  if (typeof v === 'string') {
    const cleaned = v.replace('%', '').replace(/\s/g, '').replace(',', '.')
    if (cleaned === '') return null
    const n = Number(cleaned)
    return Number.isNaN(n) ? null : n
  }
  return null
}

/** Minutos numéricos tal cual; "12:30" → 12.5 */
function toDuration(v: unknown): number | null {
  if (typeof v === 'number') return Number.isNaN(v) ? null : v
  if (typeof v === 'string') {
    const m = /^(\d+):([0-5]?\d)$/.exec(v.trim())
    if (m) return Number(m[1]) + Number(m[2]) / 60
    return toNumber(v)
  }
  return null
}

function toDate(v: unknown): number | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime()
  if (typeof v === 'number') return Number.isNaN(v) ? null : v
  if (typeof v === 'string' && v.trim() !== '') {
    const t = Date.parse(v)
    return Number.isNaN(t) ? null : t
  }
  return null
}

function normalize(v: unknown, type: SortColumnType): string | number | null {
  if (v === null || v === undefined || v === '') return null
  switch (type) {
    case 'number':
      return toNumber(v)
    case 'duration':
      return toDuration(v)
    case 'date':
      return toDate(v)
    default:
      return String(v).trim()
  }
}

export function useTableSort<T>(
  rows: T[],
  columns: SortableColumn<T>[],
  options?: { initialKey?: string | null; initialDirection?: SortDirection },
): UseTableSortResult<T> {
  const locale = useLocale()
  const [sort, setSort] = useState<{ key: string | null; direction: SortDirection }>({
    key: options?.initialKey ?? null,
    direction: options?.initialDirection ?? 'desc',
  })

  const columnMap = useMemo(() => new Map(columns.map((c) => [c.key, c])), [columns])

  const toggleSort = useCallback(
    (key: string) => {
      const col = columnMap.get(key)
      if (!col) return
      setSort((prev) => {
        if (prev.key === key) {
          return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        }
        const type = col.type ?? 'string'
        return { key, direction: col.defaultDirection ?? DEFAULT_DIRECTION[type] }
      })
    },
    [columnMap],
  )

  const resetSort = useCallback(() => setSort({ key: null, direction: 'desc' }), [])

  const sortedRows = useMemo(() => {
    if (!sort.key) return rows
    const col = columnMap.get(sort.key)
    if (!col) return rows

    const type = col.type ?? 'string'
    const accessor = col.accessor ?? ((row: T) => (row as Record<string, unknown>)[col.key])
    const sign = sort.direction === 'asc' ? 1 : -1

    const indexed = rows.map((row, index) => ({ row, index }))
    indexed.sort((a, b) => {
      let result: number
      if (col.compare) {
        result = col.compare(a.row, b.row)
      } else {
        const va = normalize(accessor(a.row), type)
        const vb = normalize(accessor(b.row), type)
        if (va === null && vb === null) return a.index - b.index
        if (va === null) return 1 // nulos siempre al final, en ambas direcciones
        if (vb === null) return -1
        result =
          type === 'string'
            ? (va as string).localeCompare(vb as string, locale, {
                sensitivity: 'base',
                numeric: true,
              })
            : (va as number) - (vb as number)
      }
      return result === 0 ? a.index - b.index : result * sign
    })

    return indexed.map((e) => e.row)
  }, [rows, sort, columnMap, locale])

  const isActive = useCallback((key: string) => sort.key === key, [sort.key])
  const ariaSort = useCallback(
    (key: string): 'ascending' | 'descending' | 'none' =>
      sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none',
    [sort],
  )

  return {
    sortedRows,
    sortKey: sort.key,
    direction: sort.direction,
    toggleSort,
    resetSort,
    ariaSort,
    isActive,
  }
}