'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { cachedGet, invalidateCache } from '@/lib/api'

export type TeamAccessState = 'resolving' | 'granted' | 'denied' | 'error'
export type PermissionResource = string
export type PermissionAction = string

export interface ResolvedTeam {
  id: string
  name: string
  sport: string | null
  club: { id: string; name: string } | null
}

export interface AccessCheck {
  resource: string
  action: string
}

interface Options {
  /** Solo afecta a `allows()`. El acceso lo decide GET /teams/:id. */
  resource?: string
  action?: string
  anyOf?: AccessCheck[]
}

function normalizeTeam(raw: any): ResolvedTeam | null {
  if (!raw?.id) return null
  return {
    id: raw.id,
    name: raw.name ?? '',
    sport: raw.sport ?? null,
    club: raw.club?.id ? { id: raw.club.id, name: raw.club.name ?? '' } : null,
  }
}

function toKeys(value: any): string[] {
  if (!value) return []
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === 'string')
  }
  if (value instanceof Set) {
    return Array.from(value).filter((v): v is string => typeof v === 'string')
  }
  if (typeof value === 'object') {
    return Object.entries(value)
      .filter(([, v]) => v === true || v === 1)
      .map(([k]) => k)
  }
  return []
}

function readAccess(payload: any, teamId: string) {
  const flags = payload?.flags ?? {}
  const isSuperAdmin = Boolean(flags.isSuperAdmin ?? payload?.isSuperAdmin)
  const isClubAdmin = Boolean(flags.isClubAdmin ?? payload?.isClubAdmin)

  const keys = new Set<string>([
    ...toKeys(payload?.canClub ?? payload?.clubWide),
    ...toKeys((payload?.canByTeam ?? payload?.perTeam)?.[teamId]),
    ...toKeys(payload?.matrix),
  ])

  return { keys, isSuperAdmin, isClubAdmin }
}

/**
 * Acceso a un equipo resuelto por la API, no por la matriz del cliente.
 *
 * `GET /teams/:id` autoriza dentro del servicio con `canViewTeam`, que
 * concede a cualquier miembro activo aunque su rol de club no incluya
 * `team:view`. Reconstruir esa decisión en el cliente con `can()` produce
 * falsos "denegado", y en un refresco duro el clubId aún no está resuelto,
 * así que el falso negativo es sistemático.
 *
 * Aquí: 200 → granted, 403/404 → denied, cualquier otro fallo → error con
 * reintento. La matriz de club se lee aparte y solo alimenta `allows()`.
 */
export function useTeamAccess(teamId: string, options: Options = {}) {
  const { resource = 'team', action = 'view', anyOf = [] } = options

  const [team, setTeam] = useState<ResolvedTeam | null>(null)
  const [state, setState] = useState<TeamAccessState>('resolving')
  const [payload, setPayload] = useState<any>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!teamId) return
    let cancelled = false
    setState('resolving')

    cachedGet(`/teams/${teamId}`)
      .then((data: any) => {
        if (cancelled) return
        const t = normalizeTeam(data)
        if (!t) {
          setState('error')
          return
        }
        setTeam(t)
        setState('granted')
      })
      .catch((err: any) => {
        if (cancelled) return
        const s = err?.response?.status
        setState(s === 403 || s === 404 ? 'denied' : 'error')
      })

    return () => {
      cancelled = true
    }
  }, [teamId, attempt])

  const clubId = team?.club?.id ?? null

  // Matriz de club: no bloquea el acceso, solo afina los permisos de UI.
  useEffect(() => {
    if (!clubId) {
      setPayload(null)
      return
    }
    let cancelled = false
    cachedGet(`/clubs/${clubId}/permissions/me`)
      .then((p: any) => {
        if (!cancelled) setPayload(p)
      })
      .catch(() => {
        if (!cancelled) setPayload(null)
      })
    return () => {
      cancelled = true
    }
  }, [clubId, attempt])

  const access = useMemo(() => readAccess(payload, teamId), [payload, teamId])

  const retry = useCallback(() => {
    invalidateCache(`/teams/${teamId}`)
    invalidateCache('/permissions/me')
    setTeam(null)
    setPayload(null)
    setState('resolving')
    setAttempt((a) => a + 1)
  }, [teamId])

  const allows = useCallback(
    (res: string, act: string) => {
      if (state !== 'granted') return false
      if (access.isSuperAdmin || access.isClubAdmin) return true
      return access.keys.has(`${res}:${act}`)
    },
    [state, access],
  )

  const canView = state === 'granted'
  const primaryAllowed = allows(resource, action)

  return {
    state,
    team,
    clubId,
    teamId,
    allows,
    canView,
    primaryAllowed,
    anyOf,
    retry,
  }
}