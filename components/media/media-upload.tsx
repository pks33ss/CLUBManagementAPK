'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

export type UploadMediaType =
  | 'IMAGE'
  | 'VIDEO'
  | 'AUDIO'
  | 'PDF'
  | 'DOCUMENT'
  | 'FILE'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

export function detectMediaType(file: File): UploadMediaType {
  const mime = (file.type || '').toLowerCase()
  if (mime.startsWith('image/')) return 'IMAGE'
  if (mime.startsWith('video/')) return 'VIDEO'
  if (mime.startsWith('audio/')) return 'AUDIO'
  if (mime === 'application/pdf') return 'PDF'
  if (
    mime.startsWith('text/') ||
    mime.includes('word') ||
    mime.includes('excel') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    mime.includes('opendocument') ||
    mime === 'application/msword' ||
    mime === 'application/rtf' ||
    mime === 'application/json' ||
    mime === 'application/xml'
  )
    return 'DOCUMENT'
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'PDF'
  if (
    ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'txt', 'md', 'csv', 'rtf'].includes(ext)
  )
    return 'DOCUMENT'
  if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext)) return 'VIDEO'
  if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext)) return 'AUDIO'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext))
    return 'IMAGE'
  return 'FILE'
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('read'))
    reader.readAsDataURL(file)
  })
}

export function mediaKindFromUrl(
  url: string,
): 'IMAGE' | 'PDF' | 'AUDIO' | 'VIDEO' | 'FILE' {
  if (!url.startsWith('data:')) return 'IMAGE'
  const mime = url.slice(5, url.indexOf(';')).toLowerCase()
  if (mime.startsWith('image/')) return 'IMAGE'
  if (mime === 'application/pdf') return 'PDF'
  if (mime.startsWith('audio/')) return 'AUDIO'
  if (mime.startsWith('video/')) return 'VIDEO'
  return 'FILE'
}

export function embedFileName(dataUrl: string, name: string): string {
  if (!dataUrl.startsWith('data:')) return dataUrl
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return dataUrl
  const header = dataUrl.slice(0, comma).replace(/;name=[^;]*/i, '')
  return `${header};name=${encodeURIComponent(name)}${dataUrl.slice(comma)}`
}

export function fileNameFromUrl(url: string): string | null {
  if (!url.startsWith('data:')) return null
  const comma = url.indexOf(',')
  const header = comma >= 0 ? url.slice(0, comma) : url
  const m = header.match(/;name=([^;]+)/i)
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return m[1]
  }
}

export default function UploadFileButton({
  onFile,
  disabled,
  className,
}: {
  onFile: (p: {
    dataUrl: string
    type: UploadMediaType
    name: string
    size: number
  }) => void | Promise<void>
  disabled?: boolean
  className?: string
}) {
  const t = useTranslations('Media')
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handlePick = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(t('tooLarge'))
      return
    }
    setBusy(true)
    try {
      const dataUrl = await readFileAsDataUrl(file)
      await onFile({
        dataUrl,
        type: detectMediaType(file),
        name: file.name,
        size: file.size,
      })
    } catch {
      setError(t('readError'))
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handlePick(e.target.files?.[0])}
      />
      <button
        type="button"
        disabled={disabled || busy}
        onClick={() => inputRef.current?.click()}
        className={
          className ??
          'inline-flex items-center gap-2 rounded-lg border border-border-subtle px-3 py-2 text-sm font-medium text-text-secondary transition hover:border-brand-primary/50 hover:text-brand-primary disabled:opacity-50'
        }
      >
        📎 {busy ? t('uploading') : t('uploadFile')}
      </button>
      {error && <span className="text-[11px] text-danger">⚠ {error}</span>}
    </span>
  )
}