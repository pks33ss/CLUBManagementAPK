'use client'

import { ReactNode } from 'react'
import { Link } from '@/navigation'
import { useLocale } from 'next-intl'
import { Button } from '@/components/ui'
import {
  useTeamAccess,
  type AccessCheck,
  type ResolvedTeam,
} from '@/lib/permissions/use-team-access'

interface GateContext {
  team: ResolvedTeam | null
  clubId: string | null
  allows: (r: string, a: string) => boolean
}

interface Props {
  teamId: string
  resource?: string
  action?: string
  anyOf?: AccessCheck[]
  children: ReactNode | ((ctx: GateContext) => ReactNode)
}

const COPY = {
  es: {
    checking: 'Comprobando acceso al equipo',
    deniedTitle: 'Acceso denegado',
    deniedBody: 'No tienes permisos para ver este equipo.',
    deniedHint:
      'El servidor ha rechazado el acceso. Si crees que es un error, pide a un administrador del club que revise tu membresía en este equipo.',
    back: '← Volver a mis equipos',
    retry: 'Reintentar',
    errorTitle: 'No se pudo comprobar el acceso',
    errorBody:
      'La comprobación no ha respondido. Puede ser un corte puntual de red.',
    team: 'Equipo',
  },
  en: {
    checking: 'Checking team access',
    deniedTitle: 'Access denied',
    deniedBody: "You don't have permission to view this team.",
    deniedHint:
      'The server rejected the request. If you think this is wrong, ask a club admin to review your membership for this team.',
    back: '← Back to My Teams',
    retry: 'Retry',
    errorTitle: 'Could not verify access',
    errorBody: 'The check did not respond. This may be a temporary network issue.',
    team: 'Team',
  },
} as const

function GateStyles() {
  return (
    <style>{`
      @keyframes ta-rise {
        from { opacity:0; transform:translateY(10px); }
        to   { opacity:1; transform:translateY(0); }
      }
      @keyframes ta-sweep {
        0%   { transform:translateX(-120%); }
        100% { transform:translateX(320%); }
      }
      @keyframes ta-breathe {
        0%,100% { opacity:.5; transform:scale(1); }
        50%     { opacity:1;  transform:scale(1.08); }
      }
      @keyframes ta-dot {
        0%,80%,100% { opacity:.25; }
        40%         { opacity:1; }
      }
      .ta-rise { animation: ta-rise .45s cubic-bezier(.22,1,.36,1) both; }
      .ta-sweep::after {
        content:'';
        position:absolute; inset:0;
        background:linear-gradient(90deg,transparent,rgba(0,230,118,.16),transparent);
        animation: ta-sweep 1.9s ease-in-out infinite;
      }
      .ta-breathe { animation: ta-breathe 3.2s ease-in-out infinite; }
      .ta-scroll::-webkit-scrollbar { width:10px; height:10px; }
      .ta-scroll::-webkit-scrollbar-track { background:#0d0f0e; border-radius:999px; }
      .ta-scroll::-webkit-scrollbar-thumb {
        background:linear-gradient(180deg,#00e676,#0f9d58);
        border-radius:999px; border:2px solid #0d0f0e;
      }
      .ta-scroll::-webkit-scrollbar-thumb:hover {
        background:linear-gradient(180deg,#5cffb0,#00c853);
      }
      .ta-scroll { scrollbar-color:#00e676 #0d0f0e; scrollbar-width:thin; }
    `}</style>
  )
}

function Shell({ glow, children }: { glow: string; children: ReactNode }) {
  return (
    <div className="ta-rise ta-scroll relative overflow-hidden rounded-2xl border border-border-subtle bg-surface px-6 py-16 text-center">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-40 h-80"
        style={{
          background: `radial-gradient(58% 100% at 50% 0%, ${glow}, transparent 72%)`,
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px"
        style={{
          background:
            'linear-gradient(90deg,transparent,rgba(0,230,118,.35),transparent)',
        }}
      />
      <div className="relative">{children}</div>
    </div>
  )
}

function TeamChip({ label, name }: { label: string; name: string }) {
  return (
    <div className="mx-auto mt-6 inline-flex max-w-full items-center gap-2 rounded-full border border-border-subtle bg-surface-elevated px-3 py-1.5">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-primary" />
      <span className="text-[10px] uppercase tracking-wider text-text-muted">
        {label}
      </span>
      <span className="truncate text-xs font-semibold text-text-primary">
        {name}
      </span>
    </div>
  )
}

export default function TeamAccessGate({
  teamId,
  resource = 'team',
  action = 'view',
  anyOf = [],
  children,
}: Props) {
  const locale = useLocale()
  const c = COPY[locale === 'en' ? 'en' : 'es']
  const { state, team, clubId, allows, retry } = useTeamAccess(teamId, {
    resource,
    action,
    anyOf,
  })

  if (state === 'resolving') {
    return (
      <div className="ta-scroll" aria-busy="true" aria-live="polite">
        <GateStyles />
        <div className="mb-6 h-4 w-36 animate-pulse rounded bg-surface-elevated" />

        <div className="ta-sweep relative mb-6 overflow-hidden rounded-2xl border border-border-subtle bg-surface p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 shrink-0 animate-pulse rounded-xl bg-surface-elevated" />
              <div className="space-y-2">
                <div className="h-6 w-48 animate-pulse rounded bg-surface-elevated" />
                <div className="h-3 w-64 animate-pulse rounded bg-surface-elevated" />
                <div className="h-3 w-40 animate-pulse rounded bg-surface-elevated" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="h-8 w-20 animate-pulse rounded-lg bg-surface-elevated" />
              <div className="h-8 w-20 animate-pulse rounded-lg bg-surface-elevated" />
            </div>
          </div>
          <div className="mt-6 grid grid-cols-3 gap-2 border-t border-border-subtle pt-4 md:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-16 animate-pulse rounded-lg bg-surface-elevated"
                style={{ animationDelay: `${i * 90}ms` }}
              />
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface p-6">
          <div className="mb-4 h-5 w-40 animate-pulse rounded bg-surface-elevated" />
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-lg border border-border-subtle p-3"
              >
                <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-surface-elevated" />
                <div className="h-3 flex-1 animate-pulse rounded bg-surface-elevated" />
                <div className="h-6 w-20 shrink-0 animate-pulse rounded-full bg-surface-elevated" />
              </div>
            ))}
          </div>
        </div>

        <p
          role="status"
          className="mt-5 flex items-center justify-center gap-2 text-xs text-text-muted"
        >
          <span className="ta-breathe inline-block h-2 w-2 rounded-full bg-brand-primary" />
          {c.checking}
          <span className="inline-flex gap-0.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="inline-block h-1 w-1 rounded-full bg-brand-primary"
                style={{ animation: `ta-dot 1.4s ${i * 0.16}s infinite ease-in-out` }}
              />
            ))}
          </span>
        </p>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <>
        <GateStyles />
        <Shell glow="rgba(56,189,248,0.18)">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-info/40 bg-info/10 text-3xl shadow-[0_0_44px_-10px_rgba(56,189,248,0.6)]">
            📡
          </div>
          <h2 className="text-xl font-bold text-text-primary">{c.errorTitle}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
            {c.errorBody}
          </p>
          {team?.name && <TeamChip label={c.team} name={team.name} />}
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button onClick={retry}>{c.retry}</Button>
            <Link href="/teams">
              <Button variant="secondary">{c.back}</Button>
            </Link>
          </div>
        </Shell>
      </>
    )
  }

  if (state === 'denied') {
    return (
      <>
        <GateStyles />
        <Shell glow="rgba(245,158,11,0.20)">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-warning/40 bg-warning/10 text-3xl shadow-[0_0_46px_-8px_rgba(245,158,11,0.65)]">
            🔒
          </div>
          <h2 className="text-xl font-bold text-text-primary">{c.deniedTitle}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-text-secondary">
            {c.deniedBody}
          </p>
          <p className="mx-auto mt-4 max-w-sm text-[11px] leading-relaxed text-text-muted">
            {c.deniedHint}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/teams">
              <Button variant="secondary">{c.back}</Button>
            </Link>
            <button
              type="button"
              onClick={retry}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-text-muted transition hover:bg-surface-elevated hover:text-brand-primary"
            >
              {c.retry}
            </button>
          </div>
        </Shell>
      </>
    )
  }

  return (
    <>
      {typeof children === 'function' ? children({ team, clubId, allows }) : children}
    </>
  )
}