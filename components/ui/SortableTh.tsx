'use client'

import { useLocale, useMessages } from 'next-intl'
import type { SortDirection } from '@/hooks/useTableSort'

export interface SortableThProps {
  label: string
  sortKey: string
  activeKey: string | null
  direction: SortDirection
  onSort: (key: string) => void
  align?: 'left' | 'center' | 'right'
  sticky?: boolean
  className?: string
}

const LABELS = {
  es: {
    sortAsc: 'Ordenar ascendente',
    sortDesc: 'Ordenar descendente',
    sortedAsc: 'Ordenado ascendente',
    sortedDesc: 'Ordenado descendente',
  },
  en: {
    sortAsc: 'Sort ascending',
    sortDesc: 'Sort descending',
    sortedAsc: 'Sorted ascending',
    sortedDesc: 'Sorted descending',
  },
} as const

function readMessage(messages: unknown, path: readonly string[]): string | undefined {
  let cur: unknown = messages
  for (const seg of path) {
    if (typeof cur !== 'object' || cur === null) return undefined
    cur = (cur as Record<string, unknown>)[seg]
  }
  return typeof cur === 'string' ? cur : undefined
}

function useSortLabels() {
  const locale = useLocale()
  const messages = useMessages()
  const f = LABELS[locale.toLowerCase().startsWith('en') ? 'en' : 'es']
  return {
    sortAsc: readMessage(messages, ['TableSort', 'sortAsc']) ?? f.sortAsc,
    sortDesc: readMessage(messages, ['TableSort', 'sortDesc']) ?? f.sortDesc,
    sortedAsc: readMessage(messages, ['TableSort', 'sortedAsc']) ?? f.sortedAsc,
    sortedDesc: readMessage(messages, ['TableSort', 'sortedDesc']) ?? f.sortedDesc,
  }
}

const ALIGN = {
  left: 'justify-start text-left',
  center: 'justify-center text-center',
  right: 'justify-end text-right',
} as const

function SortIcon({ state }: { state: 'asc' | 'desc' | 'idle' }) {
  return (
    <svg viewBox="0 0 10 12" className="h-2.5 w-2 shrink-0" aria-hidden="true">
      <path
        d="M5 0.5 8.5 4.5H1.5L5 0.5Z"
        className={`fill-current transition-opacity ${
          state === 'asc' ? 'opacity-100' : 'opacity-25 group-hover:opacity-50'
        }`}
      />
      <path
        d="M5 11.5 1.5 7.5H8.5L5 11.5Z"
        className={`fill-current transition-opacity ${
          state === 'desc' ? 'opacity-100' : 'opacity-25 group-hover:opacity-50'
        }`}
      />
    </svg>
  )
}

export default function SortableTh({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
  align = 'center',
  sticky = false,
  className = '',
}: SortableThProps) {
  const labels = useSortLabels()
  const active = activeKey === sortKey
  const current = active ? (direction === 'asc' ? labels.sortedAsc : labels.sortedDesc) : null
  const next = active
    ? direction === 'asc'
      ? labels.sortDesc
      : labels.sortAsc
    : labels.sortDesc

  return (
    <th
      scope="col"
      aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-2 py-2 text-[10px] uppercase whitespace-nowrap ${
        sticky ? 'sticky left-0 z-20 bg-surface-elevated text-left' : ALIGN[align]
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={current ?? next}
        className={`group inline-flex w-full items-center gap-1 rounded transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand-primary ${ALIGN[align]} ${
          active ? 'text-brand-primary' : 'text-text-muted'
        }`}
      >
        <span>{label}</span>
        <SortIcon state={active ? direction : 'idle'} />
        <span className="sr-only">{`${label}: ${current ?? next}`}</span>
      </button>
    </th>
  )
}