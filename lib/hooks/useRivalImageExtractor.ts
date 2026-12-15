'use client'
import { useState, useRef, useCallback } from 'react'
import { pipeline, env } from '@huggingface/transformers'

if (typeof window !== 'undefined') {
  env.allowLocalModels = false
  env.useBrowserCache = true
}

export interface ExtractedPlayer {
  number: number
  name: string
}

export interface ExtractionResult {
  players: ExtractedPlayer[]
  opponentName?: string
}

interface ExtractionState {
  loading: boolean
  modelLoaded: boolean
  modelProgress: number
  extracting: boolean
  error: string | null
}

const PROMPT = `Extrae los jugadores de baloncesto de esta imagen (acta o captura).
Devuelve SOLO un JSON válido con este formato exacto, sin texto adicional:
{"players":[{"number":23,"name":"GARCIA LOPEZ, JUAN"}],"opponentName":"CB VILLALBA"}
Reglas:
- number: solo dígitos 0-99
- name: formato APELLIDOS, NOMBRE (si no lo lees claro, pon cadena vacía)
- opponentName: nombre del equipo rival (si no aparece, pon cadena vacía)
- Si no hay jugadores legibles, devuelve {"players":[],"opponentName":""}`

async function compressImage(file: File, maxSize = 1024): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      let { width, height } = img

      if (width > height && width > maxSize) {
        height = (height * maxSize) / width
        width = maxSize
      } else if (height > maxSize) {
        width = (width * maxSize) / height
        height = maxSize
      }

      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('No se pudo crear el canvas'))
      ctx.drawImage(img, 0, 0, width, height)

      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Error comprimiendo'))),
        'image/jpeg',
        0.85,
      )
    }
    img.onerror = () => reject(new Error('Imagen no válida'))
    img.src = URL.createObjectURL(file)
  })
}

function parseModelResponse(text: string): ExtractionResult {
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) throw new Error('Respuesta no válida del modelo')

  const parsed = JSON.parse(match[0])
  // ✅ Todos los parámetros 'p' tipados explícitamente como 'any'
  const players: ExtractedPlayer[] = (parsed.players || [])
    .map((p: any): ExtractedPlayer | null => {
      const num = parseInt(p.number, 10)
      if (!Number.isFinite(num) || num < 0 || num > 99) return null
      return {
        number: num,
        name: String(p.name || '').trim(),
      }
    })
    .filter((p: ExtractedPlayer | null): p is ExtractedPlayer => p !== null)

  const seen = new Set<number>()
  const unique = players.filter((p: ExtractedPlayer) => {
    if (seen.has(p.number)) return false
    seen.add(p.number)
    return true
  })

  return {
    players: unique,
    opponentName: parsed.opponentName?.trim() || undefined,
  }
}

export function useRivalImageExtractor() {
  const [state, setState] = useState<ExtractionState>({
    loading: false,
    modelLoaded: false,
    modelProgress: 0,
    extracting: false,
    error: null,
  })
  const extractorRef = useRef<any>(null)
  const loadPromiseRef = useRef<Promise<any> | null>(null)

  const loadModel = useCallback(async () => {
    if (extractorRef.current) return
    if (loadPromiseRef.current) return loadPromiseRef.current

    setState((s) => ({ ...s, loading: true, error: null }))

    loadPromiseRef.current = (async () => {
      try {
        // ✅ Callback con tipado explícito 'any'
        const progressHandler = (progressData: any): void => {
          if (progressData?.status === 'progress' && typeof progressData.progress === 'number') {
            setState((s) => ({ ...s, modelProgress: Math.round(progressData.progress) }))
          }
        }

        const extractor = await pipeline(
          'image-to-text',
          'Xenova/donut-base-finetuned-docvqa',
          {
            progress_callback: progressHandler,
          } as any,
        )
        extractorRef.current = extractor
        setState((s) => ({ ...s, modelLoaded: true, loading: false, modelProgress: 100 }))
        return extractor
      } catch (err: any) {
        setState((s) => ({
          ...s,
          loading: false,
          error: err?.message || 'Error cargando el modelo de IA',
        }))
        loadPromiseRef.current = null
        throw err
      }
    })()

    return loadPromiseRef.current
  }, [])

  const extractFromImage = useCallback(
    async (file: File): Promise<ExtractionResult> => {
      setState((s) => ({ ...s, extracting: true, error: null }))
      try {
        if (!extractorRef.current) {
          await loadModel()
        }

        const blob = await compressImage(file)
        const result = await extractorRef.current(blob, PROMPT, {
          max_new_tokens: 512,
        })

        const text = Array.isArray(result) ? result[0]?.generated_text ?? '' : result?.generated_text ?? ''
        const parsed = parseModelResponse(text)

        if (parsed.players.length === 0) {
          throw new Error('No se han detectado jugadores. Prueba con otra imagen más clara.')
        }

        return parsed
      } catch (err: any) {
        setState((s) => ({ ...s, error: err?.message || 'Error procesando la imagen' }))
        throw err
      } finally {
        setState((s) => ({ ...s, extracting: false }))
      }
    },
    [loadModel],
  )

  const reset = useCallback(() => {
    setState((s) => ({ ...s, error: null }))
  }, [])

  return {
    ...state,
    loadModel,
    extractFromImage,
    reset,
  }
}