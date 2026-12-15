// frontend-web/app/[locale]/sessions/page.tsx
// Lote 9.2 — Gating alineado a la guía:
//   - Botón "+ New Session" → session:create (con doble lectura event:create legacy)
//   - Listado de entrenamientos → session:view (con doble lectura event:view legacy)
// La doble lectura se mantiene hasta que todos los roles migren a session:*.

'use client'

import { useState, useEffect } from 'react'
import { useRouter } from '@/navigation'
import { Link } from '@/navigation'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { usePermissionsContext } from '@/lib/permissions/permissions-provider'
import TrainingSessionsPanel from '@/components/sessions/TrainingSessionsPanel'

interface Session {
  id: string
  title: string
  description: string
  date: string
  duration: number
  location: string
  teamId: string
  team: {
    id: string
    name: string
    sport?: string
    club: {
      id: string
      name: string
    }
  }
  exercises: any[]
  attendances: any[]
}

export default function SessionsPage() {
  const t = useTranslations('Sessions.list')
  const tCommon = useTranslations('Common')
  const router = useRouter()
  const { activeTeam, loading: loadingTeams } = useActiveTeam()

  const {
    can,
    loading: permissionsLoading,
    error: permissionsError,
  } = usePermissionsContext()

  const permissionsReady = !permissionsLoading && !permissionsError
  const clubId = activeTeam?.club?.id ?? null
  const teamId = activeTeam?.id ?? null

  // Doble lectura legacy: session:view || event:view
  const canViewSessions =
    permissionsReady &&
    (can('session', 'view', { clubId, teamId }) ||
      can('event', 'view', { clubId, teamId }))

  // Doble lectura legacy: session:create || event:create
  const canCreateSession =
    permissionsReady &&
    (can('session', 'create', { clubId, teamId }) ||
      can('event', 'create', { clubId, teamId }))

  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!permissionsReady) return

    const token = localStorage.getItem('token')
    if (!token) {
      router.push('/login')
      return
    }

    if (!activeTeam) {
      setSessions([])
      setLoading(false)
      return
    }

    if (!canViewSessions) {
      setSessions([])
      setLoading(false)
      return
    }

    fetchSessions(activeTeam.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTeam, router, permissionsReady, canViewSessions])

  const fetchSessions = async (teamIdParam: string) => {
    setLoading(true)
    try {
      const response = await api.get(`/sessions/team/${teamIdParam}`)
      setSessions(response.data)
    } catch {
      setSessions([])
    } finally {
      setLoading(false)
    }
  }

  if (permissionsLoading) {
    return <div className="text-center py-12 text-text-muted">{tCommon('loading')}</div>
  }

  if (permissionsError) {
    return <div className="text-center py-12 text-danger">{permissionsError}</div>
  }

  if (loadingTeams || loading) {
    return <div className="text-center py-12 text-text-muted">{tCommon('loading')}</div>
  }

  if (!activeTeam) {
    return (
      <div className="text-center py-16 bg-surface rounded-xl shadow border border-border-subtle">
        <div className="text-6xl mb-4">📋</div>
        <h3 className="text-xl font-semibold text-text-primary mb-2">
          {t('selectTeamTitle')}
        </h3>
        <p className="text-text-secondary mb-6">{t('selectTeamDesc')}</p>
      </div>
    )
  }

  if (!canViewSessions) {
    return (
      <div className="text-center py-16 bg-surface rounded-xl shadow border border-border-subtle">
        <div className="text-6xl mb-4">🔒</div>
        <h3 className="text-xl font-semibold text-text-primary mb-2">Sin acceso</h3>
        <p className="text-text-secondary mb-6">
          No tienes permisos para ver las sesiones de este equipo.
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">{t('title')}</h1>
          <p className="text-text-secondary">
            {activeTeam.name} · {activeTeam.club?.name}
          </p>
        </div>

        {canCreateSession && (
          <Link
            href="/sessions/new"
            className="bg-brand-primary hover:bg-brand-primary-dark text-bg-base px-4 py-2 rounded-lg flex items-center gap-2 transition font-medium"
          >
            <span className="text-xl">+</span> {t('newSession')}
          </Link>
        )}
      </div>

      {sessions.length === 0 ? (
        <div className="text-center py-12 bg-surface rounded-xl shadow border border-border-subtle">
          <div className="text-4xl mb-4">📋</div>
          <p className="text-text-secondary">{t('noSessions')}</p>
          {canCreateSession && (
            <Link
              href="/sessions/new"
              className="mt-4 bg-brand-primary text-bg-base px-6 py-2 rounded-lg hover:bg-brand-primary-dark transition inline-block font-medium"
            >
              {t('createFirst')}
            </Link>
          )}
        </div>
      ) : (
        <TrainingSessionsPanel teamId={activeTeam.id} />
      )}
    </div>
  )
}