'use client'
import { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from '@/navigation'
import { useTranslations } from 'next-intl'
import api from '@/lib/api'
import { Button, Card, CardBody, Input, Modal } from '@/components/ui'
import { getSportIcon } from '@/lib/sport'
import ColumnSettingsModal from '@/components/ColumnSettingsModal'
import StatsSaveBar from '@/components/StatsSaveBar'
import {
  useColumnPreferences,
  type ColumnDef,
} from '@/lib/hooks/useColumnPreferences'
import {
  SESSION_SUMMARY_COLUMNS,
  filterColumnsForRival,
  type BasketballColumnDef,
} from '@/lib/stats/basketballColumns'
import {
  computeValuationFromBreakdown,
  fmtPlusMinus,
  plusMinusColor,
  valuationColor,
} from '@/lib/stats/valuation'
import { statDerived } from '@/lib/stats/statsDraft'
import { useStatsDraft } from '@/lib/stats/useStatsDraft'
import CustomLiveSessionView from './CustomLiveSessionView'

interface SessionPlayerStats {
  id: string
  userId: string
  user: { id: string; name: string; lastName: string; isGhost?: boolean }
  minutes: number | null
  seconds: number | null
  points: number
  rebounds: number
  reboundsOff: number
  reboundsDef: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fouls: number
  blocksAgainst: number
  foulsDrawn: number
  plusMinus: number | null
  fieldGoalsMade: number
  fieldGoalsAttempted: number
  twoPointersMade: number
  twoPointersAttempted: number
  threePointersMade: number
  threePointersAttempted: number
  freeThrowsMade: number
  freeThrowsAttempted: number
}

interface OpponentPlayerRow {
  id: string
  userId: string | null
  number: number
  name: string | null
  position: string | null
  stats: {
    minutes: number | null
    seconds: number | null
    points: number
    rebounds: number
    reboundsOff: number
    reboundsDef: number
    assists: number
    steals: number
    blocks: number
    turnovers: number
    fouls: number
    blocksAgainst: number
    foulsDrawn: number
    plusMinus: number | null
    twoPointersMade: number
    twoPointersAttempted: number
    fieldGoalsMade: number
    fieldGoalsAttempted: number
    threePointersMade: number
    threePointersAttempted: number
    freeThrowsMade: number
    freeThrowsAttempted: number
  } | null
}

interface StatSessionDetail {
  id: string
  teamId: string
  matchId: string | null
  type: 'MATCH_LINKED' | 'COMPETITION' | 'FRIENDLY' | 'TRAINING' | 'OTHER'
  label: string
  statDate: string
  opponent: string | null
  teamScore: number | null
  opponentScore: number | null
  closedAt: string | null
  includeInTeamStats: boolean
  isCustom: boolean 
  match: {
    id: string
    opponent: string
    date: string
    teamScore: number | null
    opponentScore: number | null
  } | null
  playerStats: SessionPlayerStats[]
  opponents: OpponentPlayerRow[]
}

interface Props {
  sessionId: string
  canEdit: boolean
  canCreate: boolean
  onDeleted: () => void
}

interface NewOpponentRow {
  number: number
  name: string
  position: string
}

const MAX_OPPONENTS = 15

// ─────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────
function fmtMinutes(
  minutes: number | null | undefined,
  seconds: number | null | undefined,
): string {
  if (minutes == null && seconds == null) return '—'
  const m = minutes ?? 0
  const s = seconds ?? 0
  return `${m}:${String(s).padStart(2, '0')}`
}

function parseMmSs(input: string): { minutes: number; seconds: number } {
  const s = (input ?? '').trim()
  if (!s) return { minutes: 0, seconds: 0 }
  if (!s.includes(':')) {
    const m = Number(s)
    if (Number.isNaN(m)) return { minutes: 0, seconds: 0 }
    return { minutes: Math.max(0, Math.floor(m)), seconds: 0 }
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

const pct = (made: number, att: number) =>
  att > 0 ? Math.round((made / att) * 1000) / 10 : 0

// ─────────────────────────────────────────────────────────────
// EDITABLE INPUT — spinners nativos ocultos, stepper externo (▲/▼)
// ─────────────────────────────────────────────────────────────
function EditableInput({
  value,
  onSave,
  className,
  min,
  max,
  step = 1,
  isNumber = true,
  showStepper,
  disabled = false,
}: {
  value: number | string | null | undefined
  onSave: (val: string) => void
  className?: string
  min?: number
  max?: number
  step?: number
  isNumber?: boolean
  showStepper?: boolean
  disabled?: boolean
}) {
  const baseline = value === 0 ? '' : value?.toString() ?? ''
  const [localVal, setLocalVal] = useState(baseline)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setLocalVal(value === 0 ? '' : value?.toString() ?? '')
  }, [value])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (inputRef.current && !inputRef.current.contains(e.target as Node)) {
        inputRef.current.blur()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const withStepper = (showStepper ?? isNumber) && !disabled

  const commit = (raw: string) => {
    if (disabled) return
    if (raw === baseline) return
    onSave(raw)
  }

  const bump = (delta: number) => {
    if (disabled) return
    const parsed = Number(localVal)
    const base = localVal === '' || Number.isNaN(parsed) ? 0 : parsed
    let next = base + delta
    if (min !== undefined) next = Math.max(min, next)
    if (max !== undefined) next = Math.min(max, next)
    const asStr = next === 0 ? '' : String(next)
    setLocalVal(asStr)
    commit(asStr)
  }

  const inputEl = (
    <input
      ref={inputRef}
      type={isNumber ? 'number' : 'text'}
      inputMode={isNumber ? 'numeric' : 'text'}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      value={localVal}
      onChange={(e) => setLocalVal(e.target.value)}
      onBlur={() => commit(localVal)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur()
          return
        }
        if (isNumber && e.key === 'ArrowUp') {
          e.preventDefault()
          bump(step)
        }
        if (isNumber && e.key === 'ArrowDown') {
          e.preventDefault()
          bump(-step)
        }
      }}
      placeholder="0"
      className={`${
        isNumber ? 'w-12' : 'w-16'
      } shrink-0 text-center text-sm tabular-nums bg-surface border border-border-subtle text-text-primary rounded-md px-1.5 py-1.5 focus:border-brand-primary focus:ring-1 focus:ring-brand-primary focus:outline-none transition disabled:opacity-50 disabled:bg-surface-elevated disabled:cursor-not-allowed [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
        className ?? ''
      }`}
    />
  )

  if (!withStepper) return inputEl

  const stepBtn =
    'w-5 min-h-[14px] flex-1 flex items-center justify-center text-[9px] leading-none text-text-muted bg-surface-elevated border border-border-subtle hover:bg-brand-primary/15 hover:text-brand-primary hover:border-brand-primary/40 active:bg-brand-primary/25 transition select-none'

  return (
    <div className="inline-flex items-stretch gap-1">
      {inputEl}
      <div className="flex flex-col gap-0.5 self-stretch">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Incrementar"
          title="Incrementar"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => bump(step)}
          className={`${stepBtn} rounded-t`}
        >
          ▲
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Decrementar"
          title="Decrementar"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => bump(-step)}
          className={`${stepBtn} rounded-b`}
        >
          ▼
        </button>
      </div>
    </div>
  )
}

function GearButton({
  onClick,
  title,
}: {
  onClick: () => void
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-text-muted hover:text-brand-primary transition p-1 rounded hover:bg-surface-elevated"
      title={title}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z" />
        <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
        <path d="M12 2v2" />
        <path d="M12 22v-2" />
        <path d="m17 20.66-1-1.73" />
        <path d="M11 10.27 7 3.34" />
        <path d="m20.66 17-1.73-1" />
        <path d="m3.34 7 1.73 1" />
        <path d="M14 12h8" />
        <path d="M2 12h2" />
        <path d="m20.66 7-1.73 1" />
        <path d="m3.34 17 1.73-1" />
        <path d="m17 3.34-1 1.73" />
        <path d="m11 13.73-4 6.93" />
      </svg>
    </button>
  )
}

// ─────────────────────────────────────────────────────────────
// COMPONENTE PRINCIPAL
// ─────────────────────────────────────────────────────────────
export default function StatSessionView({
  sessionId,
  canEdit,
  canCreate,
  onDeleted,
}: Props) {
  const t = useTranslations('Stats')
  const tStats = useTranslations('Stats')
  const router = useRouter()
  const canManage = canEdit || canCreate

  const [session, setSession] = useState<StatSessionDetail | null>(null)
  const isCustomSession = session?.isCustom === true
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingPlayer, setSavingPlayer] = useState<string | null>(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [candidates, setCandidates] = useState<any[]>([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([])
  const [updatingFlag, setUpdatingFlag] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [closing, setClosing] = useState(false)
  const [editLabel, setEditLabel] = useState('')
  const [editDate, setEditDate] = useState('')
  const [isSavingHeader, setIsSavingHeader] = useState(false)
  const [showColumnSettings, setShowColumnSettings] = useState(false)
  const [showColumnSettingsOpponent, setShowColumnSettingsOpponent] =
    useState(false)

  // Rivales
  const [opponents, setOpponents] = useState<OpponentPlayerRow[]>([])
  const [showAddOpponentModal, setShowAddOpponentModal] = useState(false)
  const [newOpponents, setNewOpponents] = useState<NewOpponentRow[]>([])
  const [newOpponentsCount, setNewOpponentsCount] = useState(12)
  const [savingNewOpponents, setSavingNewOpponents] = useState(false)

  // ── CONFIGURACIÓN DE COLUMNAS ──
  const isTraining = session?.type === 'TRAINING'

  const visibleColumns = useMemo(() => {
    let cols = SESSION_SUMMARY_COLUMNS
    if (isTraining) cols = cols.filter((c) => c.key !== 'PLUS_MINUS')
    return cols
  }, [isTraining])

  const availableColumns: ColumnDef[] = useMemo(() => {
    return visibleColumns.map((c) => ({
      key: c.key,
      label: c.labelKey.startsWith('Stats.')
        ? tStats(c.labelKey.replace('Stats.', ''))
        : c.labelKey,
      isRequired: c.required === true,
    }))
  }, [visibleColumns, tStats])

  const { hiddenColumns, toggleColumn, resetColumns, isVisible } =
    useColumnPreferences(`stat-session-${sessionId}-players`, availableColumns)

  const visibleCols = useMemo(
    () => visibleColumns.filter((c) => isVisible(c.key)),
    [visibleColumns, isVisible],
  )

  const opponentColumnsDef: ColumnDef[] = useMemo(() => {
    return filterColumnsForRival(visibleColumns).map((c) => ({
      key: c.key,
      label: c.labelKey.startsWith('Stats.')
        ? tStats(c.labelKey.replace('Stats.', ''))
        : c.labelKey,
      isRequired: c.required === true,
    }))
  }, [visibleColumns, tStats])

  const {
    hiddenColumns: hiddenOpponentColumns,
    toggleColumn: toggleOpponentColumn,
    resetColumns: resetOpponentColumns,
    isVisible: isOpponentVisible,
  } = useColumnPreferences(
    `stat-session-${sessionId}-opponents`,
    opponentColumnsDef,
  )

  const visibleOpponentCols = useMemo(
    () =>
      filterColumnsForRival(visibleColumns).filter((c) =>
        isOpponentVisible(c.key),
      ),
    [visibleColumns, isOpponentVisible],
  )

  // ── CARGA ──
  // Los rivales se piden al endpoint dedicado (el mismo que usa la vista
  // en vivo). `getOne` no siempre incluye `opponents`.
  const loadOpponents = async () => {
    try {
      const { data } = await api.get(`/stat-sessions/${sessionId}/opponents`)
      setOpponents(Array.isArray(data) ? data : [])
    } catch {
      try {
        const { data } = await api.get(`/stat-sessions/${sessionId}`)
        setOpponents(data.opponents ?? [])
      } catch {
        setOpponents([])
      }
    }
  }

  const load = async () => {
    if (!session) setLoading(true)
    setError(null)
    try {
      const { data } = await api.get(`/stat-sessions/${sessionId}`)
      setSession(data)
      setEditLabel(data.label)
      setEditDate(new Date(data.statDate).toISOString().slice(0, 10))
      await loadOpponents()
    } catch (err: any) {
      setError(err.response?.data?.message || t('sessionErrorLoad'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  // ── BORRADOR LOCAL ──
  // Una sola fuente de verdad para las dos tablas. Los ids van prefijados:
  //   p:<userId>  → jugador del equipo
  //   o:<id>      → jugador rival
  const {
    drafts,
    setField,
    setPatch,
    dirtyCount,
    saving,
    progress,
    error: draftError,
    saveAll,
    discard,
    guard,
  } = useStatsDraft({
    locked: !canManage,
    save: async (rowId, payload) => {
      if (rowId.startsWith('p:')) {
        await api.patch(
          `/stat-sessions/${sessionId}/players/${rowId.slice(2)}`,
          payload,
        )
      } else {
        await api.patch(
          `/stat-sessions/${sessionId}/opponents/${rowId.slice(2)}`,
          payload,
        )
      }
    },
    label: (rowId) => {
      if (rowId.startsWith('p:')) {
        const p = session?.playerStats.find((x) => x.userId === rowId.slice(2))
        return p ? `${p.user.name} ${p.user.lastName}` : rowId.slice(2)
      }
      const op = opponents.find((o) => o.id === rowId.slice(2))
      return op ? `Rival #${op.number}${op.name ? ` ${op.name}` : ''}` : 'Rival'
    },
    onSaved: () => {
      void load()
    },
    messages: {
      discard: (n) => t('save.discardConfirm', { n }),
      guard: (n) => t('save.unsavedGuard', { n }),
    },
  })

  // ── FILAS QUE SE PINTAN = servidor + borrador encima ──
  const players: SessionPlayerStats[] = useMemo(() => {
    if (!session) return []
    return session.playerStats.map((p) => {
      const d = drafts[`p:${p.userId}`]
      return d ? { ...p, ...d, ...statDerived(d) } : p
    })
  }, [session, drafts])

  const displayOpponents: OpponentPlayerRow[] = useMemo(
    () =>
      opponents.map((op) => {
        const d = drafts[`o:${op.id}`]
        if (!d) return op
        return { ...op, stats: { ...d, ...statDerived(d) } }
      }),
    [opponents, drafts],
  )

  // ── ESCRITURA EN EL BORRADOR (sin red) ──
  const savePlayerField = (userId: string, field: string, rawValue: string) => {
    const value = rawValue === '' ? 0 : Number(rawValue)
    if (Number.isNaN(value)) return
    const source = session?.playerStats.find((x) => x.userId === userId)
    setField(`p:${userId}`, source, field, value)
  }

  const savePlayerMinSec = (
    userId: string,
    minutes: number,
    seconds: number,
  ) => {
    const source = session?.playerStats.find((x) => x.userId === userId)
    setPatch(`p:${userId}`, source, { minutes, seconds })
  }

  const saveOpponentField = (
    opponentId: string,
    field: string,
    rawValue: string,
  ) => {
    const value = rawValue === '' ? 0 : Number(rawValue)
    if (Number.isNaN(value)) return
    const source = opponents.find((o) => o.id === opponentId)?.stats
    setField(`o:${opponentId}`, source, field, value)
  }

  const saveOpponentMinSec = (
    opponentId: string,
    minutes: number,
    seconds: number,
  ) => {
    const source = opponents.find((o) => o.id === opponentId)?.stats
    setPatch(`o:${opponentId}`, source, { minutes, seconds })
  }

  // ── ACCIONES QUE RECARGAN DEL SERVIDOR (protegidas por guard) ──
  const removePlayer = async (userId: string, name: string) => {
    if (!canManage) return
    if (!guard()) return
    if (!confirm(t('sessionRemovePlayerConfirm', { name }))) return
    try {
      await api.delete(`/stat-sessions/${sessionId}/players/${userId}`)
      await load()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionDeleteError'))
    }
  }

  const openAddModal = async () => {
    setShowAddModal(true)
    setSelectedCandidates([])
    setLoadingCandidates(true)
    try {
      const { data } = await api.get(`/stat-sessions/${sessionId}/candidates`)
      setCandidates(data)
    } catch {
      setCandidates([])
    } finally {
      setLoadingCandidates(false)
    }
  }

  const addSelectedCandidates = async () => {
    if (selectedCandidates.length === 0) return
    if (!guard()) return
    setSavingPlayer('adding')
    try {
      for (const uid of selectedCandidates) {
        await api.post(`/stat-sessions/${sessionId}/players/${uid}`, {})
      }
      setShowAddModal(false)
      setSelectedCandidates([])
      await load()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionAddPlayersError'))
    } finally {
      setSavingPlayer(null)
    }
  }

  const deleteSession = async () => {
    if (!canManage) return
    if (!guard()) return
    if (!confirm(t('sessionDeleteConfirm'))) return
    try {
      await api.delete(`/stat-sessions/${sessionId}`)
      onDeleted()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionDeleteError'))
    }
  }

  const saveHeader = async () => {
    if (!canManage || !session) return
    if (!editLabel.trim() || !editDate) return
    setIsSavingHeader(true)
    try {
      await api.patch(`/stat-sessions/${session.id}`, {
        label: editLabel.trim(),
        statDate: editDate,
      })
      setSession((s) =>
        s
          ? {
              ...s,
              label: editLabel.trim(),
              statDate: new Date(editDate).toISOString(),
            }
          : s,
      )
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionSaveError'))
    } finally {
      setIsSavingHeader(false)
    }
  }

  const toggleIncludeInStats = async () => {
    if (!canManage || !session) return
    setUpdatingFlag(true)
    try {
      const nextVal = !session.includeInTeamStats
      await api.patch(`/stat-sessions/${session.id}`, {
        includeInTeamStats: nextVal,
      })
      setSession((s) => (s ? { ...s, includeInTeamStats: nextVal } : s))
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionSaveError'))
    } finally {
      setUpdatingFlag(false)
    }
  }

  const reopenSession = async () => {
    if (!canManage || !session) return
    if (!guard()) return
    if (!confirm(t('reopenSessionConfirm'))) return
    setReopening(true)
    try {
      await api.patch(`/stat-sessions/${session.id}`, { reopen: true })
      await load()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionSaveError'))
    } finally {
      setReopening(false)
    }
  }

  const closeSession = async () => {
    if (!canManage || !session) return
    if (!guard()) return
    if (!confirm(t('closeSessionConfirm'))) return
    setClosing(true)
    try {
      await api.patch(`/stat-sessions/${session.id}`, {
        reopen: false,
        closedAt: new Date().toISOString(),
      })
      await load()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionSaveError'))
    } finally {
      setClosing(false)
    }
  }

  // ── RIVALES ──
  const handleSaveNewOpponents = async () => {
    if (!canManage) return
    const valid = newOpponents.filter((o) => o.number > 0)
    if (valid.length === 0) {
      alert(t('sessionOpponentsNeedOne'))
      return
    }
    if (!guard()) return
    setSavingNewOpponents(true)
    try {
      await api.post(`/stat-sessions/${sessionId}/opponents`, {
        players: valid.map((o) => ({
          number: o.number,
          name: o.name || undefined,
          position: o.position || undefined,
        })),
      })
      setShowAddOpponentModal(false)
      setNewOpponents([])
      setNewOpponentsCount(12)
      await loadOpponents()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionOpponentsAddError'))
    } finally {
      setSavingNewOpponents(false)
    }
  }

  const removeOpponent = async (op: OpponentPlayerRow) => {
    if (!canManage) return
    if (!guard()) return
    const name = op.name ?? `#${op.number}`
    if (!confirm(t('sessionOpponentsRemoveConfirm', { name }))) return
    try {
      await api.delete(`/stat-sessions/${sessionId}/opponents/${op.id}`)
      await loadOpponents()
    } catch (err: any) {
      alert(err.response?.data?.message || t('sessionOpponentsRemoveError'))
    }
  }

  // ── RENDER HELPERS ──
  const renderHeader = (col: BasketballColumnDef) => {
    const label = col.labelKey.startsWith('Stats.')
      ? tStats(col.labelKey.replace('Stats.', ''))
      : col.labelKey
    return (
      <th
        key={col.key}
        className="px-1 py-2 text-center text-[10px] font-medium text-text-muted uppercase whitespace-nowrap"
      >
        {label}
      </th>
    )
  }

  const renderPlayerCell = (col: BasketballColumnDef, p: SessionPlayerStats) => {
    const localFgm = p.twoPointersMade + p.threePointersMade
    const localFga = p.twoPointersAttempted + p.threePointersAttempted
    const localPoints =
      p.twoPointersMade * 2 + p.threePointersMade * 3 + p.freeThrowsMade
    const localRebTotal = (p.reboundsOff ?? 0) + (p.reboundsDef ?? 0)
    const localVal = computeValuationFromBreakdown({
      points: localPoints,
      rebounds: localRebTotal,
      assists: p.assists,
      steals: p.steals,
      blocks: p.blocks,
      foulsDrawn: p.foulsDrawn,
      twoPointersMade: p.twoPointersMade,
      twoPointersAttempted: p.twoPointersAttempted,
      threePointersMade: p.threePointersMade,
      threePointersAttempted: p.threePointersAttempted,
      freeThrowsMade: p.freeThrowsMade,
      freeThrowsAttempted: p.freeThrowsAttempted,
      turnovers: p.turnovers,
      blocksAgainst: p.blocksAgainst,
      fouls: p.fouls,
    })

    const num = (field: string, value: number | null | undefined, min?: number) => (
      <td key={col.key} className="px-1 py-1">
        <EditableInput
          value={value}
          onSave={(val) => savePlayerField(p.userId, field, val)}
          min={min}
          disabled={!canManage}
        />
      </td>
    )

    const pair = (
      madeField: string,
      attField: string,
      made: number,
      att: number,
    ) => (
      <td key={col.key} className="px-1 py-1">
        <div className="flex items-center gap-0.5 justify-center">
          <EditableInput
            value={made}
            onSave={(val) => savePlayerField(p.userId, madeField, val)}
            min={0}
            disabled={!canManage}
          />
          <span className="text-text-muted text-[10px]">/</span>
          <EditableInput
            value={att}
            onSave={(val) => savePlayerField(p.userId, attField, val)}
            min={0}
            disabled={!canManage}
          />
        </div>
      </td>
    )

    switch (col.key) {
      case 'MIN':
        return (
          <td key={col.key} className="px-1 py-1">
            <EditableInput
              value={fmtMinutes(p.minutes, p.seconds)}
              onSave={(val) => {
                const parsed = parseMmSs(val)
                savePlayerMinSec(p.userId, parsed.minutes, parsed.seconds)
              }}
              isNumber={false}
              disabled={!canManage}
            />
          </td>
        )
      case 'PTS':
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center font-bold text-brand-primary text-sm"
          >
            {localPoints}
          </td>
        )
      case 'TWO_P':
        return pair(
          'twoPointersMade',
          'twoPointersAttempted',
          p.twoPointersMade,
          p.twoPointersAttempted,
        )
      case 'THREE_P':
        return pair(
          'threePointersMade',
          'threePointersAttempted',
          p.threePointersMade,
          p.threePointersAttempted,
        )
      case 'FT':
        return pair(
          'freeThrowsMade',
          'freeThrowsAttempted',
          p.freeThrowsMade,
          p.freeThrowsAttempted,
        )
      case 'TC':
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center text-text-secondary whitespace-nowrap"
          >
            {localFgm}/{localFga} ({pct(localFgm, localFga)}%)
          </td>
        )
      case 'REB_DEF':
        return num('reboundsDef', p.reboundsDef, 0)
      case 'REB_OFF':
        return num('reboundsOff', p.reboundsOff, 0)
      case 'REB_TOTAL':
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center text-text-primary font-semibold"
          >
            {localRebTotal}
          </td>
        )
      case 'AST':
        return num('assists', p.assists, 0)
      case 'STL':
        return num('steals', p.steals, 0)
      case 'TO':
        return num('turnovers', p.turnovers, 0)
      case 'BLK':
        return num('blocks', p.blocks, 0)
      case 'BLK_AGAINST':
        return num('blocksAgainst', p.blocksAgainst, 0)
      case 'FOULS':
        return num('fouls', p.fouls, 0)
      case 'FOULS_DRAWN':
        return num('foulsDrawn', p.foulsDrawn, 0)
      case 'VAL':
        return (
          <td
            key={col.key}
            className={`px-2 py-1.5 text-center font-semibold ${valuationColor(
              localVal,
            )}`}
          >
            {localVal}
          </td>
        )
      case 'PLUS_MINUS':
        return num('plusMinus', p.plusMinus)
      default:
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center text-text-muted"
          >
            —
          </td>
        )
    }
  }

  const renderOpponentCell = (
    col: BasketballColumnDef,
    op: OpponentPlayerRow,
  ) => {
    const s = op.stats
    const dash = !s
    const v = (n: number | null | undefined) => (dash ? '—' : n ?? '—')

    const p2m = s?.twoPointersMade ?? 0
    const p2a = s?.twoPointersAttempted ?? 0
    const p3m = s?.threePointersMade ?? 0
    const p3a = s?.threePointersAttempted ?? 0
    const ftm = s?.freeThrowsMade ?? 0
    const fta = s?.freeThrowsAttempted ?? 0

    const localFgm = p2m + p3m
    const localFga = p2a + p3a
    const localPoints = 2 * p2m + 3 * p3m + ftm
    const localRebTotal = (s?.reboundsOff ?? 0) + (s?.reboundsDef ?? 0)
    const localVal = computeValuationFromBreakdown({
      points: localPoints,
      rebounds: localRebTotal,
      assists: s?.assists ?? 0,
      steals: s?.steals ?? 0,
      blocks: s?.blocks ?? 0,
      foulsDrawn: s?.foulsDrawn ?? 0,
      twoPointersMade: p2m,
      twoPointersAttempted: p2a,
      threePointersMade: p3m,
      threePointersAttempted: p3a,
      freeThrowsMade: ftm,
      freeThrowsAttempted: fta,
      turnovers: s?.turnovers ?? 0,
      blocksAgainst: s?.blocksAgainst ?? 0,
      fouls: s?.fouls ?? 0,
    })

    const num = (field: string, value: number | null | undefined, min?: number) => (
      <td key={col.key} className="px-1 py-1">
        <EditableInput
          value={value}
          onSave={(val) => saveOpponentField(op.id, field, val)}
          min={min}
          disabled={!canManage}
        />
      </td>
    )

    const pair = (
      madeField: string,
      attField: string,
      made: number | null | undefined,
      att: number | null | undefined,
    ) => (
      <td key={col.key} className="px-1 py-1">
        <div className="flex items-center gap-0.5 justify-center">
          <EditableInput
            value={made}
            onSave={(val) => saveOpponentField(op.id, madeField, val)}
            min={0}
            disabled={!canManage}
          />
          <span className="text-text-muted text-[10px]">/</span>
          <EditableInput
            value={att}
            onSave={(val) => saveOpponentField(op.id, attField, val)}
            min={0}
            disabled={!canManage}
          />
        </div>
      </td>
    )

    switch (col.key) {
      case 'MIN':
        return (
          <td key={col.key} className="px-1 py-1">
            <EditableInput
              value={fmtMinutes(s?.minutes, s?.seconds)}
              onSave={(val) => {
                const parsed = parseMmSs(val)
                saveOpponentMinSec(op.id, parsed.minutes, parsed.seconds)
              }}
              isNumber={false}
              disabled={!canManage}
            />
          </td>
        )
      case 'PTS':
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center font-bold text-warning text-sm"
          >
            {localPoints}
          </td>
        )
      case 'TWO_P':
        return pair('twoPointersMade', 'twoPointersAttempted', p2m, p2a)
      case 'THREE_P':
        return pair('threePointersMade', 'threePointersAttempted', p3m, p3a)
      case 'FT':
        return pair('freeThrowsMade', 'freeThrowsAttempted', ftm, fta)
      case 'TC':
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center text-text-secondary whitespace-nowrap"
          >
            {localFgm}/{localFga} ({pct(localFgm, localFga)}%)
          </td>
        )
      case 'REB_DEF':
        return num('reboundsDef', s?.reboundsDef, 0)
      case 'REB_OFF':
        return num('reboundsOff', s?.reboundsOff, 0)
      case 'REB_TOTAL':
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center text-text-primary font-semibold"
          >
            {localRebTotal}
          </td>
        )
      case 'AST':
        return num('assists', s?.assists, 0)
      case 'STL':
        return num('steals', s?.steals, 0)
      case 'TO':
        return num('turnovers', s?.turnovers, 0)
      case 'BLK':
        return num('blocks', s?.blocks, 0)
      case 'BLK_AGAINST':
        return num('blocksAgainst', s?.blocksAgainst, 0)
      case 'FOULS':
        return num('fouls', s?.fouls, 0)
      case 'FOULS_DRAWN':
        return num('foulsDrawn', s?.foulsDrawn, 0)
      case 'VAL':
        return (
          <td
            key={col.key}
            className={`px-2 py-1.5 text-center font-semibold ${
              s ? valuationColor(localVal) : 'text-text-muted'
            }`}
          >
            {s ? localVal : '—'}
          </td>
        )
      case 'PLUS_MINUS':
        return num('plusMinus', s?.plusMinus)
      default:
        return (
          <td
            key={col.key}
            className="px-2 py-1.5 text-center text-text-muted"
          >
            {v(null)}
          </td>
        )
    }
  }
  // ── SESIÓN PERSONALIZADA → vista en vivo de 3 columnas ──
  if (isCustomSession) {
    return (
      <CustomLiveSessionView
        sessionId={sessionId}
        teamId={session.teamId}
        onDeleted={onDeleted}
      />
    )
  }
  // ── RENDER ──
  if (loading) {
    return (
      <Card>
        <CardBody>
          <div className="text-center py-8 text-text-muted">
            {t('sessionLoading')}
          </div>
        </CardBody>
      </Card>
    )
  }

  if (error || !session) {
    return (
      <Card>
        <CardBody>
          <div className="text-center py-8">
            <p className="text-danger mb-2">❌ {error}</p>
            <Button variant="secondary" size="sm" onClick={load}>
              {t('sessionRetry')}
            </Button>
          </div>
        </CardBody>
      </Card>
    )
  }

  const saveBar = (
    <StatsSaveBar
      dirtyCount={dirtyCount}
      saving={saving}
      progress={progress}
      error={draftError}
      onSave={saveAll}
      onDiscard={discard}
    />
  )

  return (
    <div className="space-y-4">
      {/* HEADER */}
      <Card>
        <CardBody>
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex-1 min-w-[200px]">
              <Input
                label={t('sessionLabel')}
                value={editLabel}
                onChange={(e) => setEditLabel(e.target.value)}
                disabled={!canManage}
              />
            </div>
            <div>
              <Input
                label={t('sessionDate')}
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                disabled={!canManage}
              />
            </div>
            {canManage && (
              <Button
                onClick={saveHeader}
                loading={isSavingHeader}
                disabled={
                  isSavingHeader ||
                  (editLabel === session.label &&
                    editDate ===
                      new Date(session.statDate).toISOString().slice(0, 10))
                }
                size="sm"
              >
                {t('sessionSaveChanges')}
              </Button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2 items-center">
            <span className="text-xs text-text-muted">
              {session.type === 'MATCH_LINKED'
                ? t('sessionLinkedToMatch', {
                    opponent: session.match?.opponent ?? '',
                  })
                : t('sessionTypeLabel', {
                    type: t(`sessionTypes.${session.type.toLowerCase()}`),
                  })}
            </span>
            {session.opponent && (
              <span className="text-xs text-text-muted">
                · {t('sessionOpponentLine', { opponent: session.opponent })}
              </span>
            )}
          </div>

          {session.type === 'TRAINING' && (
            <div className="mt-4 p-3 rounded-lg border border-border-subtle bg-surface-elevated flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-text-primary">
                  {t('includeInTeamStats')}
                </p>
                <p className="text-xs text-text-muted">
                  {t('includeInTeamStatsHint')}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={session.includeInTeamStats}
                  onChange={toggleIncludeInStats}
                  disabled={updatingFlag || !canManage}
                />
                <div className="w-11 h-6 bg-surface border border-border-subtle peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-text-muted after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-primary peer-checked:after:bg-bg-base"></div>
              </label>
            </div>
          )}

          {canManage && !session.closedAt && !isCustomSession && (
            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <Button
                onClick={() => {
                  if (!guard()) return
                  router.push(`/stat-sessions/${session.id}/live`)
                }}
                className="flex-1 !bg-danger hover:!bg-danger/90 !text-bg-base text-base py-3 font-semibold"
              >
                {t('sessionLiveButton')}
              </Button>
              <Button
                onClick={closeSession}
                loading={closing}
                variant="secondary"
                className="!text-warning !border-warning/30 hover:!bg-warning/10 py-3 font-semibold"
              >
                {t('closeSessionButton')}
              </Button>
            </div>
          )}

          {session.closedAt && (
            <div className="mt-4 p-3 rounded bg-warning/10 border border-warning/30 text-warning text-xs flex flex-col sm:flex-row items-center justify-between gap-3">
              <span>
                {t('sessionClosed', {
                  date: new Date(session.closedAt).toLocaleString(),
                })}
              </span>
              {canManage && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={reopenSession}
                  loading={reopening}
                >
                  {t('reopenSession')}
                </Button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {/* JUGADORES */}
      <Card>
        <CardBody>
          <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
            <h3 className="text-lg font-semibold text-text-primary">
              {t('playersTitle', { count: players.length })}
            </h3>
            <div className="flex flex-wrap gap-2 items-center">
              {canManage && saveBar}
              <GearButton
                onClick={() => setShowColumnSettings(true)}
                title="Configurar columnas"
              />
              {canManage && (
                <>
                  <Button size="sm" onClick={openAddModal}>
                    {t('sessionAddPlayer')}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={deleteSession}
                    className="!text-danger"
                  >
                    {t('sessionDeleteButton')}
                  </Button>
                </>
              )}
            </div>
          </div>

          {players.length === 0 ? (
            <p className="text-center py-6 text-text-muted">
              {t('sessionNoPlayers')}
            </p>
          ) : (
            <div className="overflow-x-auto scrollbar-menu">
              <table className="w-full min-w-max text-xs">
                <thead className="bg-surface-elevated">
                  <tr>
                    <th className="px-2 py-2 text-left text-[10px] font-medium text-text-muted uppercase sticky left-0 bg-surface-elevated z-10">
                      {tStats('metrics.player')}
                    </th>
                    {visibleCols
                      .filter((c) => c.key !== 'PLAYER')
                      .map((c) => renderHeader(c))}
                    <th className="px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {players.map((p) => (
                    <tr
                      key={p.userId}
                      className="hover:bg-surface-elevated group transition-colors"
                    >
                      <td className="px-2 py-1.5 font-medium text-text-primary whitespace-nowrap text-sm sticky left-0 bg-bg-base group-hover:bg-surface-elevated z-10 transition-colors">
                        {drafts[`p:${p.userId}`] && (
                          <span
                            className="inline-block w-1.5 h-1.5 rounded-full bg-warning mr-1.5 align-middle"
                            title="Sin guardar"
                          />
                        )}
                        {p.user.name} {p.user.lastName}
                      </td>
                      {visibleCols
                        .filter((c) => c.key !== 'PLAYER')
                        .map((c) => renderPlayerCell(c, p))}
                      <td className="px-1 py-1 text-center">
                        {canManage && (
                          <button
                            type="button"
                            onClick={() =>
                              removePlayer(
                                p.userId,
                                `${p.user.name} ${p.user.lastName}`,
                              )
                            }
                            className="text-danger/70 hover:text-danger transition opacity-0 group-hover:opacity-100 p-1"
                            title={t('sessionRemovePlayer')}
                          >
                            🗑️
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* RIVALES */}
      <Card>
        <CardBody>
          <div className="flex justify-between items-center mb-4 flex-wrap gap-2">
            <h3 className="text-lg font-semibold text-text-primary">
              {t('sessionOpponentsTitle', { count: displayOpponents.length })}
            </h3>
            <div className="flex flex-wrap gap-2 items-center">
              {canManage && saveBar}
              <GearButton
                onClick={() => setShowColumnSettingsOpponent(true)}
                title="Configurar columnas"
              />
              {canManage && displayOpponents.length < MAX_OPPONENTS && (
                <Button
                  size="sm"
                  onClick={() => setShowAddOpponentModal(true)}
                >
                  {t('sessionOpponentsAddButton')}
                </Button>
              )}
            </div>
          </div>

          {displayOpponents.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-text-muted mb-4">
                {t('sessionOpponentsEmpty')}
              </p>
              {canManage && (
                <Button
                  size="sm"
                  onClick={() => setShowAddOpponentModal(true)}
                >
                  {t('sessionOpponentsAddButton')}
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-menu">
              <table className="w-full min-w-max text-xs">
                <thead className="bg-surface-elevated">
                  <tr>
                    <th className="px-2 py-2 text-left text-[10px] font-medium text-text-muted uppercase">
                      {tStats('metrics.player')}
                    </th>
                    {visibleOpponentCols
                      .filter((c) => c.key !== 'PLAYER')
                      .map((c) => renderHeader(c))}
                    <th className="px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {displayOpponents.map((op) => (
                    <tr
                      key={op.id}
                      className="hover:bg-surface-elevated group transition-colors"
                    >
                      <td className="px-2 py-1.5 font-medium text-text-primary whitespace-nowrap text-sm">
                        {drafts[`o:${op.id}`] && (
                          <span
                            className="inline-block w-1.5 h-1.5 rounded-full bg-warning mr-1.5 align-middle"
                            title="Sin guardar"
                          />
                        )}
                        #{op.number} {op.name ?? ''}
                      </td>
                      {visibleOpponentCols
                        .filter((c) => c.key !== 'PLAYER')
                        .map((c) => renderOpponentCell(c, op))}
                      <td className="px-1 py-1 text-center">
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => removeOpponent(op)}
                            className="text-danger/70 hover:text-danger transition opacity-0 group-hover:opacity-100 p-1"
                            title={t('sessionOpponentsRemove')}
                          >
                            🗑️
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* MODAL AÑADIR JUGADORES */}
      <Modal
        isOpen={showAddModal}
        onClose={() => {
          setShowAddModal(false)
          setSelectedCandidates([])
        }}
        title={t('sessionAddPlayerModalTitle')}
        size="md"
      >
        <p className="text-xs text-text-muted mb-4">
          {t('sessionAddPlayerModalHint')}
        </p>
        {loadingCandidates ? (
          <div className="text-center py-8 text-text-muted">
            {t('sessionLoadingCandidates')}
          </div>
        ) : candidates.length === 0 ? (
          <p className="text-text-muted text-center py-8">
            {t('sessionNoCandidates')}
          </p>
        ) : (
          <>
            <div className="space-y-1 mb-4 max-h-80 overflow-y-auto scrollbar-menu">
              {candidates.map((player, index) => (
                <label
                  key={`${player.id}-${player.teamId || index}`}
                  className="flex items-center gap-3 p-2 rounded hover:bg-surface-elevated cursor-pointer transition"
                >
                  <input
                    type="checkbox"
                    checked={selectedCandidates.includes(player.id)}
                    onChange={(e) => {
                      if (e.target.checked)
                        setSelectedCandidates([...selectedCandidates, player.id])
                      else
                        setSelectedCandidates(
                          selectedCandidates.filter((id) => id !== player.id),
                        )
                    }}
                    className="w-4 h-4 accent-brand-primary"
                  />
                  {player.number != null && (
                    <span className="w-6 h-6 rounded-full bg-brand-primary text-bg-base flex items-center justify-center text-xs font-bold">
                      {player.number}
                    </span>
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-text-primary truncate">
                      {player.name} {player.lastName}
                    </p>
                    <p className="text-xs text-text-muted truncate">
                      {getSportIcon(player.team?.sport)} {player.team?.name} ·{' '}
                      {player.position || t('sessionNoPosition')}
                    </p>
                  </div>
                </label>
              ))}
            </div>
            <div className="flex gap-3">
              <Button
                variant="secondary"
                onClick={() => {
                  setShowAddModal(false)
                  setSelectedCandidates([])
                }}
                disabled={savingPlayer === 'adding'}
                className="flex-1"
              >
                {t('sessionCancel')}
              </Button>
              <Button
                onClick={addSelectedCandidates}
                disabled={
                  selectedCandidates.length === 0 || savingPlayer === 'adding'
                }
                loading={savingPlayer === 'adding'}
                className="flex-1"
              >
                {savingPlayer === 'adding'
                  ? t('sessionAdding')
                  : t('sessionAddN', { n: selectedCandidates.length })}
              </Button>
            </div>
          </>
        )}
      </Modal>

      {/* MODAL AÑADIR RIVALES */}
      <Modal
        isOpen={showAddOpponentModal}
        onClose={() => {
          setShowAddOpponentModal(false)
          setNewOpponents([])
          setNewOpponentsCount(12)
        }}
        title={t('sessionOpponentsAddTitle')}
        size="md"
      >
        <div className="space-y-3">
          <p className="text-xs text-text-muted">
            {t('sessionOpponentsAddHint', { max: MAX_OPPONENTS })}
          </p>
          <div className="flex items-center gap-3">
            <label className="text-sm text-text-primary">
              {t('sessionOpponentsHowMany')}
            </label>
            <input
              type="number"
              min={1}
              max={MAX_OPPONENTS}
              value={newOpponentsCount}
              onChange={(e) => {
                const raw = Number(e.target.value)
                if (Number.isNaN(raw)) return
                setNewOpponentsCount(
                  Math.max(1, Math.min(MAX_OPPONENTS, raw)),
                )
              }}
              className="w-20 px-2 py-1 text-sm bg-surface border border-border-subtle text-text-primary rounded text-center"
            />
          </div>
          <div className="max-h-96 overflow-y-auto scrollbar-menu space-y-1">
            {Array.from({ length: newOpponentsCount }).map((_, idx) => {
              const existing = newOpponents[idx]
              return (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="number"
                    min="0"
                    max="999"
                    value={existing?.number ?? idx + 1}
                    onChange={(e) =>
                      setNewOpponents((prev) => {
                        const next = [...prev]
                        next[idx] = {
                          ...(next[idx] || { number: 0, name: '', position: '' }),
                          number: Number(e.target.value),
                        }
                        return next
                      })
                    }
                    className="w-16 px-2 py-1 text-sm bg-surface border border-border-subtle rounded text-center"
                  />
                  <input
                    type="text"
                    value={existing?.name ?? ''}
                    onChange={(e) =>
                      setNewOpponents((prev) => {
                        const next = [...prev]
                        next[idx] = {
                          ...(next[idx] || {
                            number: idx + 1,
                            name: '',
                            position: '',
                          }),
                          name: e.target.value,
                        }
                        return next
                      })
                    }
                    placeholder={t('sessionOpponentsNamePlaceholder')}
                    className="flex-1 px-2 py-1 text-sm bg-surface border border-border-subtle rounded"
                  />
                  <input
                    type="text"
                    value={existing?.position ?? ''}
                    onChange={(e) =>
                      setNewOpponents((prev) => {
                        const next = [...prev]
                        next[idx] = {
                          ...(next[idx] || {
                            number: idx + 1,
                            name: '',
                            position: '',
                          }),
                          position: e.target.value,
                        }
                        return next
                      })
                    }
                    placeholder={t('sessionOpponentsPositionPlaceholder')}
                    className="w-20 px-2 py-1 text-sm bg-surface border border-border-subtle rounded"
                  />
                </div>
              )
            })}
          </div>
          <div className="flex gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setShowAddOpponentModal(false)
                setNewOpponents([])
                setNewOpponentsCount(12)
              }}
              disabled={savingNewOpponents}
              className="flex-1"
            >
              {t('sessionCancel')}
            </Button>
            <Button
              onClick={handleSaveNewOpponents}
              disabled={savingNewOpponents}
              loading={savingNewOpponents}
              className="flex-1"
            >
              {savingNewOpponents
                ? t('sessionOpponentsAdding')
                : t('sessionOpponentsSave', { n: newOpponentsCount })}
            </Button>
          </div>
        </div>
      </Modal>

      {/* MODAL CONFIGURAR COLUMNAS JUGADORES */}
      <ColumnSettingsModal
        isOpen={showColumnSettings}
        onClose={() => setShowColumnSettings(false)}
        columns={availableColumns}
        hiddenColumns={hiddenColumns}
        onToggle={toggleColumn}
        onReset={resetColumns}
        title="Configurar columnas de jugadores"
      />

      {/* MODAL CONFIGURAR COLUMNAS RIVALES */}
      <ColumnSettingsModal
        isOpen={showColumnSettingsOpponent}
        onClose={() => setShowColumnSettingsOpponent(false)}
        columns={opponentColumnsDef}
        hiddenColumns={hiddenOpponentColumns}
        onToggle={toggleOpponentColumn}
        onReset={resetOpponentColumns}
        title="Configurar columnas de rivales"
      />
    </div>
  )
}