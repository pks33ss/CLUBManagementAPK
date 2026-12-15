'use client'

import { useParams, usePathname } from 'next/navigation'
import { RivalsButton } from '@/components/teams/TeamStatsNav'

export default function TeamRivalsLink({ teamId }: { teamId?: string }) {
  const params = useParams()
  const pathname = usePathname()
  const id =
    teamId ??
    (params?.id as string | undefined) ??
    pathname?.match(/\/teams\/([^/]+)/)?.[1]

  if (!id || id === 'undefined') return null

  return (
    <div className="w-full flex justify-end mb-6">
      <RivalsButton teamId={id} />
    </div>
  )
}