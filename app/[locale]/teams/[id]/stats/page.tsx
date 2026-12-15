// archivo: frontend-web/app/[locale]/teams/[id]/stats/page.tsx
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Link } from '@/navigation'
import { useLocale, useTranslations } from 'next-intl'
import api, { cachedGet, invalidateCache } from '@/lib/api'
import { matchesApi } from '@/lib/api/matches'
import { Card, CardBody, Button } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { usePermissionsContext } from '@/lib/permissions/permissions-provider'
import { Can } from '@/lib/permissions/can'
import TeamStatsView from './_components/TeamStatsView'
import TeamOpponentPlayersCard from './_components/TeamOpponentPlayersCard'
import NewStatSessionModal from './_components/NewStatSessionModal'
import NewCustomStatSessionModal from './_components/NewCustomStatSessionModal'
import SessionTypeFilter, {
  SESSION_TYPE_META,
  normalizeSessionType,
} from './_components/SessionTypeFilter'
import { customStatSessionsApi } from '@/lib/api/customStatSessions'
import StatSessionView from './_components/StatSessionView'
import CustomLiveSessionView from './_components/CustomLiveSessionView'
import { hasCustomStatsLicense } from '@/lib/license'
import type {
  SeasonOption,
  MatchOption,
  TeamOption,
  StatsFiltersValue,
} from '@/components/StatsFilters'
import { EMPTY_FILTERS } from '@/components/StatsFilters'
import TeamRivalsLink from '@/components/teams/TeamRivalsLink'
import TeamStatsNav from '@/components/teams/TeamStatsNav'

interface TeamLite {
  id: string
  name: string
  sport: string
  club?: { id: string; name: string }
}

interface StatSessionSummary {
  id: string
  type: string
  label: string
  statDate: string
  opponent: string | null
  location?: 'HOME' | 'AWAY' | null
  teamScore: number | null
  opponentScore: number | null
  playerCount: number
  includeInTeamStats: boolean
  closedAt: string | null
  createdAt: string
  match: {
    id: string
    opponent: string
    date: string
    location: string
    season: string | null
    status: string
  } | null
}

type StatsMode = 'aggregate' | 'session' | 'custom'

export default function TeamStatsPage() {
  const params = useParams()
  const router = useRouter()
  const teamId = params.id as string
  const t = useTranslations('Stats')
  const tCommon = useTranslations('Common')

    const locale = useLocale()
  // Respaldo bilingüe: si falta una clave en messages, pinta el texto correcto
  // en vez de romper el render con MISSING_MESSAGE.
  const SESSION_TEXT: Record<'es' | 'en', Record<string, string>> = {
    es: {
      badgeTraining: 'En el agregado',
      badgeUsedInMatch: 'Usada en partido',
      badgePendingClose: 'Pendiente de cierre',
      playersCount: '{count} jugadoras',
      linkedToMatch: 'Vinculada al partido vs {opponent} · {date}',
    },
    en: {
      badgeTraining: 'In aggregate',
      badgeUsedInMatch: 'Used in match',
      badgePendingClose: 'Pending close',
      playersCount: '{count} players',
      linkedToMatch: 'Linked to match vs {opponent} · {date}',
    },
  }
  const tx = (key: string, values?: Record<string, any>) => {
    if (t.has(key)) return t(key, values)
    const dict = SESSION_TEXT[locale === 'en' ? 'en' : 'es']
    let out = dict[key] ?? key
    if (values) {
      for (const [k, v] of Object.entries(values)) {
        out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v))
      }
    }
    return out
  }

  const { allTeams, activeTeam, userMe } = useActiveTeam()
  const {
    can,
    loading: permissionsLoading,
    error: permissionsError,
  } = usePermissionsContext()
  const permissionsReady = !permissionsLoading && !permissionsError
  const clubId = activeTeam?.club?.id ?? null

  const canViewStats =
    permissionsReady && can('stats', 'view', { clubId, teamId })
  const canCreateStats =
    permissionsReady && can('stats', 'create', { clubId, teamId })
  const canEditStats =
    permissionsReady && can('stats', 'edit', { clubId, teamId })
  const canAccessPage = canViewStats || canCreateStats || canEditStats

  const [team, setTeam] = useState<TeamLite | null>(null)
  const [seasons, setSeasons] = useState<SeasonOption[]>([])
  const [matches, setMatches] = useState<MatchOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [season, setSeason] = useState<string>('')
  const [mode, setMode] = useState<StatsMode>('aggregate')
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  )
  const [showNewSessionModal, setShowNewSessionModal] = useState(false)
  const [aggregateMode, setAggregateMode] = useState<'matches' | 'trainings'>(
    'matches',
  )
  const [sessions, setSessions] = useState<StatSessionSummary[] | null>(null)
  const [customSessions, setCustomSessions] = useState<any[] | null>(null)
  const [loadingCustomSessions, setLoadingCustomSessions] = useState(false)
  const [showNewCustomSessionModal, setShowNewCustomSessionModal] =
    useState(false)
  const [loadingSessions, setLoadingSessions] = useState(false)
  const [sessionsError, setSessionsError] = useState<string | null>(null)
  const [sessionTypes, setSessionTypes] = useState<string[]>([])
  const [statsFilters, setStatsFilters] = useState<StatsFiltersValue>(() => ({
    ...EMPTY_FILTERS,
    teamIds: [teamId],
  }))

  // Carga inicial — gateada por canAccessPage
  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) {
      router.push('/login')
      return
    }
    if (!permissionsReady) return
    if (!canAccessPage) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    Promise.all([
      cachedGet(`/teams/${teamId}`),
      matchesApi.getTeamSeasons(teamId).catch(() => [] as string[]),
    ])
      .then(([teamData, seasonsRes]) => {
        if (cancelled) return
        setTeam(teamData)
        const seasonList: SeasonOption[] = Array.isArray(seasonsRes)
          ? seasonsRes.map((s) => ({
              id: s,
              name: s,
              startDate: null,
              endDate: null,
            }))
          : []
        setSeasons(seasonList)
      })
      .catch((err) => {
        if (cancelled) return
        if (err.response?.status === 403) {
          setError(t('errorAccess'))
        } else if (err.response?.status === 404) {
          setError(t('errorNotFound'))
        } else {
          setError(err.response?.data?.message || t('errorLoad'))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [teamId, router, t, permissionsReady, canAccessPage])

  const fetchMatches = useCallback(
    async (s: string, teamIdsToFetch: string[]) => {
      if (!teamIdsToFetch || teamIdsToFetch.length === 0) {
        setMatches([])
        return
      }
      try {
        const promises = teamIdsToFetch.map((tid) => {
          const params = new URLSearchParams()
          if (s) params.set('season', s)
          const qs = params.toString()
          return cachedGet(`/matches/team/${tid}${qs ? `?${qs}` : ''}`)
        })
        const responses = await Promise.all(promises)
        const allFinished: MatchOption[] = responses
          .flatMap((res: any) => res)
          .filter((m: any) => m.status === 'FINISHED')
          .map((m: any) => ({
            id: m.id,
            date: m.date,
            opponent: m.opponent,
          }))
        setMatches(allFinished)
      } catch {
        setMatches([])
      }
    },
    [],
  )

  useEffect(() => {
    if (!canViewStats) return
    if (mode === 'aggregate') {
      const activeIds =
        statsFilters.teamIds.length > 0 ? statsFilters.teamIds : [teamId]
      fetchMatches(season, activeIds)
    }
  }, [season, fetchMatches, mode, canViewStats, statsFilters.teamIds, teamId])

  const loadSessions = useCallback(async () => {
    if (!canViewStats) return
    setLoadingSessions(true)
    setSessionsError(null)
    try {
      const data = await cachedGet(`/teams/${teamId}/stat-sessions`)
      setSessions(data.sessions ?? [])
    } catch (err: any) {
      setSessionsError(
        err.response?.data?.message || t('errorLoadSessions'),
      )
      setSessions([])
    } finally {
      setLoadingSessions(false)
    }
  }, [teamId, t, canViewStats])

  const loadCustomSessions = useCallback(async () => {
    if (!canViewStats) return
    setLoadingCustomSessions(true)
    setSessionsError(null)
    try {
      const data = await customStatSessionsApi.list(teamId)
      setCustomSessions(data)
    } catch (err: any) {
      setSessionsError(err.response?.data?.message || t('errorLoadSessions'))
      setCustomSessions([])
    } finally {
      setLoadingCustomSessions(false)
    }
  }, [teamId, t, canViewStats])

  useEffect(() => {
    if (mode === 'session') {
      loadSessions()
    } else if (mode === 'custom') {
      loadCustomSessions()
    }
  }, [mode, loadSessions, loadCustomSessions])

  const teamOptions: TeamOption[] = useMemo(() => {
    if (!team) return []
    const clubId = team.club?.id
    return (allTeams ?? [])
      .filter((t: any) => t.sport === team.sport)
      .filter((t: any) => (clubId ? t.club?.id === clubId : true))
      .map((t: any) => ({
        id: t.id,
        name: t.name,
        category: t.category ?? null,
        sport: t.sport ?? '',
      }))
  }, [team, allTeams])

  // ── Filtro por tipo de sesión (multi-selección; vacío = todas) ──
  const filteredSessions = useMemo(() => {
    const list = sessions ?? []
    if (sessionTypes.length === 0) return list
    const set = new Set(sessionTypes)
    return list.filter((s) => set.has(normalizeSessionType(s.type)))
  }, [sessions, sessionTypes])

  const sessionTypeLabel = (raw: string) => {
    const key = normalizeSessionType(raw)
    const tk = `sessionTypes.${key.toLowerCase()}`
    return t.has(tk) ? t(tk) : SESSION_TYPE_META[key].fallback
  }

  const venueLabel = (loc?: string | null) => {
  if (!loc) return null
  const key = loc === 'HOME' ? 'venueHome' : 'venueAway'
  return t.has(key) ? t(key) : (loc === 'HOME' ? 'Casa' : 'Fuera')
}

const handleNewSessionCreated = (sessionId: string) => {
  setShowNewSessionModal(false)
  setMode('session')
  setSelectedSessionId(sessionId)
  invalidateCache(`/teams/${teamId}/stat-sessions`)
  loadSessions()
}

const handleNewCustomSessionCreated = async () => {
  // 1. Invalidar caché (la URL real es /stat-sessions, no /custom-stat-sessions)
  invalidateCache(`/teams/${teamId}/stat-sessions`)
  
  // 2. Recargar PRIMERO (con await)
  await loadCustomSessions()
  
  // 3. Cerrar modal DESPUÉS
  setShowNewCustomSessionModal(false)
  setMode('custom')
  setSelectedSessionId(null)
}

const handleSessionDeleted = () => {
  
  setSelectedSessionId(null)
  invalidateCache(`/teams/${teamId}/stat-sessions`)
  loadSessions()
}

  const openSession = (sessionId: string) => {
    if (!canViewStats) return
    setSelectedSessionId(sessionId)
  }

  const backToList = () => {
    setSelectedSessionId(null)
    loadSessions()
  }

const backToCustomList = async () => {
  // 1. Invalidar caché (misma URL que usa customStatSessionsApi.list)
  invalidateCache(`/teams/${teamId}/stat-sessions`)
  
  // 2. Recargar PRIMERO (con await)
  await loadCustomSessions()
  
  // 3. Volver a la lista DESPUÉS
  setSelectedSessionId(null)
}

  if (permissionsLoading) {
    return (
      <div className="text-center py-12 text-text-muted">
        {tCommon('loading')}
      </div>
    )
  }

  if (permissionsError) {
    return (
      <div className="text-center py-12 text-danger">{permissionsError}</div>
    )
  }

  if (!canAccessPage) {
    return (
      <div className="text-center py-16 bg-surface rounded-xl shadow border border-border-subtle">
        <div className="text-6xl mb-4">🔒</div>
        <h3 className="text-xl font-semibold text-text-primary mb-2">
          Sin acceso
        </h3>
        <p className="text-text-secondary mb-6">
          No tienes permisos para ver o gestionar las estadísticas de este
          equipo.
        </p>
        <Link
          href={`/teams/${teamId}`}
          className="text-brand-primary hover:underline"
        >
          {t('backToTeam')}
        
        </Link>
        
      </div>
    )
  }

  if (loading) {
    return (
      <div className="text-center py-12 text-text-muted">
        {t('loadingStats')}
      </div>
    )
  }

  if (error || !team) {
    return (
      <div className="text-center py-12">
        <div className="text-6xl mb-4">❌</div>
        <h2 className="text-xl font-bold text-text-primary mb-2">
          {tCommon('error')}
        </h2>
        <p className="text-text-secondary mb-6">{error}</p>
        <Link
          href={`/teams/${teamId}`}
          className="text-brand-primary hover:underline"
        >
          {t('backToTeam')}
        </Link>

      </div>
    )
  }

  const showSessionDetail = mode === 'session' && selectedSessionId
  const showSessionList = mode === 'session' && !selectedSessionId
  const showCustomSessionDetail = mode === 'custom' && !!selectedSessionId

  return (
    <div>

 <TeamStatsNav mode="stats" userLicenseType={userMe?.licenseType} />
      <Card className="mb-6">
        <CardBody>
          <div className="flex justify-between items-start flex-wrap gap-3">
            <div>
              <h1 className="text-3xl font-bold text-text-primary">
                {t('title', { team: team.name })}
              </h1>
              <p className="text-text-secondary mt-1">{t('subtitle')}</p>
            </div>
          </div>

          {canViewStats && (
            <div className="flex gap-2 mt-4 border-b border-border-subtle">
              <button
                type="button"
                onClick={() => {
                  setMode('aggregate')
                  setSelectedSessionId(null)
                }}
                className={`px-4 py-2 text-sm font-medium transition -mb-px border-b-2 ${
                  mode === 'aggregate'
                    ? 'border-brand-primary text-brand-primary'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                {t('viewAggregate')}
              </button>
              <button
                type="button"
                onClick={() => setMode('session')}
                className={`px-4 py-2 text-sm font-medium transition -mb-px border-b-2 ${
                  mode === 'session'
                    ? 'border-brand-primary text-brand-primary'
                    : 'border-transparent text-text-secondary hover:text-text-primary'
                }`}
              >
                {t('viewSessions')}
              </button>
              {hasCustomStatsLicense(userMe?.licenseType) && (
                <button
                  type="button"
                  onClick={() => setMode('custom')}
                  className={`px-4 py-2 text-sm font-medium transition -mb-px border-b-2 ${
                    mode === 'custom'
                      ? 'border-brand-primary text-brand-primary'
                      : 'border-transparent text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {t('viewCustomSessions')}
                </button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {!canViewStats && (canCreateStats || canEditStats) && (
        <Card>
          <CardBody className="text-center py-12">
            <div className="text-5xl mb-4">📊</div>
            <h3 className="text-lg font-semibold text-text-primary mb-2">
              No tienes permiso para ver las estadísticas
            </h3>
            <p className="text-text-secondary mb-6">
              Puedes crear o editar sesiones de estadísticas, pero necesitas el
              permiso de visualización para ver los resultados.
            </p>
            <Can
              resource="stats"
              action="create"
              clubId={clubId}
              teamId={teamId}
            >
              <Button onClick={() => setShowNewSessionModal(true)}>
                {t('newSession')}
              </Button>
            </Can>
          </CardBody>
        </Card>
      )}

      {canViewStats && mode === 'aggregate' && (
        <div className="space-y-6">
          <TeamStatsView
            teamId={teamId}
            teamSport={team.sport}
            seasons={seasons}
            matches={matches}
            teams={teamOptions}
            onSeasonChange={setSeason}
            onFiltersChange={setStatsFilters}
            onAggregateModeChange={setAggregateMode}
          />
          {aggregateMode === 'matches' && team.sport !== 'PADEL' && (
            <TeamOpponentPlayersCard
              teamId={teamId}
              filters={{
                season: statsFilters.seasonId,
                from: statsFilters.from,
                to: statsFilters.to,
                matchIds: statsFilters.matchIds,
              }}
            />
          )}
        </div>
      )}

      {canViewStats && showSessionList && (
        <Card>
          <CardBody>
            <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('sessionsTitle', { count: filteredSessions.length })}
              </h2>
              <div className="flex items-center gap-2 flex-wrap">
                <SessionTypeFilter
                  sessions={sessions ?? []}
                  selected={sessionTypes}
                  onChange={setSessionTypes}
                  disabled={loadingSessions}
                />
                <Can
                  resource="stats"
                  action="create"
                  clubId={clubId}
                  teamId={teamId}
                >
                  <Button size="sm" onClick={() => setShowNewSessionModal(true)}>
                    {t('newSession')}
                  </Button>
                </Can>
              </div>
            </div>

            {loadingSessions ? (
              <p className="text-center py-6 text-text-muted">
                {t('loadingSessions')}
              </p>
            ) : sessionsError ? (
              <p className="text-center py-6 text-danger">{sessionsError}</p>
            ) : !sessions || sessions.length === 0 ? (
              <div className="text-center py-10">
                <div className="text-5xl mb-3">📊</div>
                <p className="text-text-muted mb-4">{t('noSessions')}</p>
                <Can
                  resource="stats"
                  action="create"
                  clubId={clubId}
                  teamId={teamId}
                >
                  <Button onClick={() => setShowNewSessionModal(true)}>
                    {t('createFirstSession')}
                  </Button>
                </Can>
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="text-center py-10">
                <div className="text-5xl mb-3">🔍</div>
                <p className="text-text-muted mb-4">
                  {t.has('filterNoResults')
                    ? t('filterNoResults')
                    : 'No hay sesiones de los tipos seleccionados.'}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setSessionTypes([])}
                >
                  {t.has('filterClear') ? t('filterClear') : 'Limpiar'}
                </Button>
              </div>
            ) : (
              <div className="space-y-1">
                {filteredSessions.map((s) => {
                  const typeKey = normalizeSessionType(s.type)
                  const typeMeta = SESSION_TYPE_META[typeKey]
                  const isTrainingIncluded =
                    s.type === 'TRAINING' && s.includeInTeamStats
                  const isClosed = !!s.closedAt
                  const isUsedInMatch = !!s.match
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openSession(s.id)}
                      className="w-full text-left p-3 rounded-lg border border-border-subtle hover:border-brand-primary transition flex items-center gap-3"
                    >
                      <span
                        className={`shrink-0 w-10 h-10 rounded-lg border flex items-center justify-center text-xl ${typeMeta.tile}`}
                        title={sessionTypeLabel(s.type)}
                      >
                        {typeMeta.icon}
                      </span>
<div className="flex-1 min-w-0">
  <div className="flex items-center gap-2 flex-wrap">
    <p className="text-sm font-medium text-text-primary truncate">
      {s.label}
    </p>
    {isTrainingIncluded && (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-primary/15 text-brand-primary border border-brand-primary/30">
        🟢 {tx('badgeTraining')}
      </span>
    )}
    {isUsedInMatch && (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
        🔵 {tx('badgeUsedInMatch')}
      </span>
    )}
    {!isClosed && (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-warning/15 text-warning border border-warning/30">
        🟡 {tx('badgePendingClose')}
      </span>
    )}
  </div>
  <p className="text-xs text-text-muted truncate mt-0.5">
    {new Date(s.statDate).toLocaleDateString()} ·{' '}
    {tx('playersCount', { count: s.playerCount })} ·{' '}
    <span className="text-text-secondary">{sessionTypeLabel(s.type)}</span>
  </p>
  {/* Localización + rival para sesiones de partido */}
  {s.type !== 'TRAINING' && (s.location || s.opponent) && (
    <p className="text-[11px] text-text-secondary mt-0.5 flex items-center gap-1.5">
      {s.location && (
        <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
          s.location === 'HOME'
            ? 'bg-success/10 text-success border border-success/30'
            : 'bg-info/10 text-info border border-info/30'
        }`}>
          {s.location === 'HOME' ? '🏠' : '✈️'} {venueLabel(s.location)}
        </span>
      )}
      {s.opponent && (
        <span className="truncate">vs {s.opponent}</span>
      )}
    </p>
  )}
  {/* Marcador si está cerrada */}

  {s.match && (
    <p className="text-[10px] text-brand-primary mt-0.5">
      {tx('linkedToMatch', {
        opponent: s.match.opponent,
        date: new Date(s.match.date).toLocaleDateString(),
      })}
    </p>
  )}
</div>
<div className="w-24 shrink-0 text-right">
  {isClosed && s.teamScore != null && s.opponentScore != null && (
    <span className="inline-block text-lg font-bold font-mono text-white bg-brand-primary rounded-lg px-3 py-1">
      {s.teamScore}–{s.opponentScore}
    </span>
  )}
</div>
                    </button>
                  )
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {canViewStats && mode === 'custom' && !selectedSessionId && (
        <Card>
          <CardBody>
            <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
              <h2 className="text-lg font-semibold text-text-primary">
                {t('customSessionsTitle', {
                  count: customSessions?.length ?? 0,
                })}
              </h2>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    router.push(`/teams/${teamId}/stats/custom-metrics`)
                  }
                >
                  ⚙️ {t('manageMetrics')}
                </Button>
                <Can
                  resource="stats"
                  action="create"
                  clubId={clubId}
                  teamId={teamId}
                >
                  <Button
                    size="sm"
                    onClick={() => setShowNewCustomSessionModal(true)}
                  >
                    {t('newCustomSession')}
                  </Button>
                </Can>
              </div>
            </div>

            {loadingCustomSessions ? (
              <p className="text-center py-6 text-text-muted">
                {t('loadingSessions')}
              </p>
            ) : sessionsError ? (
              <p className="text-center py-6 text-danger">{sessionsError}</p>
            ) : !customSessions || customSessions.length === 0 ? (
              <div className="text-center py-10">
                <div className="text-5xl mb-3">📊</div>
                <p className="text-text-muted mb-4">{t('noCustomSessions')}</p>
                <Can
                  resource="stats"
                  action="create"
                  clubId={clubId}
                  teamId={teamId}
                >
                  <Button onClick={() => setShowNewCustomSessionModal(true)}>
                    {t('createFirstCustomSession')}
                  </Button>
                </Can>
              </div>
            ) : (
              <div className="space-y-1">
                {customSessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openSession(s.id)}
                    className="w-full text-left p-3 rounded-lg border border-border-subtle hover:border-brand-primary transition flex items-center gap-3"
                  >
                    <div className="text-2xl">🎯</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text-primary truncate">
                        {s.label}
                      </p>
                      <p className="text-xs text-text-muted truncate mt-0.5">
                        {new Date(s.statDate).toLocaleDateString()} ·{' '}
                        {t('playersCount', { count: s.playerCount ?? 0 })}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {canViewStats && showSessionDetail && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={backToList}
            className="text-brand-primary hover:underline text-sm"
          >
            {t('backToSessionList')}
          </button>
          <StatSessionView
            sessionId={selectedSessionId!}
            canEdit={canEditStats}
            canCreate={canCreateStats}
            onDeleted={handleSessionDeleted}
          />
        </div>
      )}

      {canViewStats && showCustomSessionDetail && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={backToCustomList}
            className="text-brand-primary hover:underline text-sm"
          >
            {t('backToSessionList')}
          </button>
          <CustomLiveSessionView
            sessionId={selectedSessionId!}
            teamId={teamId}
            onDeleted={backToCustomList}
          />
        </div>
      )}

      <Can resource="stats" action="create" clubId={clubId} teamId={teamId}>
        {showNewSessionModal && (
          <NewStatSessionModal
            teamId={teamId}
            onClose={() => setShowNewSessionModal(false)}
            onCreated={handleNewSessionCreated}
          />
        )}
      </Can>

      <Can resource="stats" action="create" clubId={clubId} teamId={teamId}>
        {showNewCustomSessionModal && (
          <NewCustomStatSessionModal
            teamId={teamId}
            onClose={() => setShowNewCustomSessionModal(false)}
            onCreated={handleNewCustomSessionCreated}
          />
        )}
      </Can>
    </div>
  )
}