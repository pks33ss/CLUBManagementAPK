'use client'

import { useCallback, useState } from 'react'
import { useLocale } from 'next-intl'
import { Button } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { MatchAIImportModal } from '@/components/matches/MatchAIImportModal'
import type {
  MatchCommitResult,
  MatchPlayerLite,
  MatchStatInput,
} from '@/lib/matches/aiStatsImport'

interface Props {
  teamId: string
  matchLabel: string
  players: MatchPlayerLite[]
  onSaveStats: (playerId: string, stats: MatchStatInput) => Promise<void>
  onCreatePlayers?: (rows: { number: number; name: string }[]) => Promise<MatchPlayerLite[]>
  onFinished?: (result: MatchCommitResult) => void | Promise<void>
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const LABEL_ES = { button: 'Importar desde archivo' }
const LABEL_EN = { button: 'Import from file' }

export function MatchAIImportButton({
  teamId,
  matchLabel,
  players,
  onSaveStats,
  onCreatePlayers,
  onFinished,
  size = 'sm',
  className,
}: Props) {
  const locale = useLocale()
  const T = locale === 'en' ? LABEL_EN : LABEL_ES
  const { userMe } = useActiveTeam()
  const [open, setOpen] = useState(false)

  const canUseAI =
    userMe?.licenseType === 'PRO' || userMe?.licenseType === 'ENTERPRISE'

  const handleFinished = useCallback(
    async (result: MatchCommitResult) => {
      if (onFinished) await onFinished(result)
    },
    [onFinished],
  )

  if (!canUseAI || !Array.isArray(players) || players.length === 0) return null

  return (
    <>
      <Button
        size={size}
        variant="secondary"
        className={className}
        onClick={() => setOpen(true)}
      >
        🤖 {T.button}
      </Button>

      <MatchAIImportModal
        open={open}
        onClose={() => setOpen(false)}
        enabled={canUseAI}
        teamId={teamId}
        matchLabel={matchLabel}
        players={players}
        onSaveStats={onSaveStats}
        onCreatePlayers={onCreatePlayers}
        onFinished={handleFinished}
      />
    </>
  )
}

export default MatchAIImportButton