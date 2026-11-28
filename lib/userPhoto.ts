// Resolución de imagen de usuario. Única fuente de verdad.
//
//  1. Sin avatar ni foto de jugadora → null (el componente pinta iniciales)
//  2. Solo avatar                    → avatar
//  3. Solo foto de jugadora          → foto de jugadora
//  4. Ambas                          → foto de jugadora en todos los sitios…
//
// …EXCEPTO la esquina superior derecha del usuario logueado, que invierte
// el orden (avatar primero). Ver `resolveOwnNavPhoto`.

export interface PhotoSource {
  avatar?: string | null
  profilePhoto?: string | null
  name?: string | null
  lastName?: string | null
}

export function resolveUserPhoto(
  u: PhotoSource | null | undefined,
): string | null {
  if (!u) return null
  return u.profilePhoto ?? u.avatar ?? null
}

export function resolveOwnNavPhoto(
  u: PhotoSource | null | undefined,
): string | null {
  if (!u) return null
  return u.avatar ?? u.profilePhoto ?? null
}

export function resolveUsernameThumb(
  u: PhotoSource | null | undefined,
): string | null {
  return u?.avatar ?? null
}

export function userInitials(u: PhotoSource | null | undefined): string {
  if (!u) return '?'
  const a = u.name?.[0] ?? ''
  const b = u.lastName?.[0] ?? ''
  return (a + b).toUpperCase() || '?'
}
/** Alias para compatibilidad con componentes que usen el nombre `initialsOf`. */
export const initialsOf = userInitials