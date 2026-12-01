import api from '@/lib/api'

export type CustomMetricType = 'COUNTER' | 'SUCCESS_FAIL'

export interface CustomStatSession {
  id: string
  teamId: string
  type: string
  label: string
  statDate: string
  opponent: string | null
  isCustom: true
  customMetricIds: string[]
  closedAt: string | null
  createdAt: string
}

export interface CustomCell {
  value: number
  made: number
  attempted: number
}

export type CustomSnapshot = Record<string, Record<string, CustomCell>>

export interface CustomSnapshotMetric {
  id: string
  name: string
  type: CustomMetricType
}

export interface CustomOpponent {
  id: string
  number: number
  name: string | null
  position: string | null
}

export interface CustomEventRow {
  id: string
  metricId: string
  targetId: string
  targetType: 'PLAYER' | 'TEAM' | 'OPPONENT'
  value: number
  made: number | null
  attempted: number | null
  period: number
  clockSeconds: number | null
  createdAt: string
}

export interface CustomSnapshotResponse {
  session: {
    id: string
    teamId: string
    label: string
    statDate: string
    type: string
    opponent: string | null
    closedAt: string | null
    teamName: string
    sport: string | null
    customMetricIds: string[]
  }
  metrics: CustomSnapshotMetric[]
    roster?: { playerIds: string[]; opponentIds: string[] }
  opponents: CustomOpponent[]
  events: CustomEventRow[]
  snapshot: CustomSnapshot
}

export const customStatSessionsApi = {
  async list(teamId: string): Promise<CustomStatSession[]> {
    const { data } = await api.get(
      `/teams/${teamId}/stat-sessions?isCustom=true`,
    )
    return data.sessions ?? data ?? []
  },

  async create(payload: {
    teamId: string
    type: string
    label: string
    statDate: string
    opponent?: string
    customMetricIds: string[]
  }): Promise<CustomStatSession> {
    const { teamId, ...body } = payload
    const { data } = await api.post(
      `/teams/${teamId}/stat-sessions/custom`,
      body,
    )
    return data
  },

  async getSnapshot(sessionId: string): Promise<CustomSnapshotResponse> {
    const { data } = await api.get(
      `/stat-sessions/${sessionId}/custom-snapshot`,
    )
    return data
  },

  async createEvent(
    sessionId: string,
    payload: {
      metricId: string
      targetId: string
      targetType: 'PLAYER' | 'TEAM' | 'OPPONENT'
      value?: number
      made?: number
      attempted?: number
      period?: number
      clockSeconds?: number
    },
  ): Promise<CustomEventRow> {
    const { data } = await api.post(
      `/stat-sessions/${sessionId}/custom-events`,
      payload,
    )
    return data
  },

  async voidEvent(sessionId: string, eventId: string): Promise<void> {
    await api.patch(
      `/stat-sessions/${sessionId}/custom-events/${eventId}/void`,
    )
  },

  async closeSession(
    sessionId: string,
  ): Promise<{ id: string; closedAt: string }> {
    const { data } = await api.post(`/stat-sessions/${sessionId}/close-custom`)
    return data
  },

    async reopenSession(
    sessionId: string,
  ): Promise<{ id: string; closedAt: null }> {
    const { data } = await api.post(
      `/stat-sessions/${sessionId}/reopen-custom`,
    )
    return data
  },

    async updateRoster(
    sessionId: string,
    payload: {
      playerIds: string[]
      opponents: {
        id?: string
        number: number
        name?: string
        position?: string
      }[]
      voidRemovedEvents?: boolean
    },
  ): Promise<{
    id: string
    playerIds: string[]
    opponentIds: string[]
    voidedEvents: number
  }> {
    const { data } = await api.patch(
      `/stat-sessions/${sessionId}/custom-roster`,
      payload,
    )
    return data
  },

  async deleteSession(sessionId: string): Promise<void> {
    await api.delete(`/stat-sessions/${sessionId}/custom`)
  },

  async updateMetrics(
    sessionId: string,
    payload: { customMetricIds: string[]; voidRemovedEvents?: boolean },
  ): Promise<{ id: string; customMetricIds: string[]; voidedEvents: number }> {
    const { data } = await api.patch(
      `/stat-sessions/${sessionId}/custom-metrics`,
      payload,
    )
    return data
  },

  async addOpponents(
    sessionId: string,
    players: { number: number; name?: string; position?: string }[],
  ): Promise<void> {
    await api.post(`/stat-sessions/${sessionId}/opponents`, { players })
  },

  async removeOpponent(sessionId: string, opponentId: string): Promise<void> {
    await api.delete(`/stat-sessions/${sessionId}/opponents/${opponentId}`)
  },
}