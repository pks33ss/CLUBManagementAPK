'use client'

import { useEffect, useState, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { Card, CardBody } from '@/components/ui'
import ColumnSettingsModal from '@/components/ColumnSettingsModal'
import { useColumnPreferences, type ColumnDef } from '@/lib/hooks/useColumnPreferences'
import SortableTh from '@/components/ui/SortableTh'
import { useTableSort, type SortableColumn } from '@/hooks/useTableSort'

interface OpponentStats {
  matchesCount: number
  minutes: number | null
  seconds: number | null
  points: number
  rebounds: number
  reboundsOff: number
  reboundsDef: number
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

interface OpponentRow {
  id: string
  userId: null
  number: number
  name: string
  position: null
  stats: OpponentStats
}

interface Props {
  teamId: string
  filters?: {
    season?: string
    from?: string
    to?: string
    matchIds?: string[]
  }
}

function fmtMinutes(
  minutes: number | null | undefined,
  seconds: number | null | undefined,
): string {
  if (minutes == null && seconds == null) return '—'
  const m = minutes ?? 0
  const s = seconds ?? 0
  return `${m}:${String(s).padStart(2, '0')}`
}

function pct(made: number, att: number): number {
  return att > 0 ? Math.round((made / att) * 1000) / 10 : 0
}

export default function TeamOpponentPlayersCard({ teamId, filters }: Props) {
  const t = useTranslations('Stats')
  const [rows, setRows] = useState<OpponentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showColumnSettings, setShowColumnSettings] = useState(false)
  
    const opponentSortColumns: SortableColumn<OpponentRow>[] = useMemo(() => [
    { key: 'OPPONENT', type: 'string', accessor: (r) => r.name },
    { key: 'PJ', type: 'number', accessor: (r) => r.stats.matchesCount },
    { key: 'MIN', type: 'duration', accessor: (r) => (r.stats.minutes ?? 0) * 60 + (r.stats.seconds ?? 0) },
    { key: 'PTS', type: 'number', accessor: (r) => r.stats.points },
    { key: 'TWO_P', type: 'number', accessor: (r) => Math.max(0, (r.stats.fieldGoalsMade ?? 0) - (r.stats.threePointersMade ?? 0)) },
    { key: 'THREE_P', type: 'number', accessor: (r) => r.stats.threePointersMade },
    { key: 'TL', type: 'number', accessor: (r) => r.stats.freeThrowsMade },
    { key: 'TC', type: 'number', accessor: (r) => r.stats.fieldGoalsMade },
    { key: 'REB_DEF', type: 'number', accessor: (r) => r.stats.reboundsDef },
    { key: 'REB_OFF', type: 'number', accessor: (r) => r.stats.reboundsOff },
    { key: 'REB', type: 'number', accessor: (r) => r.stats.rebounds },
    { key: 'AST', type: 'number', accessor: (r) => r.stats.assists },
    { key: 'ROB', type: 'number', accessor: (r) => r.stats.steals },
    { key: 'TURNOVERS', type: 'number', defaultDirection: 'asc', accessor: (r) => r.stats.turnovers },
    { key: 'TAP', type: 'number', accessor: (r) => r.stats.blocks },
    { key: 'FOULS', type: 'number', defaultDirection: 'asc', accessor: (r) => r.stats.fouls },
  ], [])

  const {
  sortedRows,
  sortKey,
  direction,
  toggleSort,
} = useTableSort(rows, opponentSortColumns)

  const availableColumns: ColumnDef[] = useMemo(
    () => [
      { key: 'OPPONENT', label: t('opponentRow'), isRequired: true },
      { key: 'PJ', label: t('metrics.pj') },
      { key: 'MIN', label: t('metrics.min') },
      { key: 'PTS', label: t('metrics.pts') },
      { key: 'TWO_P', label: t('metrics.twoP') },
      { key: 'THREE_P', label: t('metrics.threeP') },
      { key: 'TL', label: t('metrics.tl') },
      { key: 'TC', label: t('metrics.tc') },
      { key: 'REB_DEF', label: t('metrics.rebDef') },
      { key: 'REB_OFF', label: t('metrics.rebOff') },
      { key: 'REB', label: t('metrics.reb') },
      { key: 'AST', label: t('metrics.ast') },
      { key: 'ROB', label: t('metrics.rob') },
      { key: 'TURNOVERS', label: t('metrics.turnovers') },
      { key: 'TAP', label: t('metrics.tap') },
      { key: 'FOULS', label: t('metrics.fouls') },
    ],
    [t],
  )



  const { hiddenColumns, toggleColumn, resetColumns, isVisible } =
    useColumnPreferences('team-stats-opponents', availableColumns)

  const buildQuery = () => {
    if (!filters) return ''
    const params = new URLSearchParams()
    if (filters.season) params.set('season', filters.season)
    if (filters.from) params.set('from', filters.from)
    if (filters.to) params.set('to', filters.to)
    if (filters.matchIds && filters.matchIds.length > 0) {
      params.set('matchIds', filters.matchIds.join(','))
    }
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  const filterKey = JSON.stringify({
    season: filters?.season ?? '',
    from: filters?.from ?? '',
    to: filters?.to ?? '',
    matchIds: filters?.matchIds ?? [],
  })

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .get(`/teams/${teamId}/opponent-players${buildQuery()}`)
      .then((res) => {
        if (cancelled) return
        const data: OpponentRow[] = res.data ?? []
        setRows(data)
      })
      .catch((err) => {
        if (!cancelled)
          setError(err.response?.data?.message || t('opponentErrorLoad'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, filterKey, t])



  const totals = useMemo(() => {
    const acc = {
      matchesCount: 0,
      minutes: 0,
      seconds: 0,
      points: 0,
      rebounds: 0,
      reboundsOff: 0,
      reboundsDef: 0,
      assists: 0,
      steals: 0,
      blocks: 0,
      turnovers: 0,
      fouls: 0,
      fieldGoalsMade: 0,
      fieldGoalsAttempted: 0,
      threePointersMade: 0,
      threePointersAttempted: 0,
      freeThrowsMade: 0,
      freeThrowsAttempted: 0,
    }
    for (const r of rows) {
      const s = r.stats
      acc.matchesCount += s.matchesCount
      acc.minutes += s.minutes ?? 0
      acc.seconds += s.seconds ?? 0
      acc.points += s.points
      acc.rebounds += s.rebounds
      acc.reboundsOff += s.reboundsOff
      acc.reboundsDef += s.reboundsDef
      acc.assists += s.assists
      acc.steals += s.steals
      acc.blocks += s.blocks
      acc.turnovers += s.turnovers
      acc.fouls += s.fouls
      acc.fieldGoalsMade += s.fieldGoalsMade
      acc.fieldGoalsAttempted += s.fieldGoalsAttempted
      acc.threePointersMade += s.threePointersMade
      acc.threePointersAttempted += s.threePointersAttempted
      acc.freeThrowsMade += s.freeThrowsMade
      acc.freeThrowsAttempted += s.freeThrowsAttempted
    }
    acc.minutes += Math.floor(acc.seconds / 60)
    acc.seconds = acc.seconds % 60
    return acc
  }, [rows])

  if (loading) {
    return (
      <Card>
        <CardBody className="text-center py-6 text-text-muted">
          {t('opponentLoading')}
        </CardBody>
      </Card>
    )
  }

  if (error) {
    return (
      <Card>
        <CardBody className="text-center py-6 text-danger">{error}</CardBody>
      </Card>
    )
  }


  if (rows.length === 0) {
    return null
  }


  return (
    <Card>
      <CardBody>
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <h3 className="text-lg font-semibold text-text-primary">
            {t('opponentTotalsTitle', { count: rows.length })}
          </h3>
          <button
            type="button"
            onClick={() => setShowColumnSettings(true)}
            className="text-text-muted hover:text-brand-primary transition p-1 rounded hover:bg-surface-elevated"
            title="Configurar columnas"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z" />
              <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
              <path d="M12 2v2" />
              <path d="M12 22v-2" />
              <path d="m17 20.66-1-1.73" />
              <path d="M11 10.27 7 3.34" />
              <path d="m20.66 17-1.73-1" />
              <path d="m3.34 7 1.73 1" />
              <path d="M14 12h8" />
              <path d="M2 12h2" />
              <path d="m20.66 7-1.73 1" />
              <path d="m3.34 17 1.73-1" />
              <path d="m17 3.34-1 1.73" />
              <path d="m11 13.73-4 6.93" />
            </svg>
          </button>
        </div>

        <div className="overflow-x-auto scrollbar-menu">
          <table className="w-full min-w-max text-xs">
<thead className="bg-surface-elevated">
  <tr>
    <SortableTh
      label={t('opponentRow')}
      sortKey="OPPONENT"
      activeKey={sortKey}
      direction={direction}
      onSort={toggleSort}
      align="left"
      sticky
      className="font-medium"
    />
    {isVisible('PJ') && <SortableTh label={t('metrics.pj')} sortKey="PJ" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('MIN') && <SortableTh label={t('metrics.min')} sortKey="MIN" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('PTS') && <SortableTh label={t('metrics.pts')} sortKey="PTS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('TWO_P') && <SortableTh label={t('metrics.twoP')} sortKey="TWO_P" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('THREE_P') && <SortableTh label={t('metrics.threeP')} sortKey="THREE_P" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('TL') && <SortableTh label={t('metrics.tl')} sortKey="TL" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('TC') && <SortableTh label={t('metrics.tc')} sortKey="TC" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('REB_DEF') && <SortableTh label={t('metrics.rebDef')} sortKey="REB_DEF" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('REB_OFF') && <SortableTh label={t('metrics.rebOff')} sortKey="REB_OFF" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('REB') && <SortableTh label={t('metrics.reb')} sortKey="REB" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('AST') && <SortableTh label={t('metrics.ast')} sortKey="AST" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('ROB') && <SortableTh label={t('metrics.rob')} sortKey="ROB" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('TURNOVERS') && <SortableTh label={t('metrics.turnovers')} sortKey="TURNOVERS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('TAP') && <SortableTh label={t('metrics.tap')} sortKey="TAP" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
    {isVisible('FOULS') && <SortableTh label={t('metrics.fouls')} sortKey="FOULS" activeKey={sortKey} direction={direction} onSort={toggleSort} className="font-medium" />}
  </tr>
</thead>
            <tbody className="divide-y divide-border-subtle">
              {sortedRows.map((row) => {
  // ... el resto del código de la fila queda IGUAL
                const twoPMade = Math.max(
                  0,
                  (row.stats.fieldGoalsMade ?? 0) -
                    (row.stats.threePointersMade ?? 0),
                )
                const twoPAttempted = Math.max(
                  0,
                  (row.stats.fieldGoalsAttempted ?? 0) -
                    (row.stats.threePointersAttempted ?? 0),
                )

                return (
                  <tr
                    key={row.id}
                    className="hover:bg-surface-elevated transition"
                  >
                    <td className="px-2 py-2 font-medium text-text-primary whitespace-nowrap sticky left-0 bg-bg-base z-10">
                      {row.name}
                    </td>
                    {isVisible('PJ') && (
                      <td className="px-2 py-2 text-center text-text-primary font-semibold">
                        {row.stats.matchesCount}
                      </td>
                    )}
                    {isVisible('MIN') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {fmtMinutes(row.stats.minutes, row.stats.seconds)}
                      </td>
                    )}
                    {isVisible('PTS') && (
                      <td className="px-2 py-2 text-center font-bold text-warning">
                        {row.stats.points}
                      </td>
                    )}
                    {isVisible('TWO_P') && (
                      <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                        {twoPMade}/{twoPAttempted} (
                        {pct(twoPMade, twoPAttempted)}%)
                      </td>
                    )}
                    {isVisible('THREE_P') && (
                      <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                        {row.stats.threePointersMade}/
                        {row.stats.threePointersAttempted} (
                        {pct(
                          row.stats.threePointersMade,
                          row.stats.threePointersAttempted,
                        )}
                        %)
                      </td>
                    )}
                    {isVisible('TL') && (
                      <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                        {row.stats.freeThrowsMade}/
                        {row.stats.freeThrowsAttempted} (
                        {pct(
                          row.stats.freeThrowsMade,
                          row.stats.freeThrowsAttempted,
                        )}
                        %)
                      </td>
                    )}
                    {isVisible('TC') && (
                      <td className="px-2 py-2 text-center text-text-secondary whitespace-nowrap">
                        {row.stats.fieldGoalsMade}/
                        {row.stats.fieldGoalsAttempted} (
                        {pct(
                          row.stats.fieldGoalsMade,
                          row.stats.fieldGoalsAttempted,
                        )}
                        %)
                      </td>
                    )}
                    {isVisible('REB_DEF') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.reboundsDef}
                      </td>
                    )}
                    {isVisible('REB_OFF') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.reboundsOff}
                      </td>
                    )}
                    {isVisible('REB') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.rebounds}
                      </td>
                    )}
                    {isVisible('AST') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.assists}
                      </td>
                    )}
                    {isVisible('ROB') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.steals}
                      </td>
                    )}
                    {isVisible('TURNOVERS') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.turnovers}
                      </td>
                    )}
                    {isVisible('TAP') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.blocks}
                      </td>
                    )}
                    {isVisible('FOULS') && (
                      <td className="px-2 py-2 text-center text-text-secondary">
                        {row.stats.fouls}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="bg-brand-primary/5 border-t-2 border-brand-primary/30 font-semibold">
              <tr>
                <td className="px-2 py-2 text-left sticky left-0 bg-surface-elevated z-10">
                  <span className="text-[10px] uppercase tracking-wide text-brand-primary">
                    {t('totals')}
                  </span>
                </td>
                {isVisible('PJ') && (
                  <td className="px-2 py-2 text-center text-brand-primary font-bold">{totals.matchesCount}</td>
                )}
                {isVisible('MIN') && (
                  <td className="px-2 py-2 text-center text-text-primary">{fmtMinutes(totals.minutes, totals.seconds)}</td>
                )}
                {isVisible('PTS') && (
                  <td className="px-2 py-2 text-center font-bold text-warning">{totals.points}</td>
                )}
                {isVisible('TWO_P') && (
                  <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                    {Math.max(0, totals.fieldGoalsMade - totals.threePointersMade)}/
                    {Math.max(0, totals.fieldGoalsAttempted - totals.threePointersAttempted)} (
                    {pct(
                      Math.max(0, totals.fieldGoalsMade - totals.threePointersMade),
                      Math.max(0, totals.fieldGoalsAttempted - totals.threePointersAttempted),
                    )}%)
                  </td>
                )}
                {isVisible('THREE_P') && (
                  <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                    {totals.threePointersMade}/{totals.threePointersAttempted} ({pct(totals.threePointersMade, totals.threePointersAttempted)}%)
                  </td>
                )}
                {isVisible('TL') && (
                  <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                    {totals.freeThrowsMade}/{totals.freeThrowsAttempted} ({pct(totals.freeThrowsMade, totals.freeThrowsAttempted)}%)
                  </td>
                )}
                {isVisible('TC') && (
                  <td className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
                    {totals.fieldGoalsMade}/{totals.fieldGoalsAttempted} ({pct(totals.fieldGoalsMade, totals.fieldGoalsAttempted)}%)
                  </td>
                )}
                {isVisible('REB_DEF') && <td className="px-2 py-2 text-center text-text-primary">{totals.reboundsDef}</td>}
                {isVisible('REB_OFF') && <td className="px-2 py-2 text-center text-text-primary">{totals.reboundsOff}</td>}
                {isVisible('REB') && <td className="px-2 py-2 text-center text-text-primary">{totals.rebounds}</td>}
                {isVisible('AST') && <td className="px-2 py-2 text-center text-text-primary">{totals.assists}</td>}
                {isVisible('ROB') && <td className="px-2 py-2 text-center text-text-primary">{totals.steals}</td>}
                {isVisible('TURNOVERS') && <td className="px-2 py-2 text-center text-text-primary">{totals.turnovers}</td>}
                {isVisible('TAP') && <td className="px-2 py-2 text-center text-text-primary">{totals.blocks}</td>}
                {isVisible('FOULS') && <td className="px-2 py-2 text-center text-text-primary">{totals.fouls}</td>}
              </tr>
            </tfoot>
          </table>
        </div>

        <ColumnSettingsModal
          isOpen={showColumnSettings}
          onClose={() => setShowColumnSettings(false)}
          columns={availableColumns}
          hiddenColumns={hiddenColumns}
          onToggle={toggleColumn}
          onReset={resetColumns}
          title="Configurar columnas de rivales"
        />
      </CardBody>
    </Card>
  )
}