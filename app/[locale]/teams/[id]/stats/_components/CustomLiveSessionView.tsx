'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import api from '@/lib/api'
import { Button, Card, CardBody, Modal } from '@/components/ui'
import PlayerAvatar from '@/components/PlayerAvatar'
import CustomSessionMetricsModal from './CustomSessionMetricsModal'
import CustomRosterModal from './CustomRosterModal'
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
  onDeleted?: () => void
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
  plain: string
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

const keyOf = (t: { type: TargetType; id: string }) => `${t.type}:${t.id}`

type LiveEvent = CustomEventRow & { pending?: boolean }

const COPY = {
  es: {
    live: 'Anotación en vivo',
    open: 'Sesión abierta',
    closed: 'Sesión cerrada',
    closedOn: 'Cerrada el {date}',
    localSquad: 'Nuestro equipo',
    rivalSquad: 'Equipo rival',
    team: 'EQUIPO',
    rivalTeam: 'EQUIPO RIVAL',
    teamHint: 'Métrica global del equipo',
    pad: 'Panel de métricas',
    recordingFor: 'Anotando a',
    sessionTotal: 'Total sesión',
    selectedN: '{n} seleccionadas',
    clearSel: 'Limpiar',
    selectAll: 'Todas',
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
    recordedN: '{metric} · {n} registro(s)',
    undoneN: '{n} evento(s) anulado(s)',
    closedOk: 'Sesión cerrada correctamente',
    errGeneric: 'Algo ha fallado. Inténtalo de nuevo.',
    nothingToUndo: 'No hay eventos que deshacer',
    cannotSubtract: 'Los contadores seleccionados ya están a cero',
    selectFirst: 'Selecciona antes una jugadora o equipo',
    closedErr: 'La sesión está cerrada',
    recent: 'Últimos registros',
    removeRival: 'Quitar rival',
    confirmRemoveRival: '¿Quitar a {name} del equipo rival?',
    counter: 'Contador',
    successFail: 'Acierto / Fallo',
    made: 'Acierto',
    miss: 'Fallo',
    noEvents: 'Todavía no hay registros en esta sesión',
    tapToUndo: 'Pulsa un registro para anularlo',
    rivalName: 'Rival',
    noNumber: '—',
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
    editMetrics: 'Editar métricas',
    totals: 'TOTAL',
    fullscreen: 'Pantalla completa',
    exitFullscreen: 'Salir',
    scrollForTable: 'Desliza hacia abajo para ver la tabla resumen',
    delete: 'Eliminar',
    deleteTitle: 'Eliminar sesión',
    deleteBody:
      'Se eliminarán la sesión y todos sus registros de forma permanente. Esta acción no se puede deshacer.',
    deleteConfirm: 'Sí, eliminar sesión',
    deletedOk: 'Sesión eliminada',
        reopen: 'Reabrir sesión',
    reopenOk: 'Sesión reabierta',
        rivalsAdded: '{n} rival(es) añadidos',
    rivalsAddedSkipped: '{n} añadidos · {s} omitidos (dorsal repetido o no válido)',
    rivalsNoneValid: 'No hay dorsales válidos que añadir',
        manageRoster: 'Gestionar plantilla',
  },
  en: {
    live: 'Live scoring',
    open: 'Session open',
    closed: 'Session closed',
    closedOn: 'Closed on {date}',
    localSquad: 'Our team',
    rivalSquad: 'Opponent team',
    team: 'TEAM',
    rivalTeam: 'OPPONENT TEAM',
    teamHint: 'Team-wide metric',
    pad: 'Metric pad',
    recordingFor: 'Scoring for',
    sessionTotal: 'Session total',
    selectedN: '{n} selected',
    clearSel: 'Clear',
    selectAll: 'All',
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
    recordedN: '{metric} · {n} record(s)',
    undoneN: '{n} event(s) voided',
    closedOk: 'Session closed successfully',
    errGeneric: 'Something went wrong. Try again.',
    nothingToUndo: 'There are no events to undo',
    cannotSubtract: 'Selected counters are already at zero',
    selectFirst: 'Select a player or team first',
    closedErr: 'The session is closed',
    recent: 'Latest records',
    removeRival: 'Remove opponent',
    confirmRemoveRival: 'Remove {name} from the opponent team?',
    counter: 'Counter',
    successFail: 'Made / Missed',
    made: 'Made',
    miss: 'Missed',
    noEvents: 'No records in this session yet',
    tapToUndo: 'Tap a record to void it',
    rivalName: 'Opponent',
    noNumber: '—',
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
    editMetrics: 'Edit metrics',
    totals: 'TOTAL',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit',
    scrollForTable: 'Scroll down to see the summary table',
    delete: 'Delete',
    deleteTitle: 'Delete session',
    deleteBody:
      'The session and all of its records will be permanently deleted. This cannot be undone.',
    deleteConfirm: 'Yes, delete session',
    deletedOk: 'Session deleted',
        reopen: 'Reopen session',
    reopenOk: 'Session reopened',
        rivalsAdded: '{n} opponent(s) added',
    rivalsAddedSkipped: '{n} added · {s} skipped (duplicate or invalid number)',
    rivalsNoneValid: 'No valid numbers to add',
        manageRoster: 'Manage roster',
  },
} as const

type Lang = keyof typeof COPY

function pctOf(made: number, att: number): number {
  return att > 0 ? Math.round((made / att) * 1000) / 10 : 0
}
function CompactAvatar({
  user,
  fallback,
}: {
  user?: Target['avatarUser']
  fallback: string
}) {
  const [broken, setBroken] = useState(false)
  const src = user?.profilePhoto || user?.avatar || null
  if (!src || broken) {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-primary/15 text-[9px] font-bold tabular-nums text-brand-primary">
        {fallback}
      </span>
    )
  }
  return (
    <img
      src={src}
      alt=""
      onError={() => setBroken(true)}
      className="h-5 w-5 shrink-0 rounded-full object-cover"
    />
  )
}
function pctTone(made: number, att: number): string {
  if (att === 0) return 'text-text-muted'
  const p = pctOf(made, att)
  if (p >= 60) return 'text-success'
  if (p >= 40) return 'text-warning'
  return 'text-danger'
}

export default function CustomLiveSessionView({
  sessionId,
  teamId,
  onDeleted,
}: Props) {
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

  const rootRef = useRef<HTMLDivElement>(null)
    const inflightRef = useRef<Promise<void>[]>([])
  const voidQueueRef = useRef<Set<string>>(new Set())

  const [data, setData] = useState<CustomSnapshotResponse | null>(null)
  const [roster, setRoster] = useState<RosterPlayer[]>([])
    const [allPlayers, setAllPlayers] = useState<RosterPlayer[]>([])
  const [snapshot, setSnapshot] = useState<CustomSnapshot>({})
   const [events, setEvents] = useState<LiveEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [lastBatch, setLastBatch] = useState<CustomEventRow[]>([])
  const [pulse, setPulse] = useState<{ key: string; n: number } | null>(null)
  const [toast, setToast] = useState<{
    id: number
    text: string
    tone: 'ok' | 'err'
  } | null>(null)
  const [showClose, setShowClose] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [showMetrics, setShowMetrics] = useState(false)
    const [showRoster, setShowRoster] = useState<'LOCAL' | 'RIVAL' | null>(null)
  const [showRivals, setShowRivals] = useState(false)
  const [rivalCount, setRivalCount] = useState(8)
  const [rivalRows, setRivalRows] = useState<
    { number: number; name: string; position: string }[]
  >([])
  const [savingRivals, setSavingRivals] = useState(false)
  const [resultsSide, setResultsSide] = useState<Side>('LOCAL')
  const [fs, setFs] = useState(false)

  const closed = !!data?.session?.closedAt
  const metrics: CustomSnapshotMetric[] = data?.metrics ?? []

  const localTitle = data?.session?.teamName?.trim() || t('localSquad')
  const rivalTitle = data?.session?.opponent?.trim() || t('rivalSquad')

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

      const rosterIds = snap.roster?.playerIds ?? []
      const ordered = rosterIds.length
        ? (rosterIds
            .map((id) => players.find((p) => p.userId === id))
            .filter(Boolean) as RosterPlayer[])
        : players
      setData(snap)
      setAllPlayers(players)
      setRoster(ordered)
      setSnapshot(snap.snapshot ?? {})
      setEvents(snap.events ?? [])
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

  // ── Targets (EQUIPO siempre primero) ──
   const localTargets: Target[] = useMemo(() => {
    const rows: Target[] = [
      {
        id: LOCAL_TEAM_ID,
        type: 'TEAM',
        side: 'LOCAL',
        label: t('team'),
        plain: t('team'),
        sub: t('teamHint'),
        number: null,
      },
    ]
    for (const p of roster) {
      const fullName = `${p.lastName} ${p.name}`
      rows.push({
        id: p.userId,
        type: 'PLAYER',
        side: 'LOCAL',
        label: fullName,
        plain: fullName,
        sub: p.jerseyNumber != null ? `#${p.jerseyNumber}` : t('noNumber'),
        number: p.jerseyNumber,
        avatarUser: {
          name: p.name,
          lastName: p.lastName,
          avatar: p.avatar,
          profilePhoto: p.profilePhoto,
        },
      })
    }
    return rows
  }, [roster, t])

  const rivalTargets: Target[] = useMemo(() => {
    const rows: Target[] = [
      {
        id: RIVAL_TEAM_ID,
        type: 'OPPONENT',
        side: 'RIVAL',
        label: t('rivalTeam'),
        plain: t('rivalTeam'),
        sub: t('teamHint'),
        number: null,
      },
    ]
    for (const o of data?.opponents ?? []) {
      const name = o.name?.trim() || ''
      rows.push({
        id: o.id,
        type: 'OPPONENT',
        side: 'RIVAL',
        label: name || `#${o.number}`,
        plain: name,
        sub: name ? `#${o.number}` : '',
        number: o.number,
      })
    }
    return rows
  }, [data?.opponents, t])

  const allTargets = useMemo(
    () => [...localTargets, ...rivalTargets],
    [localTargets, rivalTargets],
  )

  useEffect(() => {
    setSelectedKeys((prev) =>
      prev.filter((k) => allTargets.some((tg) => keyOf(tg) === k)),
    )
  }, [allTargets])

  const selectedTargets = useMemo(
    () => allTargets.filter((tg) => selectedKeys.includes(keyOf(tg))),
    [allTargets, selectedKeys],
  )

  const toggleTarget = (tg: Target) => {
    const k = keyOf(tg)
    setSelectedKeys((prev) =>
      prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k],
    )
  }

  const toggleAllSide = (side: Side) => {
    const keys = (
      side === 'LOCAL'
        ? localTargets.filter((x) => x.type === 'PLAYER')
        : rivalTargets.filter((x) => x.id !== RIVAL_TEAM_ID)
    ).map(keyOf)
    if (keys.length === 0) return
    setSelectedKeys((prev) => {
      const allIn = keys.every((k) => prev.includes(k))
      if (allIn) return prev.filter((k) => !keys.includes(k))
      return Array.from(new Set([...prev, ...keys]))
    })
  }

  const cellOf = useCallback(
    (targetId: string, metricId: string): CustomCell =>
      snapshot[targetId]?.[metricId] ?? EMPTY,
    [snapshot],
  )

  const shift = useCallback(
    (targetId: string, metricId: string, delta: CustomCell, sign: 1 | -1) => {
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

  // Total de la sesión (lo que muestra el pad sin selección)
  const sessionTotals = useMemo(() => {
    const acc: Record<string, CustomCell> = {}
    for (const m of metrics) {
      const sum = { value: 0, made: 0, attempted: 0 }
      for (const tg of allTargets) {
        const c = cellOf(tg.id, m.id)
        sum.value += c.value
        sum.made += c.made
        sum.attempted += c.attempted
      }
      acc[m.id] = sum
    }
    return acc
  }, [metrics, allTargets, cellOf])

   // ── Sincronización en segundo plano ──
  const flush = useCallback(async () => {
    await Promise.allSettled(inflightRef.current)
    inflightRef.current = []
  }, [])

  const track = useCallback((p: Promise<void>) => {
    inflightRef.current.push(p)
    p.finally(() => {
      inflightRef.current = inflightRef.current.filter((x) => x !== p)
    })
  }, [])

  const sendInBackground = useCallback(
    (
      tempId: string,
      payload: {
        metricId: string
        targetId: string
        targetType: TargetType
        value?: number
        made?: number
        attempted?: number
      },
    ) => {
      track(
        (async () => {
          try {
            const created = await customStatSessionsApi.createEvent(
              sessionId,
              payload,
            )
            if (voidQueueRef.current.has(tempId)) {
              voidQueueRef.current.delete(tempId)
              try {
                await customStatSessionsApi.voidEvent(sessionId, created.id)
              } catch {
                setEvents((prev) => [{ ...created }, ...prev])
                shift(
                  created.targetId,
                  created.metricId,
                  {
                    value: created.value ?? 0,
                    made: created.made ?? 0,
                    attempted: created.attempted ?? 0,
                  },
                  1,
                )
                notify(t('errGeneric'), 'err')
              }
              return
            }
            setEvents((prev) =>
              prev.map((e) =>
                e.id === tempId ? { ...e, id: created.id, pending: false } : e,
              ),
            )
          } catch {
            voidQueueRef.current.delete(tempId)
            setEvents((prev) => prev.filter((e) => e.id !== tempId))
            shift(
              payload.targetId,
              payload.metricId,
              {
                value: payload.value ?? 0,
                made: payload.made ?? 0,
                attempted: payload.attempted ?? 0,
              },
              -1,
            )
            notify(t('errGeneric'), 'err')
          }
        })(),
      )
    },
    [sessionId, shift, notify, t, track],
  )

  // ── Registro (multi-selección, optimista e inmediato) ──
  const record = useCallback(
    (metric: CustomSnapshotMetric, action: 'inc' | 'dec' | 'made' | 'miss') => {
      if (closed) {
        notify(t('closedErr'), 'err')
        return
      }
      if (selectedTargets.length === 0) {
        notify(t('selectFirst'), 'err')
        return
      }

      const applied: { target: Target; delta: CustomCell }[] = []
      for (const tg of selectedTargets) {
        let delta: CustomCell = { value: 0, made: 0, attempted: 0 }
        if (metric.type === 'COUNTER') {
          if (action === 'dec') {
            if (cellOf(tg.id, metric.id).value <= 0) continue
            delta = { value: -1, made: 0, attempted: 0 }
          } else {
            delta = { value: 1, made: 0, attempted: 0 }
          }
        } else if (action === 'made') {
          delta = { value: 0, made: 1, attempted: 1 }
        } else {
          delta = { value: 0, made: 0, attempted: 1 }
        }
        applied.push({ target: tg, delta })
      }

      if (applied.length === 0) {
        notify(t('cannotSubtract'), 'err')
        return
      }

      const now = Date.now()
      const optimistic: LiveEvent[] = applied.map((a, i) => ({
        id: `tmp-${now}-${i}`,
        metricId: metric.id,
        targetId: a.target.id,
        targetType: a.target.type,
        value: a.delta.value,
        made: metric.type === 'COUNTER' ? null : a.delta.made,
        attempted: metric.type === 'COUNTER' ? null : a.delta.attempted,
        period: 1,
        clockSeconds: null,
        createdAt: new Date(now).toISOString(),
        pending: true,
      }))

      applied.forEach((a) => shift(a.target.id, metric.id, a.delta, 1))
      setEvents((prev) => [...optimistic, ...prev])
      setLastBatch(optimistic)
      setSelectedKeys([])
      setPulse({ key: metric.id, n: now })
      notify(t('recordedN', { metric: metric.name, n: applied.length }))

      applied.forEach((a, i) => {
        sendInBackground(optimistic[i].id, {
          metricId: metric.id,
          targetId: a.target.id,
          targetType: a.target.type,
          ...(metric.type === 'COUNTER'
            ? { value: a.delta.value }
            : { made: a.delta.made, attempted: a.delta.attempted }),
        })
      })
    },
    [closed, selectedTargets, cellOf, shift, sendInBackground, notify, t],
  )


  // ── Deshacer (optimista, consciente de eventos pendientes) ──
  const undoEvents = useCallback(
    (list: LiveEvent[]) => {
      if (closed) {
        notify(t('closedErr'), 'err')
        return
      }
      if (list.length === 0) {
        notify(t('nothingToUndo'), 'err')
        return
      }

      for (const ev of list) {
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
      }
      setEvents((prev) => prev.filter((e) => !list.some((x) => x.id === e.id)))
      setLastBatch((prev) =>
        prev.filter((e) => !list.some((x) => x.id === e.id)),
      )
      notify(t('undoneN', { n: list.length }))

      for (const ev of list) {
        if (ev.pending) {
          voidQueueRef.current.add(ev.id)
          continue
        }
        track(
          (async () => {
            try {
              await customStatSessionsApi.voidEvent(sessionId, ev.id)
            } catch {
              setEvents((prev) => [ev, ...prev])
              shift(
                ev.targetId,
                ev.metricId,
                {
                  value: ev.value ?? 0,
                  made: ev.made ?? 0,
                  attempted: ev.attempted ?? 0,
                },
                1,
              )
              notify(t('errGeneric'), 'err')
            }
          })(),
        )
      }
    },
    [closed, sessionId, shift, notify, t, track],
  )

  const undoLast = useCallback(() => {
    const list = lastBatch.length > 0 ? lastBatch : events.slice(0, 1)
    undoEvents(list)
  }, [lastBatch, events, undoEvents])



  // ── Cerrar / borrar ──
  const doClose = useCallback(async () => {
    setBusy(true)
    try {
      await flush()
      await customStatSessionsApi.closeSession(sessionId)
      setShowClose(false)
      notify(t('closedOk'))
      await load()
    } catch (err: any) {
      notify(err?.response?.data?.message || t('errGeneric'), 'err')
    } finally {
      setBusy(false)
    }
  }, [sessionId, load, notify, t, flush])

    const doReopen = useCallback(async () => {
    setBusy(true)
    try {
      await customStatSessionsApi.reopenSession(sessionId)
      notify(t('reopenOk'))
      await load()
    } catch (err: any) {
      notify(err?.response?.data?.message || t('errGeneric'), 'err')
    } finally {
      setBusy(false)
    }
  }, [sessionId, load, notify, t])

  const exitFs = useCallback(() => {
    setFs(false)
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    }
  }, [])

  const doDelete = useCallback(async () => {
    setBusy(true)
    try {
      await flush()
      await customStatSessionsApi.deleteSession(sessionId)
      setShowDelete(false)
      exitFs()
      notify(t('deletedOk'))
      onDeleted?.()
    } catch (err: any) {
      notify(err?.response?.data?.message || t('errGeneric'), 'err')
    } finally {
      setBusy(false)
    }
  }, [sessionId, exitFs, notify, t, onDeleted, flush])

  // ── Pantalla completa ──
  const enterFs = useCallback(() => {
    setFs(true)
    const el = rootRef.current
    if (el?.requestFullscreen) {
      el.requestFullscreen().catch(() => {})
    }
  }, [])

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setFs(false)
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  useEffect(() => {
    if (!fs) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [fs])

  // ── Rivales ──
  const saveRivals = useCallback(async () => {
    const rows = Array.from({ length: rivalCount }, (_, idx) => {
      const row = rivalRows[idx]
      return {
        number: Number(row?.number ?? idx + 1),
        name: (row?.name ?? '').trim(),
        position: (row?.position ?? '').trim(),
      }
    })
    const existing = new Set((data?.opponents ?? []).map((o) => o.number))
    const seen = new Set<number>()
    const valid = rows.filter((r) => {
      if (!(r.number > 0)) return false
      if (seen.has(r.number) || existing.has(r.number)) return false
      seen.add(r.number)
      return true
    })
    if (valid.length === 0) {
      notify(t('rivalsNoneValid'), 'err')
      return
    }
    setSavingRivals(true)
    try {
      await customStatSessionsApi.addOpponents(
        sessionId,
        valid.map((r) => ({
          number: r.number,
          name: r.name || undefined,
          position: r.position || undefined,
        })),
      )
      setShowRivals(false)
      setRivalRows([])
      setRivalCount(8)
      await load()
      const skipped = rows.length - valid.length
      notify(
        skipped > 0
          ? t('rivalsAddedSkipped', { n: valid.length, s: skipped })
          : t('rivalsAdded', { n: valid.length }),
      )
    } catch (err: any) {
      notify(err?.response?.data?.message || t('errGeneric'), 'err')
    } finally {
      setSavingRivals(false)
    }
  }, [rivalRows, rivalCount, data?.opponents, sessionId, load, notify, t])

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

  // ── Resultados + totales ──
  const resultsRows = resultsSide === 'LOCAL' ? localTargets : rivalTargets

  const totals = useMemo(() => {
    const acc: Record<string, CustomCell> = {}
    for (const m of metrics) acc[m.id] = { value: 0, made: 0, attempted: 0 }
    for (const row of resultsRows) {
      for (const m of metrics) {
        const c = cellOf(row.id, m.id)
        acc[m.id].value += c.value
        acc[m.id].made += c.made
        acc[m.id].attempted += c.attempted
      }
    }
    return acc
  }, [resultsRows, metrics, cellOf])

  const exportCsv = useCallback(() => {
    if (!data) return
    const head = [t('csvSide'), t('csvPlayer'), ...metrics.map((m) => m.name)]
    const lines: string[][] = [head]
    const cellText = (c: CustomCell, m: CustomSnapshotMetric) =>
      m.type === 'COUNTER'
        ? String(c.value)
        : `${c.made}/${c.attempted} (${pctOf(c.made, c.attempted)}%)`
    const push = (side: Side, rows: Target[]) => {
      const sideLabel = side === 'LOCAL' ? t('local') : t('rival')
      for (const r of rows) {
        lines.push([
          sideLabel,
         r.number != null ? `#${r.number} ${r.plain}`.trim() : r.plain || r.label,
          ...metrics.map((m) => cellText(cellOf(r.id, m.id), m)),
        ])
      }
      const sum: Record<string, CustomCell> = {}
      for (const m of metrics) sum[m.id] = { value: 0, made: 0, attempted: 0 }
      for (const r of rows) {
        for (const m of metrics) {
          const c = cellOf(r.id, m.id)
          sum[m.id].value += c.value
          sum[m.id].made += c.made
          sum[m.id].attempted += c.attempted
        }
      }
      lines.push([
        sideLabel,
        t('totals'),
        ...metrics.map((m) => cellText(sum[m.id], m)),
      ])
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
      if (m.type === 'COUNTER') return `${ev.value > 0 ? '+' : ''}${ev.value}`
      return (ev.made ?? 0) > 0 ? '✓' : '✗'
    },
    [metrics],
  )

  // ── Render helpers ──
  const renderLocalList = (compact: boolean) => (
    <>
      <div
        className={`flex items-center justify-between gap-2 ${compact ? 'mb-1' : 'mb-2'}`}
      >
        <h3
          title={localTitle}
          className={`min-w-0 truncate font-bold text-brand-primary ${compact ? 'text-[11px]' : 'text-sm'}`}
        >
          {localTitle}
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowRoster('LOCAL')}
            title={t('manageRoster')}
            className="rounded border border-border-subtle px-1.5 py-0.5 text-[9px] text-text-muted transition hover:border-brand-primary/50 hover:text-brand-primary"
          >
            ✎
          </button>
          {roster.length > 0 && (
            <button
              type="button"
              onClick={() => toggleAllSide('LOCAL')}
              className="rounded border border-brand-primary/35 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-brand-primary transition hover:bg-brand-primary/10"
            >
              {t('selectAll')}
            </button>
          )}
          <span className="rounded bg-brand-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand-primary tabular-nums">
            {roster.length}
          </span>
        </div>
      </div>

      {roster.length === 0 && (
        <div className="py-6 text-center">
          <div className="mb-2 text-3xl">🏃</div>
          <p className="text-xs font-medium text-text-secondary">
            {t('noPlayers')}
          </p>
          <p className="mt-1 text-[11px] text-text-muted">{t('noPlayersHint')}</p>
        </div>
      )}

      <div
        className={`csp-scroll overflow-y-auto pr-1 ${
          compact ? 'min-h-0 flex-1 space-y-0.5' : 'max-h-[560px] space-y-1.5'
        }`}
      >
        {localTargets.map((tg) => {
          const isTeam = tg.type === 'TEAM'
          const on = selectedKeys.includes(keyOf(tg))
          return (
            <button
              key={keyOf(tg)}
              type="button"
              onClick={() => toggleTarget(tg)}
              className={`relative flex w-full items-center rounded-lg border text-left transition ${
                compact ? 'gap-1 px-1.5 py-0.5' : 'gap-2 p-2'
              } ${
                isTeam
                  ? on
                    ? 'border-brand-primary bg-brand-primary/15 csp-glow'
                    : 'border-dashed border-brand-primary/45 bg-brand-primary/5 hover:bg-brand-primary/10'
                  : on
                    ? 'border-brand-primary bg-brand-primary/10 csp-glow'
                    : 'border-border-subtle hover:border-brand-primary/50 hover:bg-surface-elevated'
              }`}
            >
              {isTeam ? (
                <span
                  className={`flex shrink-0 items-center justify-center rounded-full bg-brand-primary/20 ${
                    compact ? 'h-5 w-5 text-[10px]' : 'h-8 w-8 text-sm'
                  }`}
                >
                  🛡️
                </span>
              ) : compact ? (
                <CompactAvatar
                  user={tg.avatarUser}
                  fallback={tg.label.charAt(0)}
                />
              ) : tg.avatarUser ? (
                <PlayerAvatar user={tg.avatarUser} size="sm" />
              ) : null}
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate ${compact ? 'text-[11px] leading-tight' : 'text-sm'} ${
                    isTeam
                      ? 'font-bold uppercase tracking-wide text-brand-primary'
                      : 'font-medium text-text-primary'
                  }`}
                >
                  {compact && !isTeam && tg.number != null && (
                    <span className="mr-1 tabular-nums text-text-muted">
                      #{tg.number}
                    </span>
                  )}
                  {tg.label}
                </span>
                {!compact && tg.sub && (
                  <span className="block truncate text-[10px] tabular-nums text-text-muted">
                    {tg.sub}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </>
  )

  const renderRivalList = (compact: boolean) => (
    <>
      <div
        className={`flex items-center justify-between gap-2 ${compact ? 'mb-1' : 'mb-2'}`}
      >
        <h3
          title={rivalTitle}
          className={`min-w-0 truncate font-bold text-danger ${compact ? 'text-[11px]' : 'text-sm'}`}
        >
          {rivalTitle}
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowRoster('RIVAL')}
            title={t('manageRoster')}
            className="rounded border border-border-subtle px-1.5 py-0.5 text-[9px] text-text-muted transition hover:border-danger/50 hover:text-danger"
          >
            ✎
          </button>
          {(data?.opponents ?? []).length > 0 && (
            <button
              type="button"
              onClick={() => toggleAllSide('RIVAL')}
              className="rounded border border-danger/35 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-danger transition hover:bg-danger/10"
            >
              {t('selectAll')}
            </button>
          )}
          <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[10px] font-semibold text-danger tabular-nums">
            {(data?.opponents ?? []).length}
          </span>
        </div>
      </div>

      {!closed && (data?.opponents ?? []).length < MAX_RIVALS && (
        <Button
          size="sm"
          variant="secondary"
          className={`w-full ${compact ? 'mb-1 !py-1 !text-[10px]' : 'mb-2'}`}
          onClick={() => {
            const existing = (data?.opponents ?? []).map((o) => o.number)
            const start = existing.length ? Math.max(...existing) + 1 : 1
            setRivalRows(
              Array.from({ length: rivalCount }, (_, i) => ({
                number: start + i,
                name: '',
                position: '',
              })),
            )
            setShowRivals(true)
          }}
        >
          + {t('addRivals')}
        </Button>
      )}

      {(data?.opponents ?? []).length === 0 && (
        <div
          className={`rounded-lg border border-dashed border-border-subtle text-center ${
            compact ? 'mb-1 p-2' : 'mb-2 p-3'
          }`}
        >
          <p className="text-xs font-medium text-text-secondary">
            {t('noRivals')}
          </p>
          <p className="mt-1 text-[10px] text-text-muted">{t('noRivalsHint')}</p>
        </div>
      )}

      <div
        className={`csp-scroll overflow-y-auto pr-1 ${
          compact ? 'min-h-0 flex-1 space-y-0.5' : 'max-h-[520px] space-y-1.5'
        }`}
      >
        {rivalTargets.map((tg) => {
          const isTeam = tg.id === RIVAL_TEAM_ID
          const on = selectedKeys.includes(keyOf(tg))
          return (
            <div
              key={keyOf(tg)}
              className={`group relative flex items-center gap-1.5 rounded-lg border transition ${
                isTeam
                  ? on
                    ? 'border-danger bg-danger/15'
                    : 'border-dashed border-danger/45 bg-danger/5 hover:bg-danger/10'
                  : on
                    ? 'border-danger bg-danger/10'
                    : 'border-border-subtle hover:border-danger/50 hover:bg-surface-elevated'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleTarget(tg)}
                className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${
                  compact ? 'px-1.5 py-0.5' : 'gap-2 p-2'
                }`}
              >
                <span
                  className={`flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums ${
                    compact ? 'h-5 w-5 text-[9px]' : 'h-8 w-8 text-xs'
                  } ${isTeam ? 'bg-danger/20 text-sm' : 'bg-danger/15 text-danger'}`}
                >
                  {isTeam
                    ? '🎯'
                    : compact && tg.plain
                      ? tg.plain.charAt(0)
                      : tg.number}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block truncate ${compact ? 'text-[11px] leading-tight' : 'text-sm'} ${
                      isTeam
                        ? 'font-bold uppercase tracking-wide text-danger'
                        : 'font-medium text-text-primary'
                    }`}
                  >
                    {compact &&
                      !isTeam &&
                      tg.number != null &&
                      !tg.label.startsWith('#') && (
                        <span className="mr-1 tabular-nums text-text-muted">
                          #{tg.number}
                        </span>
                      )}
                    {tg.label}
                  </span>
                  {!compact && tg.sub && (
                    <span className="block truncate text-[10px] tabular-nums text-text-muted">
                      {tg.sub}
                    </span>
                  )}
                </span>
              </button>
              {!isTeam && !closed && (
                <button
                  type="button"
                  onClick={() => void removeRival(tg.id, tg.label)}
                  disabled={busy}
                  title={t('removeRival')}
                  className={`mr-1.5 shrink-0 rounded p-1 text-danger/60 transition hover:text-danger disabled:opacity-30 ${
                    compact ? '' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  🗑
                </button>
              )}
            </div>
          )
        })}
      </div>
    </>
  )

  // ── Pad SIEMPRE visible ──
  const renderPad = (compact: boolean) => {
    const hasSel = selectedTargets.length > 0
    const displayOf = (m: CustomSnapshotMetric): CustomCell => {
      if (!hasSel) return sessionTotals[m.id] ?? EMPTY
      if (selectedTargets.length === 1)
        return cellOf(selectedTargets[0].id, m.id)
      return selectedTargets.reduce(
        (acc, tg) => {
          const c = cellOf(tg.id, m.id)
          return {
            value: acc.value + c.value,
            made: acc.made + c.made,
            attempted: acc.attempted + c.attempted,
          }
        },
        { value: 0, made: 0, attempted: 0 },
      )
    }

    return (
      <>
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'mb-1.5' : 'mb-2'}`}
        >
          <h3
            className={`font-bold text-text-primary ${compact ? 'text-[11px]' : 'text-sm'}`}
          >
            {t('pad')}
          </h3>
          {hasSel ? (
            <span
              className={`flex items-center gap-1.5 rounded-full border border-brand-primary/35 bg-brand-primary/10 ${
                compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
              }`}
            >
              <span className="text-text-muted">{t('recordingFor')}</span>
              <span className="font-bold text-brand-primary">
                {selectedTargets.length === 1
                  ? `${selectedTargets[0].number != null ? `#${selectedTargets[0].number} ` : ''}${selectedTargets[0].label}`
                  : t('selectedN', { n: selectedTargets.length })}
              </span>
              <button
                type="button"
                onClick={() => setSelectedKeys([])}
                className="ml-1 rounded px-1 text-text-muted transition hover:text-danger"
                title={t('clearSel')}
              >
                ✕
              </button>
            </span>
          ) : (
            <span
              className={`rounded-full border border-border-subtle bg-surface-elevated text-text-muted ${
                compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
              }`}
            >
              {t('sessionTotal')}
            </span>
          )}
        </div>

        {selectedTargets.length > 1 && (
          <div
            className={`csp-scroll flex gap-1.5 overflow-x-auto pb-1 ${compact ? 'mb-1' : 'mb-2'}`}
          >
            {selectedTargets.map((tg) => (
              <button
                key={keyOf(tg)}
                type="button"
                onClick={() => toggleTarget(tg)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                  tg.side === 'LOCAL'
                    ? 'border-brand-primary/40 bg-brand-primary/10 text-brand-primary hover:border-danger hover:text-danger'
                    : 'border-danger/40 bg-danger/10 text-danger hover:border-danger'
                }`}
              >
                {tg.number != null ? `#${tg.number} ` : ''}
                {tg.label}
                <span className="opacity-60">✕</span>
              </button>
            ))}
          </div>
        )}

        <div
          className={`csp-scroll overflow-y-auto pr-1 ${
            compact ? 'min-h-0 flex-1' : 'max-h-[560px]'
          }`}
        >
          <div
            className={`grid ${compact ? 'grid-cols-3 gap-1.5' : 'grid-cols-2 gap-2.5 xl:grid-cols-3'}`}
          >
            {metrics.map((m) => {
              const c = displayOf(m)
              const hit = pulse?.key === m.id
              const p = pctOf(c.made, c.attempted)
              return (
                <div
                  key={m.id}
                  className={`relative overflow-hidden rounded-xl border border-border-subtle bg-surface-elevated ${
                    compact ? 'p-1.5' : 'p-2.5'
                  }`}
                >
                  {hit && (
                    <span
                      key={pulse?.n}
                      className="csp-pop pointer-events-none absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-primary/40"
                    />
                  )}
                  <p
                    className={`truncate font-bold uppercase tracking-wide text-text-secondary ${
                      compact ? 'mb-1 text-[10px]' : 'mb-2 text-[11px]'
                    }`}
                    title={m.name}
                  >
                    {m.name}
                  </p>

                  {m.type === 'COUNTER' ? (
                    <>
                      <div
                        className={`text-center font-black tabular-nums text-brand-primary ${
                          compact ? 'mb-1 text-xl' : 'mb-2 text-3xl'
                        }`}
                      >
                        {c.value}
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void record(m, 'inc')}
                          disabled={closed}
                          className={`flex-1 rounded-lg bg-brand-primary font-black text-bg-base transition hover:brightness-110 active:scale-95 disabled:opacity-40 ${
                            compact ? 'py-1.5 text-sm' : 'py-2.5 text-base'
                          }`}
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => void record(m, 'dec')}
                          disabled={closed}
                          className={`rounded-lg border border-border-subtle bg-surface font-bold text-text-muted transition hover:border-danger hover:text-danger active:scale-95 disabled:opacity-30 ${
                            compact ? 'w-8 py-1.5 text-sm' : 'w-10 py-2.5 text-base'
                          }`}
                        >
                          −
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className={`text-center ${compact ? 'mb-1' : 'mb-2'}`}>
                        <span
                          className={`font-black tabular-nums text-text-primary ${
                            compact ? 'text-lg' : 'text-2xl'
                          }`}
                        >
                          {c.made}
                          <span className="text-text-muted">/</span>
                          {c.attempted}
                        </span>
                        <span
                          className={`ml-1.5 font-bold tabular-nums ${
                            compact ? 'text-[10px]' : 'text-xs'
                          } ${pctTone(c.made, c.attempted)}`}
                        >
                          {p}%
                        </span>
                      </div>
                      <div
                        className={`overflow-hidden rounded-full bg-surface ${
                          compact ? 'mb-1 h-1' : 'mb-2 h-1.5'
                        }`}
                      >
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
                          className={`flex-1 rounded-lg bg-success font-black text-bg-base transition hover:brightness-110 active:scale-95 disabled:opacity-40 ${
                            compact ? 'py-1.5 text-sm' : 'py-2.5 text-base'
                          }`}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          onClick={() => void record(m, 'miss')}
                          disabled={closed}
                          title={t('miss')}
                          className={`flex-1 rounded-lg bg-danger font-black text-bg-base transition hover:brightness-110 active:scale-95 disabled:opacity-40 ${
                            compact ? 'py-1.5 text-sm' : 'py-2.5 text-base'
                          }`}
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
      </>
    )
  }

  const renderTicker = (compact: boolean) => (
    <>
      {!compact && (
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            {t('recent')}
          </h3>
          {events.length > 0 && !closed && (
            <span className="text-[10px] text-text-muted">{t('tapToUndo')}</span>
          )}
        </div>
      )}
      {events.length === 0 ? (
        <p
          className={`text-center text-xs text-text-muted ${compact ? 'py-0.5' : 'py-3'}`}
        >
          {t('noEvents')}
        </p>
      ) : (
        <div className="csp-scroll flex gap-2 overflow-x-auto pb-1">
          {events.slice(0, 14).map((ev) => {
            const isMiss = (ev.attempted ?? 0) > 0 && (ev.made ?? 0) === 0
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => void undoEvents([ev])}
                disabled={closed || busy}
                title={t('tapToUndo')}
                className={`${ev.pending ? 'opacity-60 ' : ''}csp-rise group flex shrink-0 items-center gap-2 rounded-lg border text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
                } ${
                  isMiss
                    ? 'border-danger/35 bg-danger/10 hover:border-danger'
                    : 'border-brand-primary/30 bg-brand-primary/10 hover:border-brand-primary'
                }`}
              >
                <span
                  className={`font-bold tabular-nums ${compact ? 'text-xs' : 'text-sm'} ${
                    isMiss ? 'text-danger' : 'text-brand-primary'
                  }`}
                >
                  {eventText(ev)}
                </span>
                <span className="max-w-[150px]">
                  <span
                    className={`block truncate font-medium text-text-primary ${
                      compact ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    {metricName(ev.metricId)}
                  </span>
                  <span
                    className={`block truncate text-text-muted ${
                      compact ? 'text-[9px]' : 'text-[10px]'
                    }`}
                  >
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
    </>
  )

  const renderResults = () => (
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
                className={`max-w-[180px] truncate rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  resultsSide === side
                    ? side === 'LOCAL'
                      ? 'bg-brand-primary text-bg-base'
                      : 'bg-danger text-bg-base'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
             {side === 'LOCAL' ? localTitle : rivalTitle}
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
                const isTeam = tg.id === LOCAL_TEAM_ID || tg.id === RIVAL_TEAM_ID
                return (
                  <tr
                    key={keyOf(tg)}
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
                    {tg.plain || tg.label}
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
                            className={`ml-1.5 text-[10px] font-bold tabular-nums ${pctTone(c.made, c.attempted)}`}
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
            <tfoot>
              <tr className="border-t-2 border-brand-primary/40 bg-gradient-to-r from-brand-primary/15 to-[#00B0FF]/10 font-bold">
                <td className="sticky left-0 z-10 bg-[#0d1a16] px-3 py-3 text-[11px] font-black uppercase tracking-[0.15em] text-brand-primary">
                  {t('totals')}
                </td>
                {metrics.map((m) => {
                  const c = totals[m.id] ?? EMPTY
                  if (m.type === 'COUNTER') {
                    return (
                      <td
                        key={m.id}
                        className="px-3 py-3 text-center text-base font-black tabular-nums text-brand-primary"
                      >
                        {c.value}
                      </td>
                    )
                  }
                  const p = pctOf(c.made, c.attempted)
                  return (
                    <td
                      key={m.id}
                      className="whitespace-nowrap px-3 py-3 text-center"
                    >
                      <span className="text-sm font-black tabular-nums text-text-primary">
                        {c.made}/{c.attempted}
                      </span>
                      <span
                        className={`ml-1.5 text-[11px] font-black tabular-nums ${pctTone(c.made, c.attempted)}`}
                      >
                        {p}%
                      </span>
                    </td>
                  )
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </CardBody>
    </Card>
  )

  // ── Estados de carga / error ──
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

  const actionButtons = (compact: boolean) => (
    <>
      {!closed && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setShowMetrics(true)}
          title={t('editMetrics')}
        >
          {compact ? '⚙' : `⚙ ${t('editMetrics')}`}
        </Button>
      )}
      {!compact && (
        <Button
          size="sm"
          variant="secondary"
          onClick={exportCsv}
          disabled={metrics.length === 0}
        >
          ⬇ {t('exportCsv')}
        </Button>
      )}
      <Button
        size="sm"
        variant="secondary"
        onClick={undoLast}
        disabled={closed || busy || events.length === 0}
        title={t('undoLast')}
      >
        {compact ? '↩' : `↩ ${t('undoLast')}`}
      </Button>
      {!closed && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setShowClose(true)}
          disabled={busy}
          title={t('close')}
          className="!text-warning !border-warning/30 hover:!bg-warning/10"
        >
          {compact ? '⏹' : t('close')}
        </Button>
      )}
            {closed && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void doReopen()}
          disabled={busy}
          title={t('reopen')}
        >
          {compact ? '↺' : `↺ ${t('reopen')}`}
        </Button>
      )}
      <Button
        size="sm"
        variant="danger"
        onClick={() => setShowDelete(true)}
        disabled={busy}
        title={t('delete')}
      >
        {compact ? '🗑' : `🗑 ${t('delete')}`}
      </Button>
      {compact ? (
        <Button size="sm" onClick={exitFs}>
          ✕ {t('exitFullscreen')}
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={enterFs}>
          ⛶ {t('fullscreen')}
        </Button>
      )}
    </>
  )

  return (
    <div
      ref={rootRef}
      className={
        fs
          ? 'csp-scroll fixed inset-0 z-[80] overflow-y-auto bg-bg-base'
          : 'space-y-4'
      }
    >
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

      {fs ? (
        <div className="flex h-screen flex-col" style={{ height: '100dvh' }}>
          <div className="flex items-center gap-2 border-b border-border-subtle bg-surface px-3 py-2">
            {closed ? (
              <span className="h-2 w-2 shrink-0 rounded-full bg-warning" />
            ) : (
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
              </span>
            )}
            <h2 className="min-w-0 flex-1 truncate text-sm font-bold text-text-primary">
              {s.label}
            </h2>
            <span className="hidden shrink-0 text-[10px] text-brand-primary sm:block">
              {t('totalEvents', { n: events.length })}
            </span>
            <div className="flex shrink-0 flex-wrap gap-1.5">
              {actionButtons(true)}
            </div>
          </div>

          <div className="border-b border-border-subtle bg-surface/60 px-2 py-1">
            {renderTicker(true)}
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.95fr)_minmax(0,1.6fr)_minmax(0,0.95fr)] gap-1.5 p-1.5">
            <div className="flex min-h-0 flex-col rounded-xl border border-border-subtle bg-surface p-1.5">
              {renderLocalList(true)}
            </div>
            <div className="flex min-h-0 flex-col rounded-xl border border-brand-primary/25 bg-surface p-1.5">
              {renderPad(true)}
            </div>
            <div className="flex min-h-0 flex-col rounded-xl border border-border-subtle bg-surface p-1.5">
              {renderRivalList(true)}
            </div>
          </div>

          <div className="pb-1.5 text-center text-[10px] font-medium text-text-muted">
            ▼ {t('scrollForTable')}
          </div>
        </div>
      ) : (
        <>
          <Card>
            <CardBody>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
                <h2 className="min-w-0 break-words text-2xl font-bold text-text-primary">
                  {s.label}
                </h2>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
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

              <div className="mt-3 flex flex-wrap gap-2">
                {actionButtons(false)}
              </div>

              {metrics.length > 0 && (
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
              )}

              {closed && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
                  <span>
                    {t('closedOn', {
                      date: new Date(s.closedAt as string).toLocaleString(),
                    })}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void doReopen()}
                    disabled={busy}
                  >
                    ↺ {t('reopen')}
                  </Button>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody>{renderTicker(false)}</CardBody>
          </Card>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_minmax(0,1fr)]">
            <Card>
              <CardBody>{renderLocalList(false)}</CardBody>
            </Card>
            <Card>
              <CardBody>{renderPad(false)}</CardBody>
            </Card>
            <Card>
              <CardBody>{renderRivalList(false)}</CardBody>
            </Card>
          </div>
        </>
      )}

      <div className={fs ? 'p-2' : ''}>{renderResults()}</div>

      {showRoster && (
        <CustomRosterModal
          sessionId={sessionId}
          allPlayers={allPlayers}
          currentIds={roster.map((p) => p.userId)}
          opponents={data.opponents ?? []}
          events={events}
          initialTab={showRoster}
          onClose={() => setShowRoster(null)}
          onSaved={() => {
            setShowRoster(null)
            void load()
          }}
        />
      )}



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

      <Modal
        isOpen={showDelete}
        onClose={() => !busy && setShowDelete(false)}
        title={t('deleteTitle')}
        size="sm"
      >
        <p className="mb-6 text-sm text-text-secondary">{t('deleteBody')}</p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => setShowDelete(false)}
            disabled={busy}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            onClick={() => void doDelete()}
            loading={busy}
            disabled={busy}
          >
            {t('deleteConfirm')}
          </Button>
        </div>
      </Modal>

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
                const next = Math.max(1, Math.min(max, n))
                setRivalCount(next)
                setRivalRows((prev) => {
                  const rows = prev.slice(0, next)
                  const existing = (data.opponents ?? []).map((o) => o.number)
                  let last = rows.length
                    ? Math.max(...rows.map((r) => Number(r.number) || 0))
                    : 0
                  if (existing.length) last = Math.max(last, Math.max(...existing))
                  while (rows.length < next) {
                    last += 1
                    rows.push({ number: last, name: '', position: '' })
                  }
                  return rows
                })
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

      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-[90] -translate-x-1/2">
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