'use client'

import { useEffect } from 'react'
import { useActiveTeam } from '@/lib/ActiveTeamContext'

const DEFAULT_SECONDARY = '#0A0A0A'

// Ajustar luminosidad de un color hex (factor: 0-2, donde 1 = original)
function adjustBrightness(hex: string, factor: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.substring(0, 2), 16)
  const g = parseInt(clean.substring(2, 4), 16)
  const b = parseInt(clean.substring(4, 6), 16)

  const nr = Math.min(255, Math.max(0, Math.round(r * factor)))
  const ng = Math.min(255, Math.max(0, Math.round(g * factor)))
  const nb = Math.min(255, Math.max(0, Math.round(b * factor)))

  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`
}

// Calcular luminosidad relativa (0-1)
function getLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.substring(0, 2), 16) / 255
  const g = parseInt(clean.substring(2, 4), 16) / 255
  const b = parseInt(clean.substring(4, 6), 16) / 255

  const [rs, gs, bs] = [r, g, b].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  )

  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs
}

export default function ThemeApplier({ children }: { children: React.ReactNode }) {
  const { activeTeam } = useActiveTeam()

  useEffect(() => {
    const secondary =
      activeTeam?.secondaryColor ??
      activeTeam?.club?.secondaryColor ??
      DEFAULT_SECONDARY

    const root = document.documentElement
    const luminance = getLuminance(secondary)

    // Actualizar color secundario base
    root.style.setProperty('--brand-secondary', secondary)
    root.style.setProperty('--bg-base', secondary)

    // Ajustar superficies según la luminosidad del secundario
    if (luminance < 0.15) {
      // Secundario muy oscuro → aclarar superficies
      root.style.setProperty('--surface', adjustBrightness(secondary, 1.5))
      root.style.setProperty('--surface-elevated', adjustBrightness(secondary, 2.0))
      root.style.setProperty('--border-subtle', adjustBrightness(secondary, 2.5))
    } else if (luminance > 0.7) {
      // Secundario muy claro → oscurecer superficies
      root.style.setProperty('--surface', adjustBrightness(secondary, 0.85))
      root.style.setProperty('--surface-elevated', adjustBrightness(secondary, 0.75))
      root.style.setProperty('--border-subtle', adjustBrightness(secondary, 0.65))
    } else {
      // Secundario medio → usar tonos cercanos
      root.style.setProperty('--surface', adjustBrightness(secondary, 0.9))
      root.style.setProperty('--surface-elevated', adjustBrightness(secondary, 0.8))
      root.style.setProperty('--border-subtle', adjustBrightness(secondary, 0.7))
    }
  }, [activeTeam?.secondaryColor, activeTeam?.club?.secondaryColor])

  return <>{children}</>
}