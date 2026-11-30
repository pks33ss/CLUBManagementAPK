'use client'
import { useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Link } from '@/navigation'
import { useTranslations } from 'next-intl'
import { Card, CardBody, Button, Input, Modal } from '@/components/ui'
import { customMetricsApi, type CustomMetric } from '@/lib/api/customMetrics'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { hasCustomStatsLicense } from '@/lib/license'

export default function CustomMetricsPage() {
  const params = useParams()
  const router = useRouter()
  const teamId = params.id as string
  const t = useTranslations('Stats.customMetrics')
  const { activeTeam, userMe } = useActiveTeam()
  const allowed = hasCustomStatsLicense(userMe?.licenseType)

  const [metrics, setMetrics] = useState<CustomMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingMetric, setEditingMetric] = useState<CustomMetric | null>(null)
  const [form, setForm] = useState<{ name: string; type: 'COUNTER' | 'SUCCESS_FAIL' }>({
    name: '',
    type: 'COUNTER',
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    loadMetrics()
  }, [teamId])

  const loadMetrics = async () => {
    setLoading(true)
    try {
      const data = await customMetricsApi.findByTeam(teamId)
      setMetrics(data)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async () => {
    if (!form.name.trim()) return
    setSaving(true)
    try {
      await customMetricsApi.create({
        teamId,
        name: form.name.trim(),
        type: form.type,
      })
      setShowCreateModal(false)
      setForm({ name: '', type: 'COUNTER' })
      await loadMetrics()
    } catch (err: any) {
      alert(err.response?.data?.message || t('createError'))
    } finally {
      setSaving(false)
    }
  }

  const handleUpdate = async () => {
    if (!editingMetric || !form.name.trim()) return
    setSaving(true)
    try {
      await customMetricsApi.update(editingMetric.id, {
        name: form.name.trim(),
        type: form.type,
      })
      setEditingMetric(null)
      setForm({ name: '', type: 'COUNTER' })
      await loadMetrics()
    } catch (err: any) {
      alert(err.response?.data?.message || t('updateError'))
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async (metric: CustomMetric) => {
    if (!confirm(t('confirmRemove', { name: metric.name }))) return
    try {
      await customMetricsApi.remove(metric.id)
      await loadMetrics()
    } catch (err: any) {
      alert(err.response?.data?.message || t('removeError'))
    }
  }

  const openEdit = (metric: CustomMetric) => {
    setEditingMetric(metric)
    setForm({ name: metric.name, type: metric.type })
  }

  if (!allowed) {
    return (
      <Card>
        <CardBody className="text-center py-12">
          <div className="text-5xl mb-4">🔒</div>
          <h3 className="text-lg font-semibold text-text-primary mb-2">
            {t('requiresPro')}
          </h3>
          <p className="text-text-secondary mb-6">{t('requiresProHint')}</p>
          <Link href={`/teams/${teamId}/stats`} className="text-brand-primary hover:underline">
            {t('backToStats')}
          </Link>
        </CardBody>
      </Card>
    )
  }

  if (loading) {
    return (
      <div className="text-center py-12 text-text-muted">
        {t('loading')}
      </div>
    )
  }

  return (
    <div>
      <Link
        href={`/teams/${teamId}/stats`}
        className="text-brand-primary hover:underline inline-block mb-6"
      >
        {t('backToStats')}
      </Link>

      <Card className="mb-6">
        <CardBody>
          <div className="flex justify-between items-center mb-4">
            <h1 className="text-2xl font-bold text-text-primary">
              {t('title')}
            </h1>
            <Button onClick={() => setShowCreateModal(true)}>
              {t('createMetric')}
            </Button>
          </div>
          <p className="text-text-secondary text-sm">
            {t('description')}
          </p>
        </CardBody>
      </Card>

      {metrics.length === 0 ? (
        <Card>
          <CardBody className="text-center py-12">
            <div className="text-5xl mb-4">📊</div>
            <p className="text-text-muted mb-4">{t('noMetrics')}</p>
            <Button onClick={() => setShowCreateModal(true)}>
              {t('createFirstMetric')}
            </Button>
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {metrics.map((metric) => (
            <Card key={metric.id}>
              <CardBody>
                <div className="flex justify-between items-start mb-2">
                  <h3 className="font-semibold text-text-primary">
                    {metric.name}
                  </h3>
                  <span
                    className={`text-xs px-2 py-1 rounded-full ${
                      metric.type === 'COUNTER'
                        ? 'bg-brand-primary/10 text-brand-primary'
                        : 'bg-success/10 text-success'
                    }`}
                  >
                    {metric.type === 'COUNTER' ? t('typeCounter') : t('typeSuccessFail')}
                  </span>
                </div>
                <div className="flex gap-2 mt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openEdit(metric)}
                  >
                    {t('edit')}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => handleRemove(metric)}
                  >
                    {t('remove')}
                  </Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {/* Modal crear/editar */}
      <Modal
        isOpen={showCreateModal || !!editingMetric}
        onClose={() => {
          setShowCreateModal(false)
          setEditingMetric(null)
          setForm({ name: '', type: 'COUNTER' })
        }}
        title={editingMetric ? t('editMetric') : t('createMetric')}
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label={t('metricName')}
            type="text"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={t('metricNamePlaceholder')}
            required
          />
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              {t('metricType')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, type: 'COUNTER' })}
                className={`p-3 rounded-lg border-2 transition ${
                  form.type === 'COUNTER'
                    ? 'border-brand-primary bg-brand-primary/10'
                    : 'border-border-subtle hover:border-brand-primary/50'
                }`}
              >
                <div className="font-medium text-text-primary">
                  {t('typeCounter')}
                </div>
                <div className="text-xs text-text-muted mt-1">
                  {t('typeCounterHint')}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, type: 'SUCCESS_FAIL' })}
                className={`p-3 rounded-lg border-2 transition ${
                  form.type === 'SUCCESS_FAIL'
                    ? 'border-brand-primary bg-brand-primary/10'
                    : 'border-border-subtle hover:border-brand-primary/50'
                }`}
              >
                <div className="font-medium text-text-primary">
                  {t('typeSuccessFail')}
                </div>
                <div className="text-xs text-text-muted mt-1">
                  {t('typeSuccessFailHint')}
                </div>
              </button>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowCreateModal(false)
                setEditingMetric(null)
                setForm({ name: '', type: 'COUNTER' })
              }}
              disabled={saving}
              className="flex-1"
            >
              {t('cancel')}
            </Button>
            <Button
              onClick={editingMetric ? handleUpdate : handleCreate}
              disabled={!form.name.trim() || saving}
              loading={saving}
              className="flex-1"
            >
              {saving ? t('saving') : editingMetric ? t('update') : t('create')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}