'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui'
import { usersApi } from '@/lib/api/users'
import { initialsOf } from '@/lib/userPhoto'

const MAX_BYTES = 5 * 1024 * 1024

interface Props {
  userId: string
  name?: string | null
  lastName?: string | null
  currentPhoto?: string | null
  accountAvatar?: string | null
  canEdit: boolean
  onSaved?: (url: string | null) => void
}

export default function PlayerPhotoUploader({
  userId,
  name,
  lastName,
  currentPhoto,
  accountAvatar,
  canEdit,
  onSaved,
}: Props) {
  const t = useTranslations('UserProfile.photo')
  const inputRef = useRef<HTMLInputElement>(null)

  const [saved, setSaved] = useState<string | null>(currentPhoto ?? null)
  const [pending, setPending] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState(false)

  useEffect(() => {
    setSaved(currentPhoto ?? null)
    setPending(null)
  }, [currentPhoto])

  const preview = pending ?? saved
  const dirty = pending !== null

  const readFile = (file: File) => {
    setError(null)
    setOk(false)
    if (!file.type.startsWith('image/')) {
      setError(t('errorType'))
      return
    }
    if (file.size > MAX_BYTES) {
      setError(t('errorSize'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => setPending(String(reader.result))
    reader.onerror = () => setError(t('errorRead'))
    reader.readAsDataURL(file)
  }

  const save = async () => {
    if (!canEdit || !dirty || busy) return
    setBusy(true)
    setError(null)
    try {
      const res = await usersApi.updatePlayerProfile(userId, {
        photo: pending,
      })
      const url = res.profilePhoto ?? pending
      setSaved(url)
      setPending(null)
      setOk(true)
      onSaved?.(url)
    } catch (err: any) {
      setError(err?.response?.data?.message ?? t('errorSave'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!canEdit || busy) return
    if (!saved && !pending) return
    if (!window.confirm(t('removeConfirm'))) return
    setBusy(true)
    setError(null)
    try {
      await usersApi.updatePlayerProfile(userId, { photo: null })
      setSaved(null)
      setPending(null)
      setOk(true)
      onSaved?.(null)
    } catch (err: any) {
      setError(err?.response?.data?.message ?? t('errorSave'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-border-subtle bg-surface p-4">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">
            {t('title')}
          </h3>
          <p className="text-xs text-text-muted mt-0.5 max-w-md">
            {t('hint')}
          </p>
        </div>
        {accountAvatar && (
          <div className="flex items-center gap-2 text-xs text-text-muted">
            <span className="w-7 h-7 rounded-full overflow-hidden ring-1 ring-border-subtle shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={accountAvatar}
                alt=""
                className="w-full h-full object-cover"
              />
            </span>
            {t('accountAvatarNote')}
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-5">
        <div
          onDragOver={(e) => {
            if (!canEdit) return
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            if (!canEdit) return
            e.preventDefault()
            setDragging(false)
            const f = e.dataTransfer.files?.[0]
            if (f) readFile(f)
          }}
          onClick={() => canEdit && inputRef.current?.click()}
          role={canEdit ? 'button' : undefined}
          tabIndex={canEdit ? 0 : -1}
          onKeyDown={(e) => {
            if (!canEdit) return
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              inputRef.current?.click()
            }
          }}
          className={`relative w-32 h-32 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-3xl font-bold transition
            ${
              dragging
                ? 'ring-4 ring-brand-primary/60 scale-[1.03]'
                : 'ring-2 ring-border-subtle'
            }
            ${
              canEdit
                ? 'cursor-pointer hover:ring-brand-primary/50'
                : 'cursor-default'
            }
            ${preview ? 'bg-surface-elevated' : 'bg-brand-primary text-bg-base'}`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            initialsOf({ name, lastName })
          )}

          {canEdit && (
            <span className="absolute inset-x-0 bottom-0 py-1 text-[10px] font-semibold uppercase tracking-wide text-center bg-bg-base/75 text-text-primary backdrop-blur-sm">
              {preview ? t('change') : t('upload')}
            </span>
          )}

          {dirty && (
            <span className="absolute top-1 right-1 w-3 h-3 rounded-full bg-warning ring-2 ring-surface" />
          )}
        </div>

        <div className="flex-1 min-w-0 w-full">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) readFile(f)
              e.target.value = ''
            }}
          />

          <p className="text-xs text-text-muted mb-3">
            {t('formatHint')}
          </p>

          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={save}
                disabled={!dirty || busy}
                loading={busy && dirty}
              >
                {t('save')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
              >
                {t('pick')}
              </Button>
              {dirty && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setPending(null)
                    setError(null)
                  }}
                  disabled={busy}
                >
                  {t('cancel')}
                </Button>
              )}
              {(saved || pending) && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={remove}
                  disabled={busy}
                  className="!text-danger"
                >
                  {t('remove')}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-xs text-text-muted">{t('readOnly')}</p>
          )}

          {error && (
            <p className="mt-3 text-xs text-danger">⚠️ {error}</p>
          )}
          {ok && !error && !dirty && (
            <p className="mt-3 text-xs text-success">✓ {t('saved')}</p>
          )}
        </div>
      </div>
    </div>
  )
}