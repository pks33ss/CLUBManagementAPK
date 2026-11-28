'use client'
import { useTranslations } from 'next-intl'

interface Props {
  dirtyCount: number
  saving: boolean
  progress: { done: number; total: number }
  error: string | null
  onSave: () => void
  onDiscard: () => void
}

export default function StatsSaveBar({
  dirtyCount,
  saving,
  progress,
  error,
  onSave,
  onDiscard,
}: Props) {
  const t = useTranslations('Stats.save')
  if (dirtyCount === 0 && !error && !saving) return null

  const ratio = progress.total > 0 ? progress.done / progress.total : 0

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        {dirtyCount > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-warning bg-warning/10 border border-warning/30 rounded-full px-2.5 py-1 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-warning animate-pulse" />
            {t('unsavedCount', { n: dirtyCount })}
          </span>
        )}

        <button
          type="button"
          onClick={onDiscard}
          disabled={saving || dirtyCount === 0}
          className="text-xs px-3 py-1.5 rounded-md border border-border-subtle text-text-secondary hover:bg-surface-elevated hover:text-text-primary transition disabled:opacity-40 disabled:pointer-events-none"
        >
          {t('discard')}
        </button>

        <button
          type="button"
          onClick={onSave}
          disabled={saving || dirtyCount === 0}
          title={t('shortcutHint')}
          className="text-xs font-semibold px-3 py-1.5 rounded-md bg-brand-primary text-bg-base hover:bg-brand-primary/90 transition disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
        >
          {saving
            ? t('savingProgress', {
                done: progress.done,
                total: progress.total,
              })
            : t('saveChanges')}
        </button>
      </div>

      {saving && progress.total > 0 && (
        <div className="h-1 w-full max-w-[16rem] rounded-full bg-surface-elevated overflow-hidden">
          <div
            className="h-full bg-brand-primary transition-[width] duration-200 ease-out"
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>
      )}

      {error && (
        <p className="text-xs text-danger max-w-[24rem] truncate" title={error}>
          ⚠️ {error}
        </p>
      )}
    </div>
  )
}