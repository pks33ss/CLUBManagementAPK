'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from '@/navigation'
import { Card, CardBody, Button } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import {
  fetchTrainingSessions, fetchTrainingSessionsMulti, readError, downloadCsv, sessionsToCsvRows,
  statusCounts, totalOf, attendanceRate, num, one, HUES,
  type TrainingSession,
} from '@/components/stats/attendance-utils'
import {
  StatsStyles, Kpi, EmptyBox, AttendanceDonut, AttendanceBars, TopExercises,
} from '@/components/stats/AttendanceVisuals'

export default function TrainingInsightsCard({
  teamIds,
}: {
  teamIds?: string[]
}) {
  const { activeTeam, allTeams } = useActiveTeam()
  const resolvedTeamIds =
  teamIds && teamIds.length > 0 ? teamIds : activeTeam?.id ? [activeTeam.id] : []
  const isMulti = resolvedTeamIds.length > 1
  const label = isMulti
  ? `${resolvedTeamIds.length} equipos`
  : (allTeams.find((t: any) => t.id === resolvedTeamIds[0])?.name ?? activeTeam?.name ?? '')
  // Alias para compatibilidad con el resto del componente (export CSV, textos, etc.)
  const tid = resolvedTeamIds[0] ?? ''
  const [sessions, setSessions] = useState<TrainingSession[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [range, setRange] = useState<'14' | '30' | 'all'>('all')
  const [open, setOpen] = useState(true)



const load = useCallback(async () => {
  if (!resolvedTeamIds.length) {
    setSessions([])
    setLoading(false)
    return
  }
  setLoading(true)
  setError(null)
  try {
    const data = await fetchTrainingSessionsMulti(resolvedTeamIds)
    setSessions(data)
  } catch (err: any) {
    setSessions([])
    setError(readError(err))
  } finally {
    setLoading(false)
  }
}, [resolvedTeamIds.join(',')])

  useEffect(() => {
    void load()
  }, [load])

  const scoped = useMemo(() => {
    if (range === 'all') return sessions
    const n = Number(range)
    return [...sessions]
      .sort((a, b) => +new Date(b.date) - +new Date(a.date))
      .slice(0, n)
  }, [sessions, range])

  const agg = useMemo(() => {
    const counts: Record<string, number> = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0, PENDING: 0 }
    let minutes = 0
    let exercises = 0
    let boards = 0
    let registered = 0
    let rateSum = 0
    for (const s of scoped) {
      const c = statusCounts(s.attendances)
      for (const k of Object.keys(counts)) counts[k] += c[k] ?? 0
      minutes += num(s.duration)
      for (const e of s.exercises ?? []) {
        exercises += 1
        if ((e.media ?? []).some((m) => m?.type === 'IMAGE')) boards += 1
      }
      const r = attendanceRate(s.attendances)
      if (r != null) { registered += 1; rateSum += r }
    }
    const t = totalOf(counts)
    return {
      counts, minutes, exercises, boards, registered,
      globalRate: t ? Math.round(((counts.PRESENT + counts.LATE) / t) * 100) : null,
      avgRate: registered ? Math.round((rateSum / registered) * 100) : null,
    }
  }, [scoped])

 
  const upcoming = useMemo(
    () =>
      [...sessions]
        .filter((s) => +new Date(s.date) >= Date.now())
        .sort((a, b) => +new Date(a.date) - +new Date(b.date))
        .slice(0, 3),
    [sessions],
  )

  return (
    <Card className="mt-6">
      <CardBody>
        <StatsStyles />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xl"
              style={{ background: 'linear-gradient(135deg,#00E676,#00A152)', color: '#06240F' }}
            >
              📈
            </span>
            <div>
              <h2 className="text-lg font-bold text-text-primary">Actividad de entrenamientos</h2>
              <p className="text-xs text-text-muted">Asistencia, carga y ejercicios del equipo activo</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <div className="inline-flex rounded-lg border border-border-subtle bg-surface p-0.5">
              {(['14', '30', 'all'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                    range === r ? 'bg-brand-primary text-bg-base' : 'text-text-secondary hover:text-text-primary'
                  }`}
                >
                  {r === 'all' ? 'Todas' : `Últimas ${r}`}
                </button>
              ))}
            </div>
            <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
              {loading ? 'Cargando…' : '↻'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => downloadCsv(`entrenamientos_${tid}.csv`, sessionsToCsvRows(scoped))}
              disabled={scoped.length === 0}
            >
              ⬇
            </Button>
            <button
              onClick={() => setOpen((o) => !o)}
              className="rounded-lg border border-border-subtle px-3 py-2 text-xs font-bold text-text-secondary transition hover:text-text-primary"
              aria-expanded={open}
            >
              {open ? '▲ Ocultar' : '▼ Mostrar'}
            </button>
          </div>
        </div>

        {open && (
          <div className="att-in mt-5 space-y-6">
            {error ? (
              <EmptyBox text={error} />
            ) : loading ? (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl border border-border-subtle bg-surface-elevated" />
                ))}
              </div>
            ) : scoped.length === 0 ? (
              <EmptyBox text="Este equipo todavía no tiene entrenamientos registrados." />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                 <Kpi
  label="Sesiones"
  value={String(scoped.length)}
  sub={isMulti ? `${label} · ${sessions.length} en total` : `${sessions.length} en total`}
  hue={HUES[0]}
/>
   <Kpi
                    label="Asistencia media"
                    value={agg.avgRate == null ? '—' : `${agg.avgRate}%`}
                    sub={`${agg.registered} sesiones con registro`}
                    hue={HUES[1]}
                  />
                  <Kpi label="Minutos" value={String(agg.minutes)} sub={`${one(agg.minutes / Math.max(1, scoped.length))} por sesión`} hue={HUES[2]} />
                  <Kpi label="Ejercicios" value={String(agg.exercises)} sub={`${agg.boards} con pizarra`} hue={HUES[3]} />
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-xl border border-border-subtle bg-surface p-4">
                    <h3 className="mb-4 text-sm font-bold text-text-primary">Reparto de asistencia</h3>
                    <AttendanceDonut counts={agg.counts} />
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-surface p-4">
                    <h3 className="mb-1 text-sm font-bold text-text-primary">Asistencia por sesión</h3>
                    <p className="mb-3 text-xs text-text-muted">Pulsa una barra para abrir la sesión</p>
                    <AttendanceBars sessions={scoped} />
                  </div>
                </div>

                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-xl border border-border-subtle bg-surface p-4">
                    <h3 className="mb-4 text-sm font-bold text-text-primary">Ejercicios más utilizados</h3>
                    <TopExercises sessions={scoped} />
                  </div>
                  <div className="rounded-xl border border-border-subtle bg-surface p-4">
                    <h3 className="mb-4 text-sm font-bold text-text-primary">Próximos entrenamientos</h3>
                    {upcoming.length === 0 ? (
                      <EmptyBox text="No hay entrenamientos futuros programados." />
                    ) : (
                      <ul className="space-y-2">
                        {upcoming.map((s, i) => (
                          <li key={s.id}>
                            <Link
                              href={`/sessions/${s.id}`}
                              className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface-elevated p-3 transition hover:border-brand-primary/50"
                            >
                              <span
                                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-black"
                                style={{ background: `${HUES[i % HUES.length]}22`, color: HUES[i % HUES.length] }}
                              >
                                {new Date(s.date).getDate()}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-text-primary">{s.title}</span>
                                <span className="block truncate text-xs text-text-muted">
                                  {new Date(s.date).toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                  {s.location ? ` · ${s.location}` : ''}
                                </span>
                              </span>
                              <span className="text-xs font-bold text-brand-primary">→</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  )
}