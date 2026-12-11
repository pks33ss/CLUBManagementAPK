'use client'

import { useEffect } from 'react'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { deriveThemeColors } from '@/lib/colors/palette'

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { activeTeam } = useActiveTeam()

  useEffect(() => {
    const primary = activeTeam?.primaryColor ?? '#00E676'
    const secondary = activeTeam?.secondaryColor ?? '#000000'
    const theme = deriveThemeColors(primary, secondary)

    const root = document.documentElement
    root.style.setProperty('--color-primary', theme.primary)
    root.style.setProperty('--color-secondary', theme.secondary)
    root.style.setProperty('--color-surface', theme.surface)
    root.style.setProperty('--color-surface-elevated', theme.surfaceElevated)
    root.style.setProperty('--color-text-primary', theme.textPrimary)
    root.style.setProperty('--color-text-secondary', theme.textSecondary)
    root.style.setProperty('--color-border', theme.border)
  }, [activeTeam?.primaryColor, activeTeam?.secondaryColor])

  return <>{children}</>
}