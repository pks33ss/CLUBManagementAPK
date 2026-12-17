import type { RivalPlayerStats } from '@/lib/api/rivals'
import type {
  ExtractedPlayer,
  StatToken,
  TokenKind,
} from '@/lib/hooks/useRivalImageExtractor'

export type MapTarget =
  | 'IGNORE' | 'MIN' | 'TWO' | 'THREE' | 'FT'
  | 'TWO_M' | 'TWO_A' | 'THREE_M' | 'THREE_A' | 'FT_M' | 'FT_A'
  | 'PTS' | 'REB' | 'REB_OFF' | 'REB_DEF'
  | 'AST' | 'STL' | 'TO' | 'BLK' | 'BLK_AG' | 'FOULS' | 'FOULS_DRAWN' | 'PM'

export type MappingPreset = 'feb' | 'app' | 'roster'

export interface ImportPlayer {
  number: number
  name: string
  stats?: RivalPlayerStats
}

export const TARGET_LABEL_ES: Record<MapTarget, string> = {
  IGNORE: 'Ignorar',
  MIN: 'MIN',
  PTS: 'PTS',
  TWO: '2P (a/i)',
  THREE: '3P (a/i)',
  FT: 'TL (a/i)',
  TWO_M: '2P anotados',
  TWO_A: '2P intentados',
  THREE_M: '3P anotados',
  THREE_A: '3P intentados',
  FT_M: 'TL anotados',
  FT_A: 'TL intentados',
  REB: 'REB total',
  REB_DEF: 'REB DEF',
  REB_OFF: 'REB OF',
  AST: 'AST',
  STL: 'ROB',
  TO: 'PER',
  BLK: 'TAP',
  BLK_AG: 'TAP REC',
  FOULS: 'FAL',
  FOULS_DRAWN: 'FAL REC',
  PM: '+/-',
}

export const TARGET_LABEL_EN: Record<MapTarget, string> = {
  IGNORE: 'Ignore',
  MIN: 'MIN',
  PTS: 'PTS',
  TWO: '2P (m/a)',
  THREE: '3P (m/a)',
  FT: 'FT (m/a)',
  TWO_M: '2P made',
  TWO_A: '2P att.',
  THREE_M: '3P made',
  THREE_A: '3P att.',
  FT_M: 'FT made',
  FT_A: 'FT att.',
  REB: 'REB total',
  REB_DEF: 'REB DEF',
  REB_OFF: 'REB OFF',
  AST: 'AST',
  STL: 'STL',
  TO: 'TO',
  BLK: 'BLK',
  BLK_AG: 'BLK AG',
  FOULS: 'FOULS',
  FOULS_DRAWN: 'FOULS DRAWN',
  PM: '+/-',
}

export const KIND_LABEL_ES: Record<TokenKind, string> = {
  time: 'minutos', pair: 'a/i', percent: '%', signed: 'con signo', int: 'número', empty: 'vacío',
}

export const KIND_LABEL_EN: Record<TokenKind, string> = {
  time: 'clock', pair: 'm/a', percent: '%', signed: 'signed', int: 'number', empty: 'empty',
}

export const KIND_COLOR: Record<TokenKind, string> = {
  time: '#2f7dff',
  pair: '#ff2d95',
  percent: '#8b93a7',
  signed: '#f59e0b',
  int: '#12b76a',
  empty: '#6b7280',
}

/** Lista canónica, sin duplicados, con TODAS las métricas disponibles siempre. */
export const ALL_TARGETS: MapTarget[] = [
  'IGNORE',
  'MIN',
  'PTS',
  'TWO',
  'THREE',
  'FT',
  'TWO_M',
  'TWO_A',
  'THREE_M',
  'THREE_A',
  'FT_M',
  'FT_A',
  'REB',
  'REB_DEF',
  'REB_OFF',
  'AST',
  'STL',
  'TO',
  'BLK',
  'BLK_AG',
  'FOULS',
  'FOULS_DRAWN',
  'PM',
]

/** Sugerencias por tipo de celda: solo ordenan la preselección, nunca limitan. */
export const SUGGESTED_TARGETS: Record<TokenKind, MapTarget[]> = {
  time: ['MIN'],
  pair: ['TWO', 'THREE', 'FT'],
  percent: ['IGNORE'],
  signed: ['PM'],
  int: ['PTS', 'REB', 'REB_DEF', 'REB_OFF', 'AST', 'STL', 'TO', 'BLK', 'BLK_AG', 'FOULS', 'FOULS_DRAWN', 'PM'],
  empty: ['IGNORE'],
}

/** Devuelve siempre todas las métricas, sin duplicados de key. */
export function targetsForKind(_kind: TokenKind): MapTarget[] {
  return ALL_TARGETS
}

export function emptyStats(): RivalPlayerStats {
  return {
    minutes: 0, seconds: 0,
    twoPointersMade: 0, twoPointersAttempted: 0,
    threePointersMade: 0, threePointersAttempted: 0,
    freeThrowsMade: 0, freeThrowsAttempted: 0,
    reboundsOff: 0, reboundsDef: 0,
    assists: 0, steals: 0, blocks: 0, turnovers: 0,
    fouls: 0, blocksAgainst: 0, foulsDrawn: 0, plusMinus: 0,
  } as RivalPlayerStats
}

export function columnCount(players: ExtractedPlayer[]): number {
  let max = 0
  for (const p of players) max = Math.max(max, p.tokens.length)
  return max
}

export function kindAt(players: ExtractedPlayer[], index: number): TokenKind {
  const tally = new Map<TokenKind, number>()
  for (const p of players) {
    const t: StatToken | undefined = p.tokens[index]
    if (t && t.kind !== 'empty') tally.set(t.kind, (tally.get(t.kind) ?? 0) + 1)
  }
  let best: TokenKind = 'empty'
  let bestN = 0
  for (const [kind, n] of tally) {
    if (n > bestN) {
      best = kind
      bestN = n
    }
  }
  return best
}

export function sampleAt(players: ExtractedPlayer[], index: number): string {
  for (const p of players) {
    const t = p.tokens[index]
    if (t && t.kind !== 'empty') return t.raw
  }
  return '—'
}

export function samplesAt(players: ExtractedPlayer[], index: number, limit = 4): string[] {
  const out: string[] = []
  for (const p of players) {
    const t = p.tokens[index]
    if (t && t.kind !== 'empty') out.push(t.raw)
    if (out.length >= limit) break
  }
  return out
}

export function fillRate(players: ExtractedPlayer[], index: number): number {
  if (players.length === 0) return 0
  let filled = 0
  for (const p of players) {
    const t = p.tokens[index]
    if (t && t.kind !== 'empty') filled += 1
  }
  return Math.round((filled / players.length) * 100)
}

export function columnSignature(players: ExtractedPlayer[]): string {
  const n = columnCount(players)
  const parts: string[] = []
  for (let i = 0; i < n; i += 1) parts.push(kindAt(players, i))
  return `${n}|${parts.join(',')}`
}

export function shiftTargets(
  base: MapTarget[],
  size: number,
  direction: -1 | 1,
): MapTarget[] {
  const out: MapTarget[] = []
  for (let i = 0; i < size; i += 1) {
    const src = i - direction
    out.push(src >= 0 && src < base.length ? (base[src] ?? 'IGNORE') : 'IGNORE')
  }
  return out
}

const FEB_INTS: MapTarget[] = [
  'REB_DEF', 'REB_OFF', 'AST', 'STL', 'TO', 'BLK', 'BLK_AG', 'FOULS', 'FOULS_DRAWN', 'PM',
]
const APP_INTS: MapTarget[] = ['PTS', 'REB', 'AST', 'STL', 'TO', 'BLK', 'FOULS', 'PM']

export function guessMapping(
  players: ExtractedPlayer[],
  preset: MappingPreset,
): MapTarget[] {
  const total = columnCount(players)
  const out: MapTarget[] = []
  if (preset === 'roster') {
    for (let i = 0; i < total; i += 1) out.push('IGNORE')
    return out
  }
  const ints = preset === 'feb' ? FEB_INTS : APP_INTS
  const pairOrder: MapTarget[] = ['TWO', 'THREE', 'FT']
  let pairSlot = 0
  let intSlot = 0
  for (let i = 0; i < total; i += 1) {
    const kind = kindAt(players, i)
    if (kind === 'time') out.push('MIN')
    else if (kind === 'percent') out.push('IGNORE')
    else if (kind === 'pair') {
      out.push(pairOrder[pairSlot] ?? 'IGNORE')
      pairSlot += 1
    } else if (kind === 'signed') out.push('PM')
    else {
      out.push(ints[intSlot] ?? 'IGNORE')
      intSlot += 1
    }
  }
  return out
}

export function detectPreset(players: ExtractedPlayer[]): MappingPreset {
  let pairs = 0
  let ints = 0
  for (const p of players) {
    for (const t of p.tokens) {
      if (t.kind === 'pair') pairs += 1
      else if (t.kind === 'int') ints += 1
    }
    break
  }
  if (pairs === 0 && ints === 0) return 'roster'
  return pairs >= 2 ? 'feb' : 'app'
}

export function buildStats(
  player: ExtractedPlayer,
  mapping: MapTarget[],
  clamp: boolean,
): RivalPlayerStats | undefined {
  if (!mapping.some((t: MapTarget) => t !== 'IGNORE') || player.tokens.length === 0) {
    return undefined
  }
  const s = emptyStats()
  let points = 0
  let hasPoints = false

  for (let i = 0; i < player.tokens.length; i += 1) {
    const target = mapping[i] ?? 'IGNORE'
    if (target === 'IGNORE') continue
    const t = player.tokens[i]
    const a = t.a
    const b = t.b ?? t.a
    switch (target) {
      case 'MIN':
        s.minutes = Math.max(0, Math.floor(a))
        s.seconds = Math.max(0, Math.min(59, Math.floor(t.b ?? 0)))
        break
      case 'TWO': s.twoPointersMade = a; s.twoPointersAttempted = b; break
      case 'THREE': s.threePointersMade = a; s.threePointersAttempted = b; break
      case 'FT': s.freeThrowsMade = a; s.freeThrowsAttempted = b; break
      case 'TWO_M': s.twoPointersMade = a; break
      case 'TWO_A': s.twoPointersAttempted = a; break
      case 'THREE_M': s.threePointersMade = a; break
      case 'THREE_A': s.threePointersAttempted = a; break
      case 'FT_M': s.freeThrowsMade = a; break
      case 'FT_A': s.freeThrowsAttempted = a; break
      case 'PTS': points = a; hasPoints = true; break
      case 'REB': s.reboundsDef = a; s.reboundsOff = 0; break
      case 'REB_OFF': s.reboundsOff = a; break
      case 'REB_DEF': s.reboundsDef = a; break
      case 'AST': s.assists = a; break
      case 'STL': s.steals = a; break
      case 'TO': s.turnovers = a; break
      case 'BLK': s.blocks = a; break
      case 'BLK_AG': s.blocksAgainst = a; break
      case 'FOULS': s.fouls = a; break
      case 'FOULS_DRAWN': s.foulsDrawn = a; break
      case 'PM': s.plusMinus = a; break
      default: break
    }
  }

  if (clamp) {
    if (s.twoPointersMade > s.twoPointersAttempted) s.twoPointersAttempted = s.twoPointersMade
    if (s.threePointersMade > s.threePointersAttempted) s.threePointersAttempted = s.threePointersMade
    if (s.freeThrowsMade > s.freeThrowsAttempted) s.freeThrowsAttempted = s.freeThrowsMade
  }

  const computed = 2 * s.twoPointersMade + 3 * s.threePointersMade + s.freeThrowsMade
  if (hasPoints && computed === 0 && points > 0) {
    s.freeThrowsMade = points
    s.freeThrowsAttempted = points
  }
  return s
}

export function derivedTotals(s: RivalPlayerStats) {
  const rebounds = s.reboundsOff + s.reboundsDef
  const points = 2 * s.twoPointersMade + 3 * s.threePointersMade + s.freeThrowsMade
  const fgm = s.twoPointersMade + s.threePointersMade
  const fga = s.twoPointersAttempted + s.threePointersAttempted
  return { rebounds, points, fgm, fga }
}

export function hasClampConflict(s: RivalPlayerStats): boolean {
  return (
    s.twoPointersMade > s.twoPointersAttempted ||
    s.threePointersMade > s.threePointersAttempted ||
    s.freeThrowsMade > s.freeThrowsAttempted
  )
}