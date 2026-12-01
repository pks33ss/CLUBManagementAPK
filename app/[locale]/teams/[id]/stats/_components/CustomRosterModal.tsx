'use client'

import { useMemo, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { Button, Modal } from '@/components/ui'
import {
  customStatSessionsApi,
  type CustomEventRow,
  type CustomOpponent,
} from '@/lib/api/customStatSessions'

interface PlayerLike {
  userId: string
  name: string
  lastName: string
  jerseyNumber: number | null
  position: string | null
  avatar: string | null
  profilePhoto: string | null
}

interface Props {
  sessionId: string
  allPlayers: PlayerLike[]
  currentIds: string[]
  opponents: CustomOpponent[]
  events: CustomEventRow[]
  initialTab: 'LOCAL' | 'RIVAL'
  onClose: () => void
  onSaved: () => void
}

interface RivalRow {
  key: string
  id?: string
  number: number
  name: string
}

const COPY = {
  es: {
    title: 'Gestionar plantillas de la sesión',
    subtitle: 'Decide quién participa en esta sesión y en qué orden. No afecta a otras sesiones.',
    tabLocal: 'Nuestro equipo',
    tabRival: 'Rival',
    included: 'En la sesión (orden de lista)',
    available: 'Disponibles del equipo',
    addAll: 'Añadir todas',
    addRow: 'Añadir rival',
    number: 'Dorsal',
    name: 'Nombre (opcional)',
    up: 'Subir',
    down: 'Bajar',
    remove: 'Quitar',
    add: 'Añadir',
    save: 'Guardar cambios',
    saving: 'Guardando…',
    cancel: 'Cancelar',
    voidTitle: 'Se anularán registros',
    voidBody: 'Quitas participantes con {n} registros en esta sesión. Se anularán y desaparecerán de resultados y acumuladas.',
    voidConfirm: 'Entendido, anular {n} registros',
    dupNumbers: 'Hay dorsales de rival repetidos',
    emptyLocal: 'Sin jugadoras en la sesión: solo podrás anotar al EQUIPO',
    emptyRival: 'Sin rivales: solo podrás anotar al EQUIPO RIVAL',
    errGeneric: 'Algo ha fallado. Inténtalo de nuevo.',
    dirty: 'Hay cambios sin guardar. ¿Cerrar y descartarlos?',
  },
  en: {
    title: 'Manage session rosters',
    subtitle: 'Choose who takes part in this session and in which order. Other sessions are unaffected.',
    tabLocal: 'Our team',
    tabRival: 'Opponent',
    included: 'In session (list order)',
    available: 'Available team players',
    addAll: 'Add all',
    addRow: 'Add opponent',
    number: 'Number',
    name: 'Name (optional)',
    up: 'Move up',
    down: 'Move down',
    remove: 'Remove',
    add: 'Add',
    save: 'Save changes',
    saving: 'Saving…',
    cancel: 'Cancel',
    voidTitle: 'Records will be voided',
    voidBody: 'You are removing participants with {n} records in this session. They will be voided and disappear from results and aggregates.',
    voidConfirm: 'Understood, void {n} records',
    dupNumbers: 'Duplicate opponent numbers',
    emptyLocal: 'No players in session: you will only score on TEAM',
    emptyRival: 'No opponents: you will only score on OPPONENT TEAM',
    errGeneric: 'Something went wrong. Try again.',
    dirty: 'There are unsaved changes. Close and discard them?',
  },
} as const

export default function CustomRosterModal({
  sessionId,
  allPlayers,
  currentIds,
  opponents,
  events,
  initialTab,
  onClose,
  onSaved,
}: Props) {
  const locale = useLocale()
  const lang = locale?.toLowerCase().startsWith('es') ? 'es' : 'en'
  const dict = COPY[lang] as Record<string, string>
  const t = (key: string, vars?: Record<string, string | number>) => {
    let out = dict[key] ?? key
    if (vars)
      for (const [k, v] of Object.entries(vars))
        out = out.replace(`{${k}}`, String(v))
    return out
  }

  const seq = useRef(0)
  const [tab, setTab] = useState<'LOCAL' | 'RIVAL'>(initialTab)
  const [ids, setIds] = useState<string[]>(currentIds)
  const [rows, setRows] = useState<RivalRow[]>(
    opponents.map((o) => ({
      key: o.id,
      id: o.id,
      number: o.number,
      name: o.name ?? '',
    })),
  )
  const [confirmVoid, setConfirmVoid] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const byId = useMemo(
    () => new Map(allPlayers.map((p) => [p.userId, p])),
    [allPlayers],
  )
  const included = ids.map((id) => byId.get(id)).filter(Boolean) as PlayerLike[]
  const available = allPlayers.filter((p) => !ids.includes(p.userId))

  const removedPlayers = currentIds.filter((id) => !ids.includes(id))
  const removedOppIds = opponents
    .map((o) => o.id)
    .filter((id) => !rows.some((r) => r.id === id))
  const affected = events.filter(
    (e) =>
      (e.targetType === 'PLAYER' && removedPlayers.includes(e.targetId)) ||
      (e.targetType === 'OPPONENT' && removedOppIds.includes(e.targetId)),
  ).length

  const dupNumbers =
    new Set(rows.map((r) => Number(r.number))).size !== rows.length
  const badNumbers = rows.some(
    (r) => !Number.isFinite(Number(r.number)) || Number(r.number) < 1,
  )

  const dirty =
    ids.join('|') !== currentIds.join('|') ||
    rows.map((r) => `${r.id ?? ''}:${r.number}:${r.name}`).join('|') !==
      opponents.map((o) => `${o.id}:${o.number}:${o.name ?? ''}`).join('|')

  const move = <T,>(list: T[], idx: number, dir: -1 | 1): T[] => {
    const next = [...list]
    const j = idx + dir
    if (j < 0 || j >= next.length) return next
    ;[next[idx], next[j]] = [next[j], next[idx]]
    return next
  }

  const nextNumber = () => {
    const nums = rows.map((r) => Number(r.number) || 0)
    return (nums.length ? Math.max(...nums) : 0) + 1
  }

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      { key: `new-${seq.current++}`, number: nextNumber(), name: '' },
    ])

  const canSave =
    !saving && !dupNumbers && !badNumbers && (affected === 0 || confirmVoid)

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      await customStatSessionsApi.updateRoster(sessionId, {
        playerIds: ids,
        opponents: rows.map((r) => ({
          id: r.id,
          number: Number(r.number),
          name: r.name.trim() || undefined,
        })),
        voidRemovedEvents: affected > 0,
      })
      onSaved()
    } catch (e: any) {
      const m = e?.response?.data?.message
      setError(typeof m === 'string' ? m : t('errGeneric'))
    } finally {
      setSaving(false)
    }
  }

  const tryClose = () => {
    if (saving) return
    if (dirty && !window.confirm(t('dirty'))) return
    onClose()
  }

  const iconBtn =
    'rounded border border-border-subtle px-1.5 py-0.5 text-[10px] text-text-muted transition hover:border-brand-primary/50 hover:text-brand-primary disabled:opacity-30'

  return (
    <Modal isOpen onClose={tryClose} title={t('title')} size="md">
      <style>{`
        .crm-scroll::-webkit-scrollbar{width:8px}
        .crm-scroll::-webkit-scrollbar-track{background:rgba(255,255,255,.04);border-radius:99px}
        .crm-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#00E676,#00B0FF);border-radius:99px}
        .crm-scroll{scrollbar-width:thin;scrollbar-color:#00E676 rgba(255,255,255,.06)}
      `}</style>

      <div className="space-y-3">
        <p className="text-xs text-text-muted">{t('subtitle')}</p>

        <div className="flex gap-1 rounded-lg border border-border-subtle bg-surface-elevated p-1">
          {(['LOCAL', 'RIVAL'] as const).map((tb) => (
            <button
              key={tb}
              type="button"
              onClick={() => setTab(tb)}
              className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                tab === tb
                  ? tb === 'LOCAL'
                    ? 'bg-brand-primary text-bg-base'
                    : 'bg-danger text-bg-base'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {tb === 'LOCAL' ? t('tabLocal') : t('tabRival')}
            </button>
          ))}
        </div>

        {tab === 'LOCAL' ? (
          <div className="crm-scroll max-h-80 space-y-3 overflow-y-auto pr-1">
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                {t('included')}
              </p>
              {included.length === 0 && (
                <p className="rounded-lg border border-dashed border-border-subtle p-3 text-center text-xs text-text-muted">
                  {t('emptyLocal')}
                </p>
              )}
              {included.map((p, idx) => (
                <div
                  key={p.userId}
                  className="flex items-center gap-2 rounded-lg border border-brand-primary/30 bg-brand-primary/[0.06] p-2"
                >
                  <span className="w-5 text-center text-[10px] font-bold tabular-nums text-text-muted">
                    {idx + 1}
                  </span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-primary/15 text-[10px] font-bold tabular-nums text-brand-primary">
                    {p.jerseyNumber ?? p.lastName.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">
                    {p.lastName} {p.name}
                  </span>
                  <button
                    type="button"
                    title={t('up')}
                    disabled={idx === 0}
                    onClick={() => setIds((prev) => move(prev, idx, -1))}
                    className={iconBtn}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    title={t('down')}
                    disabled={idx === included.length - 1}
                    onClick={() => setIds((prev) => move(prev, idx, 1))}
                    className={iconBtn}
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    title={t('remove')}
                    onClick={() =>
                      setIds((prev) => prev.filter((x) => x !== p.userId))
                    }
                    className="rounded border border-danger/30 px-1.5 py-0.5 text-[10px] text-danger transition hover:bg-danger/10"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  {t('available')}
                </p>
                {available.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setIds((prev) => [
                        ...prev,
                        ...available.map((p) => p.userId),
                      ])
                    }
                    className="text-[10px] font-bold text-brand-primary hover:underline"
                  >
                    {t('addAll')}
                  </button>
                )}
              </div>
              {available.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center gap-2 rounded-lg border border-border-subtle p-2"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-[10px] font-bold tabular-nums text-text-muted">
                    {p.jerseyNumber ?? p.lastName.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-text-secondary">
                    {p.lastName} {p.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIds((prev) => [...prev, p.userId])}
                    className="rounded border border-brand-primary/35 px-2 py-0.5 text-[10px] font-bold text-brand-primary transition hover:bg-brand-primary/10"
                  >
                    + {t('add')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="crm-scroll max-h-80 space-y-1 overflow-y-auto pr-1">
            {rows.length === 0 && (
              <p className="rounded-lg border border-dashed border-border-subtle p-3 text-center text-xs text-text-muted">
                {t('emptyRival')}
              </p>
            )}
            {rows.map((r, idx) => (
              <div
                key={r.key}
                className="flex items-center gap-1.5 rounded-lg border border-border-subtle p-1.5"
              >
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={r.number}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x) =>
                        x.key === r.key
                          ? { ...x, number: Number(e.target.value) }
                          : x,
                      ),
                    )
                  }
                  className="w-14 rounded border border-border-subtle bg-surface px-1.5 py-1 text-center text-sm tabular-nums text-text-primary"
                />
                <input
                  type="text"
                  value={r.name}
                  placeholder={t('name')}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x) =>
                        x.key === r.key ? { ...x, name: e.target.value } : x,
                      ),
                    )
                  }
                  className="min-w-0 flex-1 rounded border border-border-subtle bg-surface px-2 py-1 text-sm text-text-primary"
                />
                <button
                  type="button"
                  title={t('up')}
                  disabled={idx === 0}
                  onClick={() => setRows((prev) => move(prev, idx, -1))}
                  className={iconBtn}
                >
                  ▲
                </button>
                <button
                  type="button"
                  title={t('down')}
                  disabled={idx === rows.length - 1}
                  onClick={() => setRows((prev) => move(prev, idx, 1))}
                  className={iconBtn}
                >
                  ▼
                </button>
                <button
                  type="button"
                  title={t('remove')}
                  onClick={() =>
                    setRows((prev) => prev.filter((x) => x.key !== r.key))
                  }
                  className="rounded border border-danger/30 px-1.5 py-0.5 text-[10px] text-danger transition hover:bg-danger/10"
                >
                  ✕
                </button>
              </div>
            ))}
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              onClick={addRow}
              disabled={rows.length >= 15}
            >
              + {t('addRow')}
            </Button>
          </div>
        )}

        {(dupNumbers || badNumbers) && (
          <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            ⚠ {t('dupNumbers')}
          </p>
        )}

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
          <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
            ⚠ {error}
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={tryClose}
            disabled={saving}
          >
            {t('cancel')}
          </Button>
          <Button
            className="flex-1"
            onClick={() => void save()}
            disabled={!canSave || !dirty}
            loading={saving}
          >
            {saving ? t('saving') : t('save')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}