'use client'

import { useMemo, useState, useEffect, useCallback } from 'react'
import { useLocale } from 'next-intl'
import { Button, Modal } from '@/components/ui'
import {
  customMetricsApi,
  type CustomMetric,
} from '@/lib/api/customMetrics'
import {
  customStatSessionsApi,
  type CustomEventRow,
  type CustomSnapshotMetric,
} from '@/lib/api/customStatSessions'

interface Props {
  sessionId: string
  teamId: string
  sessionMetricIds: string[]
  sessionMetrics: CustomSnapshotMetric[]
  events: CustomEventRow[]
  onClose: () => void
  onSaved: () => void
  onChanged: () => void
}

const MAX = 20

const COPY = {
  es: {
    title: 'Métricas de la sesión',
    subtitle: 'Decide qué se mide en esta sesión. Los cambios no afectan a otras sesiones.',
    search: 'Buscar métrica…',
    all: 'Todas',
    counter: 'Contador',
    successFail: 'Acierto / Fallo',
    newMetric: 'Nueva métrica',
    namePlaceholder: 'Ej. Bloqueos lateral…',
    createAdd: 'Crear y añadir',
    creating: 'Creando…',
    records: '{n} reg.',
    locked: 'El tipo no se puede cambiar: protege los registros ya anotados',
    rename: 'Renombrar (afecta a todo el equipo)',
    save: 'Guardar cambios',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    minOne: 'La sesión debe medir al menos una métrica',
    maxReached: 'Máximo 20 métricas por sesión',
    voidTitle: 'Se anularán registros',
    voidBody: 'Quitas métricas con {n} registros en esta sesión. Se anularán (deshacer reversible no incluido) y desaparecerán de resultados y acumuladas.',
    voidConfirm: 'Entendido, anular {n} registros',
    discard: 'Hay cambios sin guardar. ¿Cerrar y descartarlos?',
    loadError: 'No se pudieron cargar las métricas del equipo',
    generic: 'Algo ha fallado. Inténtalo de nuevo.',
    empty: 'Ninguna métrica coincide con la búsqueda',
    inSession: 'En la sesión',
    available: 'Disponibles del equipo',
    selected: '{n}/20 seleccionadas',
    nameRequired: 'Escribe un nombre',
    added: 'Métrica creada y añadida',
    renamed: 'Métrica renombrada',
  },
  en: {
    title: 'Session metrics',
    subtitle: 'Choose what this session tracks. Changes do not affect other sessions.',
    search: 'Search metric…',
    all: 'All',
    counter: 'Counter',
    successFail: 'Made / Missed',
    newMetric: 'New metric',
    namePlaceholder: 'e.g. Side blocks…',
    createAdd: 'Create & add',
    creating: 'Creating…',
    records: '{n} rec.',
    locked: 'Type is locked: it protects already recorded data',
    rename: 'Rename (affects the whole team)',
    save: 'Save changes',
    saving: 'Saving…',
    cancel: 'Cancel',
    minOne: 'The session must track at least one metric',
    maxReached: 'Up to 20 metrics per session',
    voidTitle: 'Records will be voided',
    voidBody: 'You are removing metrics with {n} records in this session. They will be voided and disappear from results and aggregates.',
    voidConfirm: 'Understood, void {n} records',
    discard: 'There are unsaved changes. Close and discard them?',
    loadError: 'Could not load team metrics',
    generic: 'Something went wrong. Try again.',
    empty: 'No metric matches your search',
    inSession: 'In this session',
    available: 'Available team metrics',
    selected: '{n}/20 selected',
    nameRequired: 'Type a name',
    added: 'Metric created and added',
    renamed: 'Metric renamed',
  },
} as const

export default function CustomSessionMetricsModal({
  sessionId,
  teamId,
  sessionMetricIds,
  events,
  onClose,
  onSaved,
  onChanged,
}: Props) {
  const locale = useLocale()
  const lang = locale?.toLowerCase().startsWith('es') ? 'es' : 'en'
  const dict = COPY[lang] as Record<string, string>
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let out = dict[key] ?? key
      if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v))
      return out
    },
    [dict],
  )

  const [all, setAll] = useState<CustomMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<string[]>(sessionMetricIds)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'COUNTER' | 'SUCCESS_FAIL'>('ALL')
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<'COUNTER' | 'SUCCESS_FAIL'>('COUNTER')
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [confirmVoid, setConfirmVoid] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    customMetricsApi
      .findByTeam(teamId)
      .then((data) => alive && setAll(data))
      .catch((e) => alive && setError(e?.response?.data?.message || t('loadError')))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [teamId, t])

  useEffect(() => {
    if (!flash) return
    const id = window.setTimeout(() => setFlash(null), 2200)
    return () => window.clearTimeout(id)
  }, [flash])

  const eventsByMetric = useMemo(() => {
    const acc: Record<string, number> = {}
    for (const e of events) acc[e.metricId] = (acc[e.metricId] ?? 0) + 1
    return acc
  }, [events])

  const removedIds = useMemo(
    () => sessionMetricIds.filter((id) => !selected.includes(id)),
    [sessionMetricIds, selected],
  )
  const affected = useMemo(
    () => removedIds.reduce((n, id) => n + (eventsByMetric[id] ?? 0), 0),
    [removedIds, eventsByMetric],
  )

  const dirty = useMemo(() => {
    const a = [...sessionMetricIds].sort().join('|')
    const b = [...selected].sort().join('|')
    return a !== b
  }, [sessionMetricIds, selected])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all.filter(
      (m) =>
        (typeFilter === 'ALL' || m.type === typeFilter) &&
        (!q || m.name.toLowerCase().includes(q)),
    )
  }, [all, search, typeFilter])

  const inSession = filtered.filter((m) => selected.includes(m.id))
  const available = filtered.filter((m) => !selected.includes(m.id))

  const toggle = (id: string) => {
    setError(null)
    setConfirmVoid(false)
    setSelected((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) { setError(t('minOne')); return prev }
        return prev.filter((x) => x !== id)
      }
      if (prev.length >= MAX) { setError(t('maxReached')); return prev }
      return [...prev, id]
    })
  }

  const handleCreate = async () => {
    const name = newName.trim()
    if (!name) { setError(t('nameRequired')); return }
    setCreating(true)
    setError(null)
    try {
      const created = await customMetricsApi.create({ teamId, name, type: newType })
      setAll((prev) => [created, ...prev])
      setSelected((prev) => (prev.length < MAX ? [...prev, created.id] : prev))
      setNewName('')
      setFlash(t('added'))
      onChanged()
    } catch (e: any) {
      setError(e?.response?.data?.message || t('generic'))
    } finally {
      setCreating(false)
    }
  }

  const handleRename = async (m: CustomMetric) => {
    const name = editName.trim()
    if (!name || name === m.name) { setEditingId(null); return }
    setError(null)
    try {
      const updated = await customMetricsApi.update(m.id, { name })
      setAll((prev) => prev.map((x) => (x.id === m.id ? { ...x, name: updated.name } : x)))
      setEditingId(null)
      setFlash(t('renamed'))
      onChanged()
    } catch (e: any) {
      setError(e?.response?.data?.message || t('generic'))
    }
  }

  const canSave =
    selected.length >= 1 &&
    selected.length <= MAX &&
    dirty &&
    !saving &&
    (affected === 0 || confirmVoid)

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      await customStatSessionsApi.updateMetrics(sessionId, {
        customMetricIds: selected,
        voidRemovedEvents: affected > 0,
      })
      onSaved()
    } catch (e: any) {
      const body = e?.response?.data
      setError(typeof body?.message === 'string' ? body.message : t('generic'))
    } finally {
      setSaving(false)
    }
  }

  const tryClose = () => {
    if (saving || creating) return
    if (dirty && !window.confirm(t('discard'))) return
    onClose()
  }

  const typeBadge = (type: string) => (
    <span
      title={t('locked')}
      className={`shrink-0 cursor-help rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
        type === 'COUNTER'
          ? 'border-brand-primary/35 bg-brand-primary/10 text-brand-primary'
          : 'border-[#00B0FF]/35 bg-[#00B0FF]/10 text-[#4FC3F7]'
      }`}
    >
      {type === 'COUNTER' ? t('counter') : t('successFail')} 🔒
    </span>
  )

  const renderRow = (m: CustomMetric) => {
    const checked = selected.includes(m.id)
    const count = eventsByMetric[m.id] ?? 0
    const willVoid = checked === false && count > 0 && sessionMetricIds.includes(m.id)
    const editing = editingId === m.id
    return (
      <div
        key={m.id}
        className={`flex items-center gap-2.5 rounded-lg border p-2 transition ${
          willVoid
            ? 'border-warning/50 bg-warning/[0.07]'
            : checked
              ? 'border-brand-primary/40 bg-brand-primary/[0.06]'
              : 'border-border-subtle hover:border-brand-primary/30 hover:bg-surface-elevated'
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggle(m.id)}
          disabled={!checked && selected.length >= MAX}
          className="h-4 w-4 shrink-0 accent-brand-primary disabled:opacity-40"
          aria-label={m.name}
        />
        {editing ? (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <input
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleRename(m)
                if (e.key === 'Escape') setEditingId(null)
              }}
              className="min-w-0 flex-1 rounded border border-brand-primary/50 bg-surface px-2 py-1 text-sm text-text-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />
            <button type="button" onClick={() => void handleRename(m)} className="rounded p-1 text-brand-primary hover:bg-brand-primary/10" title="OK">✓</button>
            <button type="button" onClick={() => setEditingId(null)} className="rounded p-1 text-text-muted hover:bg-surface-elevated" title="Esc">✕</button>
          </div>
        ) : (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary" title={m.name}>
              {m.name}
            </span>
            {count > 0 && (
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${willVoid ? 'bg-warning/20 text-warning' : 'bg-surface-elevated text-text-secondary'}`}>
                {t('records', { n: count })}
              </span>
            )}
            {typeBadge(m.type)}
            <button
              type="button"
              onClick={() => { setEditingId(m.id); setEditName(m.name) }}
              title={t('rename')}
              className="shrink-0 rounded p-1 text-text-muted transition hover:bg-surface-elevated hover:text-brand-primary"
            >
              ✏️
            </button>
          </>
        )}
      </div>
    )
  }

  return (
    <Modal isOpen onClose={tryClose} title={t('title')} size="md">
      <style>{`
        .csm-scroll::-webkit-scrollbar{width:8px}
        .csm-scroll::-webkit-scrollbar-track{background:rgba(255,255,255,.04);border-radius:99px}
        .csm-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#00E676,#00B0FF);border-radius:99px}
        .csm-scroll{scrollbar-width:thin;scrollbar-color:#00E676 rgba(255,255,255,.06)}
      `}</style>

      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-text-muted">{t('subtitle')}</p>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${selected.length >= MAX ? 'border-warning/50 text-warning' : 'border-brand-primary/40 text-brand-primary'}`}>
            {t('selected', { n: selected.length })}
          </span>
        </div>

        {/* Crear métrica nueva */}
        <div className="rounded-xl border border-dashed border-brand-primary/35 bg-brand-primary/[0.04] p-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-brand-primary">+ {t('newMetric')}</p>
          <div className="flex flex-wrap gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
              placeholder={t('namePlaceholder')}
              className="min-w-[160px] flex-1 rounded-lg border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />
            <div className="flex overflow-hidden rounded-lg border border-border-subtle">
              {(['COUNTER', 'SUCCESS_FAIL'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  aria-pressed={newType === tp}
                  onClick={() => setNewType(tp)}
                  className={`px-3 py-2 text-xs font-semibold transition ${
                    newType === tp
                      ? tp === 'COUNTER' ? 'bg-brand-primary text-bg-base' : 'bg-[#00B0FF] text-bg-base'
                      : 'bg-surface text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {tp === 'COUNTER' ? t('counter') : t('successFail')}
                </button>
              ))}
            </div>
            <Button size="sm" onClick={() => void handleCreate()} loading={creating} disabled={creating || !newName.trim()}>
              {creating ? t('creating') : t('createAdd')}
            </Button>
          </div>
        </div>

        {/* Buscar + filtro de tipo */}
        <div className="flex gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search')}
            className="min-w-0 flex-1 rounded-lg border border-border-subtle bg-surface px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
          />
          <div className="flex overflow-hidden rounded-lg border border-border-subtle text-[11px]">
            {(['ALL', 'COUNTER', 'SUCCESS_FAIL'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setTypeFilter(f)}
                className={`px-2.5 py-1.5 font-semibold transition ${typeFilter === f ? 'bg-brand-primary/15 text-brand-primary' : 'bg-surface text-text-muted hover:text-text-primary'}`}
              >
                {f === 'ALL' ? t('all') : f === 'COUNTER' ? t('counter') : t('successFail')}
              </button>
            ))}
          </div>
        </div>

        {/* Lista */}
        {loading ? (
          <div className="py-10 text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-brand-primary/25 border-t-brand-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-text-muted">{t('empty')}</p>
        ) : (
          <div className="csm-scroll max-h-72 space-y-3 overflow-y-auto pr-1">
            {inSession.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">{t('inSession')}</p>
                {inSession.map(renderRow)}
              </div>
            )}
            {available.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">{t('available')}</p>
                {available.map(renderRow)}
              </div>
            )}
          </div>
        )}

        {/* Aviso de anulación */}
        {affected > 0 && (
          <div className="rounded-lg border border-warning/45 bg-warning/10 p-3">
            <p className="text-xs font-bold text-warning">⚠ {t('voidTitle')}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
              {t('voidBody', { n: affected })}
            </p>
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-semibold text-warning">
              <input
                type="checkbox"
                checked={confirmVoid}
                onChange={(e) => setConfirmVoid(e.target.checked)}
                className="h-4 w-4 accent-warning"
              />
              {t('voidConfirm', { n: affected })}
            </label>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">⚠ {error}</p>
        )}
        {flash && (
          <p className="rounded-lg border border-brand-primary/40 bg-brand-primary/10 px-3 py-2 text-xs text-brand-primary">✓ {flash}</p>
        )}

        <div className="flex gap-3 pt-1">
          <Button variant="secondary" className="flex-1" onClick={tryClose} disabled={saving}>
            {t('cancel')}
          </Button>
          <Button className="flex-1" onClick={() => void handleSave()} disabled={!canSave} loading={saving}>
            {saving ? t('saving') : t('save')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}