// frontend-web/app/[locale]/matches/[id]/_components/LineupTab.tsx
'use client'

import { useState, useEffect, useMemo, useRef } from 'react'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { getSportConfig } from '@/lib/sport'
import type { MatchDetail } from '../page'
import { Button, Card, CardBody } from '@/components/ui'
import PlayerAvatar, { JerseyLabel } from '@/components/PlayerAvatar'
import MatchRotationsView, { type MatchRotations } from './MatchRotations'

interface Props {
  match: MatchDetail
  onUpdate: () => void
}

interface Lineup {
  starters: string[]
  quarters: {
    Q1: string[]
    Q2: string[]
    Q3: string[]
    Q4: string[]
    OT: string[]
  }
  plannedMinutes: Record<string, number>
  notes: string
  rotations?: MatchRotations | null
}

interface EligiblePlayer {
  userId: string
  name: string
  lastName: string
  number: number | null
  position: string | null
  isGhost: boolean
  avatar?: string | null
  profilePhoto?: string | null
}

const hasPlayerRole = (m: any): boolean => {
  return (m?.roles ?? []).includes('PLAYER')
}

const DEFAULT_POSITION_KEYS = ['Base', 'Escolta', 'Alero', 'Ala-Pívot', 'Pívot']

const getEligiblePlayers = (match: MatchDetail): EligiblePlayer[] => {
  const teamPlayers: EligiblePlayer[] = (match.team.memberships ?? [])
    .filter((m) => m.status === 'ACTIVE' && hasPlayerRole(m))
    .map((m) => ({
      userId: m.user.id,
      name: m.user.name,
      lastName: m.user.lastName,
      number: m.jerseyNumber,
      position: m.position,
      isGhost: m.user.isGhost,
      avatar: m.user.avatar,
      profilePhoto: (m.user as any).profilePhoto,
    }))
  if (match.callups.length === 0) return teamPlayers
  const eligibleIds = match.callups
    .filter((c) => {
      if (c.availableStatus === 'NO') return false
      if (c.confirmedStatus === 'NO') return false
      return true
    })
    .map((c) => c.userId)
  return teamPlayers.filter((p) => eligibleIds.includes(p.userId))
}

const emptyLineup = (): Lineup => ({
  starters: ['', '', '', '', ''],
  quarters: { Q1: [], Q2: [], Q3: [], Q4: [], OT: [] },
  plannedMinutes: {},
  notes: '',
  rotations: null,
})

const lineupFromMatch = (
  match: MatchDetail,
  players: EligiblePlayer[],
): Lineup => {
  if (match.lineup) {
    return {
      starters: match.lineup.starters || ['', '', '', '', ''],
      quarters: {
        Q1: match.lineup.quarters?.Q1 || [],
        Q2: match.lineup.quarters?.Q2 || [],
        Q3: match.lineup.quarters?.Q3 || [],
        Q4: match.lineup.quarters?.Q4 || [],
        OT: match.lineup.quarters?.OT || [],
      },
      plannedMinutes: match.lineup.plannedMinutes || {},
      notes: match.lineup.notes || '',
      rotations: (match.lineup as any).rotations ?? null,
    }
  }
  const autoStarters = ['', '', '', '', '']
  players.slice(0, 5).forEach((p, i) => {
    autoStarters[i] = p.userId
  })
  return {
    ...emptyLineup(),
    starters: autoStarters,
    quarters: {
      ...emptyLineup().quarters,
      Q1: [...autoStarters.filter(Boolean)],
    },
  }
}

export default function LineupTab({ match, onUpdate }: Props) {
  const t = useTranslations('MatchDetail.lineup')
  const tPositions = useTranslations('Positions')
  const eligiblePlayers = getEligiblePlayers(match)
  const sport = getSportConfig((match.team as any)?.sport)

  const POSITIONS = useMemo(() => {
    return DEFAULT_POSITION_KEYS.map((key) => ({
      key,
      label: tPositions.has(key) ? tPositions(key) : key,
    }))
  }, [tPositions])

  const [lineup, setLineup] = useState<Lineup>(() =>
  lineupFromMatch(match, eligiblePlayers),
)
  const [saving, setSaving] = useState(false)
  const [savingRotations, setSavingRotations] = useState(false)
  const [dirty, setDirty] = useState(false)

// Firma del lineup para detectar cambios reales (no solo match.id)
const lineupSignature = match.lineup ? JSON.stringify(match.lineup) : 'null'
const callupsSignature = JSON.stringify(match.callups)
const loadedSignatureRef = useRef(`${lineupSignature}|${callupsSignature}`)

useEffect(() => {
  const sig = `${lineupSignature}|${callupsSignature}`
  if (loadedSignatureRef.current === sig) return
  if (dirty) return                    // opcional, para no pisar cambios
  loadedSignatureRef.current = sig
  setLineup(lineupFromMatch(match, eligiblePlayers))
  setDirty(false)
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [match.id, lineupSignature, callupsSignature, dirty])

  const getPlayer = (userId: string) =>
    eligiblePlayers.find((p) => p.userId === userId)

  const updateStarter = (index: number, userId: string) => {
    const newStarters = [...lineup.starters]
    newStarters[index] = userId
    setLineup({ ...lineup, starters: newStarters })
    setDirty(true)
  }

  const updateMinutes = (userId: string, minutes: number) => {
    setLineup({
      ...lineup,
      plannedMinutes: { ...lineup.plannedMinutes, [userId]: minutes },
    })
    setDirty(true)
  }

const persist = async (next: Lineup) => {
  const clean: Lineup = {
    ...next,
    starters: next.starters.filter(Boolean),
  }
  console.log('🔵 Guardando lineup:', clean)
  try {
    await api.put(`/matches/${match.id}/lineup`, { lineup: clean })
    console.log('✅ Lineup guardado correctamente')
    setLineup(clean)
    setDirty(false)
    onUpdate()
  } catch (err) {
    console.error('❌ Error guardando lineup:', err)
    throw err
  }
}

  const handleSave = async () => {
    setSaving(true)
    try {
      await persist(lineup)
    } catch (err) {
      console.error(err)
      alert(t('saveError'))
    } finally {
      setSaving(false)
    }
  }

  const handleSaveRotations = async (r: MatchRotations) => {
    setSavingRotations(true)
    try {
      await persist({ ...lineup, rotations: r })
    } catch (err) {
      console.error(err)
      alert(t('saveError'))
    } finally {
      setSavingRotations(false)
    }
  }

  const handleReset = () => {
    if (!confirm(t('resetConfirm'))) return
    setLineup(emptyLineup())
    setDirty(true)
  }

  // Minutos AÑADIDOS: derivados de la rotación (solo lectura, en vivo).
  const assignedByPlayer = useMemo(() => {
    const m = new Map<string, number>()
    const r = lineup.rotations
    if (r) {
      for (const period of r.periods) {
        for (const slots of period.positions) {
          for (const s of slots) {
            m.set(s.playerId, (m.get(s.playerId) ?? 0) + (s.end - s.start))
          }
        }
      }
    }
    return m
  }, [lineup.rotations])

    // Nº de periodos según el formato de la rotación (4/4/6).
  const periodCount = useMemo(() => {
    const r = lineup.rotations
    if (r?.periods?.length) return r.periods.length
    const fallback: Record<string, number> = {
      FIBA: 4,
      QUARTERS_4: 4,
      PERIODS_6: 6,
    }
    return fallback[r?.format ?? 'FIBA'] ?? 4
  }, [lineup.rotations])

  // Minutos añadidos por jugadora y periodo (solo lectura, en vivo).
  const assignedByPeriod = useMemo(() => {
    const m = new Map<string, number[]>()
    const r = lineup.rotations
    if (r) {
      r.periods.forEach((period, pi) => {
        for (const slots of period.positions) {
          for (const s of slots) {
            const arr = m.get(s.playerId) ?? Array(periodCount).fill(0)
            arr[pi] = (arr[pi] ?? 0) + (s.end - s.start)
            m.set(s.playerId, arr)
          }
        }
      })
    }
    return m
  }, [lineup.rotations, periodCount])

  const periodTotals = useMemo(() => {
    const totals = Array(periodCount).fill(0)
    assignedByPeriod.forEach((arr) => {
      arr.forEach((v, i) => {
        totals[i] = (totals[i] ?? 0) + v
      })
    })
    return totals
  }, [assignedByPeriod, periodCount])

  const periodLabel = (i: number) =>
    lineup.rotations?.format === 'PERIODS_6' ? `P${i + 1}` : `C${i + 1}`

  const minutesGridTemplate = `minmax(0,1fr) repeat(${periodCount}, 3rem) 6rem 6rem 5rem`
  const minutesMinWidth = 208 + periodCount * 48 + 96 + 96 + 80

  // Regla de participación:
  // · 4 periodos (FIBA / 4 cuartos) → máx. 2 de los 3 primeros.
  // · 6 periodos → máx. 3 de los 5 primeros.
  const participationRule = useMemo(() => {
    const window = Math.max(0, periodCount - 1)
    const limit = periodCount >= 6 ? 3 : 2
    return { window, limit }
  }, [periodCount])

  const ruleByPlayer = useMemo(() => {
    const map = new Map<string, { played: number[]; violated: boolean }>()
    assignedByPeriod.forEach((arr, pid) => {
      const played: number[] = []
      for (let i = 0; i < participationRule.window; i++) {
        if ((arr[i] ?? 0) > 0) played.push(i)
      }
      map.set(pid, {
        played,
        violated: played.length > participationRule.limit,
      })
    })
    return map
  }, [assignedByPeriod, participationRule])

  const playersInViolation = useMemo(
    () => eligiblePlayers.filter((p) => ruleByPlayer.get(p.userId)?.violated),
    [eligiblePlayers, ruleByPlayer],
  )



  const totalAssignedMinutes = Array.from(assignedByPlayer.values()).reduce(
    (a, b) => a + b,
    0,
  )
  const totalPlannedMinutes = Object.values(lineup.plannedMinutes).reduce(
    (a, b) => a + (b || 0),
    0,
  )

  if (eligiblePlayers.length === 0) {
    return (
      <Card>
        <CardBody className="text-center">
          <p className="text-text-muted">{t('needCallups')}</p>
        </CardBody>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardBody className="flex justify-between items-center flex-wrap gap-3">
          <div>
            <h2 className="text-xl font-semibold text-text-primary">
              {sport.icon} {t('title')}
            </h2>
            <p className="text-xs text-text-muted">
              {t('playersAvailable', { n: eligiblePlayers.length })}
              {match.callups.length > 0 && `${t('callupsSuffix')}`}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={handleReset}>
              {t('reset')}
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={!dirty || saving}
              loading={saving}
            >
              {saving ? t('saving') : dirty ? t('save') : t('saved')}
            </Button>
          </div>
        </CardBody>
      </Card>

      {/* Quinteto inicial */}
      <Card>
        <CardBody>
          <h3 className="font-semibold text-text-primary mb-4">
            {t('startersTitle')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {POSITIONS.map((pos, i) => {
              const userId = lineup.starters[i]
              const player = userId ? getPlayer(userId) : null
              return (
                <div
                  key={pos.key}
                  className="border border-border-subtle rounded-lg p-3 bg-surface-elevated"
                >
                  <p className="text-xs font-semibold text-text-muted uppercase mb-2">
                    {pos.label}
                  </p>
                  <select
                    value={userId || ''}
                    onChange={(e) => updateStarter(i, e.target.value)}
                    className="w-full text-sm bg-surface border border-border-subtle text-text-primary rounded px-2 py-1.5 focus:ring-2 focus:ring-brand-primary/50 focus:border-brand-primary transition"
                  >
                    <option value="">{t('selectPlaceholder')}</option>
                    {eligiblePlayers.map((p) => (
                      <option
                        key={p.userId}
                        value={p.userId}
                        disabled={
                          lineup.starters.includes(p.userId) &&
                          lineup.starters[i] !== p.userId
                        }
                      >
                        {p.number != null ? `#${p.number} ` : ''}
                        {p.name} {p.lastName}
                      </option>
                    ))}
                  </select>
                  {player && (
                    <div className="mt-2 flex items-center gap-2">
                      <PlayerAvatar user={player} size="sm" />
                      <JerseyLabel
                        jerseyNumber={player.number}
                        position={
                          player.position
                            ? tPositions.has(player.position)
                              ? tPositions(player.position)
                              : player.position
                            : null
                        }
                      />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </CardBody>
      </Card>

      {/* Rotación por puestos / cuartos */}
      <MatchRotationsView
        players={eligiblePlayers}
        initial={lineup.rotations ?? null}
        onSave={handleSaveRotations}
        onChange={(r) => setLineup((prev) => ({ ...prev, rotations: r }))}
        saving={savingRotations}
      />

      {/* Minutos: añadidos (rotación) vs planificados (manual) */}
      <Card>
        <CardBody>
          <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
            <h3 className="font-semibold text-text-primary">
              {t('minutesTitle')}
            </h3>
            <div className="flex items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary/10 text-brand-primary px-2 py-0.5 font-semibold">
                {t('assignedLabel')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-elevated border border-border-subtle text-text-secondary px-2 py-0.5 font-semibold">
                {t('plannedLabel')}
              </span>
            </div>
          </div>
          <p className="text-xs text-text-muted mb-2">{t('minutesDualHint')}</p>

          <div className="flex items-center gap-2 flex-wrap mb-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-text-secondary">
              📋{' '}
              {t('participationRule', {
                limit: participationRule.limit,
                window: participationRule.window,
              })}
            </span>
            {playersInViolation.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-danger/40 bg-danger/10 px-2.5 py-1 text-[11px] font-bold text-danger">
                ⚠ {t('participationViolations', { n: playersInViolation.length })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-2.5 py-1 text-[11px] font-bold text-success">
                ✓ {t('participationOk')}
              </span>
            )}
            {playersInViolation.length > 0 && (
              <div className="w-full rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-[11px] font-medium text-danger">
                {playersInViolation
                  .map(
                    (p) =>
                      `${p.number != null ? `#${p.number} ` : ''}${p.name} ${p.lastName}`,
                  )
                  .join(' · ')}
              </div>
            )}
          </div>

          <div className="overflow-x-auto scrollbar-menu">
            <div style={{ minWidth: minutesMinWidth }}>
              {/* Cabecera */}
              <div
                className="grid gap-2 items-center px-2 pb-2 border-b border-border-subtle text-[10px] uppercase tracking-wide text-text-muted font-semibold"
                style={{ gridTemplateColumns: minutesGridTemplate }}
              >
                <span>{t('columnsPlayer')}</span>
                {Array.from({ length: periodCount }, (_, i) => (
                  <span
                    key={i}
                    className="text-center text-brand-primary/80"
                    title={t('periodColumnHint', { n: i + 1 })}
                  >
                    {periodLabel(i)}
                  </span>
                ))}
                <span className="text-center">{t('assignedLabel')}</span>
                <span className="text-center">{t('plannedLabel')}</span>
                <span className="text-center">{t('deltaLabel')}</span>
              </div>

              {eligiblePlayers.map((p) => {
                const assigned = assignedByPlayer.get(p.userId) ?? 0
                const perPeriod =
                  assignedByPeriod.get(p.userId) ?? Array(periodCount).fill(0)
                const planned = lineup.plannedMinutes[p.userId] || 0
                const delta = assigned - planned
                const rule = ruleByPlayer.get(p.userId)
                const violated = !!rule?.violated
                return (
                  <div
                    key={p.userId}
                    className="grid gap-2 items-center px-2 py-2 border-b border-border-subtle/60 hover:bg-surface-elevated transition"
                    style={{ gridTemplateColumns: minutesGridTemplate }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar user={p} size="sm" />
                      <span className="text-xs text-text-primary truncate">
                        {p.number != null ? `#${p.number} ` : ''}
                        {p.name} {p.lastName}
                      </span>
                      {violated && (
                        <span
                          className="shrink-0 text-[11px] font-bold text-danger"
                          title={t('participationViolationPlayer', {
                            n: rule?.played.length ?? 0,
                            limit: participationRule.limit,
                            window: participationRule.window,
                          })}
                        >
                          ⚠
                        </span>
                      )}
                    </div>

                    {/* Minutos por periodo: solo lectura, de la rotación */}
                    {Array.from({ length: periodCount }, (_, i) => {
                      const v = perPeriod[i] ?? 0
                      const inWindow = i < participationRule.window
                      const illegal = violated && inWindow && v > 0
                      return (
                        <div
                          key={i}
                          className={`text-center text-xs font-semibold tabular-nums rounded-md py-1.5 transition ${
                            illegal
                              ? 'text-danger bg-danger/15 ring-1 ring-inset ring-danger/50'
                              : v > 0
                                ? 'text-brand-primary bg-brand-primary/5'
                                : 'text-text-muted bg-surface-elevated'
                          }`}
                          title={
                            illegal
                              ? t('participationViolationCell', {
                                  n: i + 1,
                                  limit: participationRule.limit,
                                  window: participationRule.window,
                                })
                              : t('periodColumnHint', { n: i + 1 })
                          }
                        >
                          {v}'
                        </div>
                      )
                    })}

                    {/* Añadidos: total de la rotación */}
                    <div
                      className="text-center text-sm font-bold text-brand-primary bg-brand-primary/10 rounded-md py-1.5 tabular-nums"
                      title={t('assignedHint')}
                    >
                      {assigned}'
                    </div>

                    {/* Planificados: manual del entrenador */}
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={lineup.plannedMinutes[p.userId] || 0}
                      onChange={(e) =>
                        updateMinutes(p.userId, Number(e.target.value))
                      }
                      title={t('plannedHint')}
                      className="w-full text-sm bg-surface border border-border-subtle text-text-primary rounded-md px-1 py-1.5 text-center tabular-nums focus:ring-2 focus:ring-brand-primary/50 focus:border-brand-primary transition"
                    />

                    {/* Diferencia informativa (no vincula los dos campos) */}
                    <div
                      className={`text-center text-xs font-semibold tabular-nums rounded-md py-1.5 ${
                        delta === 0
                          ? 'text-success bg-success/10'
                          : delta > 0
                            ? 'text-warning bg-warning/10'
                            : 'text-info bg-info/10'
                      }`}
                      title={t('deltaHint')}
                    >
                      {delta > 0 ? `+${delta}` : delta}'
                    </div>
                  </div>
                )
              })}

              {/* Totales */}
              <div
                className="grid gap-2 items-center px-2 pt-3 font-semibold"
                style={{ gridTemplateColumns: minutesGridTemplate }}
              >
                <span className="text-[10px] uppercase tracking-wide text-text-muted">
                  {t('totals')}
                </span>
                {Array.from({ length: periodCount }, (_, i) => (
                  <span
                    key={i}
                    className="text-center text-xs font-bold text-brand-primary/80 tabular-nums"
                  >
                    {periodTotals[i] ?? 0}'
                  </span>
                ))}
                <span className="text-center text-sm font-bold text-brand-primary tabular-nums">
                  {totalAssignedMinutes}'
                </span>
                <span className="text-center text-sm font-bold text-text-primary tabular-nums">
                  {totalPlannedMinutes}'
                </span>
                <span className="text-center text-xs text-text-muted tabular-nums">
                  {totalAssignedMinutes - totalPlannedMinutes > 0 ? '+' : ''}
                  {totalAssignedMinutes - totalPlannedMinutes}'
                </span>
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Notas */}
      <Card>
        <CardBody>
          <h3 className="font-semibold text-text-primary mb-4">
            {t('notesTitle')}
          </h3>
          <textarea
            value={lineup.notes}
            onChange={(e) => {
              setLineup({ ...lineup, notes: e.target.value })
              setDirty(true)
            }}
            rows={4}
            className="w-full bg-surface-elevated border border-border-subtle rounded-lg px-4 py-3 text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/50 focus:border-brand-primary transition resize-y"
            placeholder={t('notesPlaceholder')}
          />
        </CardBody>
      </Card>
    </div>
  )
}