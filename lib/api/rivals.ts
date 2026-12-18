import api, { invalidateCache } from '@/lib/api'

export type RivalSide = 'RIVAL' | 'VERSUS'

export interface RivalPlayerStats {
  minutes: number | null
  seconds: number | null
  points: number
  rebounds: number
  reboundsOff: number
  reboundsDef: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
  blocksAgainst: number
  foulsDrawn: number
  plusMinus: number | null
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}

export interface RivalPlayer {
  id: string
  side: RivalSide
  number: number
  name: string | null
  position?: string | null
  stats: RivalPlayerStats | null
}

export interface RivalSession {
  id: string
  teamId: string
  category: string | null
  date: string
  type: string
  opponentName: string
  versusName: string | null
  players: RivalPlayer[]
}

export interface KnownRival {
  name: string
  categories: string[]
  lastDate: string
  roster: { number: number; name: string }[]
}

export interface RivalAggregateRow {
  teamName: string
  number: number
  numbers: number[] 
  name: string | null
  games: number
  matches: string[]
  stats: Record<string, number>
}

export interface RivalFilters {
  rivalNames?: string[] | null
  versusNames?: string[] | null
  categories?: string[] | null
  playerKeys?: string[] | null
}

const bust = () => invalidateCache('/rivals')

let warned = false

/**
 * Una lectura de scouting nunca debe romper la pantalla que la contiene:
 * si el módulo aún no está desplegado (404) o el equipo no es accesible (403),
 * devolvemos el valor vacío y avisamos una sola vez por consola.
 */
async function safeRead<T>(promise: Promise<T>, fallback: T, label: string): Promise<T> {
  try {
    return await promise
  } catch (err: any) {
    const status = err?.response?.status
    if (status === 404 || status === 403) {
      if (!warned) {
        warned = true
        console.warn(
          `[rivals] ${label}: el backend respondió ${status}. ` +
            'Comprueba que RivalModule está registrado en AppModule y que el servidor se reinició.',
        )
      }
      return fallback
    }
    throw err
  }
}

export interface MappingTemplateGeometry {
  rowTolerance: number
  colGap: number
  alignColumns: boolean
  alignTolerance: number
}

export interface MappingTemplateConfig {
  mapping: string[]
  preset: string
  delimiter: string
  keepEmpty: boolean
  skipHeaders: boolean
  firstColNumber: boolean
  geometry: MappingTemplateGeometry
}

export interface RivalMappingTemplate {
  id: string
  teamId: string
  name: string
  config: MappingTemplateConfig
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export interface MappingTemplatePayload {
  name: string
  mapping: string[]
  preset?: string
  delimiter?: string
  keepEmpty?: boolean
  skipHeaders?: boolean
  firstColNumber?: boolean
  geometry?: Partial<MappingTemplateGeometry>
  isDefault?: boolean
}

export const rivalsApi = {
  getSessions: (teamId: string) =>
    safeRead(
      api.get<RivalSession[]>(`/rivals/team/${teamId}/sessions`).then((r) => r.data ?? []),
      [],
      'getSessions',
    ),

      clearSessionPlayers: (sessionId: string) =>
    api.delete(`/rivals/sessions/${sessionId}/players`).then((r) => {
      bust()
      return r.data
    }),

  createSession: (teamId: string, dto: any) =>
    api.post<RivalSession>(`/rivals/team/${teamId}/sessions`, dto).then((r) => {
      bust()
      return r.data
    }),

  getSession: (id: string) =>
    api.get<RivalSession>(`/rivals/sessions/${id}`).then((r) => r.data),

  updateSession: (id: string, dto: any) =>
    api.patch<RivalSession>(`/rivals/sessions/${id}`, dto).then((r) => {
      bust()
      return r.data
    }),

  deleteSession: (id: string) =>
    api.delete(`/rivals/sessions/${id}`).then((r) => {
      bust()
      return r.data
    }),

  getCategories: (teamId: string) =>
    safeRead(
      api.get<string[]>(`/rivals/team/${teamId}/categories`).then((r) => r.data ?? []),
      [],
      'getCategories',
    ),

  getKnownRivals: (teamId: string) =>
    safeRead(
      api.get<KnownRival[]>(`/rivals/team/${teamId}/known-rivals`).then((r) => r.data ?? []),
      [],
      'getKnownRivals',
    ),

  addPlayers: (id: string, side: RivalSide, players: { number: number; name?: string }[]) =>
    api
      .post<{ created: RivalPlayer[]; skipped: number[] }>(`/rivals/sessions/${id}/players`, {
        side,
        players,
      })
      .then((r) => {
        bust()
        return r.data
      }),

  deletePlayer: (playerId: string) =>
    api.delete(`/rivals/players/${playerId}`).then((r) => {
      bust()
      return r.data
    }),

  updateStats: (playerId: string, stats: Partial<RivalPlayerStats>) =>
    api.patch<RivalPlayerStats>(`/rivals/players/${playerId}/stats`, stats).then((r) => {
      bust()
      return r.data
    }),

  importRows: (id: string, rows: any[]) =>
    api
      .post<{ players: number; stats: number }>(`/rivals/sessions/${id}/import`, { rows })
      .then((r) => {
        bust()
        return r.data
      }),

  getAggregates: (teamId: string, filters: RivalFilters) =>
    safeRead(
      api
        .get<RivalAggregateRow[]>(`/rivals/team/${teamId}/aggregates`, {
          params: { filters: JSON.stringify(filters ?? {}) },
        })
        .then((r) => r.data ?? []),
      [],
      'getAggregates',
    ),

      getRosters: (teamId: string) =>
    api.get(`/rivals/team/${teamId}/rosters`).then((r) => r.data),

  saveRoster: (teamId: string, opponentName: string, side: string, players: any[]) =>
    api.post(`/rivals/team/${teamId}/rosters`, { opponentName, side, players }).then((r) => {
      bust()
      return r.data
    }),

  deleteRoster: (teamId: string, opponentName: string, side: string) =>
    api.delete(`/rivals/team/${teamId}/rosters`, { params: { opponentName, side } }).then((r) => {
      bust()
      return r.data
    }),
getMappingTemplates: (teamId: string) =>
  safeRead(
    api
      .get<RivalMappingTemplate[]>(`/rivals/team/${teamId}/mapping-templates`)
      .then((r) => r.data ?? []),
    [],
    'getMappingTemplates',
  ),

saveMappingTemplate: (teamId: string, payload: MappingTemplatePayload) =>
  api
    .post<RivalMappingTemplate>(`/rivals/team/${teamId}/mapping-templates`, payload)
    .then((r) => {
      bust()
      return r.data
    }),

deleteMappingTemplate: (teamId: string, templateId: string) =>
  api.delete(`/rivals/team/${teamId}/mapping-templates/${templateId}`).then((r) => {
    bust()
    return r.data
  }),
    
}