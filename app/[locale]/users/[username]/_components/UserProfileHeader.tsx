'use client'
import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '@/navigation'
import { Card, CardBody, Badge } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import UserPhotoManager from '@/components/UserPhotoManager'
import {
  resolveUserPhoto,
  resolveUsernameThumb,
  userInitials,
} from '@/lib/userPhoto'
import type { UserPublic } from '@/types/user'

interface Props {
  user: UserPublic
  canEditProfile?: boolean
  canViewEmail?: boolean
  onEditGhost?: () => void
  onPhotoSaved?: () => void
}

export default function UserProfileHeader({
  user,
  canEditProfile = false,
  canViewEmail = false,
  onEditGhost,
  onPhotoSaved,
}: Props) {
  const t = useTranslations('UserProfile.header')
  const tRoles = useTranslations('AdminUsers.roles')
  const { activeTeam } = useActiveTeam()

  const [photoOverride, setPhotoOverride] = useState<string | null | undefined>(
    undefined,
  )
  const [showPhotoManager, setShowPhotoManager] = useState(false)

  const effectiveUser =
    photoOverride === undefined
      ? user
      : { ...user, profilePhoto: photoOverride }

  const mainPhoto = resolveUserPhoto(effectiveUser)
  const thumb = resolveUsernameThumb(user)
  const initials = userInitials(user)

  const statsTeamId = (() => {
    if (!user.memberships || user.memberships.length === 0) return null
    const activeId = activeTeam?.id
    const inActive = activeId
      ? user.memberships.find((m) => m.team.id === activeId)
      : null
    return (inActive ?? user.memberships[0]).team.id
  })()

  const profileUsername = user.username?.replace('@', '')
  const showPrivate = canViewEmail && (user.email || user.phone)

  const roleLabel = (() => {
    switch (user.role) {
      case 'SUPER_ADMIN':
        return tRoles('superAdmin')
      case 'USER':
        return tRoles('user')
      default:
        return user.role
    }
  })()

  return (
    <>
      <Card>
        <CardBody>
          <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
            <div className="relative shrink-0 group">
              <div className="w-24 h-24 rounded-full bg-brand-primary text-bg-base flex items-center justify-center text-3xl font-bold overflow-hidden">
                {mainPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={mainPhoto}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
              {canEditProfile && (
                <button
                  type="button"
                  onClick={() => setShowPhotoManager(true)}
                  title="Cambiar foto de jugadora"
                  aria-label="Cambiar foto de jugadora"
                  className="absolute inset-0 rounded-full flex items-center justify-center bg-bg-base/70 text-text-primary opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-brand-primary transition outline-none"
                >
                  <span className="text-xl">📷</span>
                </button>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 flex-wrap mb-1">
                {user.username && (
                  <span className="inline-flex items-center gap-1.5 text-brand-primary font-medium text-sm">
                    {thumb && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumb}
                        alt=""
                        aria-hidden="true"
                        className="w-[1.15em] h-[1.15em] rounded-full object-cover ring-1 ring-brand-primary/40 shrink-0"
                      />
                    )}
                    {user.username}
                  </span>
                )}
                <Badge variant="neutral">{roleLabel}</Badge>
                {user.isGhost && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-warning/20 text-warning font-bold uppercase">
                    {t('ghostBadge')}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold text-text-primary mb-2">
                {user.name} {user.lastName}
              </h1>
              {showPrivate && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-secondary mb-2">
                  {user.email && (
                    <span>
                      ✉️{' '}
                      <a
                        href={`mailto:${user.email}`}
                        className="text-brand-primary hover:underline"
                      >
                        {user.email}
                      </a>
                    </span>
                  )}
                  {user.phone && <span>📞 {user.phone}</span>}
                </div>
              )}
              {user.bio && (
                <p className="text-text-secondary whitespace-pre-wrap">
                  {user.bio}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 shrink-0 self-start md:self-center">
              {user.isGhost && statsTeamId && onEditGhost && (
                <button
                  onClick={onEditGhost}
                  className="text-sm font-medium px-3 py-2 rounded-md bg-warning/10 text-warning hover:bg-warning/20 transition whitespace-nowrap"
                  title="Editar datos"
                >
                  📝
                </button>
              )}
              {statsTeamId && (
                <Link
                  href={`/teams/${statsTeamId}/players/${user.id}/stats`}
                  className="text-sm font-medium px-3 py-2 rounded-md bg-brand-primary/10 text-brand-primary hover:bg-brand-primary/20 transition whitespace-nowrap"
                  title={t('viewStatsTooltip')}
                >
                  {t('viewStats')}
                </Link>
              )}
              {canEditProfile && profileUsername && (
                <Link
                  href={`/users/${profileUsername}/edit`}
                  className="text-sm font-medium px-3 py-2 rounded-md bg-brand-primary text-bg-base hover:bg-brand-primary/90 transition whitespace-nowrap"
                  title={t('editProfileTooltip')}
                >
                  {t('editProfile')}
                </Link>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      {canEditProfile && (
        <UserPhotoManager
          isOpen={showPhotoManager}
          onClose={() => setShowPhotoManager(false)}
          userId={user.id}
          name={user.name}
          lastName={user.lastName}
          currentPhoto={
            photoOverride === undefined
              ? user.profilePhoto ?? null
              : photoOverride
          }
          avatar={user.avatar}
          isSelf={false}
          onSaved={(next) => {
            setPhotoOverride(next)
            onPhotoSaved?.()
          }}
        />
      )}
    </>
  )
}