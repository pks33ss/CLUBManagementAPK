'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from '@/navigation'
import { Card, CardBody, Button, Input, Select, Badge } from '@/components/ui'
import { useActiveTeam } from '@/lib/ActiveTeamContext'
import {
  fetchTrainingSessions, readError, downloadCsv, sessionsToCsvRows,
  statusCounts, totalOf, attendanceRate, pctOf, fmtDate, fmtTime, num,
  STATUS_ORDER, STATUS_META, type TrainingSession,
} from '@/components/stats/attendance-utils'
import { StatsStyles, EmptyBox } from '@/components/stats/AttendanceVisuals'

type SortKey = 'date_desc' | 'date_asc' | 'att_desc' | 'att_asc' | 'ex_desc'

export default function TrainingSessionsPanel({
  teamId,
  title = 'Analítica de entrenamientos',
}: {
  teamId?: string
  title?: string
}) {
  const { allTeams, activeTeam } = useActiveTeam()
  const [tid, setTid] = useState<string>(teamId ?? activeTeam?.id ?? '')
  const [sessions, setSessions] = useState<TrainingSession[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [onlyRegistered, setOnlyRegistered] = useState(false)
  const [sort, setSort] = useState<SortKey>('date_desc')

  useEffect(() => {
    if (!teamId && activeTeam?.id) setTid(activeTeam.id)
  }, [teamId, activeTeam?.id])

  const load = useCallback(async () => {
    if (!tid) return
    setLoading(true)
    setError(null)
    try {
      setSessions(await fetchTrainingSessions(tid))
    } catch (err: any) {
      setSessions([])
      setError(readError(err))
    } finally {
      setLoading(false)
    }
  }, [tid])

  useEffect(() => {
    void load()
  }, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const lo = from ? +new Date(`${from}T00:00:00`) : -Infinity
    const hi = to ? +new Date(`${to}T23:59:59`) : Infinity
    const list = sessions.filter((s) => {
      const t = +new Date(s.date)
      if (t < lo || t > hi) return false
      if (onlyRegistered && attendanceRate(s.attendances) == null) return false
      if (!q) return true
      return (
        s.title?.toLowerCase().includes(q) ||
        (s.location ?? '').toLowerCase().includes(q) ||
        (s.exercises ?? []).some((e) => e.name?.toLowerCase().includes(q))
      )
    })
    const rate = (s: TrainingSession) => attendanceRate(s.attendances) ?? -1
    return list.sort((a, b) => {
      if (sort === 'date_asc') return +new Date(a.date) - +new Date(b.date)
      if (sort === 'att_desc') return rate(b) - rate(a)
      if (sort === 'att_asc') return rate(a) - rate(b)
      if (sort === 'ex_desc') return (b.exercises ?? []).length - (a.exercises ?? []).length
      return +new Date(b.date) - +new Date(a.date)
    })
  }, [sessions, query, from, to, onlyRegistered, sort])

  const totals = useMemo(() => {
    const counts: Record<string, number> = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0, PENDING: 0 }
    let minutes = 0
    let exercises = 0
    let registered = 0
    for (const s of filtered) {
      const c = statusCounts(s.attendances)
      for (const k of Object.keys(counts)) counts[k] += c[k] ?? 0
      minutes += num(s.duration)
      exercises += (s.exercises ?? []).length
      if (attendanceRate(s.attendances) != null) registered += 1
    }
    const t = totalOf(counts)
    return { minutes, exercises, registered, rate: pctOf(counts.PRESENT + counts.LATE, t) }
  }, [filtered])

  const teamOptions = (allTeams ?? []) as any[]
  const hasFilters = !!query || !!from || !!to || onlyRegistered || sort !== 'date_desc'

  const clearFilters = () => {
    setQuery(''); setFrom(''); setTo(''); setOnlyRegistered(false); setSort('date_desc')
  }

  return (
    <section className="mt-8 w-full space-y-4">
      <StatsStyles />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-text-primary">{title}</h2>
          <p className="text-sm text-text-muted">
            Asistencia, carga y ejercicios de cada entrenamiento. Pulsa «Abrir» para ver la sesión.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!teamId && teamOptions.length > 1 && (
            <select
              value={tid}
              onChange={(e) => setTid(e.target.value)}
              aria-label="Equipo"
              className="min-w-[180px] rounded-lg border border-border-subtle bg-surface px-3 py-2 text-sm text-text-primary focus:border-brand-primary focus:outline-none"
            >
              {teamOptions.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}
          <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>
            {loading ? 'Cargando…' : '↻ Actualizar'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => downloadCsv(`entrenamientos_${tid}.csv`, sessionsToCsvRows(filtered))}
            disabled={filtered.length === 0}
          >
            ⬇ Exportar
          </Button>
        </div>
      </div>

      <Card>
        <CardBody>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Buscar"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Sesión, lugar o ejercicio…"
            />
            <Input label="Desde" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <Input label="Hasta" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            <Select label="Ordenar por" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="date_desc">Fecha · más reciente</option>
              <option value="date_asc">Fecha · más antigua</option>
              <option value="att_desc">Asistencia · mayor</option>
              <option value="att_asc">Asistencia · menor</option>
              <option value="ex_desc">Más ejercicios</option>
            </Select>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-text-secondary">
              <input
                type="checkbox"
                checked={onlyRegistered}
                onChange={(e) => setOnlyRegistered(e.target.checked)}
                className="h-4 w-4 accent-brand-primary"
              />
              Solo sesiones con asistencia registrada
            </label>
            {hasFilters && (
              <button onClick={clearFilters} className="text-xs font-bold text-brand-primary hover:underline">
                Limpiar filtros
              </button>
            )}
          </div>
        </CardBody>
      </Card>

      {error ? (
        <EmptyBox text={error} />
      ) : loading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg border border-border-subtle bg-surface" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyBox text="No hay entrenamientos que coincidan con los filtros." />
      ) : (
        <div className="att-scroll overflow-x-auto rounded-xl border border-border-subtle">
          <table className="w-full min-w-[900px] text-sm">
<thead className="bg-surface-elevated">
  <tr>
    <th className="whitespace-nowrap px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-text-muted">
      Fecha
    </th>
    <th className="whitespace-nowrap px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-text-muted">
      Sesión
    </th>
    <th className="whitespace-nowrap px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-text-muted">
      Lugar
    </th>
    <th className="whitespace-nowrap px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-text-muted">
      Min
    </th>
    <th className="whitespace-nowrap px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-text-muted">
      Ejercicios
    </th>
    <th className="whitespace-nowrap px-4 py-3 text-left text-[10px] font-bold uppercase tracking-[0.12em] text-text-muted">
      Asistencia
    </th>
  </tr>
</thead>
            <tbody className="divide-y divide-border-subtle">
  {filtered.map((s) => {
    const c = statusCounts(s.attendances)
    const t = totalOf(c)
    const rate = pctOf(c.PRESENT + c.LATE, t)
    return (
      <tr key={s.id} className="transition hover:bg-surface-elevated">
        <td className="whitespace-nowrap px-4 py-3 text-text-secondary align-top">
          <span className="block">{fmtDate(s.date)}</span>
          <span className="text-xs text-text-muted">{fmtTime(s.date)}</span>
        </td>
        <td className="px-4 py-3 align-top">
          <Link
            href={`/sessions/${s.id}`}
            className="block font-semibold text-text-primary hover:text-brand-primary transition"
          >
            {s.title}
          </Link>
          {s.description && (
            <p className="mt-0.5 text-xs text-text-muted line-clamp-2">{s.description}</p>
          )}
        </td>
        <td className="px-4 py-3 text-text-muted align-top">{s.location || '—'}</td>
        <td className="px-4 py-3 tabular-nums text-text-secondary align-top">{num(s.duration)}</td>
        <td className="px-4 py-3 align-top">
          <Badge variant="neutral">{(s.exercises ?? []).length}</Badge>
        </td>
        <td className="px-4 py-3 align-top">
          <div className="flex items-center gap-3">
            <span className="flex h-2.5 w-36 shrink-0 overflow-hidden rounded-full bg-surface-elevated">
              {t > 0 &&
                STATUS_ORDER.map((k) =>
                  c[k] ? (
                    <span
                      key={k}
                      style={{ width: `${(c[k] / t) * 100}%`, background: STATUS_META[k].color }}
                      title={`${STATUS_META[k].label}: ${c[k]}`}
                    />
                  ) : null,
                )}
            </span>
            <span className="w-12 text-right text-xs font-bold tabular-nums text-text-primary">
              {rate}%
            </span>
          </div>
        </td>
      </tr>
    )
  })}
</tbody>
<tfoot className="border-t-2 border-brand-primary/30 bg-brand-primary/5">
  <tr className="font-bold">
    <td className="px-4 py-3 text-[10px] uppercase tracking-[0.12em] text-brand-primary">
      Total
    </td>
    <td className="px-4 py-3 text-text-primary">{filtered.length} sesiones</td>
    <td className="px-4 py-3 text-xs font-normal text-text-muted">{totals.registered} con registro</td>
    <td className="px-4 py-3 tabular-nums text-text-primary">{totals.minutes}</td>
    <td className="px-4 py-3 tabular-nums text-text-primary">{totals.exercises}</td>
    <td className="px-4 py-3 tabular-nums text-text-primary">{totals.rate}%</td>
  </tr>
</tfoot>
          </table>
        </div>
      )}
    </section>
  )
}