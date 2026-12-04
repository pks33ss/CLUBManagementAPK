// frontend-web/components/PlayerAvatar.tsx

'use client'
import { useEffect, useState } from 'react'
import Image from 'next/image'

export interface AvatarUser {
  name?: string | null
  lastName?: string | null
  avatar?: string | null
  profilePhoto?: string | null
}

export function resolveUserPhoto(u: AvatarUser | null | undefined): string | null {
  if (!u) return null
  return u.profilePhoto ?? u.avatar ?? null
}

export function resolveOwnNavPhoto(u: AvatarUser | null | undefined): string | null {
  if (!u) return null
  return u.avatar ?? u.profilePhoto ?? null
}

export function resolveUsernameThumb(u: AvatarUser | null | undefined): string | null {
  return u?.avatar ?? null
}

export function userInitials(u: AvatarUser | null | undefined): string {
  if (!u) return '?'
  const a = u.name?.trim()?.[0] ?? ''
  const b = u.lastName?.trim()?.[0] ?? ''
  return (a + b).toUpperCase() || '?'
}

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

const SIZES: Record<AvatarSize, { box: string; text: string; badge: string; px: number }> = {
  xs: { box: 'w-6 h-6', text: 'text-[10px]', badge: 'min-w-[14px] h-[14px] text-[8px] px-0.5 -bottom-0.5 -right-0.5', px: 24 },
  sm: { box: 'w-8 h-8', text: 'text-xs', badge: 'min-w-[16px] h-[16px] text-[9px] px-0.5 -bottom-0.5 -right-1', px: 32 },
  md: { box: 'w-10 h-10', text: 'text-sm', badge: 'min-w-[18px] h-[18px] text-[10px] px-1 -bottom-1 -right-1', px: 40 },
  lg: { box: 'w-14 h-14', text: 'text-lg', badge: 'min-w-[22px] h-[22px] text-[11px] px-1 -bottom-1 -right-1', px: 56 },
  xl: { box: 'w-24 h-24', text: 'text-3xl', badge: 'min-w-[28px] h-[28px] text-xs px-1.5 -bottom-1 -right-1', px: 96 },
}

interface Props {
  user: AvatarUser | null | undefined
  jerseyNumber?: number | null
  size?: AvatarSize
  showJerseyBadge?: boolean
  className?: string
  ring?: boolean
}

/**
 * Optimiza una URL de Cloudinary añadiendo transformaciones para reducir el peso.
 * Si no es de Cloudinary, devuelve la URL tal cual.
 */
function optimizeCloudinaryUrl(url: string, px: number): string {
  if (!url.includes('res.cloudinary.com')) return url
  // Añadimos w_XX,h_XX,c_fill,f_auto,q_auto para que Cloudinary sirva la imagen
  // ya redimensionada y en el formato más ligero (WebP/AVIF según el navegador)
  const size = px * 2 // Para pantallas retina (2x)
  return url.replace(
    '/upload/',
    `/upload/w_${size},h_${size},c_fill,f_auto,q_auto/`
  )
}

export default function PlayerAvatar({
  user,
  jerseyNumber,
  size = 'md',
  showJerseyBadge = false,
  className = '',
  ring = true,
}: Props) {
  const src = resolveUserPhoto(user)
  const [failed, setFailed] = useState(false)

  useEffect(() => { setFailed(false) }, [src])

  const s = SIZES[size]
  const showImage = !!src && !failed

  const optimizedSrc = showImage ? optimizeCloudinaryUrl(src!, s.px) : null

  return (
    <span className={`relative inline-block shrink-0 ${className}`}>
      <span
        className={`${s.box} rounded-full overflow-hidden flex items-center justify-center font-bold bg-brand-primary text-bg-base ${
          ring ? 'ring-1 ring-border-subtle' : ''
        }`}
      >
        {showImage && optimizedSrc ? (
          <Image
            src={optimizedSrc}
            alt={user?.name ?? ''}
            width={s.px}
            height={s.px}
            loading="lazy"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
            // Desactiva la optimización de Next.js para Cloudinary ya optimizado
            // (así evitamos doble compresión y ahorramos CPU en Vercel)
            unoptimized={optimizedSrc.includes('res.cloudinary.com')}
          />
        ) : (
          <span className={s.text}>{userInitials(user)}</span>
        )}
      </span>
      {showJerseyBadge && jerseyNumber != null && (
        <span
          className={`absolute ${s.badge} rounded-full bg-surface-elevated border border-border-subtle text-text-secondary font-bold flex items-center justify-center tabular-nums leading-none`}
          title={`Dorsal ${jerseyNumber}`}
        >
          {jerseyNumber}
        </span>
      )}
    </span>
  )
}

export function JerseyLabel({
  jerseyNumber,
  position,
  className = '',
}: {
  jerseyNumber?: number | null
  position?: string | null
  className?: string
}) {
  const hasJersey = jerseyNumber != null
  const hasPos = !!position && position.trim().length > 0
  if (!hasJersey && !hasPos) return null
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-text-muted ${className}`}>
      {hasPos && <span className="truncate">{position}</span>}
      {hasPos && hasJersey && <span className="text-text-muted/50">·</span>}
      {hasJersey && (
        <span className="font-semibold tabular-nums text-text-secondary">
          #{jerseyNumber}
        </span>
      )}
    </span>
  )
}