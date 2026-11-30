'use client'
import { useState, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Button, Input, Select, Modal } from '@/components/ui'
import { customMetricsApi, type CustomMetric } from '@/lib/api/customMetrics'
import { customStatSessionsApi } from '@/lib/api/customStatSessions'
import { useActiveTeam } from '@/lib/ActiveTeamContext'

interface Props {
  teamId: string
  onClose: () => void
  onCreated: (sessionId: string) => void
}

const SESSION_TYPE_VALUES = ['COMPETITION', 'FRIENDLY', 'TRAINING', 'OTHER'] as const
const MAX_METRICS = 20

export default function NewCustomStatSessionModal({
  teamId,
  onClose,
  onCreated,
}: Props) {
  const t = useTranslations('Stats')
 // const { activeTeam } = useActiveTeam()
 // const clubId = activeTeam?.club?.id

  const [form, setForm] = useState({
    label: '',
    statDate: new Date().toISOString().slice(0, 10),
    type: 'COMPETITION' as const,
    opponent: '',
  })
  const [metrics, setMetrics] = useState<CustomMetric[]>([])
  const [selectedMetricIds, setSelectedMetricIds] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

useEffect(() => {
  customMetricsApi
    .findByTeam(teamId)
    .then(setMetrics)
    .catch(() => setMetrics([]))
}, [teamId])

  const canSubmit =
    form.label.trim() !== '' &&
    form.statDate !== '' &&
    selectedMetricIds.length > 0 &&
    selectedMetricIds.length <= MAX_METRICS &&
    !creating

  const handleSubmit = async () => {
    if (!canSubmit) return
    setCreating(true)
    setErrorMsg(null)
    try {
      const payload = {
        teamId,
        type: form.type,
        label: form.label.trim(),
        statDate: form.statDate,
        customMetricIds: selectedMetricIds,
        ...(form.opponent.trim() ? { opponent: form.opponent.trim() } : {}),
      }
      const session = await customStatSessionsApi.create(payload)
      onCreated(session.id)
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || t('sessionCreateError'))
    } finally {
      setCreating(false)
    }
  }

  const toggleMetric = (metricId: string) => {
    setSelectedMetricIds((prev) =>
      prev.includes(metricId)
        ? prev.filter((id) => id !== metricId)
        : prev.length >= MAX_METRICS
          ? prev
          : [...prev, metricId],
    )
  }

  const selectAll = () => {
    setSelectedMetricIds(metrics.slice(0, MAX_METRICS).map((m) => m.id))
  }

  const deselectAll = () => {
    setSelectedMetricIds([])
  }

  return (
    <Modal
      isOpen={true}
      onClose={creating ? () => {} : onClose}
      title={t('customSessionModalTitle')}
      size="md"
    >
      <div className="space-y-4">
        <Input
          label={t('sessionModalName')}
          type="text"
          value={form.label}
          onChange={(e) => setForm({ ...form, label: e.target.value })}
          placeholder={t('sessionModalNamePlaceholder')}
          required
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t('sessionModalDate')}
            type="date"
            value={form.statDate}
            onChange={(e) => setForm({ ...form, statDate: e.target.value })}
            required
          />
          <Select
            label={t('sessionModalType')}
            value={form.type}
            onChange={(e) =>
              setForm({ ...form, type: e.target.value as typeof form.type })
            }
          >
            {SESSION_TYPE_VALUES.map((v) => (
              <option key={v} value={v}>
                {t(`sessionTypes.${v.toLowerCase()}`)}
              </option>
            ))}
          </Select>
        </div>
        <Input
          label={t('sessionModalOpponent')}
          type="text"
          value={form.opponent}
          onChange={(e) => setForm({ ...form, opponent: e.target.value })}
          placeholder={t('sessionModalOpponentPlaceholder')}
        />

        {/* Selector de métricas */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-text-secondary">
              {t('customMetricsLabel')}
            </label>
            <span
              className={`text-xs font-semibold ${
                selectedMetricIds.length > MAX_METRICS
                  ? 'text-danger'
                  : 'text-text-muted'
              }`}
            >
              {selectedMetricIds.length}/{MAX_METRICS}
            </span>
          </div>

          {metrics.length === 0 ? (
            <div className="text-center py-6 border border-dashed border-border-subtle rounded-lg">
              <p className="text-sm text-text-muted mb-2">
                {t('noCustomMetricsAvailable')}
              </p>
              <a
                href={`/teams/${teamId}/stats/custom-metrics`}
                className="text-xs text-brand-primary hover:underline"
              >
                {t('goToMetricsManager')} →
              </a>
            </div>
          ) : (
            <>
              <div className="flex gap-2 mb-2">
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-xs text-brand-primary hover:underline"
                >
                  {t('selectAll')}
                </button>
                <span className="text-text-muted">·</span>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="text-xs text-text-secondary hover:underline"
                >
                  {t('deselectAll')}
                </button>
              </div>
              <div className="space-y-1 max-h-56 overflow-y-auto border border-border-subtle rounded-lg p-2 bg-surface-elevated">
                {metrics.map((metric) => {
                  const checked = selectedMetricIds.includes(metric.id)
                  return (
                    <label
                      key={metric.id}
                      className={`flex items-center gap-2 p-2 rounded cursor-pointer transition ${
                        checked
                          ? 'bg-brand-primary/10 border border-brand-primary/30'
                          : 'hover:bg-surface border border-transparent'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMetric(metric.id)}
                        disabled={
                          !checked && selectedMetricIds.length >= MAX_METRICS
                        }
                        className="w-4 h-4 accent-brand-primary disabled:opacity-40"
                      />
                      <span className="text-sm text-text-primary flex-1">
                        {metric.name}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          metric.type === 'COUNTER'
                            ? 'bg-brand-primary/15 text-brand-primary'
                            : 'bg-success/15 text-success'
                        }`}
                      >
                        {metric.type === 'COUNTER'
                          ? t('typeCounter')
                          : t('typeSuccessFail')}
                      </span>
                    </label>
                  )
                })}
              </div>
            </>
          )}
        </div>

        {errorMsg && (
          <p className="text-sm text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">
            ⚠️ {errorMsg}
          </p>
        )}

        <div className="flex gap-3 pt-2">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={creating}
            className="flex-1"
          >
            {t('sessionCancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit}
            loading={creating}
            className="flex-1"
          >
            {creating ? t('sessionCreating') : t('sessionCreate')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}