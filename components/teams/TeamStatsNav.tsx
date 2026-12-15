'use client'

import { useParams, usePathname } from 'next/navigation'
import { Link } from '@/navigation'

export function RivalsButton({
  teamId,
  userLicenseType,
}: {
  teamId: string
  userLicenseType?: string
}) {
  // Solo visible si el USUARIO tiene licencia PRO o ENTERPRISE
  if (userLicenseType !== 'PRO' && userLicenseType !== 'ENTERPRISE') {
    return null
  }

  return (
    <Link
      href={`/teams/${teamId}/rivals`}
      aria-label="Abrir los datos de rivales de este equipo"
      className="group inline-flex items-center gap-2 rounded-lg border border-brand-primary/40 bg-gradient-to-r from-brand-primary/15 to-info/10 px-4 py-2 text-sm font-bold text-brand-primary transition hover:border-brand-primary hover:from-brand-primary/25 hover:to-info/20 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.6-3.6M11 8v6M8 11h6" />
      </svg>
      Datos Rivales
      <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">
        →
      </span>
    </Link>
  )
}

export default function TeamStatsNav({
  mode,
  teamId,
  userLicenseType,
}: {
  mode: 'stats' | 'rivals'
  teamId?: string
  userLicenseType?: string
}) {
  const params = useParams()
  const pathname = usePathname()

  const fromParams = (params?.id as string | undefined) ?? undefined
  const fromPath = pathname?.match(/\/teams\/([^/]+)/)?.[1]
  const id = teamId ?? fromParams ?? fromPath

  if (!id || id === 'undefined') return null

  const backHref = mode === 'stats' ? `/teams/${id}` : `/teams/${id}/stats`
  const backLabel = mode === 'stats' ? 'Volver al equipo' : 'Volver a estadísticas'

  return (
    <div className="w-full flex items-center justify-between gap-3 mb-6 flex-wrap">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-primary hover:underline"
      >
        <span aria-hidden="true">←</span>
        {backLabel}
      </Link>

      {mode === 'stats' && (
        <RivalsButton teamId={id} userLicenseType={userLicenseType} />
      )}
    </div>
  )
}