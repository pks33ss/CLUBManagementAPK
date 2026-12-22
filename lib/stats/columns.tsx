import type { ReactNode } from 'react'
import type { SortableColumn } from '@/hooks/useTableSort'

export interface StatsColumn<T> extends SortableColumn<T> {
  labelKey: string
  align?: 'left' | 'center' | 'right'
  render?: (row: T) => ReactNode
}

export interface PlayerStatsRow {
  playerId: string
  playerName: string
  games?: number | null
  minutes?: number | string | null
  points?: number | null
  rebounds?: number | null
  assists?: number | null
  steals?: number | null
  blocks?: number | null
  turnovers?: number | null
  fouls?: number | null
  fgPercent?: number | null
  plusMinus?: number | null
}

export interface RivalStatsRow extends PlayerStatsRow {
  rivalName?: string | null
}

export interface TrainingStatsRow {
  playerId: string
  playerName: string
  attended?: number | null
  totalSessions?: number | null
  attendancePercent?: number | null
  minutes?: number | string | null
  rating?: number | null
}

const dash = <span className="text-slate-400 dark:text-slate-500">—</span>

function num(v: number | null | undefined, digits = 0): ReactNode {
  return v == null ? dash : v.toFixed(digits)
}

function pct(v: number | null | undefined): ReactNode {
  return v == null ? dash : `${v.toFixed(1)}%`
}

function fmtMinutes(v: number | string | null | undefined): ReactNode {
  if (v == null || v === '') return dash
  if (typeof v === 'string') return v
  const m = Math.floor(v)
  const s = Math.round((v - m) * 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function plusMinus(v: number | null | undefined): ReactNode {
  if (v == null) return dash
  const cls =
    v > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : v < 0
        ? 'text-red-600 dark:text-red-400'
        : 'text-slate-500 dark:text-slate-400'
  return <span className={cls}>{v > 0 ? `+${v}` : v}</span>
}

const playerCol = <T extends PlayerStatsRow>(): StatsColumn<T> => ({
  key: 'playerName',
  labelKey: 'player',
  type: 'string',
  align: 'left',
  render: (r) => <span className="font-medium text-slate-900 dark:text-white">{r.playerName}</span>,
})

const stat = <T extends PlayerStatsRow>(
  key: keyof PlayerStatsRow,
  labelKey: string,
  digits = 0,
  defaultDirection?: 'asc' | 'desc',
): StatsColumn<T> => ({
  key: key as string,
  labelKey,
  type: 'number',
  align: 'right',
  defaultDirection,
  render: (r) => num(r[key] as number | null | undefined, digits),
})

const minutesCol = <T extends PlayerStatsRow>(): StatsColumn<T> => ({
  key: 'minutes',
  labelKey: 'minutes',
  type: 'duration',
  align: 'right',
  render: (r) => fmtMinutes(r.minutes),
})

const fgCol = <T extends PlayerStatsRow>(): StatsColumn<T> => ({
  key: 'fgPercent',
  labelKey: 'fgPercent',
  type: 'number',
  align: 'right',
  render: (r) => pct(r.fgPercent),
})

/** Partidos — stats por jugador en un partido */
export const PARTIDO_COLUMNS: StatsColumn<PlayerStatsRow>[] = [
  playerCol<PlayerStatsRow>(),
  minutesCol<PlayerStatsRow>(),
  stat('points', 'points'),
  stat('rebounds', 'rebounds'),
  stat('assists', 'assists'),
  stat('steals', 'steals'),
  stat('blocks', 'blocks'),
  stat('turnovers', 'turnovers', 0, 'asc'),
  stat('fouls', 'fouls', 0, 'asc'),
  fgCol<PlayerStatsRow>(),
  { key: 'plusMinus', labelKey: 'plusMinus', type: 'number', align: 'right', render: (r) => plusMinus(r.plusMinus) },
]

/** Globales — agregado por jugador (media por partido) */
export const GLOBAL_COLUMNS: StatsColumn<PlayerStatsRow>[] = [
  playerCol<PlayerStatsRow>(),
  stat('games', 'games'),
  minutesCol<PlayerStatsRow>(),
  stat('points', 'points', 1),
  stat('rebounds', 'rebounds', 1),
  stat('assists', 'assists', 1),
  stat('steals', 'steals', 1),
  stat('blocks', 'blocks', 1),
  stat('turnovers', 'turnovers', 1, 'asc'),
  fgCol<PlayerStatsRow>(),
  { key: 'plusMinus', labelKey: 'plusMinus', type: 'number', align: 'right', render: (r) => plusMinus(r.plusMinus) },
]

/** Rivales — agregados de scouting (ya filtrados) */
export const RIVAL_COLUMNS: StatsColumn<RivalStatsRow>[] = [
  playerCol<RivalStatsRow>(),
  {
    key: 'rivalName',
    labelKey: 'rival',
    type: 'string',
    align: 'left',
    render: (r) => r.rivalName ?? dash,
  },
  minutesCol<RivalStatsRow>(),
  stat('points', 'points', 1),
  stat('rebounds', 'rebounds', 1),
  stat('assists', 'assists', 1),
  stat('steals', 'steals', 1),
  stat('blocks', 'blocks', 1),
  fgCol<RivalStatsRow>(),
]

/** Entrenamientos — asistencia y carga por jugador */
export const TRAINING_COLUMNS: StatsColumn<TrainingStatsRow>[] = [
  {
    key: 'playerName',
    labelKey: 'player',
    type: 'string',
    align: 'left',
    render: (r) => <span className="font-medium text-slate-900 dark:text-white">{r.playerName}</span>,
  },
  { key: 'attended', labelKey: 'attended', type: 'number', align: 'right', render: (r) => num(r.attended) },
  { key: 'totalSessions', labelKey: 'totalSessions', type: 'number', align: 'right', render: (r) => num(r.totalSessions) },
  { key: 'attendancePercent', labelKey: 'attendancePercent', type: 'number', align: 'right', render: (r) => pct(r.attendancePercent) },
  { key: 'minutes', labelKey: 'minutes', type: 'duration', align: 'right', render: (r) => fmtMinutes(r.minutes) },
  { key: 'rating', labelKey: 'rating', type: 'number', align: 'right', render: (r) => num(r.rating, 1) },
]