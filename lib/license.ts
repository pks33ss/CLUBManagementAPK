// Licencias que habilitan las estadísticas personalizadas.
const CUSTOM_STATS_LICENSES = ['PRO', 'ENTERPRISE'] as const

export function hasCustomStatsLicense(licenseType?: string | null): boolean {
  if (!licenseType) return false
  return (CUSTOM_STATS_LICENSES as readonly string[]).includes(licenseType)
}