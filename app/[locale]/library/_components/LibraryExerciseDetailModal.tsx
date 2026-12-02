'use client'

import { useTranslations } from 'next-intl'
import { Badge, Modal } from '@/components/ui'
import MediaItemView from '@/components/media/MediaItemView'
import {
  useLibraryLabels,
  categoryVariant,
  difficultyVariant,
} from '@/lib/libraryLabels'
import type { LibraryExercise } from '@/lib/library'

export function LibraryExerciseDetailModal({
  exercise,
  onClose,
}: {
  exercise: LibraryExercise | null
  onClose: () => void
}) {
  const t = useTranslations('Library')
  const { categoryLabel, difficultyLabel } = useLibraryLabels()

  if (!exercise) return null

  const images = exercise.media.filter((m) => m.type === 'IMAGE')
  const files = exercise.media.filter(
    (m) => m.type !== 'IMAGE' && m.type !== 'LINK',
  )
  const links = exercise.media.filter((m) => m.type === 'LINK')
  const sharedBy = exercise._share?.sharedBy

  return (
    <Modal isOpen onClose={onClose} title={exercise.name} size="lg">
      <div className="space-y-5">
        {/* Meta */}
        <div className="flex flex-wrap items-center gap-1.5">
          {exercise.category && (
            <Badge variant={categoryVariant(exercise.category)}>
              {categoryLabel(exercise.category)}
            </Badge>
          )}
          {exercise.difficulty && (
            <Badge variant={difficultyVariant(exercise.difficulty)}>
              {difficultyLabel(exercise.difficulty)}
            </Badge>
          )}
          {exercise.duration != null && (
            <Badge variant="neutral">
              ⏱️ {exercise.duration} {t('minutesShort')}
            </Badge>
          )}
          {sharedBy && (
            <span className="inline-flex items-center gap-1 rounded-full border border-brand-primary/40 bg-brand-primary/10 px-2 py-0.5 text-[10px] font-semibold text-brand-primary">
              👤 {t('detail.sharedBy', {
                name: `${sharedBy.name} ${sharedBy.lastName}`,
              })}
            </span>
          )}
        </div>

        {exercise.description && (
          <div>
            <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-1">
              {t('detail.descriptionTitle')}
            </p>
            <p className="text-sm text-text-secondary whitespace-pre-wrap">
              {exercise.description}
            </p>
          </div>
        )}

        {exercise.tags.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-1">
              {t('detail.tagsTitle')}
            </p>
            <div className="flex flex-wrap gap-1">
              {exercise.tags.map((tag) => (
                <span
                  key={tag}
                  className="text-[11px] bg-brand-primary/10 text-brand-primary px-2 py-0.5 rounded-full"
                >
                  #{tag}
                </span>
              ))}
            </div>
          </div>
        )}

        {images.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-2">
              {t('detail.imagesTitle')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {images.map((img) => (
                <div key={img.id} className="relative">
                  <img
                    src={img.url}
                    alt={img.title || exercise.name}
                    className="w-full rounded-lg border border-border-subtle"
                  />
                  {img.tacticalData && (
                    <span className="absolute left-2 top-2 rounded-full bg-bg-base/80 px-2 py-0.5 text-[10px] font-semibold text-brand-primary">
                      🎨 {t('form.boardTitle')}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {files.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-2">
              {t('detail.filesTitle')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {files.map((f) => (
                <MediaItemView key={f.id} media={f} />
              ))}
            </div>
          </div>
        )}

        {links.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wide text-text-muted font-semibold mb-2">
              {t('detail.linksTitle')}
            </p>
            <div className="space-y-2">
              {links.map((l) => (
                <a
                  key={l.id}
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-2 rounded-lg bg-warning/10 p-2 group"
                >
                  <span className="text-warning mt-0.5">🔗</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-text-primary group-hover:text-brand-primary">
                      {l.title || l.url}
                    </span>
                    <span className="block break-all text-xs text-text-muted group-hover:underline">
                      {l.url}
                    </span>
                  </span>
                </a>
              ))}
            </div>
          </div>
        )}

        {exercise.media.length === 0 && (
          <p className="text-center text-sm text-text-muted py-6">
            {t('detail.noMedia')}
          </p>
        )}
      </div>
    </Modal>
  )
}

export default LibraryExerciseDetailModal