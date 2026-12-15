'use client'

import { Link } from '@/navigation'
import {
  HUES, STATUS_META, STATUS_ORDER, attendanceRate, fmtDayMonth,
  statusCounts, totalOf, type TrainingSession,
} from '@/components/stats/attendance-utils'

export function StatsStyles() {
  return (
    <style>{`
      .att-scroll{scrollbar-width:thin;scrollbar-color:rgba(0,230,118,.45) #181818}
      .att-scroll::-webkit-scrollbar{height:9px;width:9px}
      .att-scroll::-webkit-scrollbar-track{background:#181818;border-radius:8px}
      .att-scroll::-webkit-scrollbar-thumb{background:linear-gradient(90deg,#00A152,#00E676);border-radius:8px;border:2px solid #181818}
      .att-scroll::-webkit-scrollbar-thumb:hover{background:#69F0AE}
      @keyframes attRise{from{transform:scaleY(.02);opacity:0}to{transform:scaleY(1);opacity:1}}
      @keyframes attGrow{from{transform:scaleX(.02);opacity:0}to{transform:scaleX(1);opacity:1}}
      @keyframes attDraw{from{stroke-dashoffset:340}to{stroke-dashoffset:0}}
      @keyframes attIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
      .att-bar{transform-origin:bottom;animation:attRise .55s cubic-bezier(.2,.8,.2,1) both}
      .att-hbar{transform-origin:left;animation:attGrow .55s cubic-bezier(.2,.8,.2,1) both}
      .att-donut{animation:attDraw .9s ease-out both}
      .att-in{animation:attIn .45s ease-out both}
      @media (prefers-reduced-motion: reduce){
        .att-bar,.att-hbar,.att-donut,.att-in{animation:none}
      }
    `}</style>
  )
}

export function Kpi({ label, value, sub, hue }: { label: string; value: string; sub?: string; hue: string }) {
  return (
    <div
      className="relative overflow-hidden rounded-xl border border-border-subtle bg-surface p-4 transition hover:-translate-y-0.5 hover:shadow-lg"
      style={{ boxShadow: `inset 3px 0 0 0 ${hue}` }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full opacity-[0.13]"
        style={{ background: `radial-gradient(circle, ${hue}, transparent 70%)` }}
      />
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-text-muted">{label}</p>
      <p className="mt-1 text-2xl font-black tabular-nums text-text-primary">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-text-muted">{sub}</p>}
    </div>
  )
}

export function EmptyBox({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border-subtle bg-surface/50 px-4 py-8 text-center">
      <p className="text-sm text-text-muted">{text}</p>
    </div>
  )
}

export function AttendanceDonut({ counts }: { counts: Record<string, number> }) {
  const total = totalOf(counts)
  const R = 54
  const C = 2 * Math.PI * R
  let offset = 0
  const present = (counts.PRESENT ?? 0) + (counts.LATE ?? 0)

  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 140 140" className="h-36 w-36 shrink-0" role="img" aria-label="Reparto de asistencia">
        <circle cx="70" cy="70" r={R} fill="none" stroke="#242424" strokeWidth="16" />
        {total > 0 &&
          STATUS_ORDER.map((k) => {
            const v = counts[k] ?? 0
            if (!v) return null
            const len = (v / total) * C
            const el = (
              <circle
                key={k}
                cx="70" cy="70" r={R} fill="none"
                stroke={STATUS_META[k].color}
                strokeWidth="16"
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 70 70)"
                className="att-donut"
              >
                <title>{`${STATUS_META[k].label}: ${v}`}</title>
              </circle>
            )
            offset += len
            return el
          })}
        <text x="70" y="66" textAnchor="middle" style={{ fontSize: 22, fontWeight: 800, fill: '#FFFFFF' }}>
          {total ? `${Math.round((present / total) * 100)}%` : '—'}
        </text>
        <text x="70" y="84" textAnchor="middle" style={{ fontSize: 9, fill: '#8E978E', letterSpacing: 1 }}>
          ASISTENCIA
        </text>
      </svg>

      <ul className="min-w-[170px] flex-1 space-y-1.5">
        {STATUS_ORDER.map((k) => {
          const v = counts[k] ?? 0
          return (
            <li key={k} className="flex items-center gap-2 text-sm">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: STATUS_META[k].color }} />
              <span className="flex-1 text-text-secondary">{STATUS_META[k].label}</span>
              <span className="tabular-nums font-semibold text-text-primary">{v}</span>
              <span className="w-12 text-right text-xs tabular-nums text-text-muted">
                {total ? `${Math.round((v / total) * 100)}%` : '0%'}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function AttendanceBars({ sessions, limit = 14 }: { sessions: TrainingSession[]; limit?: number }) {
  const data = [...sessions]
    .sort((a, b) => +new Date(a.date) - +new Date(b.date))
    .map((s) => ({ s, rate: attendanceRate(s.attendances) }))
    .filter((d) => d.rate != null)
    .slice(-limit)

  if (!data.length) {
    return <EmptyBox text="Aún no hay sesiones con asistencia registrada." />
  }

  return (
    <div className="att-scroll overflow-x-auto pb-2">
      <div className="flex min-w-max items-end gap-3 px-1 pt-2" style={{ height: 190 }}>
        {data.map((d, i) => {
          const rate = d.rate as number
          const hue = HUES[i % HUES.length]
          return (
            <Link
              key={d.s.id}
              href={`/sessions/${d.s.id}`}
              className="group flex w-14 flex-col items-center gap-2"
              title={`${d.s.title} · ${Math.round(rate * 100)}%`}
            >
              <span className="text-[10px] font-bold tabular-nums text-text-secondary">
                {Math.round(rate * 100)}%
              </span>
              <span
                className="att-bar w-8 rounded-t-md transition group-hover:brightness-125"
                style={{
                  height: Math.max(6, Math.round(rate * 140)),
                  background: `linear-gradient(180deg, ${hue}, ${hue}44)`,
                  boxShadow: `0 0 14px ${hue}33`,
                  animationDelay: `${i * 45}ms`,
                }}
              />
              <span className="w-14 truncate text-center text-[10px] text-text-muted group-hover:text-brand-primary">
                {fmtDayMonth(d.s.date)}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export function TopExercises({ sessions, limit = 8 }: { sessions: TrainingSession[]; limit?: number }) {
  const map = new Map<string, number>()
  for (const s of sessions) {
    for (const e of s.exercises ?? []) {
      if (!e?.name) continue
      map.set(e.name, (map.get(e.name) ?? 0) + 1)
    }
  }
  const top = Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit)

  if (!top.length) return <EmptyBox text="Todavía no hay ejercicios enlazados en estas sesiones." />

  const max = top[0][1]
  return (
    <ul className="space-y-2.5">
      {top.map(([name, count], i) => {
        const hue = HUES[i % HUES.length]
        return (
          <li key={name} className="flex items-center gap-3">
            <span className="w-40 shrink-0 truncate text-sm text-text-secondary" title={name}>
              {name}
            </span>
            <span className="h-3 flex-1 overflow-hidden rounded-full bg-surface-elevated">
              <span
                className="att-hbar block h-full rounded-full"
                style={{
                  width: `${Math.max(6, (count / max) * 100)}%`,
                  background: `linear-gradient(90deg, ${hue}, ${hue}66)`,
                  animationDelay: `${i * 60}ms`,
                }}
              />
            </span>
            <span className="w-8 text-right text-sm font-bold tabular-nums text-text-primary">{count}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function AttendanceStrip({ list }: { list: { status?: string | null }[] }) {
  const c = statusCounts(list)
  const t = totalOf(c)
  if (!t) return <span className="text-[11px] text-text-muted">Sin registrar</span>
  return (
    <span className="flex h-2.5 w-32 overflow-hidden rounded-full bg-surface-elevated">
      {STATUS_ORDER.map((k) =>
        c[k] ? (
          <span
            key={k}
            style={{ width: `${(c[k] / t) * 100}%`, background: STATUS_META[k].color }}
            title={`${STATUS_META[k].label}: ${c[k]}`}
          />
        ) : null,
      )}
    </span>
  )
}