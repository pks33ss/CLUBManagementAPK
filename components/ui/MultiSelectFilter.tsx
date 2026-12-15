'use client'

import { useEffect, useRef, useState } from 'react'

export interface MultiOption {
  value: string
  label: string
}

export default function MultiSelectFilter({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: MultiOption[]
  /** null = todos · [] = ninguno · string[] = selección explícita */
  value: string[] | null
  onChange: (next: string[] | null) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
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

  const allValues = options.map((o) => o.value)
  const selected = value === null ? allValues : value
  const summary =
    value === null
      ? 'Todos'
      : value.length === 0
        ? 'Ninguno'
        : value.length === 1
          ? (options.find((o) => o.value === value[0])?.label ?? '1 seleccionado')
          : `${value.length} seleccionados`

  const visible = options.filter((o) =>
    o.label.toLowerCase().includes(query.trim().toLowerCase()),
  )

  const toggle = (v: string) => {
    const base = value === null ? allValues : value
    const next = base.includes(v) ? base.filter((x) => x !== v) : [...base, v]
    onChange(next.length === allValues.length ? null : next)
  }

  const tone =
    value === null
      ? 'border-border-subtle text-text-secondary'
      : value.length === 0
        ? 'border-danger/50 text-danger'
        : 'border-brand-primary/50 text-brand-primary'

  return (
    <div className="relative" ref={boxRef}>
      <label className="block text-xs font-semibold text-text-muted uppercase tracking-wide mb-1">
        {label}
      </label>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border bg-surface px-3 py-2 text-sm transition hover:border-brand-primary/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${tone}`}
      >
        <span className="truncate">{summary}</span>
        <span
          aria-hidden="true"
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        >
          ▾
        </span>
      </button>

      {open && (
        <div className="absolute z-40 mt-1 w-full min-w-[240px] rounded-lg border border-border-subtle bg-surface-elevated shadow-xl">
          <div className="flex gap-1 p-2 border-b border-border-subtle">
            <button
              type="button"
              onClick={() => onChange(null)}
              className="flex-1 rounded-md bg-brand-primary/15 px-2 py-1 text-xs font-bold text-brand-primary hover:bg-brand-primary/25 transition"
            >
              Seleccionar todo
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              className="flex-1 rounded-md bg-danger/10 px-2 py-1 text-xs font-bold text-danger hover:bg-danger/20 transition"
            >
              Deseleccionar todo
            </button>
          </div>

          <div className="p-2 border-b border-border-subtle">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar…"
              className="w-full rounded-md border border-border-subtle bg-surface px-2 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
            />
          </div>

          <div className="max-h-60 overflow-y-auto scrollbar-menu p-1">
            {visible.length === 0 ? (
              <p className="px-2 py-3 text-xs text-text-muted">Sin opciones</p>
            ) : (
              visible.map((o) => {
                const checked = selected.includes(o.value)
                return (
                  <label
                    key={o.value}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-text-primary hover:bg-surface cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(o.value)}
                      className="w-4 h-4 accent-brand-primary"
                    />
                    <span className="truncate">{o.label}</span>
                  </label>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}