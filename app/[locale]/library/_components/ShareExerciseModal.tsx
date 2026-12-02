'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { Button, Input, Modal } from '@/components/ui'
import { shareExercise, getExerciseShares } from '@/lib/library'
import type { LibraryExercise } from '@/lib/library'

interface ClubMember {
  userId: string
  user: { id: string; name: string; lastName: string }
}

export default function ShareExerciseModal({
  exercise,
  clubId,
  onClose,
  onShared,
}: {
  exercise: LibraryExercise
  clubId: string
  onClose: () => void
  onShared: () => void
}) {
  const t = useTranslations('Library.share')
  const [members, setMembers] = useState<ClubMember[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
    const [memberQuery, setMemberQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([
      api.get(`/clubs/${clubId}/members`),
      getExerciseShares(exercise.id).catch(() => []),
    ])
      .then(([membersRes, shares]) => {
        if (cancelled) return
        const raw: any[] = membersRes.data ?? []
        const list: ClubMember[] = raw
          .filter((m) => m.isActive && m.user)
          .map((m) => ({ userId: m.userId, user: m.user }))
          .sort((a, b) =>
            `${a.user.lastName} ${a.user.name}`.localeCompare(
              `${b.user.lastName} ${b.user.name}`,
            ),
          )
        setMembers(list)
        setSelected(new Set((shares as any[]).map((s) => s.sharedWith?.id).filter(Boolean)))
      })
      .catch(() => !cancelled && setError(t('errorLoad')))
      .finally(() => !cancelled && setLoading(false))
    return () => { cancelled = true }
  }, [clubId, exercise.id, t])

    const visibleMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase()
    if (!q) return members
    return members.filter(
      (m) =>
        `${m.user.name} ${m.user.lastName}`.toLowerCase().includes(q) ||
        `${m.user.lastName} ${m.user.name}`.toLowerCase().includes(q),
    )
  }, [members, memberQuery])

  
  
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await shareExercise(exercise.id, Array.from(selected))
      onShared()
      onClose()
    } catch (e: any) {
      setError(e?.response?.data?.message || t('errorSave'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} title={t('title', { name: exercise.name })} size="md">
      {loading ? (
        <p className="text-center py-8 text-text-muted">{t('loading')}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-text-muted">{t('hint')}</p>

          <Input
            label={t('searchMember')}
            type="text"
            value={memberQuery}
            onChange={(e) => setMemberQuery(e.target.value)}
            placeholder={t('searchMemberPlaceholder')}
          />

          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(visibleMembers.map((m) => m.userId)))}>
              {t('selectAll')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              {t('clear')}
            </Button>
            <span className="ml-auto text-[11px] text-text-muted">
              {t('selectedCount', { count: selected.size })}
            </span>
          </div>

          <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
            {members.length === 0 ? (
              <p className="text-center text-sm text-text-muted py-6">{t('noMembers')}</p>
            ) : visibleMembers.length === 0 ? (
              <p className="text-center text-sm text-text-muted py-6">{t('noMemberResults')}</p>
            ) : null}
            {visibleMembers.map((m) => {
              const on = selected.has(m.userId)
              return (
                <button
                  key={m.userId}
                  type="button"
                  onClick={() => toggle(m.userId)}
                  className={`flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition ${
                    on
                      ? 'border-brand-primary bg-brand-primary/10'
                      : 'border-border-subtle hover:border-brand-primary/50'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-black ${
                      on ? 'bg-brand-primary text-bg-base' : 'border border-border-subtle text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-text-primary">
                      {m.user.lastName} {m.user.name}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          {error && (
            <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
              ⚠ {error}
            </p>
          )}

          <div className="flex gap-3 pt-1">
            <Button variant="secondary" className="flex-1" onClick={onClose} disabled={saving}>
              {t('cancel')}
            </Button>
            <Button className="flex-1" onClick={() => void save()} loading={saving} disabled={saving}>
              {t('save')}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}