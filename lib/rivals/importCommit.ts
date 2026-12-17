import { invalidateCache } from '@/lib/api'
import {
  rivalsApi,
  type RivalPlayerStats,
  type RivalSession,
  type RivalSide,
} from '@/lib/api/rivals'
import { emptyStats, type ImportPlayer } from '@/lib/rivals/importMapping'

export type ImportMode = 'add' | 'upsert' | 'replace'

export interface ImportOutcome {
  side: RivalSide
  created: number
  updated: number
  skipped: number
  deleted: number
  statsWritten: number
  requested: number
  landed: number
}

export interface ImportPlan {
  create: number
  update: number
  skip: number
  delete: number
  stats: number
  total: number
}

export interface CommitResult {
  outcome: ImportOutcome
  session: RivalSession
}

function statPayload(s: RivalPlayerStats) {
  return {
    minutes: s.minutes ?? 0,
    seconds: s.seconds ?? 0,
    reboundsOff: s.reboundsOff,
    reboundsDef: s.reboundsDef,
    assists: s.assists,
    steals: s.steals,
    blocks: s.blocks,
    turnovers: s.turnovers,
    fouls: s.fouls,
    blocksAgainst: s.blocksAgainst,
    foulsDrawn: s.foulsDrawn,
    plusMinus: s.plusMinus ?? 0,
    twoPointersMade: s.twoPointersMade,
    twoPointersAttempted: s.twoPointersAttempted,
    threePointersMade: s.threePointersMade,
    threePointersAttempted: s.threePointersAttempted,
    freeThrowsMade: s.freeThrowsMade,
    freeThrowsAttempted: s.freeThrowsAttempted,
  }
}

/**
 * El backend lee las estadísticas en el nivel superior de la fila
 * (`statsData(raw)`), no dentro de `raw.stats`.
 */
function flatRow(
  player: ImportPlayer,
  side: RivalSide,
  fallback?: RivalPlayerStats | null,
) {
  const base: Record<string, unknown> = {
    side,
    number: player.number,
    name: player.name.trim() || undefined,
  }
  const source = player.stats ?? fallback ?? null
  if (!source) return base
  return { ...base, ...statPayload(source) }
}

export function planImport(
  players: ImportPlayer[],
  existingNumbers: number[],
  mode: ImportMode,
): ImportPlan {
  const taken = new Set(existingNumbers)
  let create = 0
  let update = 0
  let skip = 0
  let stats = 0

  for (const p of players) {
    const exists = taken.has(p.number)
    if (mode === 'add' && exists) {
      skip += 1
      continue
    }
    if (exists && mode === 'upsert') update += 1
    else create += 1
    if (p.stats) stats += 1
  }

  return {
    create,
    update,
    skip,
    delete: mode === 'replace' ? taken.size : 0,
    stats,
    total: create + update,
  }
}

/**
 * Escribe plantilla + estadísticas en una sola operación upsert.
 * Verifica contra el servidor y devuelve la sesión ya refrescada.
 */
export async function commitImport(opts: {
  sessionId: string
  side: RivalSide
  players: ImportPlayer[]
  mode: ImportMode
  opponentName?: string
}): Promise<CommitResult> {
  const { sessionId, side, players, mode } = opts

  invalidateCache('/rivals')
  const before = await rivalsApi.getSession(sessionId)
  if (!before) throw new Error('SESSION_NOT_FOUND')

  const existing = (before.players ?? []).filter((p) => p.side === side)
  const existingByNumber = new Map<number, RivalPlayerStats | null>()
  for (const p of existing) existingByNumber.set(p.number, p.stats ?? null)

  let deleted = 0
  if (mode === 'replace' && existing.length > 0) {
    for (const p of existing) {
      await rivalsApi.deletePlayer(p.id)
      deleted += 1
    }
    existingByNumber.clear()
  }

  const rows: Record<string, unknown>[] = []
  let created = 0
  let updated = 0
  let skipped = 0
  let statsWritten = 0

  for (const p of players) {
    const exists = existingByNumber.has(p.number)
    if (mode === 'add' && exists) {
      skipped += 1
      continue
    }
    if (exists) updated += 1
    else created += 1
    if (p.stats) statsWritten += 1
    rows.push(flatRow(p, side, existingByNumber.get(p.number)))
  }

  if (rows.length > 0) {
    await rivalsApi.importRows(sessionId, rows)
  }

  const wantedName = opts.opponentName?.trim()
  if (wantedName && !before.opponentName) {
    await rivalsApi.updateSession(sessionId, { opponentName: wantedName })
  }

  invalidateCache('/rivals')
  const session = await rivalsApi.getSession(sessionId)
  if (!session) throw new Error('SESSION_NOT_FOUND')

  const landedNumbers = new Set(
    (session.players ?? []).filter((p) => p.side === side).map((p) => p.number),
  )
  const landed = players.filter((p) => landedNumbers.has(p.number)).length

  return {
    outcome: {
      side,
      created,
      updated,
      skipped,
      deleted,
      statsWritten,
      requested: players.length,
      landed,
    },
    session,
  }
}

export function statsOf(player: ImportPlayer): RivalPlayerStats {
  return player.stats ?? emptyStats()
}