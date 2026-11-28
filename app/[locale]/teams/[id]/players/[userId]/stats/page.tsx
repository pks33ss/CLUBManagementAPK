'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Link } from '@/navigation'
import api from '@/lib/api'
import { teamsApi } from '@/lib/api/teams'
import { matchesApi } from '@/lib/api/matches'
import { usersApi } from '@/lib/api/users'
import PlayerAvatar, { JerseyLabel } from '@/components/PlayerAvatar'
import { Card, CardBody } from '@/components/ui'
import PlayerStatsView from './_components/PlayerStatsView'
import type {
  SeasonOption,
  MatchOption,
  TeamOption,
} from '@/components/StatsFilters'

interface TeamLite {
  id: string
  name: string
  sport: string
  club?: { id: string; name: string }
}

interface PlayerLite {
  id: string
  name: string
  lastName: string
  avatar?: string | null
  profilePhoto?: string | null
  jerseyNumber?: number | null
  position?: string | null
}

export default function PlayerStatsPage() {
  const t = useTranslations('Players.stats')
  const params = useParams()
  const router = useRouter()
  const teamId = params.id as string
  const userId = params.userId as string

  const [team, setTeam] = useState<TeamLite | null>(null)
  const [player, setPlayer] = useState<PlayerLite | null>(null)
  const [seasons, setSeasons] = useState<SeasonOption[]>([])
  const [matches, setMatches] = useState<MatchOption[]>([])
  const [allTeams, setAllTeams] = useState<TeamOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [season, setSeason] = useState<string>('')

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) {
      router.push('/login')
      return
    }

    let cancelled = false
    setLoading(true)

  Promise.all([
    api.get(`/teams/${teamId}`),
    matchesApi.getTeamSeasons(teamId).catch(() => [] as string[]),
    teamsApi.getPlayerTeams(teamId, userId).catch(() => []),
    usersApi.getById(userId).catch(() => null),
  ])
    .then(([teamRes, seasonsRes, playerTeamsRes, userRes]) => {
      if (cancelled) return
      const teamData: TeamLite = teamRes.data
      setTeam(teamData)
      if (userRes) {
        const membership = (userRes.memberships ?? []).find(
          (m: any) => m.team?.id === teamId,
        )
        setPlayer({
          id: userId,
          name: userRes.name,
          lastName: userRes.lastName,
          avatar: userRes.avatar ?? null,
          profilePhoto: (userRes as any).profilePhoto ?? null,
          jerseyNumber: membership?.jerseyNumber ?? null,
          position: membership?.position ?? null,
        })
      }

        const seasonList: SeasonOption[] = Array.isArray(seasonsRes)
          ? seasonsRes.map((s) => ({ id: s, name: s, startDate: null, endDate: null }))
          : []
        setSeasons(seasonList)

        const teamList: TeamOption[] = Array.isArray(playerTeamsRes)
          ? playerTeamsRes.map((tm) => ({
              id: tm.id,
              name: tm.name,
              category: tm.category ?? null,
              sport: tm.sport ?? '',
              isFormer: tm.isFormer ?? false,
            }))
          : []
        setAllTeams(teamList)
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
  }, [teamId, userId, router, t])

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
          return api.get(`/matches/team/${tid}${qs ? `?${qs}` : ''}`)
        })

        const responses = await Promise.all(promises)

        const allFinished: MatchOption[] = responses
          .flatMap((res) => res.data)
          .filter((m: any) => m.status === 'FINISHED')
          .map((m: any) => ({
            id: m.id,
            date: m.date,
            opponent: m.opponent,
          }))

        // Evitar duplicados si un partido aparece en varios equipos (raro pero posible)
        const uniqueMatches = Array.from(
          new Map(allFinished.map((m) => [m.id, m])).values(),
        )

        setMatches(uniqueMatches)
      } catch {
        setMatches([])
      }
    },
    [],
  )

  useEffect(() => {
      fetchMatches(season, [teamId])
  }, [season, fetchMatches, teamId])

const handlePlayerLoaded = useCallback(
  (p: { name: string; lastName: string }) => {
    setPlayer((prev) => ({
      id: userId,
      name: p.name,
      lastName: p.lastName,
      avatar: prev?.avatar ?? null,
      profilePhoto: prev?.profilePhoto ?? null,
      jerseyNumber: prev?.jerseyNumber ?? null,
      position: prev?.position ?? null,
    }))
  },
  [userId],
)

  if (loading) {
    return (
      <div className="text-center py-12 text-text-muted">
        {t('loadingPage')}
      </div>
    )
  }

  if (error || !team) {
    return (
      <div className="text-center py-12">
        <div className="text-6xl mb-4">❌</div>
        <h2 className="text-xl font-bold text-text-primary mb-2">
          {t('errorHeader')}
        </h2>
        <p className="text-text-secondary mb-6">{error}</p>
        <Link
          href={`/teams/${teamId}/stats`}
          className="text-brand-primary hover:underline"
        >
          {t('backToTeamStats')}
        </Link>
      </div>
    )
  }

  return (
    <div>
      <Link
        href={`/teams/${teamId}/stats`}
        className="text-brand-primary hover:underline inline-block mb-6"
      >
        {t('backToTeamStats')}
      </Link>

  <Card className="mb-6">
    <CardBody>
      <div className="flex items-center gap-4">
        <PlayerAvatar user={player} size="xl" />
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold text-text-primary truncate">
            {player ? `${player.name} ${player.lastName}` : t('fallbackName')}
          </h1>
          <p className="text-text-secondary mt-1 truncate">{team.name}</p>
          <JerseyLabel
            jerseyNumber={player?.jerseyNumber}
            position={player?.position}
            className="mt-1.5"
          />
        </div>
      </div>
    </CardBody>
  </Card>

      <PlayerStatsView
        teamId={teamId}
        playerUserId={userId}
        teamSport={team.sport}
        seasons={seasons}
        matches={matches}
        teams={allTeams}
        onPlayerLoaded={handlePlayerLoaded}
        onSeasonChange={setSeason}
        onTeamsChange={(newTeamIds) => {
    // Cuando cambien los equipos seleccionados, recargamos los partidos
    fetchMatches(season, newTeamIds)
  }}
      />
    </div>
  )
}