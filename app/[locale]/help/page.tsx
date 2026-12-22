// frontend-web/app/[locale]/help/page.tsx
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { Card, CardBody } from '@/components/ui'

type TopicKey =
  | 'gettingStarted'
  | 'teams'
  | 'members'
  | 'matches'
  | 'training'
  | 'stats'
  | 'rivals'
  | 'playbook'
  | 'settings'
  | 'roles'

const TOPICS: TopicKey[] = [
  'gettingStarted',
  'teams',
  'members',
  'matches',
  'training',
  'stats',
  'rivals',
  'playbook',
  'settings',
  'roles',
]

const DOCUMENTED: TopicKey[] = ['gettingStarted', 'stats', 'rivals', 'roles']

interface TopicMeta {
  icon: string
  accent: string
  sections: number
}

const META: Record<TopicKey, TopicMeta> = {
  gettingStarted: { icon: '🚀', accent: '#f5b301', sections: 1 },
  teams: { icon: '🛡️', accent: '#2f7dff', sections: 1 },
  members: { icon: '👥', accent: '#8b5cf6', sections: 1 },
  matches: { icon: '🏆', accent: '#f0872a', sections: 1 },
  training: { icon: '🏋️', accent: '#12b76a', sections: 1 },
  stats: { icon: '📊', accent: '#06b6d4', sections: 5 },
  rivals: { icon: '🔍', accent: '#ff2d95', sections: 8 },
  playbook: { icon: '📘', accent: '#6366f1', sections: 1 },
  settings: { icon: '⚙️', accent: '#8b93a7', sections: 1 },
  roles: { icon: '🔐', accent: '#ef4444', sections: 5 },
}

const UI_ES = {
  eyebrow: 'Centro de ayuda',
  searchPh: 'Buscar tema…',
  searchHint: 'Pulsa / para buscar',
  noResults: 'Ningún tema coincide con',
  clearSearch: 'Limpiar búsqueda',
  sections: 'secciones',
  section: 'sección',
  minRead: 'min de lectura',
  copyLink: 'Copiar enlace',
  copied: '¡Enlace copiado!',
  print: 'Imprimir guía',
  related: 'Guías relacionadas',
  relatedDesc:
    'Este tema se ampliará próximamente. Mientras tanto, estas guías ya están completas y cubren el día a día del cuerpo técnico.',
  go: 'Abrir guía',
  prev: 'Anterior',
  next: 'Siguiente',
  upNext: 'Siguiente tema',
  documented: 'Guía completa',
  soon: 'Resumen',
  progress: 'Progreso de lectura',
}

const UI_EN = {
  eyebrow: 'Help center',
  searchPh: 'Search topic…',
  searchHint: 'Press / to search',
  noResults: 'No topic matches',
  clearSearch: 'Clear search',
  sections: 'sections',
  section: 'section',
  minRead: 'min read',
  copyLink: 'Copy link',
  copied: 'Link copied!',
  print: 'Print guide',
  related: 'Related guides',
  relatedDesc:
    'This topic will be expanded soon. Meanwhile these guides are already complete and cover the coaching staff day to day.',
  go: 'Open guide',
  prev: 'Previous',
  next: 'Next',
  upNext: 'Next topic',
  documented: 'Full guide',
  soon: 'Overview',
  progress: 'Reading progress',
}

const CSS = `
.helpw{
  --h-court:#f0872a; --h-line:#2f7dff; --h-hit:#ff2d95; --h-good:#12b76a;
  --h-warn:#f5b301; --h-mute:#8b93a7; --h-cyan:#06b6d4; --h-violet:#8b5cf6;
}
.help-scroll{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--h-accent) 70%,transparent) color-mix(in srgb,currentColor 8%,transparent);}
.help-scroll::-webkit-scrollbar{width:10px;height:10px;}
.help-scroll::-webkit-scrollbar-track{background:color-mix(in srgb,currentColor 7%,transparent);border-radius:999px;}
.help-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--h-accent),color-mix(in srgb,var(--h-court) 65%,var(--h-accent)));border-radius:999px;border:3px solid transparent;background-clip:padding-box;}
.help-scroll::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,color-mix(in srgb,var(--h-accent) 60%,#fff),var(--h-accent));background-clip:padding-box;}
.help-scroll::-webkit-scrollbar-corner{background:transparent;}
.help-aura{background:
  radial-gradient(60rem 30rem at 12% -10%, color-mix(in srgb,var(--h-accent) 16%,transparent), transparent 60%),
  radial-gradient(48rem 26rem at 92% 4%, color-mix(in srgb,var(--h-court) 12%,transparent), transparent 62%),
  radial-gradient(40rem 24rem at 50% 108%, color-mix(in srgb,var(--h-line) 10%,transparent), transparent 60%);
}
.help-grain{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)' opacity='.42'/%3E%3C/svg%3E");}
@keyframes helpRise{from{opacity:0;transform:translateY(10px);}to{opacity:1;transform:none;}}
@keyframes helpPop{0%{transform:scale(.82) rotate(-6deg);opacity:0;}62%{transform:scale(1.06) rotate(2deg);}100%{transform:scale(1) rotate(0);opacity:1;}}
@keyframes helpSweep{0%{transform:translateX(-120%);}100%{transform:translateX(320%);}}
@keyframes helpPulse{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--h-accent) 45%,transparent);}50%{box-shadow:0 0 0 10px transparent;}}
.help-rise{animation:helpRise .34s cubic-bezier(.22,.68,.36,1) both;}
.help-pop{animation:helpPop .5s cubic-bezier(.22,.68,.36,1) both;}
.help-pulse{animation:helpPulse 2.4s ease-out infinite;}
.help-sweep::after{content:'';position:absolute;inset:0;width:34%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.5),transparent);animation:helpSweep 2.6s linear infinite;}
.help-body li{position:relative;}
@media (prefers-reduced-motion:reduce){
  .help-rise,.help-pop,.help-pulse{animation:none;}
  .help-sweep::after{animation:none;}
}
@media print{
  .help-noprint{display:none !important;}
  .helpw{--h-accent:#f0872a;}
  .help-aura,.help-grain{display:none !important;}
}
`

export default function HelpPage() {
  const t = useTranslations('Help')
  const locale = useLocale()
  const U = locale === 'en' ? UI_EN : UI_ES

  const [activeTopic, setActiveTopic] = useState<TopicKey>('gettingStarted')
  const [query, setQuery] = useState('')
  const [copied, setCopied] = useState(false)
  const [progress, setProgress] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const copyTimer = useRef<number | null>(null)

  const meta = META[activeTopic]
  const accent = meta.accent

  const selectTopic = useCallback((topic: TopicKey) => {
    setActiveTopic(topic)
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${topic}`)
      const top = contentRef.current?.getBoundingClientRect().top ?? 0
      if (top < 0) {
        window.scrollBy({ top: top - 96, behavior: 'smooth' })
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const hash = window.location.hash.replace('#', '') as TopicKey
    if (TOPICS.includes(hash)) setActiveTopic(hash)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onScroll = () => {
      const doc = document.documentElement
      const max = doc.scrollHeight - doc.clientHeight
      setProgress(max > 0 ? Math.min(100, Math.max(0, (doc.scrollTop / max) * 100)) : 0)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [activeTopic])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      if (e.key === '/' && !typing) {
        e.preventDefault()
        searchRef.current?.focus()
      }
      if (e.key === 'Escape' && document.activeElement === searchRef.current) {
        setQuery('')
        searchRef.current?.blur()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
    }
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return TOPICS
    return TOPICS.filter((topic) => {
      const label = t(`topics.${topic}`).toLowerCase()
      const title = t(`content.${topic}.title`).toLowerCase()
      return label.includes(q) || title.includes(q) || META[topic].icon.includes(q)
    })
  }, [query, t])

  const idx = TOPICS.indexOf(activeTopic)
  const prevTopic = idx > 0 ? TOPICS[idx - 1] : null
  const nextTopic = idx < TOPICS.length - 1 ? TOPICS[idx + 1] : null

  const related = useMemo(
    () => DOCUMENTED.filter((k) => k !== activeTopic).slice(0, 3),
    [activeTopic],
  )

  const readMinutes = Math.max(1, Math.round(meta.sections * 0.9))
  const isDocumented = DOCUMENTED.includes(activeTopic)

  const copyLink = async () => {
    if (typeof window === 'undefined') return
    const url = `${window.location.origin}${window.location.pathname}#${activeTopic}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = url
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    setCopied(true)
    if (copyTimer.current) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(false), 2200)
  }

  const SectionTitle = ({ icon, children }: { icon: string; children: React.ReactNode }) => (
    <h3 className="mb-2 flex items-center gap-2.5 text-lg font-semibold text-text-primary">
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-base"
        style={{
          borderColor: `color-mix(in srgb, ${accent} 42%, transparent)`,
          background: `color-mix(in srgb, ${accent} 14%, transparent)`,
          boxShadow: `0 0 16px color-mix(in srgb, ${accent} 22%, transparent)`,
        }}
        aria-hidden
      >
        {icon}
      </span>
      <span className="min-w-0">{children}</span>
    </h3>
  )

  const Bullets = ({ items }: { items: React.ReactNode[] }) => (
    <ul className="help-body mt-1 space-y-2 pl-1">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5 text-sm leading-relaxed">
          <span
            className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
            aria-hidden
          />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  )

  return (
    <div
      className="helpw relative min-h-screen"
      style={{ ['--h-accent' as string]: accent }}
    >
      <style>{CSS}</style>

      {/* Fondo por capas */}
      <div aria-hidden className="help-aura pointer-events-none fixed inset-0 -z-10" />
      <div
        aria-hidden
        className="help-grain pointer-events-none fixed inset-0 -z-10 opacity-[0.035] mix-blend-overlay"
      />

      {/* Barra de progreso de lectura */}
      <div
        className="help-noprint fixed inset-x-0 top-0 z-40 h-[3px] bg-transparent"
        role="progressbar"
        aria-label={U.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
      >
        <div
          className="h-full transition-[width] duration-150 ease-out"
          style={{
            width: `${progress}%`,
            background: `linear-gradient(90deg, ${accent}, var(--h-court), var(--h-line))`,
            boxShadow: `0 0 12px color-mix(in srgb, ${accent} 65%, transparent)`,
          }}
        />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-8">
        {/* Cabecera */}
        <header className="help-rise mb-8 text-center">
          <span
            className="mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em]"
            style={{
              borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
              background: `color-mix(in srgb, ${accent} 10%, transparent)`,
              color: accent,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: accent, boxShadow: `0 0 8px ${accent}` }}
            />
            {U.eyebrow}
          </span>
          <h1 className="flex items-center justify-center gap-3 text-3xl font-bold text-text-primary">
            <span aria-hidden className="text-3xl">📚</span>
            {t('title')}
          </h1>
          <p className="mt-2 text-text-secondary">{t('subtitle')}</p>
        </header>

        <div className="flex flex-col gap-6 md:flex-row">
          {/* Menú lateral */}
          <aside className="help-noprint w-full shrink-0 md:w-72">
            <div className="md:sticky md:top-6">
              <Card>
                <CardBody className="p-3">
                  <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
                    {t('sidebarTitle')}
                  </p>

                  {/* Buscador */}
                  <div className="relative mb-3">
                    <span
                      aria-hidden
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm"
                      style={{ color: accent }}
                    >
                      🔎
                    </span>
                    <input
                      ref={searchRef}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={U.searchPh}
                      aria-label={U.searchPh}
                      className="w-full rounded-lg border border-border-subtle bg-surface py-2 pl-8 pr-8 text-sm text-text-primary outline-none transition placeholder:text-text-muted focus:ring-1"
                      style={{ ['--tw-ring-color' as string]: accent }}
                      onFocus={(e) => {
                        e.currentTarget.style.borderColor = accent
                      }}
                      onBlur={(e) => {
                        e.currentTarget.style.borderColor = ''
                      }}
                    />
                    {query ? (
                      <button
                        onClick={() => setQuery('')}
                        aria-label={U.clearSearch}
                        title={U.clearSearch}
                        className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-xs text-text-muted transition hover:bg-surface-elevated hover:text-text-primary"
                      >
                        ✕
                      </button>
                    ) : (
                      <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-border-subtle bg-surface-elevated px-1.5 py-0.5 text-[10px] font-bold text-text-muted md:block">
                        /
                      </kbd>
                    )}
                  </div>

                  {/* Lista de temas */}
                  <nav className="help-scroll flex gap-1.5 overflow-x-auto pb-1 md:max-h-[62vh] md:flex-col md:overflow-y-auto md:overflow-x-hidden md:pb-0 md:pr-1">
                    {filtered.length === 0 ? (
                      <div className="w-full rounded-lg border border-dashed border-border-subtle bg-surface-elevated/50 px-3 py-4 text-center">
                        <p className="text-xs text-text-muted">
                          {U.noResults} «{query}»
                        </p>
                        <button
                          onClick={() => setQuery('')}
                          className="mt-2 text-xs font-bold hover:underline"
                          style={{ color: accent }}
                        >
                          {U.clearSearch}
                        </button>
                      </div>
                    ) : (
                      filtered.map((topic) => {
                        const m = META[topic]
                        const active = activeTopic === topic
                        return (
                          <button
                            key={topic}
                            onClick={() => selectTopic(topic)}
                            aria-current={active ? 'page' : undefined}
                            className={`group relative flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition md:w-full md:shrink ${
                              active
                                ? 'text-text-primary'
                                : 'text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                            }`}
                            style={
                              active
                                ? {
                                    background: `linear-gradient(100deg, color-mix(in srgb, ${m.accent} 20%, transparent), color-mix(in srgb, ${m.accent} 5%, transparent))`,
                                    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${m.accent} 45%, transparent)`,
                                  }
                                : undefined
                            }
                          >
                            <span
                              aria-hidden
                              className="absolute left-0 top-1/2 hidden h-6 w-[3px] -translate-y-1/2 rounded-r-full transition-all md:block"
                              style={{
                                background: m.accent,
                                opacity: active ? 1 : 0,
                                boxShadow: active ? `0 0 10px ${m.accent}` : 'none',
                              }}
                            />
                            <span
                              aria-hidden
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-sm transition-transform group-hover:scale-110"
                              style={{
                                borderColor: `color-mix(in srgb, ${m.accent} ${active ? 55 : 26}%, transparent)`,
                                background: `color-mix(in srgb, ${m.accent} ${active ? 20 : 9}%, transparent)`,
                              }}
                            >
                              {m.icon}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                              {t(`topics.${topic}`)}
                            </span>
                            {DOCUMENTED.includes(topic) && (
                              <span
                                aria-hidden
                                className="hidden h-1.5 w-1.5 shrink-0 rounded-full md:block"
                                style={{
                                  background: m.accent,
                                  opacity: active ? 1 : 0.45,
                                }}
                                title={U.documented}
                              />
                            )}
                          </button>
                        )
                      })
                    )}
                  </nav>
                </CardBody>
              </Card>
            </div>
          </aside>

          {/* Contenido */}
          <main ref={contentRef} className="min-w-0 flex-1">
            <Card>
              <CardBody className="p-6 md:p-8">
                {/* Cabecera del capítulo con icono */}
                <div
                  key={activeTopic}
                  className="help-rise mb-7 flex flex-col gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-center"
                >
                  <div
                    aria-hidden
                    className="help-pop help-pulse flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border text-3xl"
                    style={{
                      borderColor: `color-mix(in srgb, ${accent} 50%, transparent)`,
                      background: `linear-gradient(145deg, color-mix(in srgb, ${accent} 30%, transparent), color-mix(in srgb, var(--h-court) 12%, transparent))`,
                      boxShadow: `0 10px 34px color-mix(in srgb, ${accent} 30%, transparent)`,
                    }}
                  >
                    {meta.icon}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                        style={{
                          background: `color-mix(in srgb, ${accent} 16%, transparent)`,
                          color: accent,
                        }}
                      >
                        {isDocumented ? U.documented : U.soon}
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-text-muted">
                        {meta.sections}{' '}
                        {meta.sections === 1 ? U.section : U.sections} · {readMinutes}{' '}
                        {U.minRead}
                      </span>
                    </div>
                    <h2 className="text-2xl font-bold leading-tight text-text-primary">
                      {t(`content.${activeTopic}.title`)}
                    </h2>
                  </div>

                  <div className="help-noprint flex shrink-0 gap-2">
                    <button
                      onClick={copyLink}
                      title={U.copyLink}
                      className="flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-bold text-text-secondary transition hover:text-text-primary active:scale-95"
                      style={
                        copied
                          ? {
                              borderColor: 'var(--h-good)',
                              color: 'var(--h-good)',
                              background: 'color-mix(in srgb, var(--h-good) 12%, transparent)',
                            }
                          : undefined
                      }
                    >
                      <span aria-hidden>{copied ? '✓' : '🔗'}</span>
                      <span className="hidden sm:inline">
                        {copied ? U.copied : U.copyLink}
                      </span>
                    </button>
                    <button
                      onClick={() => window.print()}
                      title={U.print}
                      className="flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-bold text-text-secondary transition hover:text-text-primary active:scale-95"
                    >
                      <span aria-hidden>🖨️</span>
                      <span className="hidden sm:inline">{U.print}</span>
                    </button>
                  </div>
                </div>

                {/* ── Primeros pasos ── */}
                {activeTopic === 'gettingStarted' && (
                  <div className="help-rise space-y-4 text-text-secondary">
                    <p className="leading-relaxed">{t('content.gettingStarted.welcome')}</p>
                    <Bullets
                      items={[
                        t('content.gettingStarted.step1'),
                        t('content.gettingStarted.step2'),
                        t('content.gettingStarted.step3'),
                        t('content.gettingStarted.step4'),
                      ]}
                    />
                  </div>
                )}

                {/* ── Roles y permisos ── */}
                {activeTopic === 'roles' && (
                  <div className="help-rise space-y-7 text-text-secondary">
                    <p className="leading-relaxed">{t('content.roles.intro')}</p>

                    <section>
                      <SectionTitle icon="🏛️">
                        {t('content.roles.hierarchyTitle')}
                      </SectionTitle>
                      <p className="mb-3 text-sm leading-relaxed">
                        {t('content.roles.hierarchyDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.roles.levels.superAdmin'),
                          t('content.roles.levels.adminClub'),
                          t('content.roles.levels.adminTeam'),
                          t('content.roles.levels.coach'),
                          t('content.roles.levels.assistant'),
                          t('content.roles.levels.player'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🧭">
                        {t('content.roles.assignmentTitle')}
                      </SectionTitle>
                      <p className="mb-3 text-sm leading-relaxed">
                        {t('content.roles.assignmentDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.roles.assignmentSteps.0'),
                          t('content.roles.assignmentSteps.1'),
                          t('content.roles.assignmentSteps.2'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🌐">{t('content.roles.scopeTitle')}</SectionTitle>
                      <p className="mb-3 text-sm leading-relaxed">
                        {t('content.roles.scopeDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.roles.scopes.all'),
                          t('content.roles.scopes.teams'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🧾">
                        {t('content.roles.permissionsMatrixTitle')}
                      </SectionTitle>
                      <p className="mb-3 text-sm leading-relaxed">
                        {t('content.roles.permissionsMatrixDesc')}
                      </p>
                      <p className="text-sm italic text-text-muted">
                        {t('content.roles.permissionsTip')}
                      </p>
                    </section>

                    <section
                      className="rounded-xl border p-4"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--h-warn) 34%, transparent)',
                        background:
                          'linear-gradient(140deg, color-mix(in srgb, var(--h-warn) 12%, transparent), transparent 65%)',
                      }}
                    >
                      <SectionTitle icon="🎫">
                        {t('content.roles.licenseTitle')}
                      </SectionTitle>
                      <p className="text-sm leading-relaxed">
                        {t('content.roles.licenseDesc')}
                      </p>
                    </section>
                  </div>
                )}

                {/* ── Estadísticas ── */}
                {activeTopic === 'stats' && (
                  <div className="help-rise space-y-7 text-text-secondary">
                    <p className="leading-relaxed">{t('content.stats.intro')}</p>

                    <section>
                      <SectionTitle icon="➕">{t('content.stats.createTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.stats.createDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.stats.createStep1'),
                          t('content.stats.createStep2'),
                          t('content.stats.createStep3'),
                          t('content.stats.createStep4'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="✏️">{t('content.stats.editTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.stats.editDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.stats.editStep1'),
                          t('content.stats.editStep2'),
                          t('content.stats.editStep3'),
                          t('content.stats.editStep4'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🏋️">
                        {t('content.stats.trainingAggregateTitle')}
                      </SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.stats.trainingAggregateDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.stats.trainingAggregateStep1'),
                          t('content.stats.trainingAggregateStep2'),
                          t('content.stats.trainingAggregateStep3'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🏆">
                        {t('content.stats.matchesAggregateTitle')}
                      </SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.stats.matchesAggregateDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.stats.matchesAggregateStep1'),
                          t('content.stats.matchesAggregateStep2'),
                          t('content.stats.matchesAggregateStep3'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🔎">{t('content.stats.filtersTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.stats.filtersDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.stats.filtersStep1'),
                          t('content.stats.filtersStep2'),
                          t('content.stats.filtersStep3'),
                        ]}
                      />
                    </section>
                  </div>
                )}

                {/* ── Datos de rivales / Scouting ── */}
                {activeTopic === 'rivals' && (
                  <div className="help-rise space-y-7 text-text-secondary">
                    <p className="leading-relaxed">{t('content.rivals.intro')}</p>

                    <section>
                      <SectionTitle icon="🗓️">
                        {t('content.rivals.sessionsTitle')}
                      </SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.sessionsDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.sessionsSteps.0'),
                          t('content.rivals.sessionsSteps.1'),
                          t('content.rivals.sessionsSteps.2'),
                          t('content.rivals.sessionsSteps.3'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🤖">{t('content.rivals.aiTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.aiDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.aiSources.0'),
                          t('content.rivals.aiSources.1'),
                          t('content.rivals.aiSources.2'),
                          t('content.rivals.aiSources.3'),
                          t('content.rivals.aiSources.4'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🚧">{t('content.rivals.limitsTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.limitsDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.limitsItems.0'),
                          t('content.rivals.limitsItems.1'),
                          t('content.rivals.limitsItems.2'),
                          t('content.rivals.limitsItems.3'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🔬">{t('content.rivals.reviewTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.reviewDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.reviewItems.0'),
                          t('content.rivals.reviewItems.1'),
                          t('content.rivals.reviewItems.2'),
                          t('content.rivals.reviewItems.3'),
                          t('content.rivals.reviewItems.4'),
                          t('content.rivals.reviewItems.5'),
                        ]}
                      />
                    </section>

                    <section
                      className="rounded-xl border p-4"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--h-hit) 32%, transparent)',
                        background:
                          'linear-gradient(150deg, color-mix(in srgb, var(--h-hit) 10%, transparent), transparent 62%)',
                      }}
                    >
                      <SectionTitle icon="✂️">{t('content.rivals.cutTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.cutDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.cutSteps.0'),
                          t('content.rivals.cutSteps.1'),
                          t('content.rivals.cutSteps.2'),
                          t('content.rivals.cutSteps.3'),
                          t('content.rivals.cutSteps.4'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="🧩">
                        {t('content.rivals.templatesTitle')}
                      </SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.templatesDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.templatesItems.0'),
                          t('content.rivals.templatesItems.1'),
                          t('content.rivals.templatesItems.2'),
                          t('content.rivals.templatesItems.3'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="📈">
                        {t('content.rivals.aggregatesTitle')}
                      </SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.aggregatesDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.aggregatesItems.0'),
                          t('content.rivals.aggregatesItems.1'),
                          t('content.rivals.aggregatesItems.2'),
                          t('content.rivals.aggregatesItems.3'),
                        ]}
                      />
                    </section>

                    <section>
                      <SectionTitle icon="📄">{t('content.rivals.excelTitle')}</SectionTitle>
                      <p className="mb-2 text-sm leading-relaxed">
                        {t('content.rivals.excelDesc')}
                      </p>
                      <Bullets
                        items={[
                          t('content.rivals.excelItems.0'),
                          t('content.rivals.excelItems.1'),
                          t('content.rivals.excelItems.2'),
                        ]}
                      />
                    </section>

                    <section
                      className="rounded-xl border p-4"
                      style={{
                        borderColor: 'color-mix(in srgb, var(--h-court) 34%, transparent)',
                        background:
                          'linear-gradient(140deg, color-mix(in srgb, var(--h-court) 12%, transparent), transparent 65%)',
                      }}
                    >
                      <p className="flex gap-2.5 text-sm leading-relaxed">
                        <span aria-hidden className="text-base">🎫</span>
                        <span>{t('content.rivals.licenseNote')}</span>
                      </p>
                    </section>
                  </div>
                )}

                {/* ── Resto de temas: resumen + guías relacionadas ── */}
                {!DOCUMENTED.includes(activeTopic) && (
                  <div className="help-rise space-y-6 text-text-secondary">
                    <p className="leading-relaxed">{t(`content.${activeTopic}.desc`)}</p>

                    <div>
                      <h3 className="mb-1 flex items-center gap-2.5 text-lg font-semibold text-text-primary">
                        <span
                          aria-hidden
                          className="flex h-8 w-8 items-center justify-center rounded-lg border text-base"
                          style={{
                            borderColor: `color-mix(in srgb, ${accent} 42%, transparent)`,
                            background: `color-mix(in srgb, ${accent} 14%, transparent)`,
                          }}
                        >
                          🧭
                        </span>
                        {U.related}
                      </h3>
                      <p className="mb-3 text-sm leading-relaxed">{U.relatedDesc}</p>

                      <div className="grid gap-3 sm:grid-cols-3">
                        {related.map((topic) => {
                          const m = META[topic]
                          return (
                            <button
                              key={topic}
                              onClick={() => selectTopic(topic)}
                              className="group flex flex-col gap-2 rounded-xl border border-border-subtle bg-surface p-3 text-left transition hover:-translate-y-0.5 active:scale-[0.98]"
                              style={{
                                boxShadow: `inset 0 0 0 0 ${m.accent}`,
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.borderColor = `color-mix(in srgb, ${m.accent} 55%, transparent)`
                                e.currentTarget.style.boxShadow = `0 10px 26px color-mix(in srgb, ${m.accent} 22%, transparent)`
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.borderColor = ''
                                e.currentTarget.style.boxShadow = 'none'
                              }}
                            >
                              <span
                                aria-hidden
                                className="flex h-9 w-9 items-center justify-center rounded-lg border text-lg transition-transform group-hover:scale-110"
                                style={{
                                  borderColor: `color-mix(in srgb, ${m.accent} 40%, transparent)`,
                                  background: `color-mix(in srgb, ${m.accent} 14%, transparent)`,
                                }}
                              >
                                {m.icon}
                              </span>
                              <span className="text-sm font-semibold leading-snug text-text-primary">
                                {t(`topics.${topic}`)}
                              </span>
                              <span
                                className="mt-auto text-[11px] font-bold uppercase tracking-wide"
                                style={{ color: m.accent }}
                              >
                                {U.go} →
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Navegación anterior / siguiente */}
                <div className="help-noprint mt-8 flex flex-col gap-3 border-t border-border-subtle pt-5 sm:flex-row">
                  {prevTopic ? (
                    <button
                      onClick={() => selectTopic(prevTopic)}
                      className="group flex flex-1 items-center gap-3 rounded-xl border border-border-subtle bg-surface px-4 py-3 text-left transition hover:border-brand-primary/50 active:scale-[0.99]"
                    >
                      <span
                        aria-hidden
                        className="text-lg transition-transform group-hover:-translate-x-1"
                      >
                        ←
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wide text-text-muted">
                          {U.prev}
                        </span>
                        <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-text-primary">
                          <span aria-hidden>{META[prevTopic].icon}</span>
                          {t(`topics.${prevTopic}`)}
                        </span>
                      </span>
                    </button>
                  ) : (
                    <span className="flex-1" />
                  )}

                  {nextTopic && (
                    <button
                      onClick={() => selectTopic(nextTopic)}
                      className="group flex flex-1 items-center justify-end gap-3 rounded-xl border px-4 py-3 text-right transition active:scale-[0.99]"
                      style={{
                        borderColor: `color-mix(in srgb, ${META[nextTopic].accent} 40%, transparent)`,
                        background: `linear-gradient(100deg, transparent, color-mix(in srgb, ${META[nextTopic].accent} 12%, transparent))`,
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block text-[10px] font-bold uppercase tracking-wide text-text-muted">
                          {U.upNext}
                        </span>
                        <span className="flex items-center justify-end gap-1.5 truncate text-sm font-semibold text-text-primary">
                          {t(`topics.${nextTopic}`)}
                          <span aria-hidden>{META[nextTopic].icon}</span>
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className="text-lg transition-transform group-hover:translate-x-1"
                        style={{ color: META[nextTopic].accent }}
                      >
                        →
                      </span>
                    </button>
                  )}
                </div>
              </CardBody>
            </Card>
          </main>
        </div>
      </div>
    </div>
  )
}