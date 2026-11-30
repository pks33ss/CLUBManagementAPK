import api from '@/lib/api'

export interface CustomMetric {
  id: string
  teamId: string
  name: string
  type: 'COUNTER' | 'SUCCESS_FAIL'
  createdAt: string
  updatedAt: string
}

export const customMetricsApi = {
  async findByTeam(teamId: string): Promise<CustomMetric[]> {
    const { data } = await api.get(`/custom-metrics/team/${teamId}`)
    return data
  },

  async create(payload: {
    teamId: string
    name: string
    type: 'COUNTER' | 'SUCCESS_FAIL'
  }): Promise<CustomMetric> {
    const { data } = await api.post('/custom-metrics', payload)
    return data
  },

  async update(
    id: string,
    payload: { name?: string; type?: 'COUNTER' | 'SUCCESS_FAIL' },
  ): Promise<CustomMetric> {
    const { data } = await api.put(`/custom-metrics/${id}`, payload)
    return data
  },

  async remove(id: string): Promise<void> {
    await api.delete(`/custom-metrics/${id}`)
  },
}