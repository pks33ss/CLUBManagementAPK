'use client'

import { useCallback, useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import api, { invalidateCache } from '@/lib/api'
import { Button } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { MatchAIImportModal } from '@/components/matches/MatchAIImportModal'
import { normName, type MatchPlayerLite, type MatchStatInput } from '@/lib/matches/aiStatsImport'

interface OpponentLite {
  id: string
  number: number
  name: string | null
}

interface Props {
  matchId: string
  teamId: string
  matchLabel: string
  opponents: OpponentLite[]
  /** Guard del borrador del tab: devuelve false si el usuario cancela. */
  guardDirty: () => boolean
  /** Recarga rivales del servidor y devuelve la lista fresca (con ids nuevos). */
  reloadOpponents: () => Promise<OpponentLite[]>
  /** Invalida cachés + recarga stats/rivales + onUpdate del partido. */
  onFinished: () => void | Promise<void>
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const UI_ES = { button: 'Importar desde archivo' }
const UI_EN = { button: 'Import from file' }

export function MatchOpponentAIImportLauncher({
  matchId,
  teamId,
  matchLabel,
  opponents,
  guardDirty,
  reloadOpponents,
  onFinished,
  size = 'sm',
  className,
}: Props) {
  const locale = useLocale()
  const U = locale === 'en' ? UI_EN : UI_ES
  const { userMe } = useActiveTeam()
  const [open, setOpen] = useState(false)

  const canUseAI =
    userMe?.licenseType === 'PRO' || userMe?.licenseType === 'ENTERPRISE'

  const roster: MatchPlayerLite[] = useMemo(() => {
    const list = Array.isArray(opponents) ? opponents : []
    const seen = new Set<string>()
    const out: MatchPlayerLite[] = []
    for (const o of list) {
      if (!o || typeof o.id !== 'string' || o.id.length === 0) continue
      if (seen.has(o.id)) continue
      seen.add(o.id)
      out.push({
        id: o.id,
        number: Number.isFinite(o.number) ? o.number : 0,
        name: (o.name ?? '').trim() || null,
      })
    }
    return out.sort((a, b) => a.number - b.number)
  }, [opponents])

  /** Actualiza un rival existente: mismo endpoint que la edición manual de celdas. */
  const handleSaveStats = useCallback(
    async (opponentId: string, stats: MatchStatInput) => {
      await api.patch(`/matches/${matchId}/opponents/${opponentId}`, stats)
    },
    [matchId],
  )

  /**
   * Crea los rivales nuevos en el servidor y devuelve sus ids reales:
   * POST crea, GET recarga, y se empareja por dorsal (y por nombre como
   * respaldo) para que el modal pueda escribirles las stats a continuación.
   */
  const handleCreatePlayers = useCallback(
    async (rows: { number: number; name: string }[]): Promise<MatchPlayerLite[]> => {
      if (rows.length === 0) return []
      await api.post(`/matches/${matchId}/opponents`, {
        players: rows.map((r) => ({
          number: r.number,
          name: r.name || undefined,
        })),
      })
      invalidateCache(`/matches/${matchId}/opponents`)
      const fresh = await reloadOpponents()

      const byNumber = new Map<number, MatchPlayerLite>()
      const byName = new Map<string, MatchPlayerLite>()
      for (const o of fresh) {
        const lite: MatchPlayerLite = {
          id: o.id,
          number: o.number,
          name: (o.name ?? '').trim() || null,
        }
        if (!byNumber.has(o.number)) byNumber.set(o.number, lite)
        const k = normName(o.name)
        if (k && !byName.has(k)) byName.set(k, lite)
      }

      const out: MatchPlayerLite[] = []
      const used = new Set<string>()
      for (const r of rows) {
        const hitNum = byNumber.get(r.number)
        const hit =
          hitNum && !used.has(hitNum.id)
            ? hitNum
            : byName.get(normName(r.name))
        if (hit && !used.has(hit.id)) {
          used.add(hit.id)
          out.push(hit)
        }
      }
      return out
    },
    [matchId, reloadOpponents],
  )

  const handleFinished = useCallback(async () => {
    invalidateCache(`/matches/${matchId}/basketball-stats`)
    invalidateCache(`/matches/${matchId}/opponents`)
    await onFinished()
  }, [matchId, onFinished])

  const tryOpen = () => {
    if (!guardDirty()) return
    setOpen(true)
  }

  // Licencia insuficiente: el botón no existe en el DOM.
  if (!canUseAI) return null

  return (
    <>
      <Button size={size} variant="secondary" className={className} onClick={tryOpen}>
        🤖 {U.button}
      </Button>

      <MatchAIImportModal
        open={open}
        onClose={() => setOpen(false)}
        enabled={canUseAI}
        teamId={teamId}
        matchLabel={matchLabel}
        players={roster}
        onSaveStats={handleSaveStats}
        onCreatePlayers={handleCreatePlayers}
        onFinished={handleFinished}
      />
    </>
  )
}

export default MatchOpponentAIImportLauncher