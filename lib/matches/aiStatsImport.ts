import {
  buildStats,
  derivedTotals,
  emptyStats,
  type ImportPlayer,
  type MapTarget,
} from '@/lib/rivals/importMapping'
import type { RivalPlayerStats } from '@/lib/api/rivals'
import type { ExtractedPlayer } from '@/lib/hooks/useRivalImageExtractor'

/** Fila de jugador tal y como la tiene el partido antes de importar. */
export interface MatchPlayerLite {
  id: string
  number: number
  name: string | null
}

/** Estadísticas que el editor del partido sabe guardar. */
export interface MatchStatInput {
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

export type MatchImportMode = 'update' | 'both' | 'create'

export type MatchRowStatus = 'update' | 'create' | 'skip' | 'invalid' | 'duplicate'

export interface MatchImportRow {
  key: string
  number: number
  name: string
  stats: MatchStatInput
  status: MatchRowStatus
  targetId: string | null
  targetName: string | null
  matchedBy: 'number' | 'name' | null
  lineNo: number
}

export interface MatchImportPlan {
  rows: MatchImportRow[]
  update: number
  create: number
  skip: number
  invalid: number
  duplicate: number
  total: number
  withStats: number
}

export interface MatchCommitResult {
  updated: number
  created: number
  skipped: number
  failed: number
  errors: string[]
}

export const normName = (s: string | null | undefined): string =>
  (s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')

const n = (v: number | null | undefined): number => {
  const x = Number(v)
  return Number.isFinite(x) ? x : 0
}

/** Convierte cualquier bolsa de stats (posiblemente undefined) en un input completo. */
export function normalizeStats(s: RivalPlayerStats | undefined | null): MatchStatInput {
  const base = emptyStats()
  const src: RivalPlayerStats = s ?? base
  return {
    minutes: n(src.minutes),
    seconds: n(src.seconds),
    twoPointersMade: n(src.twoPointersMade),
    twoPointersAttempted: n(src.twoPointersAttempted),
    threePointersMade: n(src.threePointersMade),
    threePointersAttempted: n(src.threePointersAttempted),
    freeThrowsMade: n(src.freeThrowsMade),
    freeThrowsAttempted: n(src.freeThrowsAttempted),
    reboundsOff: n(src.reboundsOff),
    reboundsDef: n(src.reboundsDef),
    assists: n(src.assists),
    steals: n(src.steals),
    blocks: n(src.blocks),
    turnovers: n(src.turnovers),
    fouls: n(src.fouls),
    blocksAgainst: n(src.blocksAgainst),
    foulsDrawn: n(src.foulsDrawn),
    plusMinus: n(src.plusMinus),
  }
}

/** Bolsa completa lista para `derivedTotals`, sin campos ausentes. */
export function toStatsBag(s: MatchStatInput): RivalPlayerStats {
  return { ...emptyStats(), ...s }
}

export function derivedOf(s: MatchStatInput): { points: number; rebounds: number } {
  const d = derivedTotals(toStatsBag(s))
  return { points: n(d.points), rebounds: n(d.rebounds) }
}

export function toMatchStats(
  src: ExtractedPlayer | null,
  fallback: { number: number; name: string },
  mapping: MapTarget[],
  clamp: boolean,
): MatchStatInput {
  if (!src) return normalizeStats(undefined)
  const player: ExtractedPlayer =
    src.number === fallback.number && src.name === fallback.name
      ? src
      : { ...src, number: fallback.number, name: fallback.name }
  const built: RivalPlayerStats = buildStats(player, mapping, clamp) ?? emptyStats()
  return normalizeStats(built)
}

export function hasAnyStat(s: MatchStatInput): boolean {
  return (
    s.minutes > 0 ||
    s.seconds > 0 ||
    s.twoPointersAttempted > 0 ||
    s.threePointersAttempted > 0 ||
    s.freeThrowsAttempted > 0 ||
    s.reboundsOff > 0 ||
    s.reboundsDef > 0 ||
    s.assists > 0 ||
    s.steals > 0 ||
    s.blocks > 0 ||
    s.turnovers > 0 ||
    s.fouls > 0 ||
    s.blocksAgainst > 0 ||
    s.foulsDrawn > 0 ||
    s.plusMinus !== 0
  )
}

/**
 * Empareja lo decodificado con la plantilla real del partido:
 * primero por dorsal, luego por nombre normalizado. Nunca inventa ids.
 */
export function buildMatchPlan(
  decoded: ImportPlayer[],
  roster: MatchPlayerLite[],
  mode: MatchImportMode,
): MatchImportPlan {
  const byNumber = new Map<number, MatchPlayerLite>()
  const byName = new Map<string, MatchPlayerLite>()
  for (const p of roster) {
    if (Number.isFinite(p.number) && !byNumber.has(p.number)) byNumber.set(p.number, p)
    const k = normName(p.name)
    if (k && !byName.has(k)) byName.set(k, p)
  }

  const seenNumbers = new Set<number>()
  const seenTargets = new Set<string>()
  const rows: MatchImportRow[] = []

  for (const d of decoded) {
    const number = d.number
    const name = (d.name ?? '').trim()
    const stats = normalizeStats(d.stats)

    const valid = Number.isFinite(number) && number >= 0 && number <= 999
    const dup = seenNumbers.has(number)
    if (valid) seenNumbers.add(number)

    const hitNumber = byNumber.get(number) ?? null
    const hitName =
      !hitNumber && normName(name) ? (byName.get(normName(name)) ?? null) : null
    const target = hitNumber ?? hitName
    const matchedBy: 'number' | 'name' | null = hitNumber
      ? 'number'
      : hitName
        ? 'name'
        : null

    let status: MatchRowStatus
    if (!valid) status = 'invalid'
    else if (dup) status = 'duplicate'
    else if (target) {
      if (mode === 'create') status = 'skip'
      else if (seenTargets.has(target.id)) status = 'duplicate'
      else status = 'update'
    } else {
      status = mode === 'update' ? 'skip' : 'create'
    }

    if (status === 'update' && target) seenTargets.add(target.id)

    rows.push({
      key: `${number}-${rows.length}`,
      number,
      name,
      stats,
      status,
      targetId: target?.id ?? null,
      targetName: target?.name ?? null,
      matchedBy,
      lineNo: rows.length + 1,
    })
  }

  const count = (s: MatchRowStatus) => rows.filter((r) => r.status === s).length
  const actionable = rows.filter((r) => r.status === 'update' || r.status === 'create')

  return {
    rows,
    update: count('update'),
    create: count('create'),
    skip: count('skip'),
    invalid: count('invalid'),
    duplicate: count('duplicate'),
    total: actionable.length,
    withStats: actionable.filter((r) => hasAnyStat(r.stats)).length,
  }
}

/** Ejecuta el plan contra los handlers reales del editor del partido. */
export async function commitMatchPlan(
  plan: MatchImportPlan,
  handlers: {
    onSaveStats: (playerId: string, stats: MatchStatInput) => Promise<void>
    onCreatePlayers?: (rows: { number: number; name: string }[]) => Promise<MatchPlayerLite[]>
  },
  onProgress?: (done: number, total: number, label: string) => void,
): Promise<MatchCommitResult> {
  const result: MatchCommitResult = {
    updated: 0,
    created: 0,
    skipped: plan.skip + plan.invalid + plan.duplicate,
    failed: 0,
    errors: [],
  }

  const creates = plan.rows.filter((r) => r.status === 'create')
  const updates = plan.rows.filter((r) => r.status === 'update')
  const total = creates.length + updates.length
  let done = 0

  const tick = (label: string) => {
    done += 1
    onProgress?.(done, total, label)
  }

  const errText = (err: any, fallback: string): string => {
    const msg = err?.response?.data?.message ?? err?.message ?? fallback
    return Array.isArray(msg) ? msg.join(', ') : String(msg)
  }

  if (creates.length > 0) {
    if (!handlers.onCreatePlayers) {
      result.skipped += creates.length
      result.errors.push(
        'Este partido no admite crear jugadores desde la importación: se omitieron los nuevos.',
      )
      for (const r of creates) tick(`#${r.number}`)
    } else {
      try {
        onProgress?.(done, total, `Creando ${creates.length} jugadores…`)
        const created = await handlers.onCreatePlayers(
          creates.map((r) => ({ number: r.number, name: r.name })),
        )
        const createdByNumber = new Map<number, MatchPlayerLite>()
        for (const c of created) createdByNumber.set(c.number, c)

        for (const r of creates) {
          const target = createdByNumber.get(r.number)
          if (!target) {
            result.failed += 1
            result.errors.push(`#${r.number} ${r.name}: no se pudo crear.`)
            tick(`#${r.number}`)
            continue
          }
          try {
            await handlers.onSaveStats(target.id, r.stats)
            result.created += 1
          } catch (err: any) {
            result.failed += 1
            result.errors.push(`#${r.number} ${r.name}: ${errText(err, 'error al guardar')}`)
          }
          tick(`#${r.number}`)
        }
      } catch (err: any) {
        result.failed += creates.length
        result.errors.push(errText(err, 'No se pudieron crear los jugadores.'))
        for (const r of creates) tick(`#${r.number}`)
      }
    }
  }

  for (const r of updates) {
    if (!r.targetId) {
      result.skipped += 1
      tick(`#${r.number}`)
      continue
    }
    try {
      await handlers.onSaveStats(r.targetId, r.stats)
      result.updated += 1
    } catch (err: any) {
      result.failed += 1
      result.errors.push(`#${r.number} ${r.name}: ${errText(err, 'error al guardar')}`)
    }
    tick(`#${r.number} ${r.name}`)
  }

  return result
}

export function statsToCsv(rows: MatchImportRow[]): string {
  const head = [
    'number', 'name', 'match', 'MIN', '2PM', '2PA', '3PM', '3PA', 'FTM', 'FTA',
    'REB_OFF', 'REB_DEF', 'AST', 'STL', 'BLK', 'TO', 'FOULS', 'BLK_AG', 'FOULS_DRAWN', 'PM',
  ]
  const lines = [head.join(',')]
  for (const r of rows) {
    const s = r.stats
    lines.push(
      [
        r.number,
        `"${r.name.replace(/"/g, '""')}"`,
        r.status,
        `${s.minutes}:${String(s.seconds).padStart(2, '0')}`,
        s.twoPointersMade, s.twoPointersAttempted,
        s.threePointersMade, s.threePointersAttempted,
        s.freeThrowsMade, s.freeThrowsAttempted,
        s.reboundsOff, s.reboundsDef,
        s.assists, s.steals, s.blocks, s.turnovers,
        s.fouls, s.blocksAgainst, s.foulsDrawn, s.plusMinus,
      ].join(','),
    )
  }
  return `\uFEFF${lines.join('\n')}`
}