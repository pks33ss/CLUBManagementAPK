'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'

const GUARD_KEY = 'js.session.navAt'
const MIN_GAP_MS = 4000
const POLL_MS = 200
const STABLE_TICKS = 2
const SETTLE_MS = 1200

const AUTH_SEGMENTS = new Set([
  'login',
  'register',
  'signup',
  'forgot-password',
  'reset-password',
  'recuperar',
  'auth',
])

const COPY = {
  es: { restoring: 'Preparando tu sesión', hint: 'Cargando identidad y permisos…' },
  en: { restoring: 'Preparing your session', hint: 'Loading identity and permissions…' },
} as const

export function notifySessionChanged() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event('js:session-changed'))
}

function readToken(): string | null {
  try {
    return localStorage.getItem('token')
  } catch {
    return null
  }
}

function readRefresh(): string | null {
  try {
    return localStorage.getItem('refreshToken')
  } catch {
    return null
  }
}

function splitLocale(pathname: string): {
  locale: string | null
  rest: string[]
} {
  const parts = pathname.split('/').filter(Boolean)
  const first = parts[0]
  if (first && /^[a-z]{2}(-[A-Z]{2})?$/.test(first)) {
    return { locale: first, rest: parts.slice(1) }
  }
  return { locale: null, rest: parts }
}

function isAuthPath(pathname: string): boolean {
  const { rest } = splitLocale(pathname)
  return rest.length > 0 && AUTH_SEGMENTS.has(rest[0].toLowerCase())
}

/**
 * Los providers de identidad/permisos se hidratan al montar. Tras un login
 * con router.push el árbol no se remonta, así que el token existe pero la
 * identidad sigue vacía hasta recargar a mano.
 *
 * Este puente fuerza ESE remonte, pero con dos reglas que evitan el doble
 * login:
 *   1. En rutas de autenticación no hace nada: deja que el login termine y
 *      navegue. Recargar ahí devolvía al formulario y parecía que el login
 *      no había entrado.
 *   2. Cuando actúa, navega al DESTINO (location.replace), nunca recarga la
 *      URL actual, y espera a que el almacenamiento esté asentado.
 */
export default function SessionBridge() {
  const locale = useLocale()
  const c = COPY[locale === 'en' ? 'en' : 'es']
  const [transitioning, setTransitioning] = useState(false)

  const tokenAtMount = useRef<string | null>(null)
  const lastSeen = useRef<string | null>(null)
  const stableTicks = useRef(0)
  const detectedAt = useRef(0)
  const acted = useRef(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    tokenAtMount.current = readToken()
    lastSeen.current = tokenAtMount.current
    stableTicks.current = STABLE_TICKS
    detectedAt.current = Date.now()

    const loginUrl = () => {
      const seg = splitLocale(window.location.pathname).locale ?? locale
      return `/${seg}/login`
    }

    const tick = () => {
      if (acted.current) return

      const current = readToken()

      // El token debe verse igual en dos lecturas seguidas: da tiempo a que
      // el handler de login termine de escribir refreshToken/user.
      if (current !== lastSeen.current) {
        lastSeen.current = current
        stableTicks.current = 0
        detectedAt.current = Date.now()
        return
      }
      stableTicks.current += 1
      if (stableTicks.current < STABLE_TICKS) return

      // Sin cambio de sesión respecto al montaje: nada que hacer.
      if (current === tokenAtMount.current) return

      const onAuth = isAuthPath(window.location.pathname)
      // En /login y compañía no intervenimos: el login navega por su cuenta.
      if (onAuth) return

      const removed = current === null

      // Si aún no hay refreshToken, esperamos un margen antes de navegar.
      if (
        !removed &&
        !readRefresh() &&
        Date.now() - detectedAt.current < SETTLE_MS
      ) {
        return
      }

      const last = Number(sessionStorage.getItem(GUARD_KEY) ?? 0)
      if (Date.now() - last < MIN_GAP_MS) return

      acted.current = true
      sessionStorage.setItem(GUARD_KEY, String(Date.now()))
      setTransitioning(true)

      const target = removed
        ? loginUrl()
        : window.location.pathname + window.location.search

      timerRef.current = window.setTimeout(() => {
        window.location.replace(target)
      }, 220)
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === 'token' || e.key === 'refreshToken') tick()
    }

    window.addEventListener('js:session-changed', tick)
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', tick)
    window.addEventListener('popstate', tick)
    const interval = window.setInterval(tick, POLL_MS)

    return () => {
      window.removeEventListener('js:session-changed', tick)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', tick)
      window.removeEventListener('popstate', tick)
      window.clearInterval(interval)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [locale])

  if (!transitioning) return null

  return (
    <div
      role="status"
      aria-live="assertive"
      className="fixed inset-0 z-[9999] flex items-center justify-center"
      style={{
        background:
          'radial-gradient(120% 90% at 50% 0%, #10231a 0%, #0a0a0a 55%, #060706 100%)',
      }}
    >
      <style>{`
        @keyframes sb-spin { to { transform: rotate(360deg); } }
        @keyframes sb-breathe {
          0%,100% { opacity:.45; transform:scale(.94); }
          50%     { opacity:1;   transform:scale(1.04); }
        }
        @keyframes sb-rise {
          from { opacity:0; transform:translateY(12px); }
          to   { opacity:1; transform:translateY(0); }
        }
        @keyframes sb-bar {
          0%   { transform:translateX(-100%); }
          100% { transform:translateX(320%); }
        }
      `}</style>

      <div
        className="flex flex-col items-center gap-5"
        style={{ animation: 'sb-rise .4s cubic-bezier(.22,1,.36,1) both' }}
      >
        <div className="relative h-20 w-20">
          <div
            className="absolute inset-0 rounded-2xl"
            style={{
              background:
                'conic-gradient(from 0deg, #00e676, #0f9d58, #00c853, #00e676)',
              animation: 'sb-spin 1.1s linear infinite',
              filter: 'blur(0.5px)',
            }}
          />
          <div className="absolute inset-[3px] flex items-center justify-center rounded-[14px] bg-[#0a0a0a]">
            <span
              className="text-2xl font-black tracking-tight text-[#00e676]"
              style={{ animation: 'sb-breathe 1.8s ease-in-out infinite' }}
            >
              JS
            </span>
          </div>
        </div>

        <div className="text-center">
          <p className="text-sm font-bold tracking-wide text-white">
            {c.restoring}
          </p>
          <p className="mt-1 text-xs text-white/45">{c.hint}</p>
        </div>

        <div className="relative h-[3px] w-52 overflow-hidden rounded-full bg-white/10">
          <div
            className="absolute inset-y-0 w-1/3 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent, #00e676, transparent)',
              animation: 'sb-bar 1s ease-in-out infinite',
            }}
          />
        </div>
      </div>
    </div>
  )
}