// frontend-web/app/[locale]/teams/[id]/stats/_components/BasketballTeamStatsTab.tsx

'use client'

import { Link } from '@/navigation'
import { useRouter } from '@/navigation'
import { useTranslations } from 'next-intl'
import { Card, CardBody } from '@/components/ui'
import MetricSelect from '@/components/MetricSelect'
import TrendChart from '@/components/TrendChart'
import ColumnSettingsModal from '@/components/ColumnSettingsModal'
import { useColumnPreferences, type ColumnDef } from '@/lib/hooks/useColumnPreferences'
import { fmtPlusMinus } from '@/lib/stats/valuation'
import { computeValuationFromBreakdown } from '@/lib/stats/valuation'
import type {
  BasketballTeamStats,
  BasketballTeamStatsPlayer,
  AvailableTrendMetric,
} from '@/lib/api/teams'
import type { MatchResult } from '@/lib/api/matches'
import { useState, useMemo } from 'react'
import { Select } from '@/components/ui'
import SortableTh from '@/components/ui/SortableTh'
import { useTableSort, type SortableColumn } from '@/hooks/useTableSort'

interface Props {
  teamId: string
  data: BasketballTeamStats
  visibleMetrics: string[]
  availableTrendMetrics: AvailableTrendMetric[]
  trendMetric: string
  onTrendMetricChange: (next: string) => void
  isTrainingMode?: boolean 
}

function ResultPill({
  result,
  isTraining = false,
}: {
  result: MatchResult
  isTraining?: boolean
}) {
  const base =
    'inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-bold'
  if (isTraining)
    return (
      <span className={`${base} bg-brand-primary/20 text-brand-primary`}>T</span>
    )
  if (result === 'WIN')
    return <span className={`${base} bg-success/20 text-success`}>W</span>
  if (result === 'LOSS')
    return <span className={`${base} bg-danger/20 text-danger`}>L</span>
  if (result === 'DRAW')
    return <span className={`${base} bg-warning/20 text-warning`}>D</span>
  return (
    <span className={`${base} bg-surface-elevated text-text-muted`}>—</span>
  )
}


function fmtMinutes(minutes: number, seconds?: number): string {
  const totalSecs = minutes * 60 + (seconds ?? 0)
  const m = Math.floor(totalSecs / 60)
  const s = Math.round(totalSecs % 60) // ← Redondear a entero
  return `${m}:${String(s).padStart(2, '0')}`
}

// ⚠️ VAL recalculado SIEMPRE en frontend con la fórmula corregida.
// El `valuation` del backend resta los triples dos veces (fix pendiente).
function calcVal(p: BasketballTeamStatsPlayer): number {
  return computeValuationFromBreakdown({
    points: p.points,
    rebounds: p.rebounds,
    assists: p.assists,
    steals: p.steals,
    blocks: p.blocks,
    foulsDrawn: p.foulsDrawn,
    twoPointersMade: p.twoPointersMade ?? 0,
    twoPointersAttempted: p.twoPointersAttempted ?? 0,
    threePointersMade: p.threePointersMade ?? 0,
    threePointersAttempted: p.threePointersAttempted ?? 0,
    freeThrowsMade: p.freeThrowsMade ?? 0,
    freeThrowsAttempted: p.freeThrowsAttempted ?? 0,
    turnovers: p.turnovers,
    blocksAgainst: p.blocksAgainst,
    fouls: p.fouls,
  })
}



export default function BasketballTeamStatsTab({
  teamId,
  data,
  visibleMetrics,
  availableTrendMetrics,
  trendMetric,
  onTrendMetricChange,
  isTrainingMode = false, 
}: Props) {
  const t = useTranslations('Stats')
  const { summary, players, trend } = data
  const show = (key: string) => visibleMetrics.includes(key)

  const basketballSortColumns: SortableColumn<BasketballTeamStatsPlayer>[] = useMemo(() => [
  { key: 'PLAYER', type: 'string', accessor: (r) => `${r.name} ${r.lastName}` },
  { key: 'MATCHES', type: 'number', accessor: (r) => r.matches },
  { key: 'MINUTES', type: 'duration', accessor: (r) => (r.minutes ?? 0) * 60 + (r.seconds ?? 0) },
  { key: 'MINUTES_PER_MATCH_PLAYER', type: 'number', accessor: (r) => r.matches > 0 ? ((r.minutes ?? 0) * 60 + (r.seconds ?? 0)) / r.matches : 0 },
  { key: 'POINTS_PLAYER', type: 'number', accessor: (r) => r.points },
  { key: 'POINTS_PER_MATCH_PLAYER', type: 'number', accessor: (r) => r.matches > 0 ? r.points / r.matches : 0 },
  { key: 'TWO_P', type: 'number', accessor: (r) => r.twoPointersMade ?? 0 },
  { key: 'TP_PCT', type: 'number', accessor: (r) => r.threePointersAttempted > 0 ? (r.threePointersMade / r.threePointersAttempted) * 100 : 0 },
  { key: 'FT_PCT', type: 'number', accessor: (r) => r.freeThrowsAttempted > 0 ? (r.freeThrowsMade / r.freeThrowsAttempted) * 100 : 0 },
  { key: 'FG_PCT', type: 'number', accessor: (r) => r.fieldGoalsAttempted > 0 ? (r.fieldGoalsMade / r.fieldGoalsAttempted) * 100 : 0 },
  { key: 'REBOUNDS_DEF', type: 'number', accessor: (r) => r.reboundsDef ?? 0 },
  { key: 'REBOUNDS_OFF', type: 'number', accessor: (r) => r.reboundsOff ?? 0 },
  { key: 'REBOUNDS', type: 'number', accessor: (r) => r.rebounds },
  { key: 'ASSISTS', type: 'number', accessor: (r) => r.assists },
  { key: 'STEALS', type: 'number', accessor: (r) => r.steals },
  { key: 'TURNOVERS', type: 'number', defaultDirection: 'asc', accessor: (r) => r.turnovers },
  { key: 'BLOCKS', type: 'number', accessor: (r) => r.blocks },
  { key: 'BLOCKS_AGAINST', type: 'number', defaultDirection: 'asc', accessor: (r) => r.blocksAgainst },
  { key: 'FOULS', type: 'number', defaultDirection: 'asc', accessor: (r) => r.fouls },
  { key: 'FOULS_DRAWN', type: 'number', accessor: (r) => r.foulsDrawn },
  { key: 'VALUATION', type: 'number', accessor: (r) => calcVal(r) },
  { key: 'PLUS_MINUS', type: 'number', accessor: (r) => r.plusMinus ?? 0 },
], [])

  const {
  sortedRows: sortedPlayers,
  sortKey,
  direction,
  toggleSort,
} = useTableSort(players, basketballSortColumns)

  const showWins = show('WINS')
  const showLosses = show('LOSSES')
  const showDraws = show('DRAWS')
  const showWLD = showWins || showLosses || showDraws

  const show2PMade = show('TWO_POINTERS_MADE')
  const show2PAttempted = show('TWO_POINTERS_ATTEMPTED')
  const show2PPct = show('TWO_POINTERS_PCT')
  const show2P = show2PMade || show2PAttempted || show2PPct

  const [groupBy, setGroupBy] = useState<'month' | 'match'>('match')
  const [showColumnSettings, setShowColumnSettings] = useState(false)
  const [showSummarySettings, setShowSummarySettings] = useState(false)



    // ── NUEVO: selector Totales / Por partido ──
  const [viewMode, setViewMode] = useState<'total' | 'perMatch'>('total')
  // Helper: divide un valor por el nº de partidos si viewMode = 'perMatch'
  const perMatch = (value: number, matches: number) =>
    viewMode === 'perMatch' && matches > 0 ? value / matches : value

  // Helper: recalcula % con valores ya divididos
  const pct = (made: number, att: number) =>
    att > 0 ? Math.round((made / att) * 1000) / 10 : 0

  // ── DEFINICIÓN DE COLUMNAS PARA LA TABLA ──
  const availableColumns: ColumnDef[] = useMemo(() => {
    const cols: ColumnDef[] = [
      { key: 'PLAYER', label: t('metrics.player'), isRequired: true }
    ]
    if (show('MATCHES')) cols.push({ key: 'MATCHES', label: t('metrics.pj') })
if (showWLD) cols.push({ key: 'WLD', label: t('metrics.wld') })
if (show('AVAILABILITY')) cols.push({ key: 'AVAILABILITY', label: t('metrics.availability') })
if (show('WIN_RATE')) cols.push({ key: 'WIN_RATE', label: t('metrics.winRateShort') })
if (show('MINUTES')) cols.push({ key: 'MINUTES', label: t('metrics.minTotal') }) // ← "Min Totales"
if (show('MINUTES_PER_MATCH_PLAYER')) cols.push({ key: 'MINUTES_PER_MATCH_PLAYER', label: t('metrics.minPerMatch') })
if (show('POINTS_PLAYER')) cols.push({ key: 'POINTS_PLAYER', label: t('metrics.ptsTotal') }) // ← "Ptos Totales"
if (show('POINTS_PER_MATCH_PLAYER')) cols.push({ key: 'POINTS_PER_MATCH_PLAYER', label: t('metrics.ptsPerMatch') })
  if (show2P) cols.push({ key: 'TWO_P', label: t('metrics.twoP') })
if (show('TP_PCT')) cols.push({ key: 'TP_PCT', label: t('metrics.threeP') })
if (show('FT_PCT')) cols.push({ key: 'FT_PCT', label: t('metrics.tl') })
if (show('FG_PCT')) cols.push({ key: 'FG_PCT', label: t('metrics.tc') })
if (show('REBOUNDS_DEF')) cols.push({ key: 'REBOUNDS_DEF', label: t('metrics.rebDef') })
if (show('REBOUNDS_OFF')) cols.push({ key: 'REBOUNDS_OFF', label: t('metrics.rebOff') })
if (show('REBOUNDS')) cols.push({ key: 'REBOUNDS', label: t('metrics.reb') })
if (show('ASSISTS')) cols.push({ key: 'ASSISTS', label: t('metrics.ast') })
if (show('STEALS')) cols.push({ key: 'STEALS', label: t('metrics.rob') })
if (show('TURNOVERS')) cols.push({ key: 'TURNOVERS', label: t('metrics.turnovers') })
if (show('BLOCKS')) cols.push({ key: 'BLOCKS', label: t('metrics.tap') })
if (show('BLOCKS_AGAINST')) cols.push({ key: 'BLOCKS_AGAINST', label: t('metrics.tapAgainst') })
if (show('FOULS')) cols.push({ key: 'FOULS', label: t('metrics.fouls') })
if (show('FOULS_DRAWN')) cols.push({ key: 'FOULS_DRAWN', label: t('metrics.foulsDrawn') })
if (show('VALUATION')) cols.push({ key: 'VALUATION', label: t('metrics.valuation') })
if (show('PLUS_MINUS')) cols.push({ key: 'PLUS_MINUS', label: t('metrics.plusMinus') })
return cols
  }, [show, showWLD, show2P, t])

  // ── DEFINICIÓN DE MÉTRICAS DEL RESUMEN ──
  const summaryColumns: ColumnDef[] = useMemo(() => {
    const cols: ColumnDef[] = []

    if (show('MATCHES')) cols.push({ key: 'MATCHES', label: t('metrics.pj') })
if (showWLD) cols.push({ key: 'WLD', label: t('metrics.wld') })
if (show('AVAILABILITY')) cols.push({ key: 'AVAILABILITY', label: t('metrics.availability') })
if (show('WIN_RATE')) cols.push({ key: 'WIN_RATE', label: t('metrics.winRateShort') })
if (show('MINUTES')) cols.push({ key: 'MINUTES', label: t('metrics.minTotal') })
if (show('MINUTES_PER_MATCH_PLAYER')) cols.push({ key: 'MINUTES_PER_MATCH_PLAYER', label: t('metrics.minPerMatch') })
if (show('POINTS_PLAYER')) cols.push({ key: 'POINTS_PLAYER', label: t('metrics.ptsTotal') })
if (show('POINTS_PER_MATCH_PLAYER')) cols.push({ key: 'POINTS_PER_MATCH_PLAYER', label: t('metrics.ptsPerMatch') })
if (show2P) cols.push({ key: 'TWO_P', label: t('metrics.twoP') })
if (show('TP_PCT')) cols.push({ key: 'TP_PCT', label: t('metrics.threeP') })
if (show('FT_PCT')) cols.push({ key: 'FT_PCT', label: t('metrics.tl') })
if (show('FG_PCT')) cols.push({ key: 'FG_PCT', label: t('metrics.tc') })
if (show('REBOUNDS_DEF')) cols.push({ key: 'REBOUNDS_DEF', label: t('metrics.rebDef') })
if (show('REBOUNDS_OFF')) cols.push({ key: 'REBOUNDS_OFF', label: t('metrics.rebOff') })
if (show('REBOUNDS')) cols.push({ key: 'REBOUNDS', label: t('metrics.reb') })
if (show('ASSISTS')) cols.push({ key: 'ASSISTS', label: t('metrics.ast') })
if (show('STEALS')) cols.push({ key: 'STEALS', label: t('metrics.rob') })
if (show('TURNOVERS')) cols.push({ key: 'TURNOVERS', label: t('metrics.turnovers') })
if (show('BLOCKS')) cols.push({ key: 'BLOCKS', label: t('metrics.tap') })
if (show('BLOCKS_AGAINST')) cols.push({ key: 'BLOCKS_AGAINST', label: t('metrics.tapAgainst') })
if (show('FOULS')) cols.push({ key: 'FOULS', label: t('metrics.fouls') })
if (show('FOULS_DRAWN')) cols.push({ key: 'FOULS_DRAWN', label: t('metrics.foulsDrawn') })
if (show('VALUATION')) cols.push({ key: 'VALUATION', label: t('metrics.valuation') })
if (show('PLUS_MINUS')) cols.push({ key: 'PLUS_MINUS', label: t('metrics.plusMinus') })
return cols
  }, [show, show2P, isTrainingMode, t])

  const { hiddenColumns, toggleColumn, resetColumns, isVisible } = useColumnPreferences('team-stats-basketball-players', availableColumns)
  const summaryPrefs = useColumnPreferences('team-stats-basketball-summary', summaryColumns)

    // En entrenamiento no hay rival: sus métricas no deben poder elegirse.
  const trendOptions = availableTrendMetrics
    .filter(
      (m) =>
        !isTrainingMode ||
        (m.key !== 'opponentPoints' && m.key !== 'opponentPointsPerMatch'),
    )
    .map((m) => ({
      value: m.key,
      label: m.label,
    }))
  const appliedTrend = availableTrendMetrics.find((m) => m.key === trendMetric)
  const isTrendUnavailable =
    trend.series === null && trend.requestedMetric !== null

  // ── CÁLCULO DE TOTALES ──
  const totals = useMemo(() => {
  const acc = {
  minutes: 0,
  seconds: 0,
  points: 0,
  rebounds: 0,
  reboundsOff: 0,
  reboundsDef: 0,
  assists: 0,
    steals: 0,
    blocks: 0,
    blocksAgainst: 0,
    turnovers: 0,
    fouls: 0,
    foulsDrawn: 0,
    plusMinus: 0,
    twoPointersMade: 0,
    twoPointersAttempted: 0,
    fieldGoalsMade: 0,
    fieldGoalsAttempted: 0,
    threePointersMade: 0,
    threePointersAttempted: 0,
    freeThrowsMade: 0,
    freeThrowsAttempted: 0,
    valuation: 0,
  }
  for (const p of players) {
     acc.minutes += Math.round(p.minutes ?? 0) // ← Redondear
    acc.seconds += Math.round(p.seconds ?? 0) // ← Redondear
    acc.points += Math.round(p.points)
      acc.rebounds += p.rebounds
  acc.reboundsOff += p.reboundsOff ?? 0
  acc.reboundsDef += p.reboundsDef ?? 0
  acc.assists += p.assists
    acc.steals += p.steals
    acc.blocks += p.blocks
    acc.blocksAgainst += p.blocksAgainst
    acc.turnovers += p.turnovers
    acc.fouls += p.fouls
    acc.foulsDrawn += p.foulsDrawn
    acc.plusMinus += p.plusMinus ?? 0
    acc.twoPointersMade += p.twoPointersMade || 0
    acc.twoPointersAttempted += p.twoPointersAttempted || 0
    acc.fieldGoalsMade += p.fieldGoalsMade
    acc.fieldGoalsAttempted += p.fieldGoalsAttempted
    acc.threePointersMade += p.threePointersMade
    acc.threePointersAttempted += p.threePointersAttempted
    acc.freeThrowsMade += p.freeThrowsMade
    acc.freeThrowsAttempted += p.freeThrowsAttempted
    acc.valuation += p.valuation
  }
  acc.minutes += Math.floor(acc.seconds / 60)
  acc.seconds = acc.seconds % 60
  
  // Helper local para calcular porcentajes
  const pct = (made: number, att: number) =>
    att > 0 ? Math.round((made / att) * 1000) / 10 : 0
  
    return {
    ...acc,
    reboundsOff: acc.reboundsOff,
    reboundsDef: acc.reboundsDef,
    twoPointersPct: pct(acc.twoPointersMade, acc.twoPointersAttempted),
    fieldGoalPct: pct(acc.fieldGoalsMade, acc.fieldGoalsAttempted),
    threePointPct: pct(acc.threePointersMade, acc.threePointersAttempted),
    freeThrowPct: pct(acc.freeThrowsMade, acc.freeThrowsAttempted),
  }
}, [players])

// ── RENDIMIENTO POR RIVAL (derivado de trend.byMatch, ya filtrado por el backend) ──
const byOpponent = useMemo(() => {
  if (isTrainingMode) return []
  type Row = {
    opponent: string
    matches: number
    wins: number
    losses: number
    draws: number
    points: number
    opponentPoints: number
    rebounds: number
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
    valuation: number
    twoPointersMade: number
    twoPointersAttempted: number
    fieldGoalsMade: number
    fieldGoalsAttempted: number
    threePointersMade: number
    threePointersAttempted: number
    freeThrowsMade: number
    freeThrowsAttempted: number
  }
  const map = new Map<string, Row>()
  for (const m of trend.byMatch ?? []) {
    const name = (m.opponent ?? '').trim() || '—'
    if (name === 'Entrenamiento' || (m as any).isTraining) continue
    const cur =
      map.get(name) ??
      {
        opponent: name,
        matches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        points: 0,
        opponentPoints: 0,
        rebounds: 0,
        reboundsOff: 0,
        reboundsDef: 0,
        assists: 0,
        steals: 0,
        blocks: 0,
        turnovers: 0,
        fouls: 0,
        blocksAgainst: 0,
        foulsDrawn: 0,
        plusMinus: 0,
        valuation: 0,
        twoPointersMade: 0,
        twoPointersAttempted: 0,
        fieldGoalsMade: 0,
        fieldGoalsAttempted: 0,
        threePointersMade: 0,
        threePointersAttempted: 0,
        freeThrowsMade: 0,
        freeThrowsAttempted: 0,
      }
    const played = m.matchesPlayed ?? 1
    cur.matches += played
    cur.wins += m.wins ?? 0
    cur.losses += m.losses ?? 0
    cur.draws += Math.max(0, played - (m.wins ?? 0) - (m.losses ?? 0))
    cur.points += m.points ?? 0
    cur.opponentPoints += m.opponentPoints ?? 0
    cur.rebounds += m.rebounds ?? 0
    cur.reboundsOff += m.reboundsOff ?? 0
    cur.reboundsDef += m.reboundsDef ?? 0
    cur.assists += m.assists ?? 0
    cur.steals += m.steals ?? 0
    cur.blocks += m.blocks ?? 0
    cur.turnovers += m.turnovers ?? 0
    cur.fouls += m.fouls ?? 0
    cur.blocksAgainst += m.blocksAgainst ?? 0
    cur.foulsDrawn += m.foulsDrawn ?? 0
    cur.plusMinus += m.plusMinus ?? 0
    cur.valuation += m.valuation ?? 0
    cur.twoPointersMade += m.twoPointersMade ?? 0
    cur.twoPointersAttempted += m.twoPointersAttempted ?? 0
    cur.fieldGoalsMade += m.fieldGoalsMade ?? 0
    cur.fieldGoalsAttempted += m.fieldGoalsAttempted ?? 0
    cur.threePointersMade += m.threePointersMade ?? 0
    cur.threePointersAttempted += m.threePointersAttempted ?? 0
    cur.freeThrowsMade += m.freeThrowsMade ?? 0
    cur.freeThrowsAttempted += m.freeThrowsAttempted ?? 0
    map.set(name, cur)
  }
  return [...map.values()].sort(
    (a, b) => b.matches - a.matches || b.points - a.points,
  )
}, [trend.byMatch, isTrainingMode])

  return (
    <div className="space-y-6">
      {/* ─── Resumen ─── */}
      <Card>
        <CardBody>
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <h2 className="text-xl font-semibold text-text-primary">
              {t('summaryTitleBasketball')}
            </h2>
            <button
              type="button"
              onClick={() => setShowSummarySettings(true)}
              className="text-text-muted hover:text-brand-primary transition p-1 rounded hover:bg-surface-elevated"
              title="Configurar métricas del resumen"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/>
                <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/>
                <path d="M12 2v2"/>
                <path d="M12 22v-2"/>
                <path d="m17 20.66-1-1.73"/>
                <path d="M11 10.27 7 3.34"/>
                <path d="m20.66 17-1.73-1"/>
                <path d="m3.34 7 1.73 1"/>
                <path d="M14 12h8"/>
                <path d="M2 12h2"/>
                <path d="m20.66 7-1.73 1"/>
                <path d="m3.34 17 1.73-1"/>
                <path d="m17 3.34-1 1.73"/>
                <path d="m11 13.73-4 6.93"/>
              </svg>
            </button>
          </div>

          {summary.matches === 0 ? (
            <p className="text-center text-text-muted py-4">
              {t('noFinishedMatches')}
            </p>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {summaryPrefs.isVisible('MATCHES') && show('MATCHES') && (
                <StatBox
                  label={t('labels.matches')}
                  value={`${summary.matches ?? '—'}`}
                  hint={
                    showWLD
                      ? `${showWins ? summary.wins : '-'}W · ${
                          showLosses ? summary.losses : '-'
                        }L${showDraws && (summary.draws ?? 0) > 0 ? ` · ${summary.draws}D` : ''}`
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('WIN_RATE') && show('WIN_RATE') && (
                <StatBox
                  label={t('labels.winRate')}
                  value={`${summary.winRate ?? '—'}%`}
                  hintColor={
                    (summary.winRate ?? 0) >= 50
                      ? 'text-success'
                      : 'text-danger'
                  }
                />
              )}
              {summaryPrefs.isVisible('POINTS_PER_MATCH') && show('POINTS_PER_MATCH') && (
                <StatBox
                  label={t('labels.pointsPerMatch')}
                  value={`${summary.pointsPerMatch ?? '—'}`}
                  hint={
                    show('POINTS')
                      ? t('labels.pointsTotal', { n: summary.points })
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('OPPONENT_POINTS_PER_MATCH') && !isTrainingMode && show('OPPONENT_POINTS_PER_MATCH') && (
                <StatBox
                  label={t('labels.opponentPointsPerMatch')}
                  value={`${summary.opponentPointsPerMatch ?? '—'}`}
                  hint={
                    show('OPPONENT_POINTS')
                      ? t('labels.pointsTotal', {
                          n: summary.opponentPoints,
                        })
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('MINUTES_PER_MATCH') && show('MINUTES_PER_MATCH') && (
                <StatBox
                  label={t('labels.minutesPerMatch')}
                  value={`${summary.minutesPerMatch ?? '—'}`}
                  hint={
                    show('TOTAL_MINUTES')
                      ? t('labels.minutesTotal', {
                          n: summary.totalMinutes,
                        })
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('REBOUNDS') && show('REBOUNDS') && (
                <StatBox label={t('labels.rebounds')} value={`${summary.rebounds}`} />
              )}
              {summaryPrefs.isVisible('ASSISTS') && show('ASSISTS') && (
                <StatBox label={t('labels.assists')} value={`${summary.assists}`} />
              )}
              {summaryPrefs.isVisible('STEALS') && show('STEALS') && (
                <StatBox label={t('labels.steals')} value={`${summary.steals}`} />
              )}
              {summaryPrefs.isVisible('BLOCKS') && show('BLOCKS') && (
                <StatBox label={t('labels.blocks')} value={`${summary.blocks}`} />
              )}
              {summaryPrefs.isVisible('BLOCKS_AGAINST') && show('BLOCKS_AGAINST') && (
                <StatBox
                  label={t('labels.blocksAgainst')}
                  value={`${summary.blocksAgainst}`}
                />
              )}
              {summaryPrefs.isVisible('TURNOVERS') && show('TURNOVERS') && (
                <StatBox label={t('labels.turnovers')} value={`${summary.turnovers}`} />
              )}
              {summaryPrefs.isVisible('FOULS') && show('FOULS') && (
                <StatBox label={t('labels.fouls')} value={`${summary.fouls}`} />
              )}
              {summaryPrefs.isVisible('FOULS_DRAWN') && show('FOULS_DRAWN') && (
                <StatBox
                  label={t('labels.foulsDrawn')}
                  value={`${summary.foulsDrawn}`}
                />
              )}
              {summaryPrefs.isVisible('VALUATION') && show('VALUATION') && (
           <StatBox
            label={t('labels.valuation')}
             value={`${totals.valuation}`}
         hintColor={
      totals.valuation > 0
        ? 'text-success'
        : totals.valuation < 0
        ? 'text-danger'
        : 'text-text-muted'
                     }
          />
          )}
              {summaryPrefs.isVisible('PLUS_MINUS') && show('PLUS_MINUS') && (
                <StatBox
                  label={t('labels.plusMinus')}
                  value={fmtPlusMinus(summary.plusMinus)}
                  hintColor={
                    summary.plusMinus > 0
                      ? 'text-success'
                      : summary.plusMinus < 0
                      ? 'text-danger'
                      : 'text-text-muted'
                  }
                />
              )}
              {summaryPrefs.isVisible('TWO_P') && show2P && (
                <StatBox
                  label={t('labels.twoPointPct')}
                  value={`${summary.twoPointersPct ?? 0}%`}
                  hint={
                    show2PMade && show2PAttempted
                      ? `${summary.twoPointersMade ?? 0}/${summary.twoPointersAttempted ?? 0}`
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('FG_PCT') && show('FG_PCT') && (
                <StatBox
                  label={t('labels.fieldGoalPct')}
                  value={`${summary.fieldGoalPct}%`}
                  hint={
                    show('FG_MADE') && show('FG_ATTEMPTED')
                      ? `${summary.fieldGoalsMade}/${summary.fieldGoalsAttempted}`
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('TP_PCT') && show('TP_PCT') && (
                <StatBox
                  label={t('labels.threePointPct')}
                  value={`${summary.threePointPct}%`}
                  hint={
                    show('TP_MADE') && show('TP_ATTEMPTED')
                      ? `${summary.threePointersMade}/${summary.threePointersAttempted}`
                      : undefined
                  }
                />
              )}
              {summaryPrefs.isVisible('FT_PCT') && show('FT_PCT') && (
                <StatBox
                  label={t('labels.freeThrowPct')}
                  value={`${summary.freeThrowPct}%`}
                  hint={
                    show('FT_MADE') && show('FT_ATTEMPTED')
                      ? `${summary.freeThrowsMade}/${summary.freeThrowsAttempted}`
                      : undefined
                  }
                />
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {/* ─── Trend configurable ─── */}
      {(trend.byMonth.length > 0 || (trend.byMatch?.length ?? 0) > 0) && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
              <h3 className="text-lg font-semibold text-text-primary">
                {t('trendTitle')}
              </h3>
              <div className="flex items-center gap-3">
                {trendOptions.length > 0 && (
                  <MetricSelect
                    label={t('trendMetric')}
                    options={trendOptions}
                    value={trendMetric}
                    onChange={onTrendMetricChange}
                  />
                )}
                <div className="flex items-center gap-2">
                  <label className="text-xs text-text-muted font-medium">
                    {t('trendGroupBy')}
                  </label>
                  <select
                    value={groupBy}
                    onChange={(e) =>
                      setGroupBy(e.target.value as 'month' | 'match')
                    }
                    className="px-2 py-1 text-xs bg-surface-elevated border border-border-subtle text-text-primary rounded"
                  >
                    <option value="match">{t('trendGroupByMatch')}</option>
                    <option value="month">{t('trendGroupByMonth')}</option>
                  </select>
                </div>
              </div>
            </div>

            {isTrendUnavailable ? (
              <p className="text-sm text-text-muted py-6 text-center">
                {t('trendUnavailable')}
              </p>
            ) : (
              (() => {
                const metricKey = trendMetric || 'winRate'
                const applyFromMatch = (m: any): number => {
                  switch (metricKey) {
                    case 'winRate': return m.winRate ?? 0
                    case 'points': return m.points ?? 0
                    case 'pointsPerMatch': return m.pointsPerMatch ?? 0
                    case 'opponentPoints': return m.opponentPoints ?? 0
                    case 'opponentPointsPerMatch': return m.opponentPointsPerMatch ?? 0
                    case 'playerPoints': return m.playerPoints ?? 0
                    case 'playerPointsPerMatch': return m.playerPointsPerMatch ?? 0
                    case 'rebounds': return m.rebounds ?? 0
                    case 'assists': return m.assists ?? 0
                    case 'steals': return m.steals ?? 0
                    case 'blocks': return m.blocks ?? 0
                    case 'turnovers': return m.turnovers ?? 0
                    case 'valuation': return m.valuation ?? 0
                    case 'fgPct': return m.fieldGoalPct ?? 0
                    case 'tpPct': return m.threePointPct ?? 0
                    case 'ftPct': return m.freeThrowPct ?? 0
                    case 'twoPointersPct': return m.twoPointersPct ?? 0
                    case 'twoPointersMade': return m.twoPointersMade ?? 0
                    case 'twoPointersAttempted': return m.twoPointersAttempted ?? 0
                    case 'threePointersMade': return m.threePointersMade ?? 0
                    case 'threePointersAttempted': return m.threePointersAttempted ?? 0
                    case 'fgMade': return m.fieldGoalsMade ?? 0
                    case 'fgAttempted': return m.fieldGoalsAttempted ?? 0
                    case 'tpMade': return m.threePointersMade ?? 0
                    case 'tpAttempted': return m.threePointersAttempted ?? 0
                    default: return m.winRate ?? 0
                  }
                }

                const applyFromMonth = (m: any): number => {
                  switch (metricKey) {
                    case 'winRate': return m.winRate ?? 0
                    case 'points': return m.points ?? 0
                    case 'pointsPerMatch': return m.pointsPerMatch ?? 0
                    case 'opponentPoints': return m.opponentPoints ?? 0
                    case 'opponentPointsPerMatch': return m.opponentPointsPerMatch ?? 0
                    case 'twoPointersMade': return m.twoPointersMade ?? 0
                    case 'twoPointersAttempted': return m.twoPointersAttempted ?? 0
                    case 'threePointersMade': return m.threePointersMade ?? 0
                    case 'threePointersAttempted': return m.threePointersAttempted ?? 0
                    case 'fgMade': return m.fieldGoalsMade ?? 0
                    case 'fgAttempted': return m.fieldGoalsAttempted ?? 0
                    case 'tpMade': return m.threePointersMade ?? 0
                    case 'tpAttempted': return m.threePointersAttempted ?? 0
                    default: return m.winRate ?? 0
                  }
                }

                const seriesData =
                  groupBy === 'match'
                    ? (trend.byMatch ?? []).map((m: any) => {
                        const dateStr = new Date(m.date).toLocaleDateString()
                        const isTraining =
                          m.opponent === 'Entrenamiento' || m.isTraining

                        const locStr =
                          m.location === 'HOME'
                            ? 'Casa'
                            : m.location === 'AWAY'
                            ? 'Fuera'
                            : ''

                        const parts = [dateStr]
                        if (isTraining) {
                          parts.push('🏋️ Entrenamiento')
                        } else {
                          parts.push(`vs ${m.opponent}`)
                          if (locStr) parts.push(locStr)
                        }

                        const val = applyFromMatch(m)
                        parts.push(`${val}`)

                        return {
                          month: parts.join('\n'),
                          value: val,
                        }
                      })
                    : (trend.series ??
                        trend.byMonth.map((m) => ({
                          month: m.month,
                          value: applyFromMonth(m),
                        })))

                return (
                  <TrendChart
                    series={seriesData}
                    label={appliedTrend?.label ?? t('labels.winRate')}
                    unit={appliedTrend?.unit ?? '%'}
                    isPercentage={appliedTrend?.unit === '%'}
                  />
                )
              })()
            )}
          </CardBody>
        </Card>
      )}

      {/* ─── Últimos 10 ─── */}
      {!isTrainingMode && trend.last10ByMatch.length > 0 && (
        <Card>
          <CardBody>
            <h3 className="text-lg font-semibold text-text-primary mb-4">
              {t('last10Title')}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {trend.last10ByMatch.map((m) => {
                 const isTraining = m.opponent === 'Entrenamiento'
              return (
            <div
      key={m.matchId}
      title={
        isTraining
          ? `Entrenamiento · ${new Date(m.date).toLocaleDateString()}`
          : `${new Date(m.date).toLocaleDateString()} · vs ${m.opponent}${
              m.teamScore != null
                ? ` · ${m.teamScore}-${m.opponentScore}`
                : ''
            }`
      }
    >
      <ResultPill result={m.result} isTraining={isTraining} />
    </div>
  )
})}
            </div>
          </CardBody>
        </Card>

)}



      {/* ─── Tabla por jugador ─── */}
<Card>
  <CardBody>
    <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
      <h3 className="text-lg font-semibold text-text-primary">
        {t('playersTitle', { count: players.length })}
      </h3>
      <div className="flex items-center gap-2">
        {/* ── NUEVO: Selector Totales / Por partido ── */}
        <label className="text-xs text-text-muted font-medium whitespace-nowrap">
          {t('viewMode')}:
        </label>
        <select
          value={viewMode}
          onChange={(e) => setViewMode(e.target.value as 'total' | 'perMatch')}
          className="px-2 py-1 text-xs bg-surface-elevated border border-border-subtle text-text-primary rounded"
        >
          <option value="total">{t('viewModeTotal')}</option>
          <option value="perMatch">{t('viewModePerMatch')}</option>
        </select>
        <button
          type="button"
          onClick={() => setShowColumnSettings(true)}
          className="text-text-muted hover:text-brand-primary transition p-1 rounded hover:bg-surface-elevated"
          title="Configurar columnas"
        >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"/>
                <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/>
                <path d="M12 2v2"/>
                <path d="M12 22v-2"/>
                <path d="m17 20.66-1-1.73"/>
                <path d="M11 10.27 7 3.34"/>
                <path d="m20.66 17-1.73-1"/>
                <path d="m3.34 7 1.73 1"/>
                <path d="M14 12h8"/>
                <path d="M2 12h2"/>
                <path d="m20.66 7-1.73 1"/>
                <path d="m3.34 17 1.73-1"/>
                <path d="m17 3.34-1 1.73"/>
                <path d="m11 13.73-4 6.93"/>
              </svg>
            </button>
          </div>
</div>
          {players.length === 0 ? (
            <p className="text-center text-text-muted py-4">
              {t('noPlayersInFilters')}
            </p>
          ) : (
            <div className="overflow-x-auto scrollbar-menu">
              <table className="w-full text-xs">
<thead className="bg-surface-elevated">
  <tr>
    <SortableTh
      label={t('metrics.player')}
      sortKey="PLAYER"
      activeKey={sortKey}
      direction={direction}
      onSort={toggleSort}
      align="left"
      sticky
      className="font-medium"
    />
    {isVisible('MATCHES') && show('MATCHES') && (
      <SortableTh label={t('metrics.pj')} sortKey="MATCHES" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('WLD') && showWLD && (
      <SortableTh label={t('metrics.wld')} sortKey="WLD" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('AVAILABILITY') && show('AVAILABILITY') && (
      <SortableTh label={t('metrics.availability')} sortKey="AVAILABILITY" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('WIN_RATE') && show('WIN_RATE') && (
      <SortableTh label={t('metrics.winRateShort')} sortKey="WIN_RATE" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('MINUTES') && show('MINUTES') && (
      <SortableTh label={t('metrics.minTotal')} sortKey="MINUTES" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('MINUTES_PER_MATCH_PLAYER') && show('MINUTES_PER_MATCH_PLAYER') && (
      <SortableTh label={t('metrics.minPerMatch')} sortKey="MINUTES_PER_MATCH_PLAYER" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('POINTS_PLAYER') && show('POINTS_PLAYER') && (
      <SortableTh label={t('metrics.ptsTotal')} sortKey="POINTS_PLAYER" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('POINTS_PER_MATCH_PLAYER') && show('POINTS_PER_MATCH_PLAYER') && (
      <SortableTh label={t('metrics.ptsPerMatch')} sortKey="POINTS_PER_MATCH_PLAYER" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('TWO_P') && show2P && (
      <SortableTh label={t('metrics.twoP')} sortKey="TWO_P" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('TP_PCT') && show('TP_PCT') && (
      <SortableTh label={t('metrics.threeP')} sortKey="TP_PCT" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('FT_PCT') && show('FT_PCT') && (
      <SortableTh label={t('metrics.tl')} sortKey="FT_PCT" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('FG_PCT') && show('FG_PCT') && (
      <SortableTh label={t('metrics.tc')} sortKey="FG_PCT" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('REBOUNDS_DEF') && show('REBOUNDS') && (
      <SortableTh label={t('metrics.rebDef')} sortKey="REBOUNDS_DEF" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('REBOUNDS_OFF') && show('REBOUNDS') && (
      <SortableTh label={t('metrics.rebOff')} sortKey="REBOUNDS_OFF" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('REBOUNDS') && show('REBOUNDS') && (
      <SortableTh label={t('metrics.reb')} sortKey="REBOUNDS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('ASSISTS') && show('ASSISTS') && (
      <SortableTh label={t('metrics.ast')} sortKey="ASSISTS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('STEALS') && show('STEALS') && (
      <SortableTh label={t('metrics.rob')} sortKey="STEALS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('TURNOVERS') && show('TURNOVERS') && (
      <SortableTh label={t('metrics.turnovers')} sortKey="TURNOVERS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('BLOCKS') && show('BLOCKS') && (
      <SortableTh label={t('metrics.tap')} sortKey="BLOCKS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('BLOCKS_AGAINST') && show('BLOCKS_AGAINST') && (
      <SortableTh label={t('metrics.tapAgainst')} sortKey="BLOCKS_AGAINST" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('FOULS') && show('FOULS') && (
      <SortableTh label={t('metrics.fouls')} sortKey="FOULS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('FOULS_DRAWN') && show('FOULS_DRAWN') && (
      <SortableTh label={t('metrics.foulsDrawn')} sortKey="FOULS_DRAWN" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('VALUATION') && show('VALUATION') && (
      <SortableTh label={t('metrics.valuation')} sortKey="VALUATION" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    {isVisible('PLUS_MINUS') && show('PLUS_MINUS') && (
      <SortableTh label={t('metrics.plusMinus')} sortKey="PLUS_MINUS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />
    )}
    <th className="px-2 py-2 w-8" aria-label={t('open')} />
  </tr>
</thead>
                <tbody className="divide-y divide-border-subtle">
                  {sortedPlayers.map((p) => (
  <PlayerRow
    key={p.userId}
    p={p}
                      show={show}
                      showWLD={showWLD}
                      showWins={showWins}
                      showLosses={showLosses}
                      showDraws={showDraws}
                      show2PMade={show2PMade}
                      show2PAttempted={show2PAttempted}
                      show2PPct={show2PPct}
                      show2P={show2P}
                      teamId={teamId}
                      isVisible={isVisible}
                          viewMode={viewMode}       // ← NUEVO
    perMatch={perMatch}
                    />
                  ))}
                </tbody>
<tfoot className="bg-brand-primary/5 border-t-2 border-brand-primary/30">
  <tr className="font-semibold">
    <td className="px-2 py-2 text-left text-text-primary sticky left-0 bg-surface-elevated z-10">
      <span className="text-[10px] uppercase tracking-wide text-brand-primary">
        {viewMode === 'perMatch' ? t('perMatchAvg') : t('totals')}
      </span>
    </td>
    {isVisible('MATCHES') && show('MATCHES') && (
      <td className="px-2 py-2 text-center text-brand-primary font-bold">
        {viewMode === 'perMatch' ? '—' : summary.matches}
      </td>
    )}
{isVisible('WLD') && showWLD && (
  <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
    {viewMode === 'perMatch' ? '—' : (
      <>
        <span className={summary.winRate >= 50 ? 'text-success' : 'text-danger'}>
          {showWins ? summary.wins : '-'}
        </span>
        -{showLosses ? summary.losses : '-'}
        {showDraws && (summary.draws ?? 0) > 0 ? `-${summary.draws}` : ''}
      </>
    )}
  </td>
)}
{isVisible('AVAILABILITY') && show('AVAILABILITY') && (
  <td className="px-2 py-2 text-center text-text-muted">—</td>
)}
{isVisible('WIN_RATE') && show('WIN_RATE') && (
  <td className={`px-2 py-2 text-center font-semibold ${summary.winRate >= 50 ? 'text-success' : 'text-danger'}`}>
    {viewMode === 'perMatch' ? '—' : `${summary.winRate}%`}
  </td>
)}
{isVisible('MINUTES') && show('MINUTES') && (
  <td className="px-2 py-2 text-center text-text-primary">
    {fmtMinutes(Math.round(totals.minutes), Math.round(totals.seconds))}
  </td>
)}
{isVisible('MINUTES_PER_MATCH_PLAYER') && show('MINUTES_PER_MATCH_PLAYER') && (
  <td className="px-2 py-2 text-center text-text-secondary">{summary.minutesPerMatch}</td>
)}
{isVisible('POINTS_PLAYER') && show('POINTS_PLAYER') && (
  <td className="px-2 py-2 text-center text-brand-primary font-bold">
    {Math.round(totals.points)}
  </td>
)}
{isVisible('POINTS_PER_MATCH_PLAYER') && show('POINTS_PER_MATCH_PLAYER') && (
  <td className="px-2 py-2 text-center text-text-secondary">{summary.playerPointsPerMatch ?? summary.pointsPerMatch}</td>
)}
    {isVisible('TWO_P') && show2P && (
      <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
        {viewMode === 'perMatch' && summary.matches > 0 ? (
          <>
            {(totals.twoPointersMade / summary.matches).toFixed(1)}/
            {(totals.twoPointersAttempted / summary.matches).toFixed(1)}
            {show2PPct && ` (${pct(totals.twoPointersMade, totals.twoPointersAttempted)}%)`}
          </>
        ) : (
          <>
            {show2PMade && show2PAttempted ? `${totals.twoPointersMade}/${totals.twoPointersAttempted} ` : show2PMade ? `${totals.twoPointersMade} ` : show2PAttempted ? `/${totals.twoPointersAttempted} ` : ''}
            {show2PPct && `(${totals.twoPointersPct}%)`}
          </>
        )}
      </td>
    )}
    {isVisible('TP_PCT') && show('TP_PCT') && (
      <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
        {viewMode === 'perMatch' && summary.matches > 0 ? (
          <>
            {(totals.threePointersMade / summary.matches).toFixed(1)}/
            {(totals.threePointersAttempted / summary.matches).toFixed(1)}
          </>
        ) : (
          <>
            {show('TP_MADE') && show('TP_ATTEMPTED') ? `${totals.threePointersMade}/${totals.threePointersAttempted} ` : ''}
          </>
        )}
        ({totals.threePointPct}%)
      </td>
    )}
    {isVisible('FT_PCT') && show('FT_PCT') && (
      <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
        {viewMode === 'perMatch' && summary.matches > 0 ? (
          <>
            {(totals.freeThrowsMade / summary.matches).toFixed(1)}/
            {(totals.freeThrowsAttempted / summary.matches).toFixed(1)}
          </>
        ) : (
          <>
            {show('FT_MADE') && show('FT_ATTEMPTED') ? `${totals.freeThrowsMade}/${totals.freeThrowsAttempted} ` : ''}
          </>
        )}
        ({totals.freeThrowPct}%)
      </td>
    )}
    {isVisible('FG_PCT') && show('FG_PCT') && (
      <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
        {viewMode === 'perMatch' && summary.matches > 0 ? (
          <>
            {(totals.fieldGoalsMade / summary.matches).toFixed(1)}/
            {(totals.fieldGoalsAttempted / summary.matches).toFixed(1)}
          </>
        ) : (
          <>
            {show('FG_MADE') && show('FG_ATTEMPTED') ? `${totals.fieldGoalsMade}/${totals.fieldGoalsAttempted} ` : ''}
          </>
        )}
        ({totals.fieldGoalPct}%)
      </td>
    )}
    {isVisible('REBOUNDS_DEF') && show('REBOUNDS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.reboundsDef / summary.matches).toFixed(1)
          : (totals.reboundsDef ?? 0)}
      </td>
    )}
    {isVisible('REBOUNDS_OFF') && show('REBOUNDS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.reboundsOff / summary.matches).toFixed(1)
          : (totals.reboundsOff ?? 0)}
      </td>
    )}
    {isVisible('REBOUNDS') && show('REBOUNDS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.rebounds / summary.matches).toFixed(1)
          : totals.rebounds}
      </td>
    )}
    {isVisible('ASSISTS') && show('ASSISTS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.assists / summary.matches).toFixed(1)
          : totals.assists}
      </td>
    )}
    {isVisible('STEALS') && show('STEALS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.steals / summary.matches).toFixed(1)
          : totals.steals}
      </td>
    )}
    {isVisible('TURNOVERS') && show('TURNOVERS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.turnovers / summary.matches).toFixed(1)
          : totals.turnovers}
      </td>
    )}
    {isVisible('BLOCKS') && show('BLOCKS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.blocks / summary.matches).toFixed(1)
          : totals.blocks}
      </td>
    )}
    {isVisible('BLOCKS_AGAINST') && show('BLOCKS_AGAINST') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.blocksAgainst / summary.matches).toFixed(1)
          : totals.blocksAgainst}
      </td>
    )}
    {isVisible('FOULS') && show('FOULS') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.fouls / summary.matches).toFixed(1)
          : totals.fouls}
      </td>
    )}
    {isVisible('FOULS_DRAWN') && show('FOULS_DRAWN') && (
      <td className="px-2 py-2 text-center text-text-primary">
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.foulsDrawn / summary.matches).toFixed(1)
          : totals.foulsDrawn}
      </td>
    )}
    {isVisible('VALUATION') && show('VALUATION') && (
      <td className={`px-2 py-2 text-center font-bold ${totals.valuation > 0 ? 'text-success' : totals.valuation < 0 ? 'text-danger' : 'text-text-muted'}`}>
        {viewMode === 'perMatch' && summary.matches > 0
          ? (totals.valuation / summary.matches).toFixed(1)
          : totals.valuation}
      </td>
    )}
    {isVisible('PLUS_MINUS') && show('PLUS_MINUS') && (
      <td className={`px-2 py-2 text-center font-bold ${totals.plusMinus > 0 ? 'text-success' : totals.plusMinus < 0 ? 'text-danger' : 'text-text-muted'}`}>
        {viewMode === 'perMatch' && summary.matches > 0
          ? fmtPlusMinus(Math.round(totals.plusMinus / summary.matches))
          : fmtPlusMinus(totals.plusMinus)}
      </td>
    )}
    <td className="px-2 py-2"></td>
  </tr>
</tfoot>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* ─── Rendimiento por rival ─── */}
      {!isTrainingMode && byOpponent.length > 0 && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
              <h3 className="text-lg font-semibold text-text-primary">
                {t('opponentsTitle')}
              </h3>
              <p className="text-[11px] text-text-muted">{t('opponentsHint')}</p>
            </div>
            <div className="overflow-x-auto scrollbar-menu">
              <table className="w-full text-xs">
                <thead className="bg-surface-elevated">
                  <tr>
                    <th className="px-2 py-2 text-left text-[10px] font-medium text-text-muted uppercase sticky left-0 bg-surface-elevated z-10">
                      {t('opponentColumn')}
                    </th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.pj')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.wld')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.pts')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('againstColumn')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('diffColumn')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.twoP')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.threeP')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.tl')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.tc')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.rebDef')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.rebOff')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.reb')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.ast')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.rob')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.tap')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.turnovers')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.fouls')}</th>
                    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">{t('metrics.valuation')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {byOpponent.map((r) => {
                    const diff = r.points - r.opponentPoints
                    const winRate = r.matches > 0 ? Math.round((r.wins / r.matches) * 100) : 0
                    const twoPMade = Math.max(0, r.fieldGoalsMade - r.threePointersMade)
                    const twoPAtt = Math.max(0, r.fieldGoalsAttempted - r.threePointersAttempted)
                    const twoPPct = twoPAtt > 0 ? Math.round((twoPMade / twoPAtt) * 1000) / 10 : 0
                    const threePPct = r.threePointersAttempted > 0 ? Math.round((r.threePointersMade / r.threePointersAttempted) * 1000) / 10 : 0
                    const ftpPct = r.freeThrowsAttempted > 0 ? Math.round((r.freeThrowsMade / r.freeThrowsAttempted) * 1000) / 10 : 0
                    const fgPct = r.fieldGoalsAttempted > 0 ? Math.round((r.fieldGoalsMade / r.fieldGoalsAttempted) * 1000) / 10 : 0
                    return (
                      <tr key={r.opponent} className="hover:bg-surface-elevated transition">
                        <td className="px-2 py-2 font-medium text-text-primary whitespace-nowrap sticky left-0 bg-bg-base z-10">
                          {r.opponent}
                        </td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.matches}</td>
                        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                          <span className={winRate >= 50 ? 'text-success' : 'text-danger'}>
                            {r.wins}
                          </span>
                          -{r.losses}
                          {r.draws > 0 ? `-${r.draws}` : ''}
                        </td>
                        <td className="px-2 py-2 text-center font-semibold text-text-primary">{r.points}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.opponentPoints}</td>
                        <td className={`px-2 py-2 text-center font-bold ${diff > 0 ? 'text-success' : diff < 0 ? 'text-danger' : 'text-text-muted'}`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                          {twoPMade}/{twoPAtt} ({twoPPct}%)
                        </td>
                        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                          {r.threePointersMade}/{r.threePointersAttempted} ({threePPct}%)
                        </td>
                        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                          {r.freeThrowsMade}/{r.freeThrowsAttempted} ({ftpPct}%)
                        </td>
                        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                          {r.fieldGoalsMade}/{r.fieldGoalsAttempted} ({fgPct}%)
                        </td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.reboundsDef}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.reboundsOff}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.rebounds}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.assists}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.steals}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.blocks}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.turnovers}</td>
                        <td className="px-2 py-2 text-center text-text-secondary">{r.fouls}</td>
                        <td className={`px-2 py-2 text-center font-semibold ${r.valuation > 0 ? 'text-success' : r.valuation < 0 ? 'text-danger' : 'text-text-muted'}`}>
                          {r.valuation}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="bg-brand-primary/5 border-t-2 border-brand-primary/30">
                  <tr className="font-semibold">
                    <td className="px-2 py-2 text-left sticky left-0 bg-surface-elevated z-10">
                      <span className="text-[10px] uppercase tracking-wide text-brand-primary">{t('totals')}</span>
                    </td>
                    <td className="px-2 py-2 text-center text-brand-primary font-bold">{summary.matches}</td>
                    <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                      <span className={summary.winRate >= 50 ? 'text-success' : 'text-danger'}>{summary.wins}</span>
                      -{summary.losses}
                      {summary.draws > 0 ? `-${summary.draws}` : ''}
                    </td>
                    <td className="px-2 py-2 text-center text-brand-primary font-bold">{summary.points}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{summary.opponentPoints}</td>
                    <td className={`px-2 py-2 text-center font-bold ${summary.points - summary.opponentPoints > 0 ? 'text-success' : summary.points - summary.opponentPoints < 0 ? 'text-danger' : 'text-text-muted'}`}>
                      {summary.points - summary.opponentPoints > 0 ? `+${summary.points - summary.opponentPoints}` : summary.points - summary.opponentPoints}
                    </td>
                    <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                      {Math.max(0, totals.fieldGoalsMade - totals.threePointersMade)}/{Math.max(0, totals.fieldGoalsAttempted - totals.threePointersAttempted)} ({totals.twoPointersPct}%)
                    </td>
                    <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                      {totals.threePointersMade}/{totals.threePointersAttempted} ({totals.threePointPct}%)
                    </td>
                    <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                      {totals.freeThrowsMade}/{totals.freeThrowsAttempted} ({totals.freeThrowPct}%)
                    </td>
                    <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                      {totals.fieldGoalsMade}/{totals.fieldGoalsAttempted} ({totals.fieldGoalPct}%)
                    </td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.reboundsDef}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.reboundsOff}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.rebounds}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.assists}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.steals}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.blocks}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.turnovers}</td>
                    <td className="px-2 py-2 text-center text-text-primary">{totals.fouls}</td>
                    <td className={`px-2 py-2 text-center font-bold ${totals.valuation > 0 ? 'text-success' : totals.valuation < 0 ? 'text-danger' : 'text-text-muted'}`}>
                      {totals.valuation}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Modal de configuración de columnas de la tabla */}
      <ColumnSettingsModal
        isOpen={showColumnSettings}
        onClose={() => setShowColumnSettings(false)}
        columns={availableColumns}
        hiddenColumns={hiddenColumns}
        onToggle={toggleColumn}
        onReset={resetColumns}
        title="Configurar columnas de jugadores"
      />

      {/* Modal de configuración de métricas del resumen */}
      <ColumnSettingsModal
        isOpen={showSummarySettings}
        onClose={() => setShowSummarySettings(false)}
        columns={summaryColumns}
        hiddenColumns={summaryPrefs.hiddenColumns}
        onToggle={summaryPrefs.toggleColumn}
        onReset={summaryPrefs.resetColumns}
        title="Configurar métricas del resumen"
      />
    </div>
  )
}

function PlayerRow({
  p,
  show,
  showWLD,
  showWins,
  showLosses,
  showDraws,
  show2PMade,
  show2PAttempted,
  show2PPct,
  show2P,
  teamId,
  isVisible,
  viewMode,
  perMatch,
}: {
  p: BasketballTeamStatsPlayer
  show: (key: string) => boolean
  showWLD: boolean
  showWins: boolean
  showLosses: boolean
  showDraws: boolean
  show2PMade: boolean
  show2PAttempted: boolean
  show2PPct: boolean
  show2P: boolean
  teamId: string
  isVisible: (key: string) => boolean
  viewMode: 'total' | 'perMatch'
  perMatch: (value: number, matches: number) => number
}) {
  const router = useRouter()
  const href = `/teams/${teamId}/players/${p.userId}/stats`
  const val = calcVal(p)
  const m = p.matches || 1
  const isPerMatch = viewMode === 'perMatch'

  // Valores adaptados según viewMode
  const vMin = p.minutes ?? 0 // ← SIEMPRE TOTAL (no dividir)
  const vSec = p.seconds ?? 0 // ← SIEMPRE TOTAL (no dividir)
  const vPts = p.points // ← SIEMPRE TOTAL (no dividir)
  const v2M = isPerMatch ? perMatch(p.twoPointersMade, m) : p.twoPointersMade
  const v2A = isPerMatch ? perMatch(p.twoPointersAttempted, m) : p.twoPointersAttempted
  const v3M = isPerMatch ? perMatch(p.threePointersMade, m) : p.threePointersMade
  const v3A = isPerMatch ? perMatch(p.threePointersAttempted, m) : p.threePointersAttempted
  const vFTM = isPerMatch ? perMatch(p.freeThrowsMade, m) : p.freeThrowsMade
  const vFTA = isPerMatch ? perMatch(p.freeThrowsAttempted, m) : p.freeThrowsAttempted
  const vFGM = isPerMatch ? perMatch(p.fieldGoalsMade, m) : p.fieldGoalsMade
  const vFGA = isPerMatch ? perMatch(p.fieldGoalsAttempted, m) : p.fieldGoalsAttempted
  const vReb = isPerMatch ? perMatch(p.rebounds, m) : p.rebounds
  const vRebOff = isPerMatch ? perMatch(p.reboundsOff ?? 0, m) : (p.reboundsOff ?? 0)
  const vRebDef = isPerMatch ? perMatch(p.reboundsDef ?? 0, m) : (p.reboundsDef ?? 0)
  const vAst = isPerMatch ? perMatch(p.assists, m) : p.assists
  const vStl = isPerMatch ? perMatch(p.steals, m) : p.steals
  const vTo = isPerMatch ? perMatch(p.turnovers, m) : p.turnovers
  const vBlk = isPerMatch ? perMatch(p.blocks, m) : p.blocks
  const vBlkAg = isPerMatch ? perMatch(p.blocksAgainst, m) : p.blocksAgainst
  const vFouls = isPerMatch ? perMatch(p.fouls, m) : p.fouls
  const vFoulsDrawn = isPerMatch ? perMatch(p.foulsDrawn, m) : p.foulsDrawn
  const vVal = isPerMatch ? perMatch(val, m) : val
  const vPM = isPerMatch ? perMatch(p.plusMinus ?? 0, m) : (p.plusMinus ?? 0)

  // Helper para formatear con 1 decimal en modo por partido
  const fmt = (n: number) => (isPerMatch ? n.toFixed(1) : String(Math.round(n)))

  return (
    <tr
      onClick={() => router.push(href)}
      className="hover:bg-surface-elevated transition cursor-pointer"
    >
      <td className="px-2 py-2 font-medium text-text-primary whitespace-nowrap sticky left-0 bg-bg-base z-10">
        <Link href={href} onClick={(e) => e.stopPropagation()} className="hover:text-brand-primary hover:underline">
          {p.name} {p.lastName}
        </Link>
      </td>
      {isVisible('MATCHES') && show('MATCHES') && (
        <td className="px-2 py-2 text-center text-text-secondary">{p.matches}</td>
      )}
      {isVisible('WLD') && showWLD && (
        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
          {isPerMatch ? '—' : (
            <>
              {showWins ? p.wins : '-'}-{showLosses ? p.losses : '-'}{showDraws && p.draws > 0 ? `-${p.draws}` : ''}
            </>
          )}
        </td>
      )}
      {isVisible('AVAILABILITY') && show('AVAILABILITY') && (
        <td className="px-2 py-2 text-center text-text-secondary">{p.availabilityCount}/{p.teamMatches}</td>
      )}
      {isVisible('WIN_RATE') && show('WIN_RATE') && (
        <td className={`px-2 py-2 text-center font-semibold ${p.winRate >= 50 ? 'text-success' : 'text-danger'}`}>
          {isPerMatch ? '—' : `${p.winRate}%`}
        </td>
      )}
{isVisible('MINUTES') && show('MINUTES') && (
  <td className="px-2 py-2 text-center text-text-secondary">
    {fmtMinutes(vMin, vSec)}
  </td>
)}
{isVisible('MINUTES_PER_MATCH_PLAYER') && show('MINUTES_PER_MATCH_PLAYER') && (
  <td className="px-2 py-2 text-center text-text-secondary">{p.minutesPerMatch}</td>
)}
{isVisible('POINTS_PLAYER') && show('POINTS_PLAYER') && (
  <td className="px-2 py-2 text-center font-semibold text-text-primary">
    {Math.round(vPts)}
  </td>
)}
{isVisible('POINTS_PER_MATCH_PLAYER') && show('POINTS_PER_MATCH_PLAYER') && (
  <td className="px-2 py-2 text-center text-text-secondary">{p.pointsPerMatch}</td>
)}
      {isVisible('TWO_P') && show2P && (
        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
          {show2PMade && show2PAttempted ? `${fmt(v2M)}/${fmt(v2A)}` : show2PMade ? fmt(v2M) : show2PAttempted ? `/${fmt(v2A)}` : ''}
          {show2PPct && <span className="text-text-muted text-[10px]">({p.twoPointersPct}%)</span>}
        </td>
      )}
      {isVisible('TP_PCT') && show('TP_PCT') && (
        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
          {show('TP_MADE') && show('TP_ATTEMPTED') ? `${fmt(v3M)}/${fmt(v3A)}` : ''}
          <span className="text-text-muted text-[10px]">({p.threePointPct}%)</span>
        </td>
      )}
      {isVisible('FT_PCT') && show('FT_PCT') && (
        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
          {show('FT_MADE') && show('FT_ATTEMPTED') ? `${fmt(vFTM)}/${fmt(vFTA)}` : ''}
          <span className="text-text-muted text-[10px]">({p.freeThrowPct}%)</span>
        </td>
      )}
      {isVisible('FG_PCT') && show('FG_PCT') && (
        <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
          {show('FG_MADE') && show('FG_ATTEMPTED') ? `${fmt(vFGM)}/${fmt(vFGA)}` : ''}
          <span className="text-text-muted text-[10px]">({p.fieldGoalPct}%)</span>
        </td>
      )}
      {isVisible('REBOUNDS_DEF') && show('REBOUNDS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vRebDef)}</td>}
      {isVisible('REBOUNDS_OFF') && show('REBOUNDS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vRebOff)}</td>}
      {isVisible('REBOUNDS') && show('REBOUNDS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vReb)}</td>}
      {isVisible('ASSISTS') && show('ASSISTS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vAst)}</td>}
      {isVisible('STEALS') && show('STEALS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vStl)}</td>}
      {isVisible('TURNOVERS') && show('TURNOVERS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vTo)}</td>}
      {isVisible('BLOCKS') && show('BLOCKS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vBlk)}</td>}
      {isVisible('BLOCKS_AGAINST') && show('BLOCKS_AGAINST') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vBlkAg)}</td>}
      {isVisible('FOULS') && show('FOULS') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vFouls)}</td>}
      {isVisible('FOULS_DRAWN') && show('FOULS_DRAWN') && <td className="px-2 py-2 text-center text-text-secondary">{fmt(vFoulsDrawn)}</td>}
      {isVisible('VALUATION') && show('VALUATION') && (
        <td className={`px-2 py-2 text-center font-semibold ${vVal > 0 ? 'text-success' : vVal < 0 ? 'text-danger' : 'text-text-muted'}`}>
          {fmt(vVal)}
        </td>
      )}
      {isVisible('PLUS_MINUS') && show('PLUS_MINUS') && (
        <td className={`px-2 py-2 text-center font-medium ${vPM > 0 ? 'text-success' : vPM < 0 ? 'text-danger' : 'text-text-muted'}`}>
          {isPerMatch ? (vPM > 0 ? `+${vPM.toFixed(1)}` : vPM.toFixed(1)) : fmtPlusMinus(p.plusMinus ?? 0)}
        </td>
      )}
      <td className="px-2 py-2 text-center text-text-muted">→</td>
    </tr>
  )
}

function StatBox({
  label,
  value,
  hint,
  hintColor,
}: {
  label: string
  value: string
  hint?: string
  hintColor?: string
}) {
  return (
    <div className="bg-surface-elevated border border-border-subtle rounded-lg p-3">
      <p className="text-[10px] uppercase text-text-muted font-semibold">
        {label}
      </p>
      <p className="text-xl font-bold text-text-primary mt-1">{value}</p>
      {hint && (
        <p className={`text-xs mt-0.5 ${hintColor ?? 'text-text-muted'}`}>
          {hint}
        </p>
      )}
    </div>
  )
}