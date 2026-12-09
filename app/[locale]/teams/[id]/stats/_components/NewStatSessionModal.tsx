// frontend-web/app/[locale]/teams/[id]/stats/_components/NewStatSessionModal.tsx
'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { Button, Input, Select, Modal } from '@/components/ui'

interface Props {
  teamId: string
  onClose: () => void
  onCreated: (sessionId: string) => void
}

const SESSION_TYPE_VALUES = [
  'COMPETITION',
  'FRIENDLY',
  'TRAINING',
  'OTHER',
] as const

type SessionType = (typeof SESSION_TYPE_VALUES)[number]
type Venue = 'HOME' | 'AWAY'

const TYPE_META: Record<SessionType, { icon: string; tint: string }> = {
  COMPETITION: { icon: '🏆', tint: 'border-warning/40 bg-warning/5' },
  FRIENDLY: { icon: '🤝', tint: 'border-info/40 bg-info/5' },
  TRAINING: { icon: '🏋️', tint: 'border-brand-primary/40 bg-brand-primary/5' },
  OTHER: { icon: '📋', tint: 'border-border-subtle bg-surface-elevated' },
}

export default function NewStatSessionModal({
  teamId,
  onClose,
  onCreated,
}: Props) {
  const t = useTranslations('Stats')
  const tx = (key: string, fallback: string) =>
    t.has(key) ? t(key) : fallback

  const [form, setForm] = useState({
    label: '',
    statDate: new Date().toISOString().slice(0, 10),
    type: 'COMPETITION' as SessionType,
    opponent: '',
    location: 'HOME' as Venue,
  })
  const [creating, setCreating] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const isMatchType = form.type !== 'TRAINING'
  const rivalName = form.opponent.trim() || 'RIVAL'
  const canSubmit =
    form.label.trim() !== '' && form.statDate !== '' && !creating

  const typeLabel = (v: SessionType) => {
    const key = `sessionTypes.${v.toLowerCase()}`
    return t.has(key) ? t(key) : v
  }

  const handleSubmit = async () => {
    if (!canSubmit) return
    setCreating(true)
    setErrorMsg(null)
    try {
      const payload: any = {
        type: form.type,
        label: form.label.trim(),
        statDate: form.statDate,
      }
      if (form.opponent.trim()) payload.opponent = form.opponent.trim()
      if (isMatchType) payload.location = form.location

      const { data } = await api.post(`/teams/${teamId}/stat-sessions`, payload)
      onCreated(data.id)
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || t('sessionCreateError'))
    } finally {
      setCreating(false)
    }
  }

  const homeName = form.location === 'HOME' ? null : rivalName
  const awayName = form.location === 'HOME' ? rivalName : null

  return (
    <Modal
      isOpen={true}
      onClose={creating ? () => {} : onClose}
      title={t('sessionModalTitle')}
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
  onChange={(e) => setForm({ ...form, type: e.target.value as SessionType })}
>
  {SESSION_TYPE_VALUES.map((v) => (
    <option key={v} value={v}>
      {typeLabel(v)}
    </option>
  ))}
</Select>
        </div>

{isMatchType ? (
  <div className={`rounded-xl border p-3 space-y-3 transition ${TYPE_META[form.type].tint}`}>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Select
        label={tx('sessionModalLocation', 'Localización')}
        value={form.location}
        onChange={(e) => setForm({ ...form, location: e.target.value as Venue })}
      >
        <option value="HOME">🏠 {tx('sessionLocationHome', 'En casa')}</option>
        <option value="AWAY">✈️ {tx('sessionLocationAway', 'Fuera')}</option>
      </Select>
      <Input
        label={t('sessionModalOpponent')}
        type="text"
        value={form.opponent}
        onChange={(e) => setForm({ ...form, opponent: e.target.value })}
        placeholder={t('sessionModalOpponentPlaceholder')}
      />
    </div>
  </div>
) : (
  <div className="rounded-xl border border-brand-primary/30 bg-brand-primary/5 px-3 py-2.5">
    <p className="text-xs text-text-secondary">
      🏋️ {tx('sessionTrainingNoVenue', 'Los entrenamientos no tienen localía ni rival.')}
    </p>
  </div>
)}

        {errorMsg && <p className="text-sm text-danger">{errorMsg}</p>}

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