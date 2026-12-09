'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { Link, useRouter } from '@/navigation'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { Button, Card, CardBody } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { usePermissionsContext } from '@/lib/permissions/permissions-provider'
import { LibraryExerciseForm } from '../../_components/LibraryExerciseForm'
import type { LibraryExercise } from '@/lib/library'

export default function EditLibraryExercisePage() {
  const t = useTranslations('Library')
  const router = useRouter()
  const params = useParams()
  const id = params.id as string
  const { activeTeam } = useActiveTeam()
  const {
    can,
    loading: permissionsLoading,
    error: permissionsError,
  } = usePermissionsContext()
  const permissionsReady = !permissionsLoading && !permissionsError
  const clubId = activeTeam?.club?.id ?? null
  const teamId = activeTeam?.id ?? null
  const canEdit = permissionsReady && can('library', 'edit', { clubId, teamId })

  const [exercise, setExercise] = useState<LibraryExercise | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) {
      router.push('/login')
      return
    }
    if (!permissionsReady) return
    if (!canEdit) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .get(`/library-exercises/${id}`)
      .then((res) => {
        if (!cancelled) setExercise(res.data)
      })
      .catch((e) => {
        if (!cancelled)
          setError(e?.response?.data?.message || t('editPage.errorLoad'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, permissionsReady, canEdit])

  if (permissionsLoading || loading) {
    return (
      <div className="text-center py-12 text-text-muted">
        {t('editPage.loading')}
      </div>
    )
  }

  if (permissionsError) {
    return (
      <div className="text-center py-12 text-danger">{permissionsError}</div>
    )
  }

  if (!canEdit) {
    return (
      <div className="text-center py-12">
        <div className="text-6xl mb-4">🔒</div>
        <p className="text-text-secondary mb-2">{t('editPage.denied')}</p>
        <p className="text-text-muted text-sm mb-6">{t('editPage.deniedHint')}</p>
        <Link href="/library" className="text-brand-primary hover:underline">
          {t('editPage.backToLibrary')}
        </Link>
      </div>
    )
  }

  if (error || !exercise) {
    return (
      <div className="text-center py-12">
        <p className="text-danger mb-4">{error || t('editPage.errorLoad')}</p>
        <Button
          onClick={() => {
            setLoading(true)
            api
              .get(`/library-exercises/${id}`)
              .then((res) => setExercise(res.data))
              .catch((e) =>
                setError(e?.response?.data?.message || t('editPage.errorLoad')),
              )
              .finally(() => setLoading(false))
          }}
        >
          {t('editPage.retry')}
        </Button>
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto">
      <Link
        href="/library"
        className="text-brand-primary hover:underline inline-block mb-6"
      >
        {t('editPage.backToLibrary')}
      </Link>
      <Card>
        <CardBody>
          <h1 className="text-2xl font-bold text-text-primary mb-6">
            ✏️ {t('editPage.title')}
          </h1>
          <LibraryExerciseForm
            mode="edit"
            exerciseId={exercise.id}
            initial={exercise}
            onDone={() => router.push('/library')}
            onCancelHref="/library"
          />
        </CardBody>
      </Card>
    </div>
  )
}