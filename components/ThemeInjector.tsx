'use client'

import { useEffect } from 'react'
import { useActiveTeam } from '@/lib/ActiveTeamContext'

const DEFAULT_PRIMARY = '#00E676'
const DEFAULT_SECONDARY = '#0A0A0A'

export default function ThemeInjector({
  children,
}: {
  children: React.ReactNode
}) {
  const { activeTeam } = useActiveTeam()

  useEffect(() => {
    const primary =
      activeTeam?.primaryColor ??
      activeTeam?.club?.primaryColor ??
      DEFAULT_PRIMARY
    const secondary =
      activeTeam?.secondaryColor ??
      activeTeam?.club?.secondaryColor ??
      DEFAULT_SECONDARY

    const root = document.documentElement
    root.style.setProperty('--color-primary', primary)
    root.style.setProperty('--color-secondary', secondary)
  }, [
    activeTeam?.primaryColor,
    activeTeam?.secondaryColor,
    activeTeam?.club?.primaryColor,
    activeTeam?.club?.secondaryColor,
  ])

  return <>{children}</>
}