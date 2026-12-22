'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl' // ✅ AÑADIDO
import { Button, Card, CardBody, Input, Select, Modal, Badge } from '@/components/ui'
import MultiSelectFilter, { type MultiOption } from '@/components/ui/MultiSelectFilter'
import SortableTh from '@/components/ui/SortableTh'
import { useTableSort } from '@/hooks/useTableSort'
import { SESSION_SORT_COLUMNS, aggSortColumns } from '@/lib/stats/columnSort'
import TeamStatsNav from '@/components/teams/TeamStatsNav'
import { computeValuationFromBreakdown } from '@/lib/stats/valuation'
import {
  rivalsApi,
  type RivalSession,
  type RivalPlayer,
  type RivalPlayerStats,
  type RivalSide,
  type KnownRival,
  type RivalAggregateRow,
} from '@/lib/api/rivals'
import { sessionToXlsx, xlsxToRows, xlsxTemplate, downloadXlsx } from '@/lib/rivalsExcel'
import { RivalImageImportModal } from '@/components/rivals/RivalImageImportModal'
import { useActiveTeam } from '@/lib/ActiveTeamContext'


const pct = (m: number, a: number) => (a > 0 ? Math.round((m / a) * 1000) / 10 : 0)

const normKey = (s: string) =>
  (s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

function uniqueLabels(values: string[]): string[] {
  const map = new Map<string, string>()
  for (const v of values) {
    const label = (v ?? '').trim()
    if (!label) continue
    const k = normKey(label)
    if (!map.has(k)) map.set(k, label)
  }
  return Array.from(map.values())
}

function fmtMinutes(m: number | null | undefined, s: number | null | undefined) {
  if (m == null && s == null) return '—'
  return `${m ?? 0}:${String(s ?? 0).padStart(2, '0')}`
}

function parseMmSs(input: string) {
  const s = (input ?? '').trim()
  if (!s) return { minutes: 0, seconds: 0 }
  if (!s.includes(':')) {
    const m = Number(s)
    return { minutes: Number.isNaN(m) ? 0 : Math.max(0, Math.floor(m)), seconds: 0 }
  }
  const [mStr, secStr] = s.split(':')
  const m = Number(mStr || 0)
  const sec = Number((secStr || '0').slice(0, 2))
  if (Number.isNaN(m) || Number.isNaN(sec)) return { minutes: 0, seconds: 0 }
  return {
    minutes: Math.max(0, Math.floor(m)),
    seconds: Math.min(59, Math.max(0, Math.floor(sec))),
  }
}

type StatDraft = {
  minutes: number
  seconds: number
  reboundsOff: number
  reboundsDef: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
  blocksAgainst: number
  foulsDrawn: number
  plusMinus: number
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}

function draftFromStats(s: RivalPlayerStats | null | undefined): StatDraft {
  return {
    minutes: s?.minutes ?? 0,
    seconds: s?.seconds ?? 0,
    reboundsOff: s?.reboundsOff ?? 0,
    reboundsDef: s?.reboundsDef ?? 0,
    assists: s?.assists ?? 0,
    steals: s?.steals ?? 0,
    blocks: s?.blocks ?? 0,
    turnovers: s?.turnovers ?? 0,
    fouls: s?.fouls ?? 0,
    blocksAgainst: s?.blocksAgainst ?? 0,
    foulsDrawn: s?.foulsDrawn ?? 0,
    plusMinus: s?.plusMinus ?? 0,
    twoPointersMade: s?.twoPointersMade ?? 0,
    twoPointersAttempted: s?.twoPointersAttempted ?? 0,
    threePointersMade: s?.threePointersMade ?? 0,
    threePointersAttempted: s?.threePointersAttempted ?? 0,
    freeThrowsMade: s?.freeThrowsMade ?? 0,
    freeThrowsAttempted: s?.freeThrowsAttempted ?? 0,
  }
}

function applyField(d: StatDraft, field: string, value: number): StatDraft {
  const n: StatDraft = { ...d, [field]: value } as StatDraft
  if (n.twoPointersMade > n.twoPointersAttempted) {
    if (field === 'twoPointersMade') n.twoPointersAttempted = n.twoPointersMade
    else n.twoPointersMade = n.twoPointersAttempted
  }
  if (n.threePointersMade > n.threePointersAttempted) {
    if (field === 'threePointersMade') n.threePointersAttempted = n.threePointersMade
    else n.threePointersMade = n.threePointersAttempted
  }
  if (n.freeThrowsMade > n.freeThrowsAttempted) {
    if (field === 'freeThrowsMade') n.freeThrowsAttempted = n.freeThrowsMade
    else n.freeThrowsMade = n.freeThrowsAttempted
  }
  return n
}

function derived(d: StatDraft) {
  const rebounds = d.reboundsOff + d.reboundsDef
  const fgm = d.twoPointersMade + d.threePointersMade
  const fga = d.twoPointersAttempted + d.threePointersAttempted
  const points = 2 * d.twoPointersMade + 3 * d.threePointersMade + d.freeThrowsMade
  return {
    rebounds,
    fgm,
    fga,
    points,
    valuation: computeValuationFromBreakdown({
      points,
      rebounds,
      assists: d.assists,
      steals: d.steals,
      blocks: d.blocks,
      foulsDrawn: d.foulsDrawn,
      twoPointersMade: d.twoPointersMade,
      twoPointersAttempted: d.twoPointersAttempted,
      threePointersMade: d.threePointersMade,
      threePointersAttempted: d.threePointersAttempted,
      freeThrowsMade: d.freeThrowsMade,
      freeThrowsAttempted: d.freeThrowsAttempted,
      turnovers: d.turnovers,
      blocksAgainst: d.blocksAgainst,
      fouls: d.fouls,
    }),
  }
}

const COLUMNS = [
  'PLAYER', 'MIN', 'PTS', 'TWO_P', 'THREE_P', 'FT', 'TC', 'REB_DEF', 'REB_OFF',
  'REB', 'AST', 'STL', 'TO', 'BLK', 'BLK_AG', 'FOULS', 'FOULS_DRAWN', 'VAL', 'PM',
] as const

const COL_LABEL: Record<string, string> = {
  PLAYER: 'Jugador', MIN: 'MIN', PTS: 'PTS', TWO_P: '2P', THREE_P: '3P', FT: 'TL',
  TC: 'TC', REB_DEF: 'REB DEF', REB_OFF: 'REB OF', REB: 'REB', AST: 'AST', STL: 'ROB',
  TO: 'PER', BLK: 'TAP', BLK_AG: 'TAP REC', FOULS: 'FAL', FOULS_DRAWN: 'FAL REC',
  VAL: 'VAL', PM: '+/-',
}

const TYPE_LABEL: Record<string, string> = {
  COMPETITION: 'Competición',
  FRIENDLY: 'Amistoso',
  TRAINING: 'Entrenamiento',
  OTHER: 'Otro',
}

function EditableInput({
  value,
  onSave,
  isNumber = true,
  min,
}: {
  value: number | string | null | undefined
  onSave: (v: string) => void
  isNumber?: boolean
  min?: number
}) {
  const baseline = value === 0 ? '' : value?.toString() ?? ''
  const [local, setLocal] = useState(baseline)
  useEffect(() => {
    setLocal(value === 0 ? '' : value?.toString() ?? '')
  }, [value])
  return (
    <input
      type={isNumber ? 'number' : 'text'}
      inputMode={isNumber ? 'numeric' : 'text'}
      min={min}
      value={local}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => {
        if (local !== baseline) onSave(local)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      placeholder="0"
      className={`${isNumber ? 'w-12' : 'w-16'} shrink-0 text-center text-sm tabular-nums bg-surface border border-border-subtle text-text-primary rounded-md px-1.5 py-1.5 focus:border-brand-primary focus:ring-1 focus:ring-brand-primary focus:outline-none transition [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
    />
  )
}

function StatsTable({
  title,
  accent,
  players,
  draft,
  onField,
  onMinSec,
  onDelete,
  onAdd,
}: {
  title: string
  accent: 'brand' | 'warning'
  players: RivalPlayer[]
  draft: Record<string, StatDraft>
  onField: (id: string, field: string, raw: string) => void
  onMinSec: (id: string, m: number, s: number) => void
  onDelete: (p: RivalPlayer) => void
  onAdd: () => void
}) {
  const rows = useMemo(
    () =>
      players.map((p) => {
        const d = draft[p.id] ?? draftFromStats(p.stats)
        return { p, d, der: derived(d) }
      }),
    [players, draft],
  )
  const { sortedRows, sortKey, direction, toggleSort } = useTableSort(rows, SESSION_SORT_COLUMNS)

  const totals = useMemo(() => {
    const acc = draftFromStats(null)
    for (const r of rows) {
      for (const k of Object.keys(acc) as (keyof StatDraft)[]) acc[k] += r.d[k]
    }
    acc.minutes += Math.floor(acc.seconds / 60)
    acc.seconds = acc.seconds % 60
    return { acc, der: derived(acc) }
  }, [rows])

  const accentText = accent === 'brand' ? 'text-brand-primary' : 'text-warning'
  const accentBg = accent === 'brand' ? 'bg-brand-primary/5' : 'bg-warning/5'
  const accentBorder = accent === 'brand' ? 'border-brand-primary/30' : 'border-warning/30'

  const cell = (col: string, r: { p: RivalPlayer; d: StatDraft; der: ReturnType<typeof derived> }) => {
    const { p, d, der } = r
    const numCell = (field: keyof StatDraft) => (
      <td key={col} className="px-1 py-1">
        <EditableInput value={d[field]} min={0} onSave={(v) => onField(p.id, field, v)} />
      </td>
    )
    const pair = (made: keyof StatDraft, att: keyof StatDraft) => (
      <td key={col} className="px-1 py-1">
        <div className="flex items-center gap-0.5 justify-center">
          <EditableInput value={d[made]} min={0} onSave={(v) => onField(p.id, made, v)} />
          <span className="text-text-muted text-[10px]">/</span>
          <EditableInput value={d[att]} min={0} onSave={(v) => onField(p.id, att, v)} />
        </div>
      </td>
    )
    const read = (content: React.ReactNode, cls = 'text-text-primary font-semibold') => (
      <td key={col} className={`px-2 py-2 text-center ${cls}`}>
        {content}
      </td>
    )

    switch (col) {
      case 'PLAYER':
        return (
          <td
            key={col}
            className="px-2 py-2 font-medium text-text-primary whitespace-nowrap sticky left-0 bg-bg-base group-hover:bg-surface-elevated z-10"
          >
            <span className="text-text-muted mr-1">#{p.number}</span>
            {p.name || 'Sin nombre'}
          </td>
        )
      case 'MIN':
        return (
          <td key={col} className="px-1 py-1">
            <EditableInput
              value={fmtMinutes(d.minutes, d.seconds)}
              isNumber={false}
              onSave={(v) => {
                const parsed = parseMmSs(v)
                onMinSec(p.id, parsed.minutes, parsed.seconds)
              }}
            />
          </td>
        )
      case 'PTS':
        return read(der.points, `${accentText} font-bold`)
      case 'TWO_P':
        return pair('twoPointersMade', 'twoPointersAttempted')
      case 'THREE_P':
        return pair('threePointersMade', 'threePointersAttempted')
      case 'FT':
        return pair('freeThrowsMade', 'freeThrowsAttempted')
      case 'TC':
        return read(`${der.fgm}/${der.fga}`, `${accentText} font-semibold whitespace-nowrap`)
      case 'REB_DEF':
        return numCell('reboundsDef')
      case 'REB_OFF':
        return numCell('reboundsOff')
      case 'REB':
        return read(der.rebounds)
      case 'AST':
        return numCell('assists')
      case 'STL':
        return numCell('steals')
      case 'TO':
        return numCell('turnovers')
      case 'BLK':
        return numCell('blocks')
      case 'BLK_AG':
        return numCell('blocksAgainst')
      case 'FOULS':
        return numCell('fouls')
      case 'FOULS_DRAWN':
        return numCell('foulsDrawn')
      case 'VAL':
        return read(der.valuation, 'font-bold text-text-primary')
      case 'PM':
        return (
          <td key={col} className="px-1 py-1">
            <EditableInput value={d.plusMinus} onSave={(v) => onField(p.id, 'plusMinus', v)} />
          </td>
        )
      default:
        return <td key={col} className="px-2 py-2 text-center text-text-muted">—</td>
    }
  }

  const totalCell = (col: string) => {
    const { acc, der } = totals
    const map: Record<string, React.ReactNode> = {
      MIN: fmtMinutes(acc.minutes, acc.seconds),
      PTS: der.points,
      TWO_P: `${acc.twoPointersMade}/${acc.twoPointersAttempted} (${pct(acc.twoPointersMade, acc.twoPointersAttempted)}%)`,
      THREE_P: `${acc.threePointersMade}/${acc.threePointersAttempted} (${pct(acc.threePointersMade, acc.threePointersAttempted)}%)`,
      FT: `${acc.freeThrowsMade}/${acc.freeThrowsAttempted} (${pct(acc.freeThrowsMade, acc.freeThrowsAttempted)}%)`,
      TC: `${der.fgm}/${der.fga} (${pct(der.fgm, der.fga)}%)`,
      REB_DEF: acc.reboundsDef,
      REB_OFF: acc.reboundsOff,
      REB: der.rebounds,
      AST: acc.assists,
      STL: acc.steals,
      TO: acc.turnovers,
      BLK: acc.blocks,
      BLK_AG: acc.blocksAgainst,
      FOULS: acc.fouls,
      FOULS_DRAWN: acc.foulsDrawn,
      VAL: der.valuation,
      PM: acc.plusMinus > 0 ? `+${acc.plusMinus}` : acc.plusMinus,
    }
    return (
      <td key={col} className="px-2 py-2 text-center text-text-primary whitespace-nowrap">
        {map[col] ?? ''}
      </td>
    )
  }

  return (
    <Card>
      <CardBody>
        <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
          <h3 className={`text-lg font-semibold ${accentText}`}>
            {title} <span className="text-text-muted font-normal">({players.length})</span>
          </h3>
          <Button size="sm" variant="secondary" onClick={onAdd}>
            + Añadir jugadores
          </Button>
        </div>

        {players.length === 0 ? (
          <p className="text-center py-6 text-text-muted">
            Sin jugadores. Añade varios de una vez indicando cuántos.
          </p>
        ) : (
          <div className="overflow-x-auto scrollbar-menu">
            <table className="w-full min-w-max text-xs">
<thead className="bg-surface-elevated">
  <tr>
    {COLUMNS.map((col) => (
      <SortableTh
        key={col}
        label={COL_LABEL[col] ?? col}
        sortKey={col}
        activeKey={sortKey}
        direction={direction}
        onSort={toggleSort}
        align={col === 'PLAYER' ? 'left' : 'center'}
        sticky={col === 'PLAYER'}
        className="font-medium"
      />
    ))}
    <th className="px-2 py-2 text-center text-[10px] font-medium text-text-muted uppercase">
      Acción
    </th>
  </tr>
</thead>
              <tbody className="divide-y divide-border-subtle">
               {sortedRows.map((r) => (
                  <tr key={r.p.id} className="hover:bg-surface-elevated transition group">
                    {COLUMNS.map((col) => cell(col, r))}
                    <td className="px-2 py-2 text-center">
                      <button
                        onClick={() => onDelete(r.p)}
                        className="text-xs bg-danger/10 hover:bg-danger/20 text-danger px-2 py-1 rounded transition"
                        title="Quitar jugador"
                      >
                        🗑️
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className={`${accentBg} border-t-2 ${accentBorder}`}>
                <tr className="font-semibold">
                  <td className="px-2 py-2 text-left sticky left-0 bg-surface-elevated z-10">
                    <span className={`text-[10px] uppercase tracking-wide ${accentText}`}>
                      Totales
                    </span>
                  </td>
                  {COLUMNS.filter((c) => c !== 'PLAYER').map((c) => totalCell(c))}
                  <td className="px-2 py-2" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  )
}

type SessionForm = {
  opponentName: string
  versusName: string
  category: string
  date: string
  type: string
}

function SessionFields({
  value,
  onChange,
  categories,
  known,
  versusOptions,
  seed,
}: {
  value: SessionForm
  onChange: (v: SessionForm) => void
  categories: string[]
  known: KnownRival[]
  versusOptions: string[]
  seed?: {
    rival: boolean
    versus: boolean
    onRival: (b: boolean) => void
    onVersus: (b: boolean) => void
  }
}) {
  const rosterOf = (name: string) => known.find((k) => k.name === name)?.roster ?? []
  return (
    <>
      <Select
        label="Categoría"
        value={value.category}
        onChange={(e) => onChange({ ...value, category: e.target.value })}
      >
        <option value="">Sin categoría</option>
        {uniqueLabels(categories).map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>

      <div className="border border-border-subtle rounded-lg p-3 space-y-2">
        <p className="text-xs font-semibold text-text-muted uppercase">Equipo local</p>
        <Select
          label="Equipo ya existente"
          value={known.some((k) => k.name === value.opponentName) ? value.opponentName : ''}
          onChange={(e) => onChange({ ...value, opponentName: e.target.value })}
        >
          <option value="">— Nuevo equipo —</option>
          {known.map((k) => (
            <option key={k.name} value={k.name}>
              {k.name} ({k.roster.length} jugadores)
            </option>
          ))}
        </Select>
        <Input
          label="Nombre del equipo local"
          value={value.opponentName}
          onChange={(e) => onChange({ ...value, opponentName: e.target.value })}
          required
          placeholder="Ej: CB Sant Josep"
        />
        {seed && rosterOf(value.opponentName).length > 0 && (
          <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={seed.rival}
              onChange={(e) => seed.onRival(e.target.checked)}
              className="w-4 h-4 accent-brand-primary"
            />
            Cargar plantilla guardada ({rosterOf(value.opponentName).length} jugadores)
          </label>
        )}
      </div>

      <div className="border border-border-subtle rounded-lg p-3 space-y-2">
        <p className="text-xs font-semibold text-text-muted uppercase">Equipo visitante</p>
        <Select
          label="Equipo ya existente"
          value={versusOptions.includes(value.versusName) ? value.versusName : ''}
          onChange={(e) => onChange({ ...value, versusName: e.target.value })}
        >
          <option value="">— Nuevo equipo —</option>
          {versusOptions.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </Select>
        <Input
          label="Nombre del equipo visitante"
          value={value.versusName}
          onChange={(e) => onChange({ ...value, versusName: e.target.value })}
          placeholder="Ej: UE Mataró"
        />
        {seed && rosterOf(value.versusName).length > 0 && (
          <label className="flex items-center gap-2 text-sm text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={seed.versus}
              onChange={(e) => seed.onVersus(e.target.checked)}
              className="w-4 h-4 accent-warning"
            />
            Cargar plantilla guardada ({rosterOf(value.versusName).length} jugadores)
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Fecha"
          type="date"
          value={value.date}
          onChange={(e) => onChange({ ...value, date: e.target.value })}
          required
        />
        <Select
          label="Tipo"
          value={value.type}
          onChange={(e) => onChange({ ...value, type: e.target.value })}
        >
          <option value="COMPETITION">Competición</option>
          <option value="FRIENDLY">Amistoso</option>
          <option value="TRAINING">Entrenamiento</option>
          <option value="OTHER">Otro</option>
        </Select>
      </div>
    </>
  )
}

export default function RivalsPage() {
  const t = useTranslations('Rivals') // ✅ AÑADIDO
  const params = useParams()
  const teamId = params.id as string

  const { userMe } = useActiveTeam()
  const [imageImportOpen, setImageImportOpen] = useState(false)
  const canUseImageImport = userMe?.licenseType === 'PRO' || userMe?.licenseType === 'ENTERPRISE'

  const [tab, setTab] = useState<'sessions' | 'aggregates'>('sessions')
  const [sessions, setSessions] = useState<RivalSession[]>([])
  const [selected, setSelected] = useState<RivalSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, StatDraft>>({})
  const [busy, setBusy] = useState(false)

  const [categories, setCategories] = useState<string[]>([])
  const [known, setKnown] = useState<KnownRival[]>([])

  const emptyForm = (): SessionForm => ({
    opponentName: '',
    versusName: '',
    category: '',
    date: new Date().toISOString().slice(0, 10),
    type: 'COMPETITION',
  })

  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState<SessionForm>(emptyForm())
  const [seedRival, setSeedRival] = useState(true)
  const [seedVersus, setSeedVersus] = useState(true)

  const [showEdit, setShowEdit] = useState(false)
  const [editForm, setEditForm] = useState<SessionForm>(emptyForm())

  const [showAdd, setShowAdd] = useState(false)
  const [addSide, setAddSide] = useState<RivalSide>('RIVAL')
  const [addCount, setAddCount] = useState(12)
  const [addRows, setAddRows] = useState<{ number: number; name: string }[]>([])

  const [viewMode, setViewMode] = useState<'total' | 'perMatch'>('total')

  const fileRef = useRef<HTMLInputElement>(null)

  const [aggregates, setAggregates] = useState<RivalAggregateRow[]>([])
  const [filters, setFilters] = useState<{
    rivalNames: string[] | null
    versusNames: string[] | null
    categories: string[] | null
    playerKeys: string[] | null
  }>({ rivalNames: null, versusNames: null, categories: null, playerKeys: null })

  const [showRosters, setShowRosters] = useState(false)
  const [rosters, setRosters] = useState<any[]>([])
  const [selectedRoster, setSelectedRoster] = useState<any>(null)
  const [rosterPlayers, setRosterPlayers] = useState<{ number: number; name: string }[]>([])
  const [rosterSide, setRosterSide] = useState<RivalSide>('RIVAL')

  useEffect(() => {
    void loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId])

  const loadAll = async () => {
    setLoading(true)
    try {
      const [s, c, k] = await Promise.all([
        rivalsApi.getSessions(teamId),
        rivalsApi.getCategories(teamId),
        rivalsApi.getKnownRivals(teamId),
      ])
      setSessions(s)
      setCategories(uniqueLabels(c))
      setKnown(k)
      setError(null)
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? err?.message ?? 'No se pudieron cargar los datos'
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (tab !== 'aggregates') return
    const t = setTimeout(() => {
      rivalsApi
        .getAggregates(teamId, filters)
        .then(setAggregates)
        .catch(() => setAggregates([]))
    }, 200)
    return () => clearTimeout(t)
  }, [tab, filters, teamId])

  const allTeamNames: string[] = useMemo(() => {
    const set = new Set<string>()
    for (const s of sessions) {
      if (s.opponentName) set.add(s.opponentName)
      if (s.versusName) set.add(s.versusName)
    }
    for (const k of known) set.add(k.name)
    return Array.from(set).filter((v) => v).sort((a, b) => a.localeCompare(b))
  }, [sessions, known])

  const rivalOptions: MultiOption[] = useMemo(() => {
    const excluded = new Set(filters.versusNames ?? [])
    return allTeamNames
      .filter((v) => !excluded.has(v))
      .map((v) => ({ value: v, label: v }))
  }, [allTeamNames, filters.versusNames])

  const versusOptions: MultiOption[] = useMemo(() => {
    const selectedRivals = new Set(filters.rivalNames ?? [])
    const excluded = new Set(filters.rivalNames ?? [])

    if (selectedRivals.size === 0) {
      return allTeamNames
        .filter((v) => !excluded.has(v))
        .map((v) => ({ value: v, label: v }))
    }

    const opponents = new Set<string>()
    for (const s of sessions) {
      if (selectedRivals.has(s.opponentName) && s.versusName) {
        opponents.add(s.versusName)
      }
      if (s.versusName && selectedRivals.has(s.versusName)) {
        opponents.add(s.opponentName)
      }
    }
    return Array.from(opponents)
      .filter((v) => v && !excluded.has(v))
      .sort((a, b) => a.localeCompare(b))
      .map((v) => ({ value: v, label: v }))
  }, [allTeamNames, sessions, filters.rivalNames])

  const categoryOptions: MultiOption[] = useMemo(() => {
    const set = new Set<string>()
    for (const s of sessions) {
      const c = (s.category ?? '').trim()
      if (c) set.add(c)
    }
    for (const c of categories) {
      if (c) set.add(c)
    }
    return Array.from(set)
      .sort((a, b) => a.localeCompare(b))
      .map((v) => ({ value: v, label: v }))
  }, [categories, sessions])

  const playerOptions: MultiOption[] = useMemo(() => {
    const selectedRivals = new Set(filters.rivalNames ?? [])
    const map = new Map<string, { number: number; name: string }>()

    for (const s of sessions) {
      for (const p of s.players ?? []) {
        const playerTeamName = p.side === 'RIVAL' ? s.opponentName : (s.versusName ?? '')
        if (selectedRivals.size > 0 && !selectedRivals.has(playerTeamName)) continue

        const key = `${p.number}||${p.name ?? ''}`
        if (!map.has(key)) {
          map.set(key, { number: p.number, name: p.name ?? '' })
        }
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[1].number - b[1].number)
      .map(([value, p]) => ({
        value,
        label: `#${p.number} ${p.name || 'Sin nombre'}`,
      }))
  }, [sessions, filters.rivalNames])

  const noSelection =
    filters.rivalNames?.length === 0 ||
    filters.versusNames?.length === 0 ||
    filters.categories?.length === 0 ||
    filters.playerKeys?.length === 0

  const openCreate = () => {
    setForm({ ...emptyForm(), category: categories[0] ?? '' })
    setSeedRival(true)
    setSeedVersus(true)
    setShowCreate(true)
  }

  const rosterOf = (name: string) => known.find((k) => k.name === name)?.roster ?? []

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.opponentName.trim()) return
    setBusy(true)
    try {
      const players: { side: RivalSide; number: number; name?: string }[] = []
      if (seedRival) {
        for (const p of rosterOf(form.opponentName.trim())) {
          players.push({ side: 'RIVAL', number: p.number, name: p.name })
        }
      }
      if (seedVersus) {
        for (const p of rosterOf(form.versusName.trim())) {
          players.push({ side: 'VERSUS', number: p.number, name: p.name })
        }
      }
      const created = await rivalsApi.createSession(teamId, { ...form, players })
      setSessions((prev) => [created, ...prev])
      setKnown(await rivalsApi.getKnownRivals(teamId))
      setShowCreate(false)
      setSelected(created)
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error al crear la sesión')
    } finally {
      setBusy(false)
    }
  }

  const openSession = async (s: RivalSession) => {
    setSelected(s)
    setDraft({})
    try {
      setSelected(await rivalsApi.getSession(s.id))
    } catch {
      /* mantenemos lo que ya tenemos */
    }
  }

  const openEdit = () => {
    if (!selected) return
    setEditForm({
      opponentName: selected.opponentName,
      versusName: selected.versusName ?? '',
      category: selected.category ?? '',
      date: selected.date.slice(0, 10),
      type: selected.type,
    })
    setShowEdit(true)
  }

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selected || !editForm.opponentName.trim()) return
    setBusy(true)
    try {
      const updated = await rivalsApi.updateSession(selected.id, editForm)
      setSelected(updated)
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      setKnown(await rivalsApi.getKnownRivals(teamId))
      setShowEdit(false)
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error al guardar la sesión')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteSession = async () => {
    if (!selected) return
    if (
      !confirm(
        `¿Eliminar la sesión "${selected.opponentName}"${
          selected.versusName ? ` vs ${selected.versusName}` : ''
        }? Se borran todos sus jugadores y estadísticas.`,
      )
    )
      return
    setBusy(true)
    try {
      await rivalsApi.deleteSession(selected.id)
      setSessions((prev) => prev.filter((s) => s.id !== selected.id))
      setSelected(null)
      setDraft({})
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error al eliminar la sesión')
    } finally {
      setBusy(false)
    }
  }

  const syncPlayerStats = (playerId: string, stats: RivalPlayerStats) => {
    setSelected((prev) =>
      prev
        ? { ...prev, players: prev.players.map((p) => (p.id === playerId ? { ...p, stats } : p)) }
        : prev,
    )
  }

  const onField = async (playerId: string, field: string, raw: string) => {
    if (!selected) return
    const player = selected.players.find((p) => p.id === playerId)
    const current = draft[playerId] ?? draftFromStats(player?.stats)
    const updated = applyField(current, field, Number(raw) || 0)
    setDraft((prev) => ({ ...prev, [playerId]: updated }))
    try {
      syncPlayerStats(playerId, await rivalsApi.updateStats(playerId, updated))
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error guardando la estadística')
    }
  }

  const onMinSec = async (playerId: string, minutes: number, seconds: number) => {
    if (!selected) return
    const player = selected.players.find((p) => p.id === playerId)
    const current = draft[playerId] ?? draftFromStats(player?.stats)
    const updated = { ...current, minutes, seconds }
    setDraft((prev) => ({ ...prev, [playerId]: updated }))
    try {
      syncPlayerStats(playerId, await rivalsApi.updateStats(playerId, updated))
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error guardando los minutos')
    }
  }

  const openAdd = (side: RivalSide) => {
    setAddSide(side)
    setAddCount(12)
    setAddRows([])
    setShowAdd(true)
  }

  useEffect(() => {
    if (!showAdd || !selected) return
    const existing = selected.players.filter((p) => p.side === addSide).map((p) => p.number)
    const start = existing.length ? Math.max(...existing) + 1 : 4
    setAddRows((prev) => {
      const out: { number: number; name: string }[] = []
      for (let i = 0; i < addCount; i++) {
        out.push({ number: prev[i]?.number ?? start + i, name: prev[i]?.name ?? '' })
      }
      return out
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAdd, addCount, addSide])

  const handleAddPlayers = async () => {
    if (!selected) return
    const valid = addRows.filter((r) => Number.isFinite(r.number))
    if (!valid.length) return
    setBusy(true)
    try {
      const res = await rivalsApi.addPlayers(selected.id, addSide, valid)
      const updated = {
        ...selected,
        players: [...selected.players, ...res.created].sort(
          (a, b) => a.side.localeCompare(b.side) || a.number - b.number,
        ),
      }
      setSelected(updated)
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      setShowAdd(false)
      setAddRows([])
      if (res.skipped.length) alert(`Dorsales ya existentes, omitidos: ${res.skipped.join(', ')}`)
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error añadiendo jugadores')
    } finally {
      setBusy(false)
    }
  }

  const handleDeletePlayer = async (p: RivalPlayer) => {
    if (!selected) return
    if (!confirm(`¿Quitar a #${p.number} ${p.name ?? ''} de esta sesión?`)) return
    try {
      await rivalsApi.deletePlayer(p.id)
      const updated = { ...selected, players: selected.players.filter((x) => x.id !== p.id) }
      setSelected(updated)
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error quitando el jugador')
    }
  }

  const handleExport = () => {
    if (!selected) return
    const safe = (s: string) => s.replace(/[^\w\-]+/g, '_').slice(0, 30)
    const name = `scouting_${safe(selected.opponentName)}${
      selected.versusName ? `_vs_${safe(selected.versusName)}` : ''
    }_${selected.date.slice(0, 10)}.xlsx`
    downloadXlsx(name, sessionToXlsx(selected))
  }

  const openRosters = async () => {
    setShowRosters(true)
    try {
      const data = await rivalsApi.getRosters(teamId)
      setRosters(data)
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error cargando las plantillas')
    }
  }

  const openRoster = (roster: any) => {
    setSelectedRoster(roster)
    setRosterSide(roster.side)
    setRosterPlayers(roster.players.map((p: any) => ({ number: p.number, name: p.name ?? '' })))
  }

  const handleSaveRoster = async () => {
    if (!selectedRoster) return
    setBusy(true)
    try {
      await rivalsApi.saveRoster(teamId, selectedRoster.opponentName, rosterSide, rosterPlayers)
      const data = await rivalsApi.getRosters(teamId)
      setRosters(data)
      setKnown(await rivalsApi.getKnownRivals(teamId))
      setSelectedRoster(null)
      setRosterPlayers([])
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error guardando la plantilla')
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteRoster = async (opponentName: string, side: string) => {
    if (!confirm(`¿Eliminar la plantilla de "${opponentName}" (${side})?`)) return
    try {
      await rivalsApi.deleteRoster(teamId, opponentName, side)
      const data = await rivalsApi.getRosters(teamId)
      setRosters(data)
      setKnown(await rivalsApi.getKnownRivals(teamId))
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error eliminando la plantilla')
    }
  }

  const addRosterPlayer = () => {
    const maxNumber = rosterPlayers.length > 0 ? Math.max(...rosterPlayers.map((p) => p.number)) : 0
    setRosterPlayers([...rosterPlayers, { number: maxNumber + 1, name: '' }])
  }

  const updateRosterPlayer = (index: number, field: 'number' | 'name', value: any) => {
    const updated = [...rosterPlayers]
    updated[index] = { ...updated[index], [field]: value }
    setRosterPlayers(updated)
  }

  const removeRosterPlayer = (index: number) => {
    setRosterPlayers(rosterPlayers.filter((_, i) => i !== index))
  }

  const handleImportFile = async (file: File) => {
    if (!selected) return
    setBusy(true)
    try {
      const buffer = await file.arrayBuffer()
      const rows = xlsxToRows(buffer)
      if (!rows.length) {
        alert('El archivo no contiene filas válidas. Usa la plantilla exportada.')
        return
      }
      await rivalsApi.clearSessionPlayers(selected.id)
      await rivalsApi.importRows(selected.id, rows)
      const fresh = await rivalsApi.getSession(selected.id)
      setSelected(fresh)
      setSessions((prev) => prev.map((s) => (s.id === fresh.id ? fresh : s)))
      setDraft({})
      alert(`Importadas ${rows.length} filas correctamente. Los datos anteriores han sido reemplazados.`)
    } catch (err: any) {
      alert(err.response?.data?.message || 'Error importando el archivo')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  // ✅ Handler corregido para usar las variables reales del componente
  const handleImageImported = async (
    session: RivalSession,
    outcome: { created: number; updated: number; statsWritten: number },
  ) => {
    setSelected(session)
    setSessions((prev) => prev.map((s) => (s.id === session.id ? session : s)))
    setDraft({})
    const [cats, knownList] = await Promise.all([
      rivalsApi.getCategories(teamId),
      rivalsApi.getKnownRivals(teamId),
    ])
    setCategories(uniqueLabels(cats))
    setKnown(knownList)
    if (outcome.created + outcome.updated === 0) {
      alert('No se importó ningún jugador: todos los dorsales ya existían en este bando.')
    }
  }

  const rivalPlayers = (selected?.players ?? []).filter((p) => p.side === 'RIVAL')
  const versusPlayers = (selected?.players ?? []).filter((p) => p.side === 'VERSUS')

const aggRows = useMemo(
  () =>
    aggregates.map((a) => {
      const g = Math.max(1, a.games)
      // Sumas (totales)
      const sum = draftFromStats(null)
      for (const k of Object.keys(sum) as (keyof StatDraft)[]) {
        sum[k] = a.stats[k] ?? 0
      }
      // Promedios (por partido)
      const avg = draftFromStats(null)
      for (const k of Object.keys(avg) as (keyof StatDraft)[]) {
        avg[k] = (a.stats[k] ?? 0) / g
      }
      return { a, sum, avg, derSum: derived(sum), derAvg: derived(avg) }
    }),
  [aggregates],
)

const aggColumns = useMemo(() => aggSortColumns(viewMode), [viewMode])
const {
  sortedRows: sortedAggRows,
  sortKey: aggSortKey,
  direction: aggDirection,
  toggleSort: toggleAggSort,
} = useTableSort(aggRows, aggColumns)

const aggTotals = useMemo(() => {
  if (aggRows.length === 0) return null
  const teamGames = Math.max(...aggRows.map((r) => r.a.games))
  const sum = draftFromStats(null)
  for (const r of aggRows) {
    for (const k of Object.keys(sum) as (keyof StatDraft)[]) sum[k] += r.a.stats[k] ?? 0
  }
  const avg = draftFromStats(null)
  for (const k of Object.keys(avg) as (keyof StatDraft)[]) avg[k] = sum[k] / teamGames
  return { teamGames, sum, avg, derSum: derived(sum), derAvg: derived(avg) }
}, [aggRows])

  const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1)

const aggValue = (
  col: string,
  mode: 'total' | 'perMatch',
  sum: StatDraft,
  avg: StatDraft,
  derSum: ReturnType<typeof derived>,
  derAvg: ReturnType<typeof derived>,
): React.ReactNode => {
  const s = mode === 'total' ? sum : avg
  const d = mode === 'total' ? derSum : derAvg
  switch (col) {
    case 'MIN':
      return `${Math.floor(s.minutes)}:${String(Math.round(s.seconds)).padStart(2, '0')}`
    case 'PTS':
      return mode === 'total' ? d.points : one(d.points)
    case 'TWO_P':
      return mode === 'total'
        ? `${s.twoPointersMade}/${s.twoPointersAttempted}`
        : `${one(s.twoPointersMade)}/${one(s.twoPointersAttempted)}`
    case 'THREE_P':
      return mode === 'total'
        ? `${s.threePointersMade}/${s.threePointersAttempted}`
        : `${one(s.threePointersMade)}/${one(s.threePointersAttempted)}`
    case 'FT':
      return mode === 'total'
        ? `${s.freeThrowsMade}/${s.freeThrowsAttempted}`
        : `${one(s.freeThrowsMade)}/${one(s.freeThrowsAttempted)}`
    case 'TC':
      return mode === 'total'
        ? `${d.fgm}/${d.fga}`
        : `${one(d.fgm)}/${one(d.fga)}`
    case 'REB_DEF':
      return mode === 'total' ? s.reboundsDef : one(s.reboundsDef)
    case 'REB_OFF':
      return mode === 'total' ? s.reboundsOff : one(s.reboundsOff)
    case 'REB':
      return mode === 'total' ? d.rebounds : one(d.rebounds)
    case 'AST':
      return mode === 'total' ? s.assists : one(s.assists)
    case 'STL':
      return mode === 'total' ? s.steals : one(s.steals)
    case 'TO':
      return mode === 'total' ? s.turnovers : one(s.turnovers)
    case 'BLK':
      return mode === 'total' ? s.blocks : one(s.blocks)
    case 'BLK_AG':
      return mode === 'total' ? s.blocksAgainst : one(s.blocksAgainst)
    case 'FOULS':
      return mode === 'total' ? s.fouls : one(s.fouls)
    case 'FOULS_DRAWN':
      return mode === 'total' ? s.foulsDrawn : one(s.foulsDrawn)
    case 'VAL':
      return mode === 'total' ? d.valuation : one(d.valuation)
    case 'PM':
      return mode === 'total'
        ? (s.plusMinus > 0 ? `+${s.plusMinus}` : s.plusMinus)
        : (s.plusMinus > 0 ? `+${one(s.plusMinus)}` : one(s.plusMinus))
    default:
      return '—'
  }
}

  if (loading) {
    return <div className="text-center py-12 text-text-muted">Cargando datos de rivales…</div>
  }

  return (
    <div className="space-y-6">
      <TeamStatsNav mode="rivals" teamId={teamId} />

      <div>
        <h1 className="text-2xl font-bold text-text-primary">Datos Rivales</h1>
        <p className="text-sm text-text-muted">
          Analiza un partido completo: equipo local y equipo visitante. Los agregados combinan todos los
          partidos observados.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3">
          <p className="text-sm font-semibold text-danger">No se pudo cargar</p>
          <p className="text-xs text-text-secondary mt-1">{error}</p>
          <button
            onClick={() => void loadAll()}
            className="mt-2 text-xs font-bold text-brand-primary hover:underline"
          >
            Reintentar
          </button>
        </div>
      )}

      <div className="flex gap-1 border-b border-border-subtle">
        {(
          [
            ['sessions', 'Sesiones de rivales'],
            ['aggregates', 'Agregados de rivales'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => {
              setTab(id)
              if (id === 'aggregates') setSelected(null)
            }}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition ${
              tab === id
                ? 'border-brand-primary text-brand-primary'
                : 'border-transparent text-text-muted hover:text-text-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'sessions' && !selected && (
        <Card>
          <CardBody>
            <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
              <h2 className="text-xl font-semibold text-text-primary">
                Sesiones <span className="text-text-muted font-normal">({sessions.length})</span>
              </h2>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={openRosters}>
                  👥 Equipos conocidos
                </Button>
                <Button size="sm" onClick={openCreate}>
                  + Nueva sesión
                </Button>
              </div>
            </div>
            {sessions.length === 0 ? (
              <p className="text-text-muted text-center py-8">
                Aún no hay sesiones de scouting. Crea la primera para empezar a anotar.
              </p>
            ) : (
              <div className="space-y-2">
                {sessions.map((s) => {
                  const nr = s.players?.filter((p) => p.side === 'RIVAL').length ?? 0
                  const nv = s.players?.filter((p) => p.side === 'VERSUS').length ?? 0
                  return (
                    <div
                      key={s.id}
                      onClick={() => openSession(s)}
                      className="flex justify-between items-center gap-3 p-4 bg-surface-elevated rounded-lg border border-border-subtle hover:border-brand-primary/50 cursor-pointer transition"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-text-primary truncate">
                          {s.opponentName}
                          {s.versusName && (
                            <span className="text-text-muted font-normal"> vs {s.versusName}</span>
                          )}
                        </p>
                        <p className="text-xs text-text-muted">
                          {new Date(s.date).toLocaleDateString()} · {TYPE_LABEL[s.type] ?? s.type}
                          {s.category ? ` · ${s.category}` : ''}
                        </p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Badge variant="neutral">{nr} local</Badge>
                        <Badge variant="neutral">{nv} visit.</Badge>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {tab === 'sessions' && selected && (
        <>
          <Card>
            <CardBody>
                            <div className="flex justify-between items-start gap-3 flex-wrap">
                <div>
                  <button
                    onClick={() => setSelected(null)}
                    className="text-sm text-brand-primary hover:underline mb-2 block"
                  >
                    ← Volver al listado
                  </button>
                  <h2 className="text-xl font-semibold text-text-primary">
                    {selected.opponentName}
                    {selected.versusName && (
                      <span className="text-text-muted font-normal"> vs {selected.versusName}</span>
                    )}
                  </h2>
                  <p className="text-sm text-text-muted">
                    {new Date(selected.date).toLocaleDateString()} ·{' '}
                    {TYPE_LABEL[selected.type] ?? selected.type}
                    {selected.category ? ` · ${selected.category}` : ''}
                  </p>
                </div>
                
                {/* Grupo de botones de acción */}
                <div className="flex gap-2 flex-wrap">
                  <Button size="sm" onClick={openEdit}>
                    ✏️ Editar sesión
                  </Button>

                  {/* ✅ Botón de IA: siempre visible, con tooltip si no tiene licencia */}
                  <Button
                    variant="secondary"
                    onClick={() => setImageImportOpen(true)}
                    title={canUseImageImport ? undefined : t('imageImport.lockedTooltip')}
                  >
                    📷 {t('imageImport.button')}
                    {!canUseImageImport && <span className="ml-1 text-xs">🔒</span>}
                  </Button>

                  <Button size="sm" variant="secondary" onClick={handleExport}>
                    ⬇ Exportar Excel
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => fileRef.current?.click()}
                    disabled={busy}
                  >
                    ⬆ Importar Excel
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => downloadXlsx('plantilla_scouting.xlsx', xlsxTemplate())}
                  >
                    Plantilla
                  </Button>
                  <Button size="sm" variant="danger" onClick={handleDeleteSession} disabled={busy}>
                    🗑 Eliminar sesión
                  </Button>
                  
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xlsx,.xls"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void handleImportFile(f)
                    }}
                  />
                </div>
              </div>
            </CardBody>
          </Card>

          <StatsTable
            title={`Local · ${selected.opponentName}`}
            accent="brand"
            players={rivalPlayers}
            draft={draft}
            onField={onField}
            onMinSec={onMinSec}
            onDelete={handleDeletePlayer}
            onAdd={() => openAdd('RIVAL')}
          />

          <StatsTable
            title={`Visitante · ${selected.versusName ?? 'sin definir'}`}
            accent="warning"
            players={versusPlayers}
            draft={draft}
            onField={onField}
            onMinSec={onMinSec}
            onDelete={handleDeletePlayer}
            onAdd={() => openAdd('VERSUS')}
          />
        </>
      )}

{tab === 'aggregates' && (
  <Card>
    <CardBody>
      {/* Selector Totales / Por partido */}
      <div className="flex items-center justify-end gap-2 mb-4">
        <label className="text-xs text-text-muted font-medium whitespace-nowrap">
          {t('viewMode')}:
        </label>
        <select
          value={viewMode}
          onChange={(e) => setViewMode(e.target.value as 'total' | 'perMatch')}
          className="px-2 py-1 text-xs bg-surface-elevated border border-border-subtle text-text-primary rounded"
        >
          <option value="total">{t('viewModeTotal')}</option>
          <option value="perMatch">{t('viewModePerMatch')}</option>
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
        <MultiSelectFilter
          label="Equipo"
          options={rivalOptions}
          value={filters.rivalNames}
          onChange={(v) => setFilters((f) => ({ ...f, rivalNames: v }))}
        />
        <MultiSelectFilter
          label="Jugador"
          options={playerOptions}
          value={filters.playerKeys}
          onChange={(v) => setFilters((f) => ({ ...f, playerKeys: v }))}
        />
        <MultiSelectFilter
          label="Partidos"
          options={versusOptions}
          value={filters.versusNames}
          onChange={(v) => setFilters((f) => ({ ...f, versusNames: v }))}
        />
        <MultiSelectFilter
          label="Categoría"
          options={categoryOptions}
          value={filters.categories}
          onChange={(v) => setFilters((f) => ({ ...f, categories: v }))}
        />
      </div>

      <div className="flex justify-end mb-4">
        <button
          onClick={() =>
            setFilters({
              rivalNames: null,
              versusNames: null,
              categories: null,
              playerKeys: null,
            })
          }
          className="text-xs font-bold text-brand-primary hover:underline"
        >
          Restablecer todos los filtros
        </button>
      </div>

      {noSelection ? (
        <p className="text-text-muted text-center py-8">
          Hay un filtro sin ninguna selección. Elige al menos un valor o pulsa
          «Restablecer todos los filtros».
        </p>
      ) : aggRows.length === 0 ? (
        <p className="text-text-muted text-center py-8">No hay datos para estos filtros.</p>
      ) : (
        <div className="overflow-x-auto scrollbar-menu">
          <table className="w-full min-w-max text-xs">
<thead className="bg-surface-elevated">
  <tr>
    <SortableTh
      label="Jugador"
      sortKey="PLAYER"
      activeKey={aggSortKey}
      direction={aggDirection}
      onSort={toggleAggSort}
      align="left"
      sticky
      className="font-bold"
    />
    <SortableTh
      label="Equipo"
      sortKey="TEAM"
      activeKey={aggSortKey}
      direction={aggDirection}
      onSort={toggleAggSort}
      className="font-bold"
    />
    <SortableTh
      label="PJ"
      sortKey="GP"
      activeKey={aggSortKey}
      direction={aggDirection}
      onSort={toggleAggSort}
      className="font-bold"
    />
    {COLUMNS.filter((c) => c !== 'PLAYER').map((c) => (
      <SortableTh
        key={c}
        label={COL_LABEL[c] ?? c}
        sortKey={c}
        activeKey={aggSortKey}
        direction={aggDirection}
        onSort={toggleAggSort}
        className="font-bold"
      />
    ))}
  </tr>
</thead>
            <tbody className="divide-y divide-border-subtle">
{sortedAggRows.map(({ a, sum, avg, derSum, derAvg }) => (
  <tr
    key={`${a.teamName}-${a.number}-${a.name ?? ''}`}
    className="transition hover:bg-surface-elevated"
  >
    <td className="sticky left-0 z-10 whitespace-nowrap bg-bg-base px-2 py-2 font-medium text-text-primary">
      <span className="mr-1 text-text-muted">
        #{Array.isArray(a.numbers) ? a.numbers.join(',#') : a.number}
      </span>
      {a.name || 'Sin nombre'}
    </td>
    <td className="whitespace-nowrap px-2 py-2 text-center text-text-secondary">
      {a.teamName}
    </td>
    <td className="px-2 py-2 text-center tabular-nums text-text-secondary">
      {a.games}
    </td>
    {COLUMNS.filter((c) => c !== 'PLAYER').map((c) => (
      <td
        key={c}
        className={`whitespace-nowrap px-2 py-2 text-center tabular-nums ${
          c === 'PTS' || c === 'VAL'
            ? 'font-bold text-text-primary'
            : 'text-text-secondary'
        }`}
      >
        {aggValue(c, viewMode, sum, avg, derSum, derAvg)}
      </td>
    ))}
  </tr>
))}
            </tbody>
            {aggTotals && (
              <tfoot className="border-t-2 border-brand-primary/30 bg-brand-primary/5">
                <tr className="font-bold">
                  <td className="sticky left-0 z-10 bg-surface-elevated px-2 py-2 text-[10px] uppercase tracking-wide text-brand-primary">
                    {viewMode === 'perMatch' ? 'Total · por partido' : 'Total'}
                  </td>
                  <td className="px-2 py-2 text-center text-[10px] uppercase text-text-muted">
                    Equipo
                  </td>
                  <td className="px-2 py-2 text-center text-text-primary">
                    {viewMode === 'perMatch' ? '—' : aggTotals.teamGames}
                  </td>
                  {COLUMNS.filter((c) => c !== 'PLAYER').map((c) => (
                    <td key={c} className="whitespace-nowrap px-2 py-2 text-center text-text-primary">
                      {aggValue(c, viewMode, aggTotals.sum, aggTotals.avg, aggTotals.derSum, aggTotals.derAvg)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </CardBody>
  </Card>
)}

      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Nueva sesión de scouting" size="md">
        <form onSubmit={handleCreate} className="space-y-4">
          <SessionFields
            value={form}
            onChange={setForm}
            categories={categories}
            known={known}
            versusOptions={versusOptions.map((o) => o.value).filter(Boolean)}
            seed={{
              rival: seedRival,
              versus: seedVersus,
              onRival: setSeedRival,
              onVersus: setSeedVersus,
            }}
          />
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreate(false)} className="flex-1">
              Cancelar
            </Button>
            <Button type="submit" loading={busy} disabled={busy} className="flex-1">
              Crear sesión
            </Button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={showEdit} onClose={() => setShowEdit(false)} title="Editar datos de la sesión" size="md">
        <form onSubmit={handleEdit} className="space-y-4">
          <SessionFields
            value={editForm}
            onChange={setEditForm}
            categories={categories}
            known={known}
            versusOptions={versusOptions.map((o) => o.value).filter(Boolean)}
          />
          <div className="flex gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowEdit(false)} className="flex-1">
              Cancelar
            </Button>
            <Button type="submit" loading={busy} disabled={busy} className="flex-1">
              Guardar cambios
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showAdd}
        onClose={() => setShowAdd(false)}
        title={addSide === 'RIVAL' ? 'Añadir jugadores del equipo local' : 'Añadir jugadores del equipo visitante'}
        size="md"
      >
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <label className="text-sm text-text-primary">¿Cuántos jugadores?</label>
            <input
              type="number"
              min={1}
              max={30}
              value={addCount}
              onChange={(e) => {
                const n = Number(e.target.value)
                if (Number.isNaN(n)) return
                setAddCount(Math.max(1, Math.min(30, n)))
              }}
              className="w-20 px-2 py-1 text-sm bg-surface border border-border-subtle text-text-primary rounded text-center"
            />
          </div>
          <div className="max-h-96 overflow-y-auto scrollbar-menu space-y-1">
            {addRows.map((r, idx) => (
              <div key={idx} className="flex gap-2 items-center">
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={r.number}
                  onChange={(e) =>
                    setAddRows((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, number: Number(e.target.value) } : p)),
                    )
                  }
                  className="w-16 px-2 py-1 text-sm bg-surface border border-border-subtle text-text-primary rounded text-center"
                />
                <input
                  type="text"
                  value={r.name}
                  onChange={(e) =>
                    setAddRows((prev) =>
                      prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p)),
                    )
                  }
                  placeholder="Nombre del jugador"
                  className="flex-1 px-2 py-1 text-sm bg-surface border border-border-subtle text-text-primary rounded"
                />
              </div>
            ))}
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="secondary" onClick={() => setShowAdd(false)} className="flex-1" disabled={busy}>
              Cancelar
            </Button>
            <Button onClick={handleAddPlayers} loading={busy} disabled={busy} className="flex-1">
              Añadir {addRows.length}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showRosters}
        onClose={() => {
          setShowRosters(false)
          setSelectedRoster(null)
          setRosterPlayers([])
        }}
        title="Equipos conocidos"
        size="lg"
      >
        {!selectedRoster ? (
          <div className="space-y-4">
            <p className="text-sm text-text-muted">
              Selecciona un equipo para editar su plantilla de jugadores.
            </p>
            {rosters.length === 0 ? (
              <p className="text-center py-8 text-text-muted">
                No hay plantillas guardadas. Crea una sesión con jugadores para empezar.
              </p>
            ) : (
              <div className="space-y-2">
                {rosters.map((r) => (
                  <div
                    key={`${r.opponentName}-${r.side}`}
                    className="flex justify-between items-center gap-3 p-3 bg-surface-elevated rounded-lg border border-border-subtle"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-text-primary truncate">
                        {r.opponentName}
                        <span
                          className={`ml-2 text-xs px-2 py-0.5 rounded-full ${
                            r.side === 'RIVAL'
                              ? 'bg-brand-primary/10 text-brand-primary'
                              : 'bg-warning/10 text-warning'
                          }`}
                        >
                          {r.side === 'RIVAL' ? 'Rival' : 'Contrincante'}
                        </span>
                      </p>
                      <p className="text-xs text-text-muted mt-0.5">{r.players.length} jugadores</p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" variant="secondary" onClick={() => openRoster(r)}>
                        ✏️ Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => handleDeleteRoster(r.opponentName, r.side)}
                      >
                        🗑
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-lg font-semibold text-text-primary">{selectedRoster.opponentName}</h3>
                <p className="text-sm text-text-muted">{selectedRoster.players.length} jugadores</p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setSelectedRoster(null)}>
                ← Volver
              </Button>
            </div>

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {rosterPlayers.map((p, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={p.number}
                    onChange={(e) => updateRosterPlayer(idx, 'number', Number(e.target.value))}
                    className="w-20 px-2 py-1.5 text-sm bg-surface border border-border-subtle text-text-primary rounded text-center"
                    placeholder="#"
                  />
                  <input
                    type="text"
                    value={p.name}
                    onChange={(e) => updateRosterPlayer(idx, 'name', e.target.value)}
                    placeholder="Nombre del jugador"
                    className="flex-1 px-2 py-1.5 text-sm bg-surface border border-border-subtle text-text-primary rounded"
                  />
                  <button
                    onClick={() => removeRosterPlayer(idx)}
                    className="text-danger hover:text-danger/80 p-1.5"
                    title="Eliminar jugador"
                  >
                    🗑️
                  </button>
                </div>
              ))}
            </div>

            <Button size="sm" variant="secondary" onClick={addRosterPlayer} className="w-full">
              + Añadir jugador
            </Button>

            <div className="flex gap-3 pt-2">
              <Button
                variant="secondary"
                onClick={() => setSelectedRoster(null)}
                className="flex-1"
                disabled={busy}
              >
                Cancelar
              </Button>
              <Button onClick={handleSaveRoster} loading={busy} disabled={busy} className="flex-1">
                Guardar plantilla
              </Button>
            </div>
          </div>
        )}
      </Modal>
            {/* ✅ Modal de Importación por IA */}
      <RivalImageImportModal
        open={imageImportOpen}
        onClose={() => setImageImportOpen(false)}
        enabled={canUseImageImport}
        sessionId={selected?.id ?? ''}
        teamId={teamId}
        initialSide="RIVAL"
        opponentName={selected?.opponentName ?? undefined}
        existingBySide={{
          RIVAL: rivalPlayers.map((p) => p.number),
          VERSUS: versusPlayers.map((p) => p.number),
        }}
        onImported={handleImageImported}
        localTeamName={selected?.opponentName ?? undefined}
visitingTeamName={selected?.versusName ?? undefined}
      />
    </div>
  )
}
