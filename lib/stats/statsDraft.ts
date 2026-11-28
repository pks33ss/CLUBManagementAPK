// Motor de borrador de estadísticas — puro, sin React.
// Fuente de verdad: REB = Off + Def · TC = 2P + 3P · PTS = 2·2PM + 3·3PM + FTM
// Los derivados NUNCA se almacenan en el borrador: se calculan siempre.
import { computeValuationFromBreakdown } from '@/lib/stats/valuation'

export type StatDraft = {
  minutes: number
  seconds: number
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
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}

export type StatSource =
  | {
      minutes?: number | null
      seconds?: number | null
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
      twoPointersMade?: number | null
      twoPointersAttempted?: number | null
      threePointersMade?: number | null
      threePointersAttempted?: number | null
      freeThrowsMade?: number | null
      freeThrowsAttempted?: number | null
    }
  | null
  | undefined

export const STAT_DRAFT_FIELDS: (keyof StatDraft)[] = [
  'minutes',
  'seconds',
  'reboundsOff',
  'reboundsDef',
  'assists',
  'steals',
  'blocks',
  'turnovers',
  'fouls',
  'blocksAgainst',
  'foulsDrawn',
  'plusMinus',
  'twoPointersMade',
  'twoPointersAttempted',
  'threePointersMade',
  'threePointersAttempted',
  'freeThrowsMade',
  'freeThrowsAttempted',
]

export function pct(made: number, att: number): number {
  return att > 0 ? Math.round((made / att) * 1000) / 10 : 0
}

/** Semilla del borrador a partir de lo que devuelve el servidor. */
export function draftFromStats(s: StatSource): StatDraft {
  return {
    minutes: s?.minutes ?? 0,
    seconds: s?.seconds ?? 0,
    reboundsOff: s?.reboundsOff ?? 0,
    reboundsDef: s?.reboundsDef ?? 0,
    assists: s?.assists ?? 0,
    steals: s?.steals ?? 0,
    blocks: s?.blocks ?? 0,
    turnovers: s?.turnovers ?? 0,
    fouls: s?.fouls ?? 0,
    blocksAgainst: s?.blocksAgainst ?? 0,
    foulsDrawn: s?.foulsDrawn ?? 0,
    plusMinus: s?.plusMinus ?? 0,
    twoPointersMade: s?.twoPointersMade ?? 0,
    twoPointersAttempted: s?.twoPointersAttempted ?? 0,
    threePointersMade: s?.threePointersMade ?? 0,
    threePointersAttempted: s?.threePointersAttempted ?? 0,
    freeThrowsMade: s?.freeThrowsMade ?? 0,
    freeThrowsAttempted: s?.freeThrowsAttempted ?? 0,
  }
}

/**
 * Aplica un campo con las protecciones de tiros.
 * Puro: recibe el borrador actual, devuelve uno nuevo. Sin efectos.
 */
export function applyStatField(
  d: StatDraft,
  field: string,
  value: number,
): StatDraft {
  const n: StatDraft = { ...d }
  if ((STAT_DRAFT_FIELDS as string[]).includes(field)) {
    ;(n as unknown as Record<string, number>)[field] = Number.isFinite(value)
      ? value
      : 0
  }
  if (n.twoPointersMade > n.twoPointersAttempted) {
    if (field === 'twoPointersMade') n.twoPointersAttempted = n.twoPointersMade
    else n.twoPointersMade = n.twoPointersAttempted
  }
  if (n.threePointersMade > n.threePointersAttempted) {
    if (field === 'threePointersMade')
      n.threePointersAttempted = n.threePointersMade
    else n.threePointersMade = n.threePointersAttempted
  }
  if (n.freeThrowsMade > n.freeThrowsAttempted) {
    if (field === 'freeThrowsMade') n.freeThrowsAttempted = n.freeThrowsMade
    else n.freeThrowsMade = n.freeThrowsAttempted
  }
  n.seconds = Math.min(59, Math.max(0, Math.floor(n.seconds)))
  n.minutes = Math.max(0, Math.floor(n.minutes))
  return n
}

/** Aplica varios campos de golpe (p. ej. minutes + seconds). */
export function applyStatPatch(
  d: StatDraft,
  patch: Partial<StatDraft>,
): StatDraft {
  let n: StatDraft = { ...d }
  for (const [k, v] of Object.entries(patch)) {
    if (typeof v === 'number') n = applyStatField(n, k, v)
  }
  return n
}

export type StatDerived = {
  rebounds: number
  points: number
  fieldGoalsMade: number
  fieldGoalsAttempted: number
  twoPointersPct: number
  fieldGoalPct: number
  threePointPct: number
  freeThrowPct: number
  valuation: number
}

export function statDerived(d: StatDraft): StatDerived {
  const rebounds = d.reboundsOff + d.reboundsDef
  const fieldGoalsMade = d.twoPointersMade + d.threePointersMade
  const fieldGoalsAttempted = d.twoPointersAttempted + d.threePointersAttempted
  const points =
    2 * d.twoPointersMade + 3 * d.threePointersMade + d.freeThrowsMade
  return {
    rebounds,
    points,
    fieldGoalsMade,
    fieldGoalsAttempted,
    twoPointersPct: pct(d.twoPointersMade, d.twoPointersAttempted),
    fieldGoalPct: pct(fieldGoalsMade, fieldGoalsAttempted),
    threePointPct: pct(d.threePointersMade, d.threePointersAttempted),
    freeThrowPct: pct(d.freeThrowsMade, d.freeThrowsAttempted),
    valuation: computeValuationFromBreakdown({
      points,
      rebounds,
      assists: d.assists,
      steals: d.steals,
      blocks: d.blocks,
      foulsDrawn: d.foulsDrawn,
      twoPointersMade: d.twoPointersMade,
      twoPointersAttempted: d.twoPointersAttempted,
      threePointersMade: d.threePointersMade,
      threePointersAttempted: d.threePointersAttempted,
      freeThrowsMade: d.freeThrowsMade,
      freeThrowsAttempted: d.freeThrowsAttempted,
      turnovers: d.turnovers,
      blocksAgainst: d.blocksAgainst,
      fouls: d.fouls,
    }),
  }
}

/**
 * Payload para el backend: campos fuente + los cuatro totales persistidos.
 * NO enviamos porcentajes ni valoración: se calculan al leer, no se guardan.
 */
export type StatPayload = StatDraft & {
  rebounds: number
  points: number
  fieldGoalsMade: number
  fieldGoalsAttempted: number
}

export function draftToPayload(d: StatDraft): StatPayload {
  const der = statDerived(d)
  return {
    ...d,
    rebounds: der.rebounds,
    points: der.points,
    fieldGoalsMade: der.fieldGoalsMade,
    fieldGoalsAttempted: der.fieldGoalsAttempted,
  }
}

/** Superpone el borrador sobre una fila del servidor (solo para pintar). */
export function overlayDraft<T extends object>(
  base: T,
  d: StatDraft | undefined,
): T {
  if (!d) return base
  return { ...base, ...d, ...statDerived(d) }
}