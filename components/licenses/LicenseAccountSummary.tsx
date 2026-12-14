'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import { Card, CardBody } from '@/components/ui'
import LicenseBadge from '@/components/licenses/LicenseBadge'

const PRICING_URL = 'https://joinsportapp.com/precios.html'
const SUPPORT_URL =
  'mailto:support@joinsportapp.com?subject=Licencia%20JoinSport'
const SOON_DAYS = 30

type Tone = 'brand' | 'warning' | 'danger' | 'info' | 'success'

const TONE_STYLES: Record<
  Tone,
  { accent: string; banner: string; icon: string; chip: string; bar: string }
> = {
  brand: {
    accent: 'border-l-brand-primary',
    banner: 'bg-brand-primary/10 border-brand-primary/30',
    icon: 'text-brand-primary',
    chip: 'bg-brand-primary/10 text-brand-primary',
    bar: 'bg-brand-primary',
  },
  warning: {
    accent: 'border-l-warning',
    banner: 'bg-warning/10 border-warning/30',
    icon: 'text-warning',
    chip: 'bg-warning/10 text-warning',
    bar: 'bg-warning',
  },
  danger: {
    accent: 'border-l-danger',
    banner: 'bg-danger/10 border-danger/30',
    icon: 'text-danger',
    chip: 'bg-danger/10 text-danger',
    bar: 'bg-danger',
  },
  info: {
    accent: 'border-l-info',
    banner: 'bg-info/10 border-info/30',
    icon: 'text-info',
    chip: 'bg-info/10 text-info',
    bar: 'bg-info',
  },
  success: {
    accent: 'border-l-success',
    banner: 'bg-success/10 border-success/30',
    icon: 'text-success',
    chip: 'bg-success/10 text-success',
    bar: 'bg-success',
  },
}

function ToneIcon({ tone }: { tone: Tone }) {
  const cls = `w-5 h-5 shrink-0 ${TONE_STYLES[tone].icon} ${
    tone === 'warning' || tone === 'danger' ? 'animate-pulse' : ''
  }`
  if (tone === 'danger')
    return (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M15 9l-6 6M9 9l6 6" />
      </svg>
    )
  if (tone === 'warning')
    return (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
        <path d="M12 9v4M12 17h.01" />
      </svg>
    )
  if (tone === 'success')
    return (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.5l2.5 2.5 5-5.5" />
      </svg>
    )
  if (tone === 'info')
    return (
      <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 16v-4M12 8h.01" />
      </svg>
    )
  return (
    <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

export default function LicenseAccountSummary() {
  const t = useTranslations('Licenses')
  const locale = useLocale()
  const { userMe } = useActiveTeam()

  if (!userMe) return null

  const lic = userMe.licenseType
  const expiresAt = userMe.licenseExpiresAt
    ? new Date(userMe.licenseExpiresAt)
    : null
  const startedAt = userMe.createdAt ? new Date(userMe.createdAt) : null
  const now = Date.now()
  const expired = !!expiresAt && expiresAt.getTime() < now
  const daysLeft = expiresAt
    ? Math.ceil((expiresAt.getTime() - now) / 86400000)
    : null
  const soon = !expired && daysLeft != null && daysLeft <= SOON_DAYS

  const fmt = (d: Date) =>
    d.toLocaleDateString(locale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  const dateStr = expiresAt ? fmt(expiresAt) : ''
  const typeLabel = t(`types.${lic}`)

  let tone: Tone
  let title: string
  let body: string
  let showPlans = false

  if (lic === 'TRIAL') {
    if (!expiresAt) {
      tone = 'info'
      title = t('msgTrialNoExpiryTitle')
      body = t('msgTrialNoExpiryBody')
    } else if (expired) {
      tone = 'danger'
      title = t('msgTrialExpiredTitle')
      body = t('msgTrialExpiredBody', { date: dateStr })
      showPlans = true
    } else if (soon) {
      tone = 'warning'
      title = t('msgTrialSoonTitle')
      body = t('msgTrialSoonBody', { n: daysLeft as number, date: dateStr })
      showPlans = true
    } else {
      tone = 'brand'
      title = t('msgTrialActiveTitle')
      body = t('msgTrialActiveBody', { date: dateStr, n: daysLeft as number })
    }
  } else if (lic === 'BETA') {
    tone = 'info'
    title = t('msgBetaTitle')
    body = t('msgBetaBody')
  } else {
    tone = 'success'
    title = t('msgActiveTitle')
    body = expiresAt
      ? t('msgActiveWithExpiryBody', { type: typeLabel, date: dateStr })
      : t('msgActiveBody', { type: typeLabel })
  }

  const S = TONE_STYLES[tone]

  const pct =
    expiresAt && startedAt && expiresAt.getTime() > startedAt.getTime()
      ? Math.min(
          100,
          Math.max(
            0,
            ((now - startedAt.getTime()) /
              (expiresAt.getTime() - startedAt.getTime())) *
              100,
          ),
        )
      : null

  return (
    <Card className={`border-l-4 ${S.accent}`}>
      <CardBody>
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
          <h2 className="text-lg font-semibold text-text-primary">
            {t('accountTitle')}
          </h2>
          <div className="flex items-center gap-2">
            <LicenseBadge value={lic} variant="outline" />
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${S.chip}`}
            >
              {expired
                ? t('expired')
                : daysLeft != null
                  ? t('daysRemaining', { n: daysLeft })
                  : t('active')}
            </span>
          </div>
        </div>

        <div
          aria-live="polite"
          className={`flex items-start gap-3 rounded-lg border p-4 ${S.banner}`}
        >
          <ToneIcon tone={tone} />
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-bold ${S.icon}`}>{title}</p>
            <p className="text-sm text-text-secondary mt-1">{body}</p>
            {showPlans && (
              <div className="flex flex-wrap gap-2 mt-3">
                <a
                  href={PRICING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-2 text-xs font-bold px-3 py-2 rounded-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                    tone === 'danger'
                      ? 'bg-danger text-white hover:bg-danger/90'
                      : 'bg-warning text-bg-base hover:bg-warning/90'
                  }`}
                >
                  {t('viewPlans')}
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M7 17L17 7M9 7h8v8" />
                  </svg>
                </a>
                {expired && (
                  <a
                    href={SUPPORT_URL}
                    className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-md border border-border-subtle text-text-secondary hover:bg-surface-elevated hover:text-text-primary transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                  >
                    {t('contactSupport')}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
          <div className="bg-surface-elevated border border-border-subtle rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide font-semibold text-text-muted">
              {t('startedOn')}
            </p>
            <p className="text-sm font-medium text-text-primary mt-0.5">
              {startedAt ? fmt(startedAt) : '—'}
            </p>
          </div>
          <div className="bg-surface-elevated border border-border-subtle rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide font-semibold text-text-muted">
              {expiresAt ? t('expiresOn') : t('noExpiry')}
            </p>
            <p className="text-sm font-medium text-text-primary mt-0.5">
              {expiresAt ? dateStr : '—'}
            </p>
          </div>
          <div className="bg-surface-elevated border border-border-subtle rounded-lg p-3">
            <p className="text-[10px] uppercase tracking-wide font-semibold text-text-muted">
              {t('daysLeftLabel')}
            </p>
            <p className={`text-sm font-bold mt-0.5 ${S.icon}`}>
              {expired
                ? t('expired')
                : daysLeft != null
                  ? daysLeft
                  : '∞'}
            </p>
          </div>
        </div>

        {pct != null && (
          <div className="mt-4">
            <div className="h-1.5 w-full rounded-full bg-surface-elevated overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${S.bar}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="text-[11px] text-text-muted mt-1.5">
              {lic === 'TRIAL' ? t('trialHint') : t('periodHint')}
            </p>
          </div>
        )}
      </CardBody>
    </Card>
  )
}