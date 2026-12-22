'use client'

import { useMemo } from 'react'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { MatchAIImportButton } from '@/components/matches/MatchAIImportButton'
import type { MatchPlayerLite, MatchStatInput } from '@/lib/matches/aiStatsImport'

interface Props {
  matchId: string
  teamId: string
  matchLabel: string
  /** Roster real del partido: id = userId, number = dorsal, name = apellidos + nombre. */
  players: MatchPlayerLite[]
  /** Recibe las stats decodificadas. Escribe en borrador o persiste, según el caller. */
  onSaveStats: (playerId: string, stats: MatchStatInput) => Promise<void>
  /** Opcional: solo se llama al terminar. El caller decide si refresca. */
  onFinished?: () => void | Promise<void>
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function MatchAIImportLauncher({
  matchId,
  teamId,
  matchLabel,
  players,
  onSaveStats,
  onFinished,
  size = 'sm',
  className,
}: Props) {
  const { userMe } = useActiveTeam()
  const canUseAI =
    userMe?.licenseType === 'PRO' || userMe?.licenseType === 'ENTERPRISE'

  const roster: MatchPlayerLite[] = useMemo(() => {
    const list = Array.isArray(players) ? players : []
    const seen = new Set<string>()
    const out: MatchPlayerLite[] = []

    for (const p of list) {
      if (!p || typeof p.id !== 'string' || p.id.length === 0) continue
      if (seen.has(p.id)) continue
      seen.add(p.id)
      out.push({
        id: p.id,
        number: Number.isFinite(p.number) ? p.number : 0,
        name: (p.name ?? '').trim() || null,
      })
    }

    return out.sort((a, b) => a.number - b.number)
  }, [players])

  if (!canUseAI || roster.length === 0) return null

  return (
    <MatchAIImportButton
      teamId={teamId}
      matchLabel={matchLabel}
      players={roster}
      onSaveStats={onSaveStats}
      onFinished={async () => {
        if (onFinished) await onFinished()
      }}
      size={size}
      className={className}
    />
  )
}

export default MatchAIImportLauncher