'use client'

import { useTranslations } from 'next-intl'
import { fileNameFromUrl } from './media-upload'

export interface MediaLike {
  id: string
  url: string
  type: string
  title?: string | null
}

const ICONS: Record<string, string> = {
  PDF: '📄',
  DOCUMENT: '📝',
  AUDIO: '🎧',
  VIDEO: '🎬',
  FILE: '📁',
  LINK: '🔗',
}

export default function MediaItemView({
  media,
  onDelete,
}: {
  media: MediaLike
  onDelete?: () => void
}) {
  const t = useTranslations('Media')
  const name =
    media.title?.trim() || fileNameFromUrl(media.url) || t('untitled')

  const body =
    media.type === 'IMAGE' ? (
      <img
        src={media.url}
        alt={name}
        className="w-full h-32 object-cover rounded-lg"
      />
    ) : media.type === 'VIDEO' ? (
      <video src={media.url} controls className="w-full h-32 rounded-lg bg-black" />
    ) : media.type === 'AUDIO' ? (
      <div className="flex h-32 items-center rounded-lg bg-surface-elevated px-3">
        <audio src={media.url} controls className="w-full" />
      </div>
    ) : media.type === 'PDF' ? (
      <iframe
        src={media.url}
        title={name}
        className="h-32 w-full rounded-lg border border-border-subtle bg-white"
      />
    ) : (
      <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-lg bg-surface-elevated px-3">
        <span className="text-4xl">{ICONS[media.type] ?? '📁'}</span>
        <span
          className="max-w-full truncate text-sm font-medium text-text-primary"
          title={name}
        >
          {name}
        </span>
        <span className="rounded-full border border-border-subtle px-2 py-0.5 text-[10px] uppercase tracking-wide text-text-muted">
          {media.type}
        </span>
      </div>
    )

  return (
    <div className="group relative">
      {body}
      {media.type !== 'IMAGE' && (
        <p
          className="mt-1 truncate text-[11px] font-medium text-text-secondary"
          title={name}
        >
          {name}
        </p>
      )}
      <div className="mt-1 flex items-center gap-2">
        {media.type !== 'IMAGE' && media.type !== 'LINK' && (
          <a
            href={media.url}
            download={name}
            className="text-[11px] font-medium text-brand-primary hover:underline"
          >
            ⬇ {t('download')}
          </a>
        )}
        {media.type === 'LINK' && (
          <a
            href={media.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-medium text-brand-primary hover:underline"
          >
            🔗 {t('openLink')}
          </a>
        )}
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-danger/80 text-white opacity-0 transition group-hover:opacity-100"
          title={t('remove')}
        >
          ✕
        </button>
      )}
    </div>
  )
}