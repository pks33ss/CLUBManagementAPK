'use client'

import { useState, useEffect } from 'react'
import { useRouter } from '@/navigation'
import { Link } from '@/navigation'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { usePermissionsContext } from '@/lib/permissions/permissions-provider'
import { Card, CardBody, Badge, Button, Input } from '@/components/ui'

interface PlayerStats {
  player: {
    id: string
    name: string
    lastName: string
    username: string | null
    isGhost: boolean
    number: number | null
    position: string | null
  }
  stats: {
    total: number
    present: number
    absent: number
    late: number
    excused: number
    attendanceRate: number
  }
}

interface TeamStats {
  team: { id: string; name: string; club: string }
  summary: {
    totalSessions: number
    totalPlayers: number
    totalAttendances: number
    totalPresent: number
    totalAbsent: number
    totalLate: number
    totalExcused: number
    attendanceRate: number
  }
  playersStats: PlayerStats[]
}

function isoStart(day: string): string {
  return `${day}T00:00:00.000Z`
}
function isoEnd(day: string): string {
  return `${day}T23:59:59.999Z`
}
function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}
function daysAgoStr(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString().slice(0, 10)
}

export default function AttendanceOverview() {
  const t = useTranslations('Attendance.overview')
  const router = useRouter()
  const { activeTeam, loading: loadingTeams } = useActiveTeam()
  const {
    can,
    loading: permissionsLoading,
    error: permissionsError,
  } = usePermissionsContext()
  const permissionsReady = !permissionsLoading && !permissionsError
  const clubId = activeTeam?.club?.id ?? null
  const teamId = activeTeam?.id ?? null

  const canViewPlayerProfile =
    permissionsReady && can('player_profile', 'view', { clubId, teamId })

  const [teamStats, setTeamStats] = useState<TeamStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  // ── Filtro de fechas (cabecera) ──
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const invalidRange = !!from && !!to && from > to
  const hasRange = !!from || !!to

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) {
      router.push('/login')
      return
    }
    if (!permissionsReady) return
    if (!activeTeam) {
      setTeamStats(null)
      setLoading(false)
      return
    }
    if (invalidRange) return
    fetchTeamStats(activeTeam.id, from, to)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTeam, router, permissionsReady, from, to, invalidRange])

  const fetchTeamStats = async (
    teamId: string,
    rangeFrom: string,
    rangeTo: string,
  ) => {
    const initial = !teamStats
    if (initial) setLoading(true)
    else setRefreshing(true)
    try {
      const params = new URLSearchParams()
      if (rangeFrom) params.set('from', isoStart(rangeFrom))
      if (rangeTo) params.set('to', isoEnd(rangeTo))
      const qs = params.toString()
      const response = await api.get(
        `/attendance/team/${teamId}/stats${qs ? `?${qs}` : ''}`,
      )
      setTeamStats(response.data)
      setError('')
    } catch (error: any) {
      setError(error.response?.data?.message || t('errorLoad'))
      setTeamStats(null)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const clearRange = () => {
    setFrom('')
    setTo('')
  }

  const applyQuickRange = (days: number) => {
    setFrom(daysAgoStr(days))
    setTo(todayStr())
  }

  const getAttendanceBarColor = (rate: number) => {
    if (rate >= 80) return 'bg-success'
    if (rate >= 50) return 'bg-warning'
    return 'bg-danger'
  }

  const getAttendanceBadgeVariant = (
    rate: number,
  ): 'success' | 'warning' | 'danger' => {
    if (rate >= 80) return 'success'
    if (rate >= 50) return 'warning'
    return 'danger'
  }

  if (permissionsLoading || loadingTeams || loading) {
    return (
      <div className="text-center py-12 text-text-muted">{t('loading')}</div>
    )
  }

  if (permissionsError) {
    return (
      <div className="text-center py-12 text-danger">{permissionsError}</div>
    )
  }

  if (!activeTeam) {
    return (
      <div className="text-center py-16 bg-surface rounded-xl shadow border border-border-subtle">
        <div className="text-6xl mb-4">📊</div>
        <h3 className="text-xl font-semibold text-text-primary mb-2">
          {t('selectTeamTitle')}
        </h3>
        <p className="text-text-secondary mb-6">{t('selectTeamDesc')}</p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-text-primary">{t('title')}</h1>
        <p className="text-text-secondary">
          {activeTeam.name} · {activeTeam.club?.name}
        </p>
      </div>

      {/* ── CABECERA: filtro por rango de fechas ── */}
      <Card className="mb-6">
        <CardBody>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <Input
              label={t('filters.from')}
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input
              label={t('filters.to')}
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
            />
            <div className="flex flex-wrap gap-2 lg:col-span-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => applyQuickRange(7)}
              >
                {t('filters.last7')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => applyQuickRange(30)}
              >
                {t('filters.last30')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => applyQuickRange(90)}
              >
                {t('filters.last90')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearRange}
                disabled={!hasRange}
              >
                ✕ {t('filters.clear')}
              </Button>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 flex-wrap min-h-[1.5rem]">
            {invalidRange ? (
              <span className="text-xs text-danger font-medium">
                ⚠ {t('filters.invalidRange')}
              </span>
            ) : hasRange ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-primary/40 bg-brand-primary/10 px-2.5 py-1 text-[11px] font-semibold text-brand-primary">
                📅{' '}
                {t('filters.activeRange', {
                  from: from || '…',
                  to: to || '…',
                })}
              </span>
            ) : (
              <span className="text-xs text-text-muted">
                {t('filters.allTime')}
              </span>
            )}
            {refreshing && (
              <span className="text-xs text-text-muted animate-pulse">
                {t('filters.refreshing')}
              </span>
            )}
          </div>
        </CardBody>
      </Card>

      {error && (
        <div className="bg-danger/10 text-danger p-4 rounded-lg mb-4 border border-danger/20">
          {error}
        </div>
      )}

      {teamStats ? (
        <div
          className={
            refreshing ? 'opacity-60 pointer-events-none transition' : 'transition'
          }
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <Card>
              <CardBody className="text-center">
                <p className="text-3xl font-bold text-text-primary">
                  {teamStats.summary.totalSessions}
                </p>
                <p className="text-sm text-text-secondary">
                  {t('summary.sessions')}
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="text-center">
                <p className="text-3xl font-bold text-text-primary">
                  {teamStats.summary.totalPlayers}
                </p>
                <p className="text-sm text-text-secondary">
                  {t('summary.players')}
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="text-center">
                <p className="text-3xl font-bold text-text-primary">
                  {teamStats.summary.totalAttendances}
                </p>
                <p className="text-sm text-text-secondary">
                  {t('summary.records')}
                </p>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="text-center">
                <p className="text-3xl font-bold text-brand-primary">
                  {teamStats.summary.attendanceRate}%
                </p>
                <p className="text-sm text-text-secondary">
                  {t('summary.avgAttendance')}
                </p>
              </CardBody>
            </Card>
          </div>

          <Card className="mb-6">
            <CardBody>
              <h2 className="text-lg font-semibold text-text-primary mb-4">
                {t('distributionTitle')}
              </h2>
              <div className="grid grid-cols-4 gap-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-success">
                    {teamStats.summary.totalPresent}
                  </p>
                  <p className="text-xs text-text-muted">
                    {t('distribution.present')}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-danger">
                    {teamStats.summary.totalAbsent}
                  </p>
                  <p className="text-xs text-text-muted">
                    {t('distribution.absent')}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-warning">
                    {teamStats.summary.totalLate}
                  </p>
                  <p className="text-xs text-text-muted">
                    {t('distribution.late')}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-info">
                    {teamStats.summary.totalExcused}
                  </p>
                  <p className="text-xs text-text-muted">
                    {t('distribution.excused')}
                  </p>
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="text-lg font-semibold text-text-primary mb-4">
                {t('playersStatsTitle')}
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-surface-elevated">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-text-muted uppercase">
                        {t('columns.number')}
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-text-muted uppercase">
                        {t('columns.player')}
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-text-muted uppercase">
                        {t('columns.total')}
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-text-muted uppercase">
                        ✅
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-text-muted uppercase">
                        ❌
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-text-muted uppercase">
                        ⏰
                      </th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-text-muted uppercase">
                        📝
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-text-muted uppercase">
                        {t('columns.attendancePct')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {teamStats.playersStats.map((item) => (
                      <tr
                        key={item.player.id}
                        className="hover:bg-surface-elevated transition"
                      >
                        <td className="px-4 py-3 text-sm text-text-secondary">
                          {item.player.number || '-'}
                        </td>
                        <td className="px-4 py-3">
                          {canViewPlayerProfile && item.player.username ? (
                            <Link
                              href={`/users/${item.player.username.replace('@', '')}`}
                              className="font-medium text-text-primary hover:text-brand-primary transition flex items-center gap-2"
                            >
                              {item.player.name} {item.player.lastName}
                              {item.player.isGhost && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-warning/20 text-warning font-bold uppercase">
                                  {t('ghostBadge')}
                                </span>
                              )}
                            </Link>
                          ) : (
                            <span className="font-medium text-text-primary flex items-center gap-2">
                              {item.player.name} {item.player.lastName}
                              {item.player.isGhost && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-warning/20 text-warning font-bold uppercase">
                                  {t('ghostBadge')}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-text-secondary">
                          {item.stats.total}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-success font-medium">
                          {item.stats.present}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-danger font-medium">
                          {item.stats.absent}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-warning font-medium">
                          {item.stats.late}
                        </td>
                        <td className="px-4 py-3 text-center text-sm text-info font-medium">
                          {item.stats.excused}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 bg-border-subtle rounded-full h-2 min-w-[60px]">
                              <div
                                className={`h-2 rounded-full ${getAttendanceBarColor(item.stats.attendanceRate)}`}
                                style={{
                                  width: `${item.stats.attendanceRate}%`,
                                }}
                              />
                            </div>
                            <Badge
                              variant={getAttendanceBadgeVariant(
                                item.stats.attendanceRate,
                              )}
                            >
                              {item.stats.attendanceRate}%
                            </Badge>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : (
        <div className="text-center py-12 bg-surface rounded-xl shadow border border-border-subtle">
          <div className="text-4xl mb-4">📊</div>
          <p className="text-text-secondary">{t('noStats')}</p>
        </div>
      )}
    </div>
  )
}