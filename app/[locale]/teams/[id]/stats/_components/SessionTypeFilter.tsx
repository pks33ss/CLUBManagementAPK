'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

export const SESSION_TYPES = [
  'COMPETITION',
  'FRIENDLY',
  'TRAINING',
  'OTHER',
] as const

export type SessionType = (typeof SESSION_TYPES)[number]

/** MATCH_LINKED es legacy: se trata como competición para que no quede sin icono. */
export function normalizeSessionType(
  raw: string | null | undefined,
): SessionType {
  const v = (raw ?? '').toUpperCase()
  if (v === 'COMPETITION' || v === 'MATCH_LINKED') return 'COMPETITION'
  if (v === 'FRIENDLY') return 'FRIENDLY'
  if (v === 'TRAINING') return 'TRAINING'
  return 'OTHER'
}

export const SESSION_TYPE_META: Record<
  SessionType,
  { icon: string; tile: string; dot: string; fallback: string }
> = {
  COMPETITION: {
    icon: '🏆',
    tile: 'bg-warning/10 border-warning/30',
    dot: 'bg-warning',
    fallback: 'Competición',
  },
  FRIENDLY: {
    icon: '🤝',
    tile: 'bg-info/10 border-info/30',
    dot: 'bg-info',
    fallback: 'Amistoso',
  },
  TRAINING: {
    icon: '🏋️',
    tile: 'bg-brand-primary/10 border-brand-primary/30',
    dot: 'bg-brand-primary',
    fallback: 'Entrenamiento',
  },
  OTHER: {
    icon: '📋',
    tile: 'bg-surface-elevated border-border-subtle',
    dot: 'bg-text-muted',
    fallback: 'Otro',
  },
}

interface Props {
  sessions: Array<{ type: string }>
  selected: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}

export default function SessionTypeFilter({
  sessions,
  selected,
  onChange,
  disabled,
}: Props) {
  const t = useTranslations('Stats')
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const tx = (key: string, fallback: string) =>
    t.has(key) ? t(key) : fallback

  const labelOf = (type: SessionType) => {
    const key = `sessionTypes.${type.toLowerCase()}`
    return t.has(key) ? t(key) : SESSION_TYPE_META[type].fallback
  }

  const counts = useMemo(() => {
    const m = new Map<SessionType, number>()
    for (const s of sessions) {
      const k = normalizeSessionType(s.type)
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
  }, [sessions])

  const filteredCount = useMemo(() => {
    if (selected.length === 0) return sessions.length
    const set = new Set(selected)
    return sessions.filter((s) => set.has(normalizeSessionType(s.type))).length
  }, [sessions, selected])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = (type: SessionType) => {
    onChange(
      selected.includes(type)
        ? selected.filter((v) => v !== type)
        : [...selected, type],
    )
  }

  const triggerLabel =
    selected.length === 0
      ? tx('filterTypesAll', 'Todos los tipos')
      : selected.length === 1
        ? labelOf(normalizeSessionType(selected[0]))
        : `${selected.length} ${tx('filterTypesSuffix', 'tipos')}`

  const active = selected.length > 0

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
          active
            ? 'border-brand-primary/50 bg-brand-primary/10 text-brand-primary'
            : 'border-border-subtle bg-surface-elevated text-text-secondary hover:border-brand-primary/40 hover:text-text-primary'
        }`}
      >
        <span className="text-sm leading-none">🗂️</span>
        <span className="whitespace-nowrap">{triggerLabel}</span>
        {active && (
          <span className="rounded-full bg-brand-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-bg-base">
            {selected.length}
          </span>
        )}
        <span
          className={`text-[9px] transition-transform ${open ? 'rotate-180' : ''}`}
        >
          ▼
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-surface-elevated px-3 py-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">
              {tx('filterTypes', 'Tipo de sesión')}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onChange([...SESSION_TYPES])}
                className="rounded px-2 py-0.5 text-[11px] font-semibold text-brand-primary transition hover:bg-brand-primary/10"
              >
                {tx('filterSelectAll', 'Todos')}
              </button>
              <button
                type="button"
                onClick={() => onChange([])}
                className="rounded px-2 py-0.5 text-[11px] font-semibold text-text-muted transition hover:bg-border-subtle hover:text-text-primary"
              >
                {tx('filterClear', 'Limpiar')}
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto scrollbar-menu p-1.5">
            {SESSION_TYPES.map((type) => {
              const meta = SESSION_TYPE_META[type]
              const on = selected.includes(type)
              const n = counts.get(type) ?? 0
              return (
                <button
                  key={type}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => toggle(type)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition ${
                    on
                      ? 'bg-brand-primary/10'
                      : 'hover:bg-surface-elevated'
                  }`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[9px] font-black transition ${
                      on
                        ? 'border-brand-primary bg-brand-primary text-bg-base'
                        : 'border-border-subtle text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-sm ${meta.tile}`}
                  >
                    {meta.icon}
                  </span>
                  <span
                    className={`flex-1 truncate text-xs font-medium ${
                      on ? 'text-brand-primary' : 'text-text-primary'
                    }`}
                  >
                    {labelOf(type)}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      n > 0
                        ? 'bg-surface-elevated text-text-secondary'
                        : 'text-text-muted/60'
                    }`}
                  >
                    {n}
                  </span>
                </button>
              )
            })}
          </div>

          <div className="border-t border-border-subtle bg-surface-elevated px-3 py-2 text-[11px] text-text-muted">
            {active ? (
              <>
                {tx('filterResultsLabel', 'Mostrando')}{' '}
                <strong className="text-text-primary tabular-nums">
                  {filteredCount}
                </strong>{' '}
                / {sessions.length}
              </>
            ) : (
              tx('filterNoFilterHint', 'Sin filtro: se muestran todas')
            )}
          </div>
        </div>
      )}
    </div>
  )
}