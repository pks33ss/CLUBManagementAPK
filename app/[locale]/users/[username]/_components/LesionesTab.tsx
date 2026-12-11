'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Card, CardBody, Button, Badge } from '@/components/ui'
import type { Injury, InjuryStatus } from '@/types/user'
import InjuryModal from './InjuryModal'

interface Props {
  userId: string
  injuries: Injury[]
  canEdit: boolean
  onRefresh: () => Promise<void> | void
}

const STATUS_VARIANT: Record<
  InjuryStatus,
  'danger' | 'success' | 'warning'
> = {
  ACTIVE: 'danger',
  RECOVERED: 'success',
  CHRONIC: 'warning',
}

export default function LesionesTab({
  userId,
  injuries: initialInjuries,
  canEdit,
  onRefresh,
}: Props) {
  const [injuries, setInjuries] = useState<Injury[]>(initialInjuries)
  const t = useTranslations('UserProfile.injuries')
  const locale = useLocale()
  const [editing, setEditing] = useState<Injury | null>(null)
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(new Set())

  const toggleNotes = (injuryId: string) => {
    setExpandedNotes((prev) => {
      const next = new Set(prev)
      if (next.has(injuryId)) next.delete(injuryId)
      else next.add(injuryId)
      return next
    })
  }

  const statusLabel = (s: InjuryStatus) => t(`statuses.${s}`)

  const handleDelete = async (injury: Injury) => {
    if (
      !window.confirm(
        t('deleteConfirm', { description: injury.description }),
      )
    ) {
      return
    }
    setDeletingId(injury.id)
    try {
      const { usersApi } = await import('@/lib/api/users')
      await usersApi.deleteInjury(userId, injury.id)
      setInjuries(injuries.filter((i) => i.id !== injury.id))
    } catch (err: any) {
      alert(err.response?.data?.message || t('deleteError'))
    } finally {
      setDeletingId(null)
    }
  }

  const handleSuccess = (updatedInjury?: Injury) => {
    setCreating(false)
    setEditing(null)
    if (updatedInjury) {
      const existing = injuries.find((i) => i.id === updatedInjury.id)
      if (existing) {
        setInjuries(
          injuries.map((i) =>
            i.id === updatedInjury.id ? updatedInjury : i,
          ),
        )
      } else {
        setInjuries([updatedInjury, ...injuries])
      }
    }
    void onRefresh()
  }

  return (
    <>
      <Card>
        <CardBody>
          <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
            <h2 className="text-lg font-semibold text-text-primary">
              {t('title', { count: injuries.length })}
            </h2>
            {canEdit && (
              <Button
                size="sm"
                onClick={() => setCreating(true)}
                icon={<span className="text-lg">+</span>}
              >
                {t('addButton')}
              </Button>
            )}
          </div>

          {injuries.length === 0 ? (
            <p className="text-center text-text-muted py-8">{t('empty')}</p>
          ) : (
            <div className="space-y-2">
              {injuries.map((inj) => (
                <div
                  key={inj.id}
                  className="border border-border-subtle rounded-lg p-4 hover:bg-surface-elevated transition"
                >
                  <div className="flex justify-between items-start gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <p className="font-medium text-text-primary">
                          {inj.description}
                        </p>
                        <Badge variant={STATUS_VARIANT[inj.status]}>
                          {statusLabel(inj.status)}
                        </Badge>
                      </div>
                      <p className="text-xs text-text-muted">
                        {new Date(inj.date).toLocaleDateString(locale)}
                        {inj.bodyPart && ` · ${inj.bodyPart}`}
                        {inj.severity && ` · ${inj.severity}`}
                      </p>
                      {inj.expectedReturn && (
                        <p className="text-xs text-text-secondary mt-1">
                          <span className="text-text-muted">
                            {t('expectedReturnLabel')}{' '}
                          </span>
                          {new Date(inj.expectedReturn).toLocaleDateString(
                            locale,
                          )}
                          {inj.actualReturn && (
                            <>
                              {' · '}
                              <span className="text-text-muted">
                                {t('actualReturnLabel')}{' '}
                              </span>
                              {new Date(inj.actualReturn).toLocaleDateString(
                                locale,
                              )}
                            </>
                          )}
                        </p>
                      )}
                      {!inj.expectedReturn && inj.actualReturn && (
                        <p className="text-xs text-text-secondary mt-1">
                          <span className="text-text-muted">
                            {t('actualReturnLabel')}{' '}
                          </span>
                          {new Date(inj.actualReturn).toLocaleDateString(
                            locale,
                          )}
                        </p>
                      )}
                      {inj.treatment && (
                        <p className="text-sm text-text-secondary mt-2">
                          <span className="text-text-muted">
                            {t('treatmentLabel')}{' '}
                          </span>
                          {inj.treatment}
                        </p>
                      )}

                      {/* NOTAS DESPLEGABLES */}
                      {inj.notes && Array.isArray(inj.notes) && inj.notes.length > 0 && (
                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() => toggleNotes(inj.id)}
                            className="flex items-center gap-1.5 text-xs text-brand-primary hover:text-brand-primary/80 transition"
                          >
                            <span className="text-sm">
                              {expandedNotes.has(inj.id) ? '▼' : '▶'}
                            </span>
                            <span>
                              {inj.notes.length}{' '}
                              {inj.notes.length === 1 ? 'nota' : 'notas'}
                            </span>
                          </button>
                          {expandedNotes.has(inj.id) && (
                            <div className="mt-2 space-y-1.5 pl-4 border-l-2 border-brand-primary/30">
                              {inj.notes.map((note, idx) => (
                                <p
                                  key={idx}
                                  className="text-sm text-text-secondary whitespace-pre-wrap"
                                >
                                  <span className="text-text-muted text-xs mr-1">
                                    #{idx + 1}
                                  </span>
                                  {note}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {canEdit && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditing(inj)}
                          className="text-xs bg-surface-elevated hover:bg-border-subtle text-text-secondary px-2 py-1 rounded"
                          title={t('editTooltip')}
                        >
                          ✏️
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(inj)}
                          disabled={deletingId === inj.id}
                          className="text-xs text-danger hover:text-danger/80 px-2 py-1 disabled:opacity-50"
                          title={t('deleteTooltip')}
                        >
                          🗑️
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {(creating || editing) && (
        <InjuryModal
          userId={userId}
          injury={editing}
          onClose={() => {
            setCreating(false)
            setEditing(null)
          }}
          onSuccess={handleSuccess}
        />
      )}
    </>
  )
}