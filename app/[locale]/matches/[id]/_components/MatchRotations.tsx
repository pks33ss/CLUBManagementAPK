'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button, Card, CardBody, Input, Modal, Select } from '@/components/ui'


export type RotationFormat = 'FIBA' | 'QUARTERS_4' | 'PERIODS_6'

export interface RotationSlot {
  playerId: string
  start: number
  end: number
}
export interface RotationPeriod {
  notes: string
  positions: RotationSlot[][]
}
export interface MatchRotations {
  format: RotationFormat
  periodMinutes: number
  periods: RotationPeriod[]
}
export interface RotationPlayer {
  userId: string
  name: string
  lastName: string
  number: number | null
}

const FORMAT_CONF: Record<RotationFormat, { periods: number; minutes: number }> = {
  FIBA: { periods: 4, minutes: 10 },
  QUARTERS_4: { periods: 4, minutes: 10 },
  PERIODS_6: { periods: 6, minutes: 8 },
}
const POSITION_KEYS = ['pg', 'sg', 'sf', 'pf', 'c'] as const

function emptyPeriod(): RotationPeriod {
  return { notes: '', positions: [[], [], [], [], []] }
}
function clampPeriod(p: RotationPeriod, minutes: number): RotationPeriod {
  return {
    notes: p.notes,
    positions: p.positions.map((slots) =>
      slots
        .map((s) => ({
          ...s,
          start: Math.max(0, Math.min(s.start, minutes - 1)),
          end: Math.max(1, Math.min(s.end, minutes)),
        }))
        .filter((s) => s.end > s.start),
    ),
  }
}
function buildPeriods(
  initial: MatchRotations | null,
  format: RotationFormat,
  minutes: number,
): RotationPeriod[] {
  const count = FORMAT_CONF[format].periods
  const out: RotationPeriod[] = []
  for (let i = 0; i < count; i++) {
    out.push(clampPeriod(initial?.periods[i] ?? emptyPeriod(), minutes))
  }
  return out
}
function gapsOf(slots: RotationSlot[], minutes: number) {
  const sorted = [...slots].sort((a, b) => a.start - b.start)
  const gaps: { start: number; end: number }[] = []
  let cursor = 0
  for (const s of sorted) {
    if (s.start > cursor) gaps.push({ start: cursor, end: s.start })
    cursor = Math.max(cursor, s.end)
  }
  if (cursor < minutes) gaps.push({ start: cursor, end: minutes })
  return gaps
}

interface EditorState {
  period: number
  position: number
  slot: number | null
  playerId: string
  start: number
  end: number
}

export default function MatchRotations({
  players,
  initial,
  onSave,
  onChange,
  saving,
}: {
  players: RotationPlayer[]
  initial: MatchRotations | null
  onSave: (r: MatchRotations) => Promise<void>
  onChange?: (r: MatchRotations) => void
  saving?: boolean
}) {
  const t = useTranslations('MatchRotations')
const [format, setFormat] = useState<RotationFormat>(initial?.format ?? 'FIBA')
const [periodMinutes, setPeriodMinutes] = useState(
  initial?.periodMinutes ?? FORMAT_CONF[initial?.format ?? 'FIBA'].minutes,
)
const [periods, setPeriods] = useState<RotationPeriod[]>(() =>
  buildPeriods(initial, initial?.format ?? 'FIBA', initial?.periodMinutes ?? 10),
)
const [active, setActive] = useState(0)
const [editor, setEditor] = useState<EditorState | null>(null)
const [copySource, setCopySource] = useState('')
const onChangeRef = useRef(onChange)
onChangeRef.current = onChange

// ── Hidratación desde `initial` ─────────────────────────────
// Si `initial` cambia (llega el lineup del servidor tras un fetch,
// o tras guardar), sincronizamos el estado interno. Sin esto la
// gráfica se queda vacía aunque `lineup.rotations` tenga datos.
const signature = useMemo(
  () => (initial ? JSON.stringify(initial) : 'null'),
  [initial],
)
const hydratedRef = useRef(signature)
const skipEmitRef = useRef(false)
const lastEmittedRef = useRef<string | null>(null)

useEffect(() => {
  if (signature === hydratedRef.current) return
  // Eco de nuestro propio onChange: no re-hidratar.
  // Evita el bucle y que la pestaña activa salte al 1er cuarto.
  if (signature === lastEmittedRef.current) {
    hydratedRef.current = signature
    return
  }
  hydratedRef.current = signature
  const fmt = initial?.format ?? 'FIBA'
  const mins = initial?.periodMinutes ?? FORMAT_CONF[fmt].minutes
  skipEmitRef.current = true
  setFormat(fmt)
  setPeriodMinutes(mins)
  setPeriods(buildPeriods(initial, fmt, mins))
  setActive(0)
  setCopySource('')
}, [signature, initial])

useEffect(() => {
  if (skipEmitRef.current) {
    skipEmitRef.current = false
    return
  }
  const r = { format, periodMinutes, periods }
  lastEmittedRef.current = JSON.stringify(r)
  onChangeRef.current?.(r)
}, [format, periodMinutes, periods])

  const playerById = useMemo(
    () => new Map(players.map((p) => [p.userId, p])),
    [players],
  )

  const changeFormat = (f: RotationFormat) => {
    const minutes = FORMAT_CONF[f].minutes
    setFormat(f)
    setPeriodMinutes(minutes)
    setPeriods(buildPeriods({ format, periodMinutes, periods }, f, minutes))
    setActive(0)
    setCopySource('')
  }
  const changeMinutes = (raw: number) => {
    const m = Math.max(1, Math.min(30, Math.floor(raw) || 1))
    setPeriodMinutes(m)
    setPeriods((prev) => prev.map((p) => clampPeriod(p, m)))
  }

  const current = periods[active] ?? emptyPeriod()
  const periodWord = format === 'PERIODS_6' ? t('periodWord') : t('quarterWord')

  const sums = current.positions.map((slots) =>
    slots.reduce((acc, s) => acc + (s.end - s.start), 0),
  )
  const conflicts = useMemo(() => {
    const out: string[] = []
    periods.forEach((p, pi) => {
      const byPlayer = new Map<string, { pos: number; start: number; end: number }[]>()
      p.positions.forEach((slots, pos) => {
        for (const s of slots) {
          const list = byPlayer.get(s.playerId) ?? []
          list.push({ pos, start: s.start, end: s.end })
          byPlayer.set(s.playerId, list)
        }
      })
      byPlayer.forEach((list, pid) => {
        const sorted = [...list].sort((a, b) => a.start - b.start)
        for (let i = 1; i < sorted.length; i++) {
          if (sorted[i].start < sorted[i - 1].end) {
            const pl = playerById.get(pid)
            out.push(
              t('conflictLine', {
                period: pi + 1,
                player: pl ? `${pl.name} ${pl.lastName}` : pid,
              }),
            )
            break
          }
        }
      })
    })
    return out
  }, [periods, playerById, t])

  const incomplete = periods.some((p) =>
    p.positions.some(
      (slots) => slots.reduce((a, s) => a + (s.end - s.start), 0) !== periodMinutes,
    ),
  )
  const plannedByPlayer = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of periods)
      for (const slots of p.positions)
        for (const s of slots)
          m.set(s.playerId, (m.get(s.playerId) ?? 0) + (s.end - s.start))
    return m
  }, [periods])

  const openAdd = (position: number, start: number, end: number) =>
    setEditor({
      period: active,
      position,
      slot: null,
      playerId: players[0]?.userId ?? '',
      start,
      end,
    })
  const openEdit = (position: number, idx: number) => {
    const s = current.positions[position][idx]
    setEditor({
      period: active,
      position,
      slot: idx,
      playerId: s.playerId,
      start: s.start,
      end: s.end,
    })
  }
  const commitEditor = () => {
    if (!editor || !editor.playerId || editor.end <= editor.start) return
    setPeriods((prev) =>
      prev.map((p, pi) => {
        if (pi !== editor.period) return p
        const positions = p.positions.map((slots, pos) => {
          if (pos !== editor.position) return slots
          const next =
            editor.slot === null
              ? [...slots, { playerId: editor.playerId, start: editor.start, end: editor.end }]
              : slots.map((s, i) =>
                  i === editor.slot
                    ? { playerId: editor.playerId, start: editor.start, end: editor.end }
                    : s,
                )
          return next.sort((a, b) => a.start - b.start)
        })
        return { ...p, positions }
      }),
    )
    setEditor(null)
  }
  const removeSlot = () => {
    if (!editor || editor.slot === null) return
    setPeriods((prev) =>
      prev.map((p, pi) =>
        pi !== editor.period
          ? p
          : {
              ...p,
              positions: p.positions.map((slots, pos) =>
                pos === editor.position ? slots.filter((_, i) => i !== editor.slot) : slots,
              ),
            },
      ),
    )
    setEditor(null)
  }
  const copyFrom = (sourceIdx: number) => {
    setPeriods((prev) =>
      prev.map((p, i) =>
        i === active ? JSON.parse(JSON.stringify(prev[sourceIdx])) : p,
      ),
    )
    setCopySource('')
  }
  const clearPeriod = () => {
    if (!confirm(t('clearConfirm'))) return
    setPeriods((prev) =>
      prev.map((p, i) => (i === active ? { ...p, positions: [[], [], [], [], []] } : p)),
    )
  }

  return (
    <Card>
      <CardBody>
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div>
            <h3 className="text-lg font-semibold text-text-primary">{t('title')}</h3>
            <p className="text-xs text-text-muted">{t('subtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`text-[11px] font-bold px-2 py-1 rounded-full ${
                incomplete || conflicts.length > 0
                  ? 'bg-warning/15 text-warning'
                  : 'bg-success/15 text-success'
              }`}
            >
              {incomplete || conflicts.length > 0 ? t('incomplete') : t('complete')}
            </span>
            <Button
              size="sm"
              onClick={() => onSave({ format, periodMinutes, periods })}
              loading={saving}
              disabled={saving}
            >
              {saving ? t('saving') : t('saveBtn')}
            </Button>
          </div>
        </div>

        {/* Selector de formato + minutos */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <Select
            label={t('format')}
            value={format}
            onChange={(e) => changeFormat(e.target.value as RotationFormat)}
          >
            <option value="FIBA">{t('formatFiba')}</option>
            <option value="QUARTERS_4">{t('format4')}</option>
            <option value="PERIODS_6">{t('format6')}</option>
          </Select>
          <Input
            label={t('minutesPerPeriod')}
            type="number"
            min={1}
            max={30}
            value={periodMinutes}
            onChange={(e) => changeMinutes(Number(e.target.value))}
          />
          <div className="flex items-end">
            <p className="text-xs text-text-muted pb-2">
              {t('formatHint', {
                periods: FORMAT_CONF[format].periods,
                minutes: periodMinutes,
              })}
            </p>
          </div>
        </div>

        {conflicts.length > 0 && (
          <div className="bg-danger/10 border border-danger/30 rounded-lg p-3 mb-4 text-xs text-danger space-y-1">
            <p className="font-semibold">{t('conflictsTitle')}</p>
            {conflicts.map((c, i) => (
              <p key={i}>⚠ {c}</p>
            ))}
          </div>
        )}

        {/* Pestañas de cuarto */}
        <div className="flex gap-1 flex-wrap border-b border-border-subtle mb-4">
          {periods.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActive(i)}
              className={`px-3 py-2 text-sm font-medium -mb-px border-b-2 transition ${
                active === i
                  ? 'border-brand-primary text-brand-primary'
                  : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}
            >
              {i + 1}º {periodWord}
            </button>
          ))}
        </div>

        {/* Cabecera del cuarto */}
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <h4 className="font-semibold text-text-primary">
            {active + 1}º {periodWord}
          </h4>
          <div className="flex items-center gap-2">
            <Select
              value={copySource}
              onChange={(e) => {
                const v = e.target.value
                setCopySource(v)
                if (v !== '') copyFrom(Number(v))
              }}
            >
              <option value="">{t('copyFrom')}</option>
              {periods.map((_, i) =>
                i === active ? null : (
                  <option key={i} value={i}>
                    {i + 1}º {periodWord}
                  </option>
                ),
              )}
            </Select>
            <Button size="sm" variant="secondary" onClick={clearPeriod}>
              {t('clear')}
            </Button>
          </div>
        </div>

        {/* Línea de tiempo */}
        <div className="overflow-x-auto scrollbar-menu">
          <div className="min-w-[640px]">
            <div className="flex items-center gap-2 mb-1">
              <div className="w-28 shrink-0" />
              <div
                className="flex-1 grid text-[10px] text-text-muted"
                style={{ gridTemplateColumns: `repeat(${periodMinutes}, minmax(0,1fr))` }}
              >
                {Array.from({ length: periodMinutes }, (_, i) => (
                  <span key={i} className="border-l border-border-subtle pl-1">
                    {i}
                  </span>
                ))}
              </div>
              <div className="w-12 shrink-0 text-right text-[10px] text-text-muted">
                min
              </div>
            </div>

            {current.positions.map((slots, pos) => (
              <div key={pos} className="flex items-center gap-2 mb-2">
                <div className="w-28 shrink-0">
                  <p className="text-sm font-semibold text-text-primary">
                    {t('positionLabel', { n: pos + 1 })}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    {t(`positions.${POSITION_KEYS[pos]}`)}
                  </p>
                </div>
                <div
                  className="flex-1 grid h-10 rounded-md bg-surface"
                  style={{ gridTemplateColumns: `repeat(${periodMinutes}, minmax(0,1fr))` }}
                >
                  {gapsOf(slots, periodMinutes).map((g, gi) => (
                    <button
                      key={`g${gi}`}
                      type="button"
                      onClick={() => openAdd(pos, g.start, g.end)}
                      style={{ gridColumn: `${g.start + 1} / ${g.end + 1}`, gridRow: 1 }}
                      className="m-0.5 rounded border border-dashed border-border-subtle text-[10px] text-text-muted hover:border-brand-primary hover:text-brand-primary transition"
                      title={t('addSlot')}
                    >
                      + {g.end - g.start}'
                    </button>
                  ))}
                  {slots.map((s, si) => {
                    const pl = playerById.get(s.playerId)
                    return (
                      <button
                        key={`s${si}`}
                        type="button"
                        onClick={() => openEdit(pos, si)}
                        style={{ gridColumn: `${s.start + 1} / ${s.end + 1}`, gridRow: 1 }}
                        className="m-0.5 rounded bg-brand-primary/80 text-bg-base text-[10px] font-bold truncate px-1 hover:bg-brand-primary transition"
                        title={t('editSlot')}
                      >
                        {pl?.number != null ? `#${pl.number} ` : ''}
                        {pl?.lastName ?? '?'} · {s.end - s.start}'
                      </button>
                    )
                  })}
                </div>
                <div
                  className={`w-12 shrink-0 text-right text-sm font-bold ${
                    sums[pos] === periodMinutes ? 'text-success' : 'text-danger'
                  }`}
                >
                  {sums[pos]}'
                </div>
              </div>
            ))}
          </div>
        </div>

        <Input
          label={t('notes')}
          type="text"
          value={current.notes}
          onChange={(e) =>
            setPeriods((prev) =>
              prev.map((p, i) => (i === active ? { ...p, notes: e.target.value } : p)),
            )
          }
          placeholder={t('notesPlaceholder')}
        />

        {plannedByPlayer.size > 0 && (
          <div className="mt-4 border-t border-border-subtle pt-3">
            <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-2">
              {t('plannedMinutes')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(plannedByPlayer.entries()).map(([pid, min]) => {
                const pl = playerById.get(pid)
                return (
                  <span
                    key={pid}
                    className="text-[11px] bg-surface-elevated border border-border-subtle rounded-full px-2 py-0.5 text-text-secondary"
                  >
                    {pl?.number != null ? `#${pl.number} ` : ''}
                    {pl?.lastName ?? pid} · {min}'
                  </span>
                )
              })}
            </div>
          </div>
        )}
      </CardBody>

      {/* Editor de barra */}
      <Modal
        isOpen={!!editor}
        onClose={() => setEditor(null)}
        title={editor?.slot === null ? t('addSlot') : t('editSlot')}
        size="sm"
      >
        {editor && (
          <div className="space-y-3">
            <Select
              label={t('player')}
              value={editor.playerId}
              onChange={(e) => setEditor({ ...editor, playerId: e.target.value })}
            >
              <option value="">{t('selectPlayer')}</option>
              {players.map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.number != null ? `#${p.number} ` : ''}
                  {p.name} {p.lastName}
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <Select
                label={t('start')}
                value={editor.start}
                onChange={(e) => {
                  const start = Number(e.target.value)
                  setEditor({
                    ...editor,
                    start,
                    end: Math.max(editor.end, start + 1),
                  })
                }}
              >
                {Array.from({ length: periodMinutes }, (_, i) => (
                  <option key={i} value={i}>
                    {i}'
                  </option>
                ))}
              </Select>
              <Select
                label={t('end')}
                value={editor.end}
                onChange={(e) =>
                  setEditor({ ...editor, end: Number(e.target.value) })
                }
              >
                {Array.from({ length: periodMinutes }, (_, i) => i + 1)
                  .filter((m) => m > editor.start)
                  .map((m) => (
                    <option key={m} value={m}>
                      {m}'
                    </option>
                  ))}
              </Select>
            </div>
            <div className="flex gap-2 pt-2">
              {editor.slot !== null && (
                <Button variant="secondary" onClick={removeSlot} className="flex-1">
                  {t('remove')}
                </Button>
              )}
              <Button
                onClick={commitEditor}
                disabled={!editor.playerId || editor.end <= editor.start}
                className="flex-1"
              >
                {t('save')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  )
}