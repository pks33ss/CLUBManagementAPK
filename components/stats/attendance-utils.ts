import api from '@/lib/api'

export type Attendance = { status?: string | null }

export type ExerciseLite = {
  id: string
  name: string
  category?: string | null
  duration?: number | null
  media?: { type?: string }[]
}

export type TrainingSession = {
  id: string
  title: string
  date: string
  duration?: number | null
  location?: string | null
  description?: string | null
  exercises?: ExerciseLite[]
  attendances?: Attendance[]
  team?: { id: string; name: string; sport?: string; club?: { id: string; name: string } }
}

export const STATUS_META: Record<string, { label: string; color: string }> = {
  PRESENT: { label: 'Presente', color: '#00E676' },
  LATE: { label: 'Retraso', color: '#FFC107' },
  EXCUSED: { label: 'Justificada', color: '#40C4FF' },
  ABSENT: { label: 'Falta', color: '#FF5252' },
  PENDING: { label: 'Pendiente', color: '#6E6E6E' },
}

export const STATUS_ORDER = ['PRESENT', 'LATE', 'EXCUSED', 'ABSENT', 'PENDING'] as const

export const HUES = ['#00E676', '#40C4FF', '#FFC107', '#FF4081', '#AEEA00', '#FF6E40', '#7C4DFF', '#18FFFF']

export const num = (v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0)
export const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1)
export const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0)

export function statusCounts(list: Attendance[] = []) {
  const out: Record<string, number> = { PRESENT: 0, LATE: 0, EXCUSED: 0, ABSENT: 0, PENDING: 0 }
  for (const a of list ?? []) {
    const k = String(a?.status ?? 'PENDING').toUpperCase()
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

export const totalOf = (c: Record<string, number>) =>
  STATUS_ORDER.reduce((acc, k) => acc + (c[k] ?? 0), 0)

/** Asistencia efectiva sobre registros existentes. null = sesión sin registrar. */
export function attendanceRate(list: Attendance[] = []): number | null {
  const c = statusCounts(list)
  const t = totalOf(c)
  if (t === 0) return null
  return (c.PRESENT + c.LATE) / t
}

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

export const fmtDayMonth = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' })

export async function fetchTrainingSessions(teamId: string): Promise<TrainingSession[]> {
  const res = await api.get(`/sessions/team/${teamId}`)
  const list = (res.data ?? []) as TrainingSession[]
  return [...list].sort((a, b) => +new Date(b.date) - +new Date(a.date))
}

export async function fetchTrainingSessionsMulti(teamIds: string[]): Promise<TrainingSession[]> {
  if (!teamIds.length) return []
  const results = await Promise.all(
    teamIds.map((tid) => api.get(`/sessions/team/${tid}`)),
  )
  const all = results.flatMap((r) => (r.data ?? []) as TrainingSession[])
  // Duplicados: si el mismo entrenamiento viene de varios equipos, lo dejamos una vez
  const seen = new Set<string>()
  return all.filter((s) => {
    if (seen.has(s.id)) return false
    seen.add(s.id)
    return true
  })
}

export function readError(err: any): string {
  const status = err?.response?.status
  if (status === 403) return 'No tienes permiso para ver los entrenamientos de este equipo.'
  if (status === 404) return 'Este equipo no tiene entrenamientos disponibles.'
  const msg = err?.response?.data?.message ?? err?.message
  return Array.isArray(msg) ? msg.join(', ') : String(msg ?? 'No se pudieron cargar los entrenamientos.')
}

export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv =
    '\uFEFF' +
    rows
      .map((r) =>
        r
          .map((cell) => {
            const s = String(cell ?? '')
            return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
          })
          .join(';'),
      )
      .join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function sessionsToCsvRows(list: TrainingSession[]): (string | number)[][] {
  return [
    ['Fecha', 'Hora', 'Sesión', 'Lugar', 'Duración (min)', 'Ejercicios', 'Presentes', 'Retrasos', 'Justificadas', 'Faltas', 'Pendientes', '% asistencia'],
    ...list.map((s) => {
      const c = statusCounts(s.attendances)
      const t = totalOf(c)
      const r = attendanceRate(s.attendances)
      return [
        fmtDate(s.date),
        fmtTime(s.date),
        s.title,
        s.location ?? '',
        num(s.duration),
        (s.exercises ?? []).length,
        c.PRESENT, c.LATE, c.EXCUSED, c.ABSENT, c.PENDING,
        r == null ? 'sin registrar' : `${Math.round(r * 100)}%`,
      ]
    }),
  ]
}