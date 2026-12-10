import api, { cachedGet } from '@/lib/api'

export type MembershipRole = 'PLAYER' | 'ASSISTANT' | 'COACH' | 'ADMIN_TEAM'

export type TeamPermissions = {
  teamId: string
  clubId: string
  canView: boolean
  canEdit: boolean
  canManage: boolean
  canDelete: boolean
  canInvite: boolean
  removableRoles: MembershipRole[]
  addableRoles: MembershipRole[]
}

export const permissionsApi = {
  // ✅ Usado por el PermissionsProvider (por club) - AHORA CON CACHÉ
  async myPermissions(clubId: string): Promise<any> {
    return cachedGet<any>(`/clubs/${clubId}/permissions/me`)
  },

  // ✅ Usado por el hook usePermissions (por equipo) - AHORA CON CACHÉ
  async getForTeam(teamId: string): Promise<TeamPermissions> {
    return cachedGet<TeamPermissions>(`/teams/${teamId}/permissions/me`)
  },
}