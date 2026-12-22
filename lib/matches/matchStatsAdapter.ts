import type { MatchStatInput } from '@/lib/matches/aiStatsImport'

/** Forma real de las estadísticas de jugador en un partido. */
export interface MatchPlayerStatsPayload {
  minutes: number
  points: number
  rebounds: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
  fieldGoalsMade: number
  fieldGoalsAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}

/**
 * El decodificador produce el desglose completo (2P/3P/TL, rebote ofensivo y
 * defensivo, segundos). El partido guarda una versión agregada: aquí se colapsa
 * sin perder información relevante.
 */
export function toMatchPayload(s: MatchStatInput): MatchPlayerStatsPayload {
  const totalSeconds = (s.minutes ?? 0) * 60 + (s.seconds ?? 0)
  const twoPM = s.twoPointersMade ?? 0
  const twoPA = Math.max(s.twoPointersAttempted ?? 0, twoPM)
  const threePM = s.threePointersMade ?? 0
  const threePA = Math.max(s.threePointersAttempted ?? 0, threePM)
  const ftM = s.freeThrowsMade ?? 0
  const ftA = Math.max(s.freeThrowsAttempted ?? 0, ftM)

  return {
    minutes: Math.round(totalSeconds / 60),
    points: 2 * twoPM + 3 * threePM + ftM,
    rebounds: (s.reboundsOff ?? 0) + (s.reboundsDef ?? 0),
    assists: s.assists ?? 0,
    steals: s.steals ?? 0,
    blocks: s.blocks ?? 0,
    turnovers: s.turnovers ?? 0,
    fouls: s.fouls ?? 0,
    fieldGoalsMade: twoPM + threePM,
    fieldGoalsAttempted: twoPA + threePA,
    threePointersMade: threePM,
    threePointersAttempted: threePA,
    freeThrowsMade: ftM,
    freeThrowsAttempted: ftA,
  }
}

export function payloadHasData(p: MatchPlayerStatsPayload): boolean {
  return (
    p.minutes > 0 ||
    p.fieldGoalsAttempted > 0 ||
    p.freeThrowsAttempted > 0 ||
    p.rebounds > 0 ||
    p.assists > 0 ||
    p.steals > 0 ||
    p.blocks > 0 ||
    p.turnovers > 0 ||
    p.fouls > 0
  )
}