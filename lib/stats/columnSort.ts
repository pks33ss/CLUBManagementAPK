import type { SortableColumn } from '@/hooks/useTableSort'
import { computeValuationFromBreakdown } from '@/lib/stats/valuation'

export interface SortableStatValues {
  minutes: number
  seconds: number
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
  reboundsOff: number
  reboundsDef: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
  blocksAgainst: number
  foulsDrawn: number
  plusMinus: number
}

export interface SortableDerived {
  points: number
  rebounds: number
  fgm: number
  fga: number
  valuation: number
}

export const STAT_COLS = [
  'MIN', 'PTS', 'TWO_P', 'THREE_P', 'FT', 'TC', 'REB_DEF', 'REB_OFF', 'REB',
  'AST', 'STL', 'TO', 'BLK', 'BLK_AG', 'FOULS', 'FOULS_DRAWN', 'VAL', 'PM',
] as const

const LESS_IS_BETTER = new Set<string>(['TO', 'FOULS', 'BLK_AG'])

export function statSortValue(
  col: string,
  d: SortableStatValues,
  der: SortableDerived,
): number {
  switch (col) {
    case 'MIN': return d.minutes * 60 + d.seconds
    case 'PTS': return der.points
    case 'TWO_P': return d.twoPointersMade
    case 'THREE_P': return d.threePointersMade
    case 'FT': return d.freeThrowsMade
    case 'TC': return der.fgm
    case 'REB_DEF': return d.reboundsDef
    case 'REB_OFF': return d.reboundsOff
    case 'REB': return der.rebounds
    case 'AST': return d.assists
    case 'STL': return d.steals
    case 'TO': return d.turnovers
    case 'BLK': return d.blocks
    case 'BLK_AG': return d.blocksAgainst
    case 'FOULS': return d.fouls
    case 'FOULS_DRAWN': return d.foulsDrawn
    case 'VAL': return der.valuation
    case 'PM': return d.plusMinus
    default: return 0
  }
}

export interface SessionSortRow {
  p: { id: string; number: number; name?: string | null }
  d: SortableStatValues
  der: SortableDerived
}

export const SESSION_SORT_COLUMNS: SortableColumn<SessionSortRow>[] = [
  { key: 'PLAYER', type: 'string', accessor: (r) => r.p.name ?? '' },
  ...STAT_COLS.map(
    (col): SortableColumn<SessionSortRow> => ({
      key: col,
      type: 'number',
      defaultDirection: LESS_IS_BETTER.has(col) ? 'asc' : 'desc',
      accessor: (r) => statSortValue(col, r.d, r.der),
    }),
  ),
]

export interface AggSortRow {
  a: { name?: string | null; teamName: string; games: number }
  sum: SortableStatValues
  avg: SortableStatValues
  derSum: SortableDerived
  derAvg: SortableDerived
}

/** El orden sigue lo que se ve: Totales o Por partido. */
export function aggSortColumns(mode: 'total' | 'perMatch'): SortableColumn<AggSortRow>[] {
  const pick = (r: AggSortRow) =>
    mode === 'total' ? { d: r.sum, der: r.derSum } : { d: r.avg, der: r.derAvg }

  return [
    { key: 'PLAYER', type: 'string', accessor: (r) => r.a.name ?? '' },
    { key: 'TEAM', type: 'string', accessor: (r) => r.a.teamName },
    { key: 'GP', type: 'number', accessor: (r) => r.a.games },
    ...STAT_COLS.map(
      (col): SortableColumn<AggSortRow> => ({
        key: col,
        type: 'number',
        defaultDirection: LESS_IS_BETTER.has(col) ? 'asc' : 'desc',
        accessor: (r) => {
          const { d, der } = pick(r)
          return statSortValue(col, d, der)
        },
      }),
    ),
  ]
}



// ── Sesión de partido (StatSessionView) ──────────────────────
// Codes de SESSION_SUMMARY_COLUMNS: REB_TOTAL / BLK_AGAINST / PLUS_MINUS
export interface SessionSortStats {
  minutes?: number | null
  seconds?: number | null
  twoPointersMade?: number | null
  twoPointersAttempted?: number | null
  threePointersMade?: number | null
  threePointersAttempted?: number | null
  freeThrowsMade?: number | null
  freeThrowsAttempted?: number | null
  reboundsOff?: number | null
  reboundsDef?: number | null
  assists?: number | null
  steals?: number | null
  blocks?: number | null
  turnovers?: number | null
  fouls?: number | null
  blocksAgainst?: number | null
  foulsDrawn?: number | null
  plusMinus?: number | null
}

const SESSION_STAT_KEYS = [
  'MIN', 'PTS', 'TWO_P', 'THREE_P', 'FT', 'TC', 'REB_DEF', 'REB_OFF',
  'REB_TOTAL', 'AST', 'STL', 'TO', 'BLK', 'BLK_AGAINST', 'FOULS',
  'FOULS_DRAWN', 'VAL', 'PLUS_MINUS',
] as const

const SESSION_LESS_IS_BETTER = new Set<string>(['TO', 'FOULS', 'BLK_AGAINST'])

export function sessionStatSortValue(
  col: string,
  s: SessionSortStats | null | undefined,
): number | null {
  if (!s) return null // rival sin estadísticas → siempre al final
  const n = (v: number | null | undefined) => v ?? 0
  switch (col) {
    case 'MIN': return n(s.minutes) * 60 + n(s.seconds)
    case 'PTS': return 2 * n(s.twoPointersMade) + 3 * n(s.threePointersMade) + n(s.freeThrowsMade)
    case 'TWO_P': return n(s.twoPointersMade)
    case 'THREE_P': return n(s.threePointersMade)
    case 'FT': return n(s.freeThrowsMade)
    case 'TC': return n(s.twoPointersMade) + n(s.threePointersMade)
    case 'REB_DEF': return n(s.reboundsDef)
    case 'REB_OFF': return n(s.reboundsOff)
    case 'REB_TOTAL': return n(s.reboundsOff) + n(s.reboundsDef)
    case 'AST': return n(s.assists)
    case 'STL': return n(s.steals)
    case 'TO': return n(s.turnovers)
    case 'BLK': return n(s.blocks)
    case 'BLK_AGAINST': return n(s.blocksAgainst)
    case 'FOULS': return n(s.fouls)
    case 'FOULS_DRAWN': return n(s.foulsDrawn)
    case 'VAL':
      return computeValuationFromBreakdown({
        points: 2 * n(s.twoPointersMade) + 3 * n(s.threePointersMade) + n(s.freeThrowsMade),
        rebounds: n(s.reboundsOff) + n(s.reboundsDef),
        assists: n(s.assists),
        steals: n(s.steals),
        blocks: n(s.blocks),
        foulsDrawn: n(s.foulsDrawn),
        twoPointersMade: n(s.twoPointersMade),
        twoPointersAttempted: n(s.twoPointersAttempted),
        threePointersMade: n(s.threePointersMade),
        threePointersAttempted: n(s.threePointersAttempted),
        freeThrowsMade: n(s.freeThrowsMade),
        freeThrowsAttempted: n(s.freeThrowsAttempted),
        turnovers: n(s.turnovers),
        blocksAgainst: n(s.blocksAgainst),
        fouls: n(s.fouls),
      })
    case 'PLUS_MINUS': return s.plusMinus ?? null
    default: return null
  }
}

export interface TeamSessionSortRow extends SessionSortStats {
  userId: string
  user: { name: string; lastName: string }
}

export const TEAM_SESSION_SORT_COLUMNS: SortableColumn<TeamSessionSortRow>[] = [
  {
    key: 'PLAYER',
    type: 'string',
    accessor: (r) => `${r.user.name} ${r.user.lastName}`.trim(),
  },
  ...SESSION_STAT_KEYS.map(
    (col): SortableColumn<TeamSessionSortRow> => ({
      key: col,
      type: 'number',
      defaultDirection: SESSION_LESS_IS_BETTER.has(col) ? 'asc' : 'desc',
      accessor: (r) => sessionStatSortValue(col, r),
    }),
  ),
]

export interface OpponentSessionSortRow {
  id: string
  number: number
  name?: string | null
  stats?: SessionSortStats | null
}

export const OPPONENT_SESSION_SORT_COLUMNS: SortableColumn<OpponentSessionSortRow>[] = [
  { key: 'PLAYER', type: 'string', accessor: (r) => r.name ?? '' },
  ...SESSION_STAT_KEYS.map(
    (col): SortableColumn<OpponentSessionSortRow> => ({
      key: col,
      type: 'number',
      defaultDirection: SESSION_LESS_IS_BETTER.has(col) ? 'asc' : 'desc',
      accessor: (r) => sessionStatSortValue(col, r.stats),
    }),
  ),
]