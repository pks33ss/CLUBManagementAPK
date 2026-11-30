'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import api from '@/lib/api'
import { Button, Card, CardBody, Modal } from '@/components/ui'
import PlayerAvatar from '@/components/PlayerAvatar'
import CustomSessionMetricsModal from './CustomSessionMetricsModal'
import {
  customStatSessionsApi,
  type CustomCell,
  type CustomEventRow,
  type CustomSnapshot,
  type CustomSnapshotMetric,
  type CustomSnapshotResponse,
} from '@/lib/api/customStatSessions'

interface Props {
  sessionId: string
  teamId: string
  onClose?: () => void
}

type TargetType = 'PLAYER' | 'TEAM' | 'OPPONENT'
type Side = 'LOCAL' | 'RIVAL'

interface RosterPlayer {
  userId: string
  name: string
  lastName: string
  jerseyNumber: number | null
  position: string | null
  avatar: string | null
  profilePhoto: string | null
}

interface Target {
  id: string
  type: TargetType
  side: Side
  label: string
  sub: string
  number: number | null
  avatarUser?: {
    name: string
    lastName: string
    avatar?: string | null
    profilePhoto?: string | null
  }
}

const LOCAL_TEAM_ID = 'team'
const RIVAL_TEAM_ID = 'opponent-team'
const EMPTY: CustomCell = { value: 0, made: 0, attempted: 0 }
const MAX_RIVALS = 15

const COPY = {
  es: {
    live: 'Anotación en vivo',
    open: 'Sesión abierta',
    closed: 'Sesión cerrada',
    closedOn: 'Cerrada el {date}',
    metrics: 'métricas',
    players: 'jugadoras',
    rivals: 'rivales',
    localSquad: 'Nuestro equipo',
    rivalSquad: 'Equipo rival',
    team: 'EQUIPO',
    rivalTeam: 'EQUIPO RIVAL',
    teamHint: 'Métrica global del equipo',
    pad: 'Panel de métricas',
        editMetrics: 'Editar métricas',
    pick: 'Selecciona una jugadora o la fila EQUIPO para empezar a anotar',
    recordingFor: 'Anotando a',
    undoLast: 'Deshacer último',
    close: 'Cerrar sesión',
    closeTitle: 'Cerrar sesión de estadísticas',
    closeBody:
      'Al cerrar la sesión no podrás registrar ni anular más eventos. Los resultados quedarán consolidados y disponibles en acumuladas personalizadas.',
    closeConfirm: 'Sí, cerrar sesión',
    cancel: 'Cancelar',
    addRivals: 'Añadir rivales',
    rivalsTitle: 'Jugadoras del equipo rival',
    rivalsHint: 'Máximo {max} rivales por sesión. El dorsal es obligatorio.',
    howMany: 'Cuántas',
    number: 'Dorsal',
    name: 'Nombre',
    position: 'Posición',
    save: 'Guardar',
    saving: 'Guardando...',
    results: 'Resultados de la sesión',
    local: 'Nuestro equipo',
    rival: 'Rival',
    exportCsv: 'Exportar CSV',
    noPlayers: 'Este equipo no tiene jugadoras activas',
    noPlayersHint: 'Añade jugadoras desde la ficha del equipo para poder anotar.',
    noRivals: 'Sin rivales cargados',
    noRivalsHint:
      'Puedes anotar igualmente al EQUIPO RIVAL, o cargar dorsales para el detalle individual.',
    loading: 'Cargando sesión...',
    retry: 'Reintentar',
    errorLoad: 'No se pudo cargar la sesión',
    recorded: '{metric} · {target}',
    undone: 'Evento anulado',
    closedOk: 'Sesión cerrada correctamente',
    errGeneric: 'Algo ha fallado. Inténtalo de nuevo.',
    nothingToUndo: 'No hay eventos que deshacer',
    cannotSubtract: 'El contador ya está a cero',
    selectFirst: 'Selecciona antes una jugadora o equipo',
    closedErr: 'La sesión está cerrada',
    recent: 'Últimos registros',
    removeRival: 'Quitar rival',
    confirmRemoveRival: '¿Quitar a {name} del equipo rival?',
    counter: 'Contador',
    successFail: 'Acierto / Fallo',
    made: 'Acierto',
    miss: 'Fallo',
    pct: '%',
    noEvents: 'Todavía no hay registros en esta sesión',
    tapToUndo: 'Pulsa un registro para anularlo',
    rivalName: 'Rival',
    noPosition: 'Sin posición',
    sessionData: 'Datos de la sesión',
    opponent: 'Rival',
    date: 'Fecha',
    type: 'Tipo',
    types: {
      competition: 'Competición',
      friendly: 'Amistoso',
      training: 'Entrenamiento',
      other: 'Otro',
      match_linked: 'Vinculada a partido',
    },
    totalEvents: '{n} eventos válidos',
    csvPlayer: 'JUGADORA',
    csvSide: 'BANDO',
  },
  en: {
    live: 'Live scoring',
    open: 'Session open',
    closed: 'Session closed',
    closedOn: 'Closed on {date}',
    metrics: 'metrics',
    players: 'players',
    rivals: 'rivals',
    localSquad: 'Our team',
    rivalSquad: 'Opponent team',
    team: 'TEAM',
    rivalTeam: 'OPPONENT TEAM',
    teamHint: 'Team-wide metric',
    pad: 'Metric pad',
        editMetrics: 'Edit metrics',
    pick: 'Pick a player or the TEAM row to start scoring',
    recordingFor: 'Scoring for',
    undoLast: 'Undo last',
    close: 'Close session',
    closeTitle: 'Close stat session',
    closeBody:
      'Once closed you will not be able to record or void more events. Results stay consolidated and available in custom aggregates.',
    closeConfirm: 'Yes, close session',
    cancel: 'Cancel',
    addRivals: 'Add opponents',
    rivalsTitle: 'Opponent players',
    rivalsHint: 'Up to {max} opponents per session. Jersey number is required.',
    howMany: 'How many',
    number: 'Number',
    name: 'Name',
    position: 'Position',
    save: 'Save',
    saving: 'Saving...',
    results: 'Session results',
    local: 'Our team',
    rival: 'Opponent',
    exportCsv: 'Export CSV',
    noPlayers: 'This team has no active players',
    noPlayersHint: 'Add players from the team page to be able to score.',
    noRivals: 'No opponents loaded',
    noRivalsHint:
      'You can still score on OPPONENT TEAM, or load numbers for individual detail.',
    loading: 'Loading session...',
    retry: 'Retry',
    errorLoad: 'Could not load the session',
    recorded: '{metric} · {target}',
    undone: 'Event voided',
    closedOk: 'Session closed successfully',
    errGeneric: 'Something went wrong. Try again.',
    nothingToUndo: 'There are no events to undo',
    cannotSubtract: 'Counter is already at zero',
    selectFirst: 'Select a player or team first',
    closedErr: 'The session is closed',
    recent: 'Latest records',
    removeRival: 'Remove opponent',
    confirmRemoveRival: 'Remove {name} from the opponent team?',
    counter: 'Counter',
    successFail: 'Made / Missed',
    made: 'Made',
    miss: 'Missed',
    pct: '%',
    noEvents: 'No records in this session yet',
    tapToUndo: 'Tap a record to void it',
    rivalName: 'Opponent',
    noPosition: 'No position',
    sessionData: 'Session data',
    opponent: 'Opponent',
    date: 'Date',
    type: 'Type',
    types: {
      competition: 'Competition',
      friendly: 'Friendly',
      training: 'Training',
      other: 'Other',
      match_linked: 'Linked to match',
    },
    totalEvents: '{n} valid events',
    csvPlayer: 'PLAYER',
    csvSide: 'SIDE',
  },
} as const

type Lang = keyof typeof COPY

function pctOf(made: number, att: number): number {
  return att > 0 ? Math.round((made / att) * 1000) / 10 : 0
}

function pctTone(made: number, att: number): string {
  if (att === 0) return 'text-text-muted'
  const p = pctOf(made, att)
  if (p >= 60) return 'text-success'
  if (p >= 40) return 'text-warning'
  return 'text-danger'
}

export default function CustomLiveSessionView({ sessionId, teamId }: Props) {
  const locale = useLocale()
  const lang: Lang = locale?.toLowerCase().startsWith('es') ? 'es' : 'en'
  const dict = COPY[lang] as Record<string, any>
  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let out: string = dict[key] ?? key
      if (vars) {
        for (const [k, v] of Object.entries(vars)) {
          out = out.replace(`{${k}}`, String(v))
        }
      }
      return out
    },
    [dict],
  )

  const [data, setData] = useState<CustomSnapshotResponse | null>(null)
  const [roster, setRoster] = useState<RosterPlayer[]>([])
  const [snapshot, setSnapshot] = useState<CustomSnapshot>({})
  const [events, setEvents] = useState<CustomEventRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState<{ id: string; type: TargetType } | null>(null)
  const [pulse, setPulse] = useState<{ key: string; n: number } | null>(null)
  const [toast, setToast] = useState<{
    id: number
    text: string
    tone: 'ok' | 'err'
  } | null>(null)
  const [showClose, setShowClose] = useState(false)
    const [showMetrics, setShowMetrics] = useState(false)
  const [showRivals, setShowRivals] = useState(false)
  const [rivalCount, setRivalCount] = useState(8)
  const [rivalRows, setRivalRows] = useState<
    { number: number; name: string; position: string }[]
  >([])
  const [savingRivals, setSavingRivals] = useState(false)
  const [resultsSide, setResultsSide] = useState<Side>('LOCAL')

  const closed = !!data?.session?.closedAt
  const metrics: CustomSnapshotMetric[] = data?.metrics ?? []

  const notify = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ id: Date.now() + Math.random(), text, tone })
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 2400)
    return () => window.clearTimeout(id)
  }, [toast])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [snap, teamRes] = await Promise.all([
        customStatSessionsApi.getSnapshot(sessionId),
        api.get(`/teams/${teamId}`),
      ])

      const memberships: any[] = teamRes.data?.memberships ?? []
      const players: RosterPlayer[] = memberships
        .filter(
          (m) =>
            m.status === 'ACTIVE' &&
            (m.roles ?? [m.role]).includes('PLAYER'),
        )
        .map((m) => ({
          userId: m.user.id,
          name: m.user.name,
          lastName: m.user.lastName,
          jerseyNumber: m.jerseyNumber ?? null,
          position: m.position ?? null,
          avatar: m.user.avatar ?? null,
          profilePhoto: m.user.profilePhoto ?? null,
        }))
        .sort(
          (a, b) =>
            (a.jerseyNumber ?? 999) - (b.jerseyNumber ?? 999) ||
            a.lastName.localeCompare(b.lastName),
        )

      setData(snap)
      setRoster(players)
      setSnapshot(snap.snapshot ?? {})
      setEvents(snap.events ?? [])
      setSel((prev) => {
        if (prev) return prev
        const first = players[0]
        return first ? { id: first.userId, type: 'PLAYER' } : null
      })
    } catch (err: any) {
      setLoadError(err?.response?.data?.message || t('errorLoad'))
    } finally {
      setLoading(false)
    }
  }, [sessionId, teamId, t])

  useEffect(() => {
    void load()
  }, [load])

    const refreshSnapshot = useCallback(async () => {
    try {
      const snap = await customStatSessionsApi.getSnapshot(sessionId)
      setData(snap)
      setSnapshot(snap.snapshot ?? {})
      setEvents(snap.events ?? [])
    } catch {}
  }, [sessionId])

  const localTargets: Target[] = useMemo(() => {
    const rows: Target[] = roster.map((p) => ({
      id: p.userId,
      type: 'PLAYER' as TargetType,
      side: 'LOCAL' as Side,
      label: `${p.name} ${p.lastName}`,
      sub: p.position || t('noPosition'),
      number: p.jerseyNumber,
      avatarUser: {
        name: p.name,
        lastName: p.lastName,
        avatar: p.avatar,
        profilePhoto: p.profilePhoto,
      },
    }))
    rows.push({
      id: LOCAL_TEAM_ID,
      type: 'TEAM',
      side: 'LOCAL',
      label: t('team'),
      sub: t('teamHint'),
      number: null,
    })
    return rows
  }, [roster, t])

  const rivalTargets: Target[] = useMemo(() => {
    const rows: Target[] = (data?.opponents ?? []).map((o) => ({
      id: o.id,
      type: 'OPPONENT' as TargetType,
      side: 'RIVAL' as Side,
      label: o.name?.trim() || `${t('rivalName')} #${o.number}`,
      sub: o.position || t('noPosition'),
      number: o.number,
    }))
    rows.push({
      id: RIVAL_TEAM_ID,
      type: 'OPPONENT',
      side: 'RIVAL',
      label: t('rivalTeam'),
      sub: t('teamHint'),
      number: null,
    })
    return rows
  }, [data?.opponents, t])

  const allTargets = useMemo(
    () => [...localTargets, ...rivalTargets],
    [localTargets, rivalTargets],
  )

  const selected = useMemo(
    () =>
      sel
        ? allTargets.find((x) => x.id === sel.id && x.type === sel.type) ?? null
        : null,
    [allTargets, sel],
  )

  const cellOf = useCallback(
    (targetId: string, metricId: string): CustomCell =>
      snapshot[targetId]?.[metricId] ?? EMPTY,
    [snapshot],
  )

  const shift = useCallback(
    (
      targetId: string,
      metricId: string,
      delta: CustomCell,
      sign: 1 | -1,
    ) => {
      setSnapshot((prev) => {
        const row = prev[targetId] ?? {}
        const cur = row[metricId] ?? EMPTY
        return {
          ...prev,
          [targetId]: {
            ...row,
            [metricId]: {
              value: Math.max(0, cur.value + sign * delta.value),
              made: Math.max(0, cur.made + sign * delta.made),
              attempted: Math.max(0, cur.attempted + sign * delta.attempted),
            },
          },
        }
      })
    },
    [],
  )

  const record = useCallback(
    async (
      metric: CustomSnapshotMetric,
      action: 'inc' | 'dec' | 'made' | 'miss',
    ) => {
      if (closed) {
        notify(t('closedErr'), 'err')
        return
      }
      if (!selected) {
        notify(t('selectFirst'), 'err')
        return
      }

      let delta: CustomCell = { value: 0, made: 0, attempted: 0 }
      if (metric.type === 'COUNTER') {
        if (action === 'dec') {
          if (cellOf(selected.id, metric.id).value <= 0) {
            notify(t('cannotSubtract'), 'err')
            return
          }
          delta = { value: -1, made: 0, attempted: 0 }
        } else {
          delta = { value: 1, made: 0, attempted: 0 }
        }
      } else if (action === 'made') {
        delta = { value: 0, made: 1, attempted: 1 }
      } else {
        delta = { value: 0, made: 0, attempted: 1 }
      }

      shift(selected.id, metric.id, delta, 1)
      setPulse({ key: `${selected.id}:${metric.id}`, n: Date.now() })

      try {
        const ev = await customStatSessionsApi.createEvent(sessionId, {
          metricId: metric.id,
          targetId: selected.id,
          targetType: selected.type,
          ...(metric.type === 'COUNTER'
            ? { value: delta.value }
            : { made: delta.made, attempted: delta.attempted }),
        })
        setEvents((prev) => [ev, ...prev])
        notify(t('recorded', { metric: metric.name, target: selected.label }))
      } catch (err: any) {
        shift(selected.id, metric.id, delta, -1)
        notify(err?.response?.data?.message || t('errGeneric'), 'err')
      }
    },
    [closed, selected, sessionId, shift, cellOf, notify, t],
  )

  const undo = useCallback(
    async (ev: CustomEventRow) => {
      if (closed) {
        notify(t('closedErr'), 'err')
        return
      }
      setBusy(true)
      try {
        await customStatSessionsApi.voidEvent(sessionId, ev.id)
        setEvents((prev) => prev.filter((e) => e.id !== ev.id))
        shift(
          ev.targetId,
          ev.metricId,
          {
            value: ev.value ?? 0,
            made: ev.made ?? 0,
            attempted: ev.attempted ?? 0,
          },
          -1,
        )
        notify(t('undone'))
      } catch (err: any) {
        notify(err?.response?.data?.message || t('errGeneric'), 'err')
      } finally {
        setBusy(false)
      }
    },
    [closed, sessionId, shift, notify, t],
  )

  const doClose = useCallback(async () => {
    setBusy(true)
    try {
      await customStatSessionsApi.closeSession(sessionId)
      setShowClose(false)
      notify(t('closedOk'))
      await load()
    } catch (err: any) {
      notify(err?.response?.data?.message || t('errGeneric'), 'err')
    } finally {
      setBusy(false)
    }
  }, [sessionId, load, notify, t])

  const saveRivals = useCallback(async () => {
    const valid = rivalRows.filter((r) => Number(r.number) > 0)
    if (valid.length === 0) return
    setSavingRivals(true)
    try {
      await customStatSessionsApi.addOpponents(
        sessionId,
        valid.map((r) => ({
          number: Number(r.number),
          name: r.name.trim() || undefined,
          position: r.position.trim() || undefined,
        })),
      )
      setShowRivals(false)
      setRivalRows([])
      setRivalCount(8)
      await load()
    } catch (err: any) {
      notify(err?.response?.data?.message || t('errGeneric'), 'err')
    } finally {
      setSavingRivals(false)
    }
  }, [rivalRows, sessionId, load, notify, t])

  const removeRival = useCallback(
    async (id: string, label: string) => {
      if (!window.confirm(t('confirmRemoveRival', { name: label }))) return
      setBusy(true)
      try {
        await customStatSessionsApi.removeOpponent(sessionId, id)
        await load()
      } catch (err: any) {
        notify(err?.response?.data?.message || t('errGeneric'), 'err')
      } finally {
        setBusy(false)
      }
    },
    [sessionId, load, notify, t],
  )

  const exportCsv = useCallback(() => {
    if (!data) return
    const head = [
      t('csvSide'),
      t('csvPlayer'),
      ...metrics.map((m) => m.name),
    ]
    const lines: string[][] = [head]
    const push = (side: Side, rows: Target[]) => {
      for (const r of rows) {
        lines.push([
          side === 'LOCAL' ? t('local') : t('rival'),
          r.number != null ? `#${r.number} ${r.label}` : r.label,
          ...metrics.map((m) => {
            const c = cellOf(r.id, m.id)
            return m.type === 'COUNTER'
              ? String(c.value)
              : `${c.made}/${c.attempted} (${pctOf(c.made, c.attempted)}%)`
          }),
        ])
      }
    }
    push('LOCAL', localTargets)
    push('RIVAL', rivalTargets)

    const csv =
      '\uFEFF' +
      lines
        .map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))
        .join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${data.session.label.replace(/[^\w\-]+/g, '_')}_custom_stats.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [data, metrics, localTargets, rivalTargets, cellOf, t])

  const metricName = useCallback(
    (id: string) => metrics.find((m) => m.id === id)?.name ?? '—',
    [metrics],
  )

  const targetLabel = useCallback(
    (id: string) => allTargets.find((x) => x.id === id)?.label ?? id,
    [allTargets],
  )

  const eventText = useCallback(
    (ev: CustomEventRow) => {
      const m = metrics.find((x) => x.id === ev.metricId)
      if (!m) return '—'
      if (m.type === 'COUNTER') {
        return `${ev.value > 0 ? '+' : ''}${ev.value}`
      }
      return (ev.made ?? 0) > 0 ? '✓' : '✗'
    },
    [metrics],
  )

  if (loading) {
    return (
      <Card>
        <CardBody>
          <div className="py-14 text-center">
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-2 border-brand-primary/25 border-t-brand-primary" />
            <p className="text-sm text-text-muted">{t('loading')}</p>
          </div>
        </CardBody>
      </Card>
    )
  }

  if (loadError || !data) {
    return (
      <Card>
        <CardBody>
          <div className="py-12 text-center">
            <div className="mb-3 text-4xl">⚠️</div>
            <p className="mb-4 text-sm text-danger">{loadError}</p>
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              {t('retry')}
            </Button>
          </div>
        </CardBody>
      </Card>
    )
  }

  const s = data.session
  const typeLabel =
    (dict.types as Record<string, string>)[String(s.type).toLowerCase()] ??
    s.type
  const resultsRows = resultsSide === 'LOCAL' ? localTargets : rivalTargets

  return (
    <div className="space-y-4">
      <style>{`
        .csp-scroll::-webkit-scrollbar{width:9px;height:9px}
        .csp-scroll::-webkit-scrollbar-track{background:rgba(255,255,255,.04);border-radius:99px}
        .csp-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,#00E676,#00B0FF);border-radius:99px;border:2px solid rgba(10,10,10,.9)}
        .csp-scroll::-webkit-scrollbar-thumb:hover{background:#00E676}
        .csp-scroll{scrollbar-width:thin;scrollbar-color:#00E676 rgba(255,255,255,.06)}
        @keyframes cspPop{0%{transform:scale(.5);opacity:.85}100%{transform:scale(2.4);opacity:0}}
        .csp-pop{animation:cspPop .55s ease-out forwards}
        @keyframes cspRise{0%{transform:translateY(8px);opacity:0}100%{transform:translateY(0);opacity:1}}
        .csp-rise{animation:cspRise .22s ease-out}
        @keyframes cspGlow{0%{box-shadow:0 0 0 0 rgba(0,230,118,.55)}100%{box-shadow:0 0 0 14px rgba(0,230,118,0)}}
        .csp-glow{animation:cspGlow .6s ease-out}
      `}</style>

      {/* ── Cabecera de sesión ── */}
      <Card>
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-brand-primary">
                  {t('live')}
                </span>
                {closed ? (
                  <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                    {t('closed')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                    </span>
                    {t('open')}
                  </span>
                )}
              </div>
              <h2 className="truncate text-2xl font-bold text-text-primary">
                {s.label}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
                <span>
                  <span className="text-text-secondary">{t('date')}:</span>{' '}
                  {new Date(s.statDate).toLocaleDateString()}
                </span>
                <span>
                  <span className="text-text-secondary">{t('type')}:</span>{' '}
                  {typeLabel}
                </span>
                {s.opponent && (
                  <span>
                    <span className="text-text-secondary">{t('opponent')}:</span>{' '}
                    {s.opponent}
                  </span>
                )}
                <span className="text-brand-primary">
                  {t('totalEvents', { n: events.length })}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {metrics.map((m) => (
                  <span
                    key={m.id}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                      m.type === 'COUNTER'
                        ? 'border-brand-primary/30 bg-brand-primary/10 text-brand-primary'
                        : 'border-[#00B0FF]/30 bg-[#00B0FF]/10 text-[#4FC3F7]'
                    }`}
                  >
                    {m.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {!closed && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowMetrics(true)}
                >
                  ⚙ {t('editMetrics')}
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={exportCsv}
                disabled={metrics.length === 0}
              >
                ⬇ {t('exportCsv')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => events[0] && void undo(events[0])}
                disabled={closed || busy || events.length === 0}
              >
                ↩ {t('undoLast')}
              </Button>
              {!closed && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => setShowClose(true)}
                  disabled={busy}
                >
                  {t('close')}
                </Button>
              )}
            </div>
          </div>

          {closed && (
            <div className="mt-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              {t('closedOn', {
                date: new Date(s.closedAt as string).toLocaleString(),
              })}
            </div>
          )}
        </CardBody>
      </Card>

      {/* ── Ticker de registros ── */}
      <Card>
        <CardBody>
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
              {t('recent')}
            </h3>
            {events.length > 0 && !closed && (
              <span className="text-[10px] text-text-muted">{t('tapToUndo')}</span>
            )}
          </div>
          {events.length === 0 ? (
            <p className="py-3 text-center text-xs text-text-muted">
              {t('noEvents')}
            </p>
          ) : (
            <div className="csp-scroll flex gap-2 overflow-x-auto pb-2">
              {events.slice(0, 14).map((ev) => {
                const good =
                  ev.value > 0 || (ev.made ?? 0) > 0 || ev.value === 0
                const isMiss = (ev.attempted ?? 0) > 0 && (ev.made ?? 0) === 0
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => void undo(ev)}
                    disabled={closed || busy}
                    title={t('tapToUndo')}
                    className={`csp-rise group flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      isMiss
                        ? 'border-danger/35 bg-danger/10 hover:border-danger'
                        : 'border-brand-primary/30 bg-brand-primary/10 hover:border-brand-primary'
                    }`}
                  >
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        isMiss ? 'text-danger' : 'text-brand-primary'
                      }`}
                    >
                      {eventText(ev)}
                    </span>
                    <span className="max-w-[150px]">
                      <span className="block truncate text-[11px] font-medium text-text-primary">
                        {metricName(ev.metricId)}
                      </span>
                      <span className="block truncate text-[10px] text-text-muted">
                        {targetLabel(ev.targetId)}
                      </span>
                    </span>
                    {!closed && (
                      <span className="text-[10px] text-text-muted opacity-0 transition group-hover:opacity-100">
                        ✕
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </CardBody>
      </Card>

      {/* ── Layout 3 columnas ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)]">
        {/* Nuestro equipo */}
        <Card>
          <CardBody>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-brand-primary">
                {t('localSquad')}
              </h3>
              <span className="rounded bg-brand-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand-primary tabular-nums">
                {roster.length}
              </span>
            </div>

            {roster.length === 0 ? (
              <div className="py-8 text-center">
                <div className="mb-2 text-3xl">🏃</div>
                <p className="text-xs font-medium text-text-secondary">
                  {t('noPlayers')}
                </p>
                <p className="mt-1 text-[11px] text-text-muted">
                  {t('noPlayersHint')}
                </p>
              </div>
            ) : null}

            <div className="csp-scroll max-h-[560px] space-y-1.5 overflow-y-auto pr-1">
              {localTargets.map((tg) => {
                const isTeam = tg.type === 'TEAM'
                const active =
                  selected?.id === tg.id && selected?.type === tg.type
                const total = metrics.reduce((acc, m) => {
                  const c = cellOf(tg.id, m.id)
                  return acc + (m.type === 'COUNTER' ? c.value : c.attempted)
                }, 0)
                return (
                  <button
                    key={`${tg.type}:${tg.id}`}
                    type="button"
                    onClick={() => setSel({ id: tg.id, type: tg.type })}
                    className={`relative flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition ${
                      isTeam
                        ? active
                          ? 'border-brand-primary bg-brand-primary/15 csp-glow'
                          : 'border-dashed border-brand-primary/45 bg-brand-primary/5 hover:bg-brand-primary/10'
                        : active
                          ? 'border-brand-primary bg-brand-primary/10 csp-glow'
                          : 'border-border-subtle hover:border-brand-primary/50 hover:bg-surface-elevated'
                    }`}
                  >
                    {isTeam ? (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-primary/20 text-sm">
                        🛡️
                      </span>
                    ) : tg.avatarUser ? (
                      <PlayerAvatar user={tg.avatarUser} size="sm" />
                    ) : null}

                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-sm ${
                          isTeam
                            ? 'font-bold uppercase tracking-wide text-brand-primary'
                            : 'font-medium text-text-primary'
                        }`}
                      >
                        {tg.number != null && (
                          <span className="mr-1.5 tabular-nums text-text-muted">
                            #{tg.number}
                          </span>
                        )}
                        {tg.label}
                      </span>
                      <span className="block truncate text-[10px] text-text-muted">
                        {tg.sub}
                      </span>
                    </span>

                    {total > 0 && (
                      <span className="shrink-0 rounded bg-surface-elevated px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-text-secondary">
                        {total}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </CardBody>
        </Card>

        {/* Panel de métricas */}
        <Card>
          <CardBody>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-text-primary">
                {t('pad')}
              </h3>
              {selected && (
                <span className="flex items-center gap-1.5 rounded-full border border-brand-primary/35 bg-brand-primary/10 px-2.5 py-1 text-[11px]">
                  <span className="text-text-muted">{t('recordingFor')}</span>
                  <span className="font-bold text-brand-primary">
                    {selected.number != null ? `#${selected.number} ` : ''}
                    {selected.label}
                  </span>
                </span>
              )}
            </div>

            {!selected ? (
              <div className="py-14 text-center">
                <div className="mb-3 text-4xl">👈</div>
                <p className="mx-auto max-w-xs text-xs text-text-muted">
                  {t('pick')}
                </p>
              </div>
            ) : (
              <div className="csp-scroll max-h-[560px] overflow-y-auto pr-1">
                <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-3">
                  {metrics.map((m) => {
                    const c = cellOf(selected.id, m.id)
                    const key = `${selected.id}:${m.id}`
                    const hit = pulse?.key === key
                    const p = pctOf(c.made, c.attempted)
                    return (
                      <div
                        key={m.id}
                        className="relative overflow-hidden rounded-xl border border-border-subtle bg-surface-elevated p-2.5"
                      >
                        {hit && (
                          <span
                            key={pulse?.n}
                            className="csp-pop pointer-events-none absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-primary/40"
                          />
                        )}
                        <p
                          className="mb-2 truncate text-[11px] font-bold uppercase tracking-wide text-text-secondary"
                          title={m.name}
                        >
                          {m.name}
                        </p>

                        {m.type === 'COUNTER' ? (
                          <>
                            <div className="mb-2 text-center text-3xl font-black tabular-nums text-brand-primary">
                              {c.value}
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void record(m, 'inc')}
                                disabled={closed}
                                className="flex-1 rounded-lg bg-brand-primary py-2.5 text-base font-black text-bg-base transition hover:brightness-110 active:scale-95 disabled:opacity-40"
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                onClick={() => void record(m, 'dec')}
                                disabled={closed || c.value === 0}
                                className="w-10 rounded-lg border border-border-subtle bg-surface py-2.5 text-base font-bold text-text-muted transition hover:border-danger hover:text-danger active:scale-95 disabled:opacity-30"
                              >
                                −
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="mb-2 text-center">
                              <span className="text-2xl font-black tabular-nums text-text-primary">
                                {c.made}
                                <span className="text-text-muted">/</span>
                                {c.attempted}
                              </span>
                              <span
                                className={`ml-1.5 text-xs font-bold tabular-nums ${pctTone(
                                  c.made,
                                  c.attempted,
                                )}`}
                              >
                                {p}%
                              </span>
                            </div>
                            <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-surface">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-brand-primary to-[#00B0FF] transition-all duration-300"
                                style={{ width: `${Math.min(100, p)}%` }}
                              />
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void record(m, 'made')}
                                disabled={closed}
                                title={t('made')}
                                className="flex-1 rounded-lg bg-success py-2.5 text-base font-black text-bg-base transition hover:brightness-110 active:scale-95 disabled:opacity-40"
                              >
                                ✓
                              </button>
                              <button
                                type="button"
                                onClick={() => void record(m, 'miss')}
                                disabled={closed}
                                title={t('miss')}
                                className="flex-1 rounded-lg bg-danger py-2.5 text-base font-black text-bg-base transition hover:brightness-110 active:scale-95 disabled:opacity-40"
                              >
                                ✗
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        {/* Rival */}
        <Card>
          <CardBody>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-danger">
                {t('rivalSquad')}
              </h3>
              <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-danger tabular-nums">
                {(data.opponents ?? []).length}
              </span>
            </div>

            {!closed && (data.opponents ?? []).length < MAX_RIVALS && (
              <Button
                size="sm"
                variant="secondary"
                className="mb-3 w-full"
                onClick={() => {
                  setRivalRows([])
                  setShowRivals(true)
                }}
              >
                + {t('addRivals')}
              </Button>
            )}

            {(data.opponents ?? []).length === 0 && (
              <div className="mb-3 rounded-lg border border-dashed border-border-subtle p-3 text-center">
                <p className="text-xs font-medium text-text-secondary">
                  {t('noRivals')}
                </p>
                <p className="mt-1 text-[10px] text-text-muted">
                  {t('noRivalsHint')}
                </p>
              </div>
            )}

            <div className="csp-scroll max-h-[520px] space-y-1.5 overflow-y-auto pr-1">
              {rivalTargets.map((tg) => {
                const isTeam = tg.id === RIVAL_TEAM_ID
                const active =
                  selected?.id === tg.id && selected?.type === tg.type
                const total = metrics.reduce((acc, m) => {
                  const c = cellOf(tg.id, m.id)
                  return acc + (m.type === 'COUNTER' ? c.value : c.attempted)
                }, 0)
                return (
                  <div
                    key={`${tg.type}:${tg.id}`}
                    className={`group relative flex items-center gap-2 rounded-lg border transition ${
                      isTeam
                        ? active
                          ? 'border-danger bg-danger/15'
                          : 'border-dashed border-danger/45 bg-danger/5 hover:bg-danger/10'
                        : active
                          ? 'border-danger bg-danger/10'
                          : 'border-border-subtle hover:border-danger/50 hover:bg-surface-elevated'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSel({ id: tg.id, type: tg.type })}
                      className="flex min-w-0 flex-1 items-center gap-2.5 p-2 text-left"
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                          isTeam
                            ? 'bg-danger/20 text-sm'
                            : 'bg-danger/15 text-danger'
                        }`}
                      >
                        {isTeam ? '🎯' : tg.number}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block truncate text-sm ${
                            isTeam
                              ? 'font-bold uppercase tracking-wide text-danger'
                              : 'font-medium text-text-primary'
                          }`}
                        >
                          {tg.label}
                        </span>
                        <span className="block truncate text-[10px] text-text-muted">
                          {tg.sub}
                        </span>
                      </span>
                      {total > 0 && (
                        <span className="shrink-0 rounded bg-surface-elevated px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-text-secondary">
                          {total}
                        </span>
                      )}
                    </button>
                    {!isTeam && !closed && (
                      <button
                        type="button"
                        onClick={() => void removeRival(tg.id, tg.label)}
                        disabled={busy}
                        title={t('removeRival')}
                        className="mr-1.5 shrink-0 rounded p-1 text-danger/60 opacity-0 transition hover:text-danger group-hover:opacity-100 disabled:opacity-30"
                      >
                        🗑
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* ── Tabla de resultados ── */}
      <Card>
        <CardBody>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-lg font-semibold text-text-primary">
              {t('results')}
            </h3>
            <div className="flex gap-1 rounded-lg border border-border-subtle bg-surface-elevated p-1">
              {(['LOCAL', 'RIVAL'] as Side[]).map((side) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setResultsSide(side)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    resultsSide === side
                      ? side === 'LOCAL'
                        ? 'bg-brand-primary text-bg-base'
                        : 'bg-danger text-bg-base'
                      : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {side === 'LOCAL' ? t('local') : t('rival')}
                </button>
              ))}
            </div>
          </div>

          <div className="csp-scroll overflow-x-auto">
            <table className="w-full min-w-max text-xs">
              <thead className="bg-surface-elevated">
                <tr>
                  <th className="sticky left-0 z-10 bg-surface-elevated px-3 py-2.5 text-left text-[10px] font-bold uppercase tracking-wider text-text-muted">
                    {t('csvPlayer')}
                  </th>
                  {metrics.map((m) => (
                    <th
                      key={m.id}
                      className="px-3 py-2.5 text-center text-[10px] font-bold uppercase tracking-wider text-text-muted"
                    >
                      <span className="block max-w-[110px] truncate" title={m.name}>
                        {m.name}
                      </span>
                      <span
                        className={`mt-0.5 block text-[9px] font-medium normal-case ${
                          m.type === 'COUNTER'
                            ? 'text-brand-primary/70'
                            : 'text-[#4FC3F7]/70'
                        }`}
                      >
                        {m.type === 'COUNTER' ? t('counter') : t('successFail')}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {resultsRows.map((tg) => {
                  const isTeam =
                    tg.id === LOCAL_TEAM_ID || tg.id === RIVAL_TEAM_ID
                  return (
                    <tr
                      key={`${tg.type}:${tg.id}`}
                      className={`transition ${
                        isTeam
                          ? resultsSide === 'LOCAL'
                            ? 'bg-brand-primary/[0.07] font-semibold'
                            : 'bg-danger/[0.07] font-semibold'
                          : 'hover:bg-surface-elevated'
                      }`}
                    >
                      <td
                        className={`sticky left-0 z-10 whitespace-nowrap px-3 py-2.5 text-sm ${
                          isTeam
                            ? resultsSide === 'LOCAL'
                              ? 'bg-[#0d1a12] font-bold uppercase tracking-wide text-brand-primary'
                              : 'bg-[#1a0f0f] font-bold uppercase tracking-wide text-danger'
                            : 'bg-bg-base font-medium text-text-primary'
                        }`}
                      >
                        {tg.number != null && (
                          <span className="mr-1.5 tabular-nums text-text-muted">
                            #{tg.number}
                          </span>
                        )}
                        {tg.label}
                      </td>
                      {metrics.map((m) => {
                        const c = cellOf(tg.id, m.id)
                        if (m.type === 'COUNTER') {
                          return (
                            <td
                              key={m.id}
                              className={`px-3 py-2.5 text-center text-sm tabular-nums ${
                                c.value > 0
                                  ? 'font-bold text-text-primary'
                                  : 'text-text-muted'
                              }`}
                            >
                              {c.value}
                            </td>
                          )
                        }
                        const p = pctOf(c.made, c.attempted)
                        return (
                          <td
                            key={m.id}
                            className="whitespace-nowrap px-3 py-2.5 text-center"
                          >
                            <span className="tabular-nums text-text-primary">
                              {c.made}/{c.attempted}
                            </span>
                            <span
                              className={`ml-1.5 text-[10px] font-bold tabular-nums ${pctTone(
                                c.made,
                                c.attempted,
                              )}`}
                            >
                              {p}%
                            </span>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {/* ── Modal métricas de la sesión ── */}
      {showMetrics && (
        <CustomSessionMetricsModal
          sessionId={sessionId}
          teamId={teamId}
          sessionMetricIds={data.session.customMetricIds}
          sessionMetrics={metrics}
          events={events}
          onClose={() => setShowMetrics(false)}
          onSaved={() => {
            setShowMetrics(false)
            void refreshSnapshot()
          }}
          onChanged={() => void refreshSnapshot()}
        />
      )}



      {/* ── Modal cerrar sesión ── */}
      <Modal
        isOpen={showClose}
        onClose={() => !busy && setShowClose(false)}
        title={t('closeTitle')}
        size="sm"
      >
        <p className="mb-6 text-sm text-text-secondary">{t('closeBody')}</p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setShowClose(false)}
            disabled={busy}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => void doClose()}
            loading={busy}
            disabled={busy}
          >
            {t('closeConfirm')}
          </Button>
        </div>
      </Modal>

      {/* ── Modal rivales ── */}
      <Modal
        isOpen={showRivals}
        onClose={() => !savingRivals && setShowRivals(false)}
        title={t('rivalsTitle')}
        size="md"
      >
        <div className="space-y-3">
          <p className="text-xs text-text-muted">
            {t('rivalsHint', { max: MAX_RIVALS })}
          </p>
          <div className="flex items-center gap-3">
            <label className="text-sm text-text-primary">{t('howMany')}</label>
            <input
              type="number"
              min={1}
              max={MAX_RIVALS - (data.opponents ?? []).length}
              value={rivalCount}
              onChange={(e) => {
                const max = MAX_RIVALS - (data.opponents ?? []).length
                const n = Number(e.target.value)
                if (Number.isNaN(n)) return
                setRivalCount(Math.max(1, Math.min(max, n)))
              }}
              className="w-20 rounded border border-border-subtle bg-surface px-2 py-1 text-center text-sm text-text-primary"
            />
          </div>
          <div className="csp-scroll max-h-80 space-y-1.5 overflow-y-auto pr-1">
            {Array.from({ length: rivalCount }).map((_, idx) => {
              const row = rivalRows[idx]
              const base = { number: idx + 1, name: '', position: '' }
              const patch = (p: Partial<typeof base>) =>
                setRivalRows((prev) => {
                  const next = [...prev]
                  next[idx] = { ...(next[idx] ?? base), ...p }
                  return next
                })
              return (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={row?.number ?? idx + 1}
                    onChange={(e) => patch({ number: Number(e.target.value) })}
                    placeholder={t('number')}
                    className="w-16 rounded border border-border-subtle bg-surface px-2 py-1 text-center text-sm text-text-primary"
                  />
                  <input
                    type="text"
                    value={row?.name ?? ''}
                    onChange={(e) => patch({ name: e.target.value })}
                    placeholder={t('name')}
                    className="flex-1 rounded border border-border-subtle bg-surface px-2 py-1 text-sm text-text-primary"
                  />
                  <input
                    type="text"
                    value={row?.position ?? ''}
                    onChange={(e) => patch({ position: e.target.value })}
                    placeholder={t('position')}
                    className="w-24 rounded border border-border-subtle bg-surface px-2 py-1 text-sm text-text-primary"
                  />
                </div>
              )
            })}
          </div>
          <div className="flex gap-3 pt-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setShowRivals(false)}
              disabled={savingRivals}
            >
              {t('cancel')}
            </Button>
            <Button
              className="flex-1"
              onClick={() => void saveRivals()}
              loading={savingRivals}
              disabled={savingRivals}
            >
              {savingRivals ? t('saving') : t('save')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Toast ── */}
      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
          <div
            key={toast.id}
            className={`csp-rise rounded-xl border px-4 py-2.5 text-sm font-medium shadow-2xl backdrop-blur ${
              toast.tone === 'ok'
                ? 'border-brand-primary/45 bg-[#0d1a12]/95 text-brand-primary'
                : 'border-danger/45 bg-[#1a0f0f]/95 text-danger'
            }`}
          >
            {toast.tone === 'ok' ? '✓ ' : '⚠ '}
            {toast.text}
          </div>
        </div>
      )}
    </div>
  )
}