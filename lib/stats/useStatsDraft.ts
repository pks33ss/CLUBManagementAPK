'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  applyStatField,
  applyStatPatch,
  draftFromStats,
  draftToPayload,
  type StatDraft,
  type StatPayload,
  type StatSource,
} from './statsDraft'

interface Options {
  /** Sin permiso de edición: no se escribe ni se guarda. */
  locked: boolean
  /** Persiste UNA fila. Lanza si falla. */
  save: (rowId: string, payload: StatPayload) => Promise<void>
  /** Nombre legible de la fila, para el mensaje de error. */
  label: (rowId: string) => string
  /** Se llama tras un guardado totalmente correcto. */
  onSaved?: () => void
  messages: {
    discard: (n: number) => string
    guard: (n: number) => string
  }
}

export function useStatsDraft(opts: Options) {
  const [drafts, setDrafts] = useState<Record<string, StatDraft>>({})
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [error, setError] = useState<string | null>(null)

  // Refs para que los handlers nunca lean estado obsoleto.
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts
  const optsRef = useRef(opts)
  optsRef.current = opts
  const savingRef = useRef(false)

  const dirtyIds = useMemo(() => Object.keys(drafts), [drafts])
  const dirtyCount = dirtyIds.length
  const hasDraft = dirtyCount > 0

  /**
   * Escribe un campo. El cálculo va DENTRO del setter funcional:
   * dos ediciones seguidas nunca se pisan entre sí.
   */
  const setField = useCallback(
    (rowId: string, source: StatSource, field: string, value: number) => {
      if (optsRef.current.locked) return
      setDrafts((prev) => {
        const current = prev[rowId] ?? draftFromStats(source)
        return { ...prev, [rowId]: applyStatField(current, field, value) }
      })
      setError(null)
    },
    [],
  )

  const setPatch = useCallback(
    (rowId: string, source: StatSource, patch: Partial<StatDraft>) => {
      if (optsRef.current.locked) return
      setDrafts((prev) => {
        const current = prev[rowId] ?? draftFromStats(source)
        return { ...prev, [rowId]: applyStatPatch(current, patch) }
      })
      setError(null)
    },
    [],
  )

  const discard = useCallback(() => {
    const n = Object.keys(draftsRef.current).length
    if (n === 0 || savingRef.current) return
    if (!window.confirm(optsRef.current.messages.discard(n))) return
    setDrafts({})
    setError(null)
    setProgress({ done: 0, total: 0 })
  }, [])

  /** Bloquea acciones que recargarían del servidor y pisarían el borrador. */
  const guard = useCallback((): boolean => {
    const n = Object.keys(draftsRef.current).length
    if (n === 0) return true
    return window.confirm(optsRef.current.messages.guard(n))
  }, [])

  const saveAll = useCallback(async () => {
    if (savingRef.current) return
    const current = draftsRef.current
    const ids = Object.keys(current)
    if (optsRef.current.locked || ids.length === 0) return

    savingRef.current = true
    setSaving(true)
    setError(null)
    setProgress({ done: 0, total: ids.length })

    const failed: string[] = []
    const succeeded: string[] = []
    let done = 0

    // Secuencial a propósito: Neon en frío devuelve 500 si le lanzamos
    // 30 escrituras de golpe. Con progreso visible el usuario sabe que avanza.
    for (const id of ids) {
      try {
        await optsRef.current.save(id, draftToPayload(current[id]))
        succeeded.push(id)
      } catch (err: any) {
        const msg =
          err?.response?.data?.message ?? err?.message ?? 'error desconocido'
        failed.push(`${optsRef.current.label(id)}: ${msg}`)
      }
      done++
      setProgress({ done, total: ids.length })
    }

    // Quitamos solo lo que sí se guardó. Lo fallido se conserva intacto.
    setDrafts((prev) => {
      const next = { ...prev }
      for (const id of succeeded) delete next[id]
      return next
    })
    savingRef.current = false
    setSaving(false)

    if (failed.length > 0) {
      setError(failed.join(' · '))
      setProgress({ done: 0, total: 0 })
      return
    }

    setProgress({ done: 0, total: 0 })
    optsRef.current.onSaved?.()
  }, [])

  // Aviso al cerrar pestaña con cambios pendientes.
  useEffect(() => {
    if (!hasDraft) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasDraft])

  // Atajo: Ctrl/Cmd + S guarda.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (Object.keys(draftsRef.current).length === 0) return
        e.preventDefault()
        void saveAll()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saveAll])

  return {
    drafts,
    setField,
    setPatch,
    dirtyIds,
    dirtyCount,
    hasDraft,
    saving,
    progress,
    error,
    saveAll,
    discard,
    guard,
  }
}