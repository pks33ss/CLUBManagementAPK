'use client'
import { useTranslations } from 'next-intl'

const PLANS = ['BASIC', 'PRO', 'ENTERPRISE'] as const

export default function PricingSection() {
  const t = useTranslations('Pricing')
  return (
    <section id="planes" className="py-16 px-4">
      <div className="max-w-5xl mx-auto">
        <h2 className="text-2xl font-bold text-text-primary text-center mb-2">
          {t('title')}
        </h2>
        <p className="text-text-secondary text-center mb-10">{t('subtitle')}</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PLANS.map((p) => (
            <div
              key={p}
              className="bg-surface border border-border-subtle rounded-2xl p-6 flex flex-col gap-3"
            >
              <h3 className="text-lg font-semibold text-text-primary">
                {t(`plans.${p}`)}
              </h3>
              <p className="text-3xl font-bold text-brand-primary">
                {t('pendingPrice')}
              </p>
              <p className="text-sm text-text-secondary">{t(`plans.${p}Desc`)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}