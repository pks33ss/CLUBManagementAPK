'use client'
// ⚠️ export default obligatorio: UserProfileHeader lo importa por defecto.
// Un `export function UserPhotoManager` (named) provoca
// "Element type is invalid ... got: object".
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Modal, Button } from '@/components/ui'
import { usersApi } from '@/lib/api/users'
import { userInitials } from '@/lib/userPhoto'

const VIEW = 264
const OUTPUT = 512
const MAX_BYTES = 8 * 1024 * 1024

interface Props {
  isOpen: boolean
  onClose: () => void
  userId: string
  name: string
  lastName: string
  currentPhoto: string | null
  avatar: string | null
  isSelf: boolean
  onSaved: (nextPhoto: string | null) => void
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo leer la imagen'))
    img.src = src
  })
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(new Error('No se pudo leer el archivo'))
    fr.readAsDataURL(file)
  })
}

/** Horquilla el bitmap para que la geometría de recorte sea siempre la misma. */
async function rotateBitmap(src: string, deg: number): Promise<string> {
  if (deg % 360 === 0) return src
  const img = await loadImage(src)
  const swap = Math.abs(deg % 180) === 90
  const c = document.createElement('canvas')
  c.width = swap ? img.naturalHeight : img.naturalWidth
  c.height = swap ? img.naturalWidth : img.naturalHeight
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Canvas no disponible')
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((deg * Math.PI) / 180)
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  return c.toDataURL('image/jpeg', 0.92)
}

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, v))

export default function UserPhotoManager({
  isOpen,
  onClose,
  userId,
  name,
  lastName,
  currentPhoto,
  avatar,
  isSelf,
  onSaved,
}: Props) {
  const [originalSrc, setOriginalSrc] = useState<string | null>(null)
  const [workingSrc, setWorkingSrc] = useState<string | null>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [rotation, setRotation] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(currentPhoto)

  const inputRef = useRef<HTMLInputElement>(null)
  const dragStart = useRef({ px: 0, py: 0, ox: 0, oy: 0 })

  useEffect(() => {
    if (!isOpen) return
    setOriginalSrc(null)
    setWorkingSrc(null)
    setImg(null)
    setRotation(0)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    setError(null)
    setBusy(false)
    setDragOver(false)
    setDragging(false)
    setPreview(currentPhoto)
  }, [isOpen, currentPhoto])

  useEffect(() => {
    let alive = true
    if (!workingSrc) {
      setImg(null)
      return
    }
    loadImage(workingSrc)
      .then((i) => {
        if (alive) setImg(i)
      })
      .catch(() => {
        if (alive) setError('Formato de imagen no compatible')
      })
    return () => {
      alive = false
    }
  }, [workingSrc])

  const baseScale = img
    ? VIEW / Math.min(img.naturalWidth, img.naturalHeight)
    : 1
  const scale = baseScale * zoom
  const dw = img ? img.naturalWidth * scale : 0
  const dh = img ? img.naturalHeight * scale : 0
  const maxX = Math.max(0, (dw - VIEW) / 2)
  const maxY = Math.max(0, (dh - VIEW) / 2)
  const left = (VIEW - dw) / 2 + offset.x
  const top = (VIEW - dh) / 2 + offset.y

  useEffect(() => {
    setOffset((o) => ({
      x: clamp(o.x, -maxX, maxX),
      y: clamp(o.y, -maxY, maxY),
    }))
  }, [maxX, maxY])

  const acceptFile = useCallback(async (file: File) => {
    setError(null)
    if (!file.type.startsWith('image/')) {
      setError('El archivo debe ser una imagen (JPG, PNG o WebP)')
      return
    }
    if (file.size > MAX_BYTES) {
      setError('La imagen supera los 8 MB. Prueba con una más ligera.')
      return
    }
    try {
      setBusy(true)
      const dataUrl = await readFile(file)
      await loadImage(dataUrl)
      setOriginalSrc(dataUrl)
      setWorkingSrc(dataUrl)
      setRotation(0)
      setZoom(1)
      setOffset({ x: 0, y: 0 })
    } catch {
      setError('No se pudo abrir la imagen. Prueba con otro archivo.')
    } finally {
      setBusy(false)
    }
  }, [])

  const handleRotate = async () => {
    if (!originalSrc || busy) return
    const next = (rotation + 90) % 360
    try {
      setBusy(true)
      const bmp = await rotateBitmap(originalSrc, next)
      setRotation(next)
      setWorkingSrc(bmp)
      setZoom(1)
      setOffset({ x: 0, y: 0 })
    } catch {
      setError('No se pudo girar la imagen')
    } finally {
      setBusy(false)
    }
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!img) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragStart.current = {
      px: e.clientX,
      py: e.clientY,
      ox: offset.x,
      oy: offset.y,
    }
    setDragging(true)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    const dx = e.clientX - dragStart.current.px
    const dy = e.clientY - dragStart.current.py
    setOffset({
      x: clamp(dragStart.current.ox + dx, -maxX, maxX),
      y: clamp(dragStart.current.oy + dy, -maxY, maxY),
    })
  }

  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setDragging(false)
  }

  const handleSave = async () => {
    if (!img || busy) return
    setBusy(true)
    setError(null)
    try {
      const ratio = OUTPUT / VIEW
      const c = document.createElement('canvas')
      c.width = OUTPUT
      c.height = OUTPUT
      const ctx = c.getContext('2d')
      if (!ctx) throw new Error('Canvas no disponible')
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, OUTPUT, OUTPUT)
      ctx.drawImage(img, left * ratio, top * ratio, dw * ratio, dh * ratio)
      const dataUrl = c.toDataURL('image/jpeg', 0.88)
      const res = await usersApi.updatePhoto(userId, dataUrl)
      setPreview(res.profilePhoto)
      onSaved(res.profilePhoto)
      setOriginalSrc(null)
      setWorkingSrc(null)
      onClose()
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'No se pudo guardar la foto')
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async () => {
    if (busy || !preview) return
    if (
      !window.confirm(
        '¿Quitar la foto de jugadora? Se volverá a usar el avatar o las iniciales.',
      )
    )
      return
    setBusy(true)
    setError(null)
    try {
      await usersApi.updatePhoto(userId, null)
      setPreview(null)
      onSaved(null)
      onClose()
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'No se pudo quitar la foto')
    } finally {
      setBusy(false)
    }
  }

  const initials = userInitials({ name, lastName })
  const cropping = !!workingSrc

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? () => {} : onClose}
      title="Foto de jugadora"
      size="md"
    >
      <div className="space-y-4">
        <p className="text-xs text-text-muted leading-relaxed">
          Esta foto es independiente de la foto de avatar. Se usa en las tablas de
          estadísticas, en las listas de jugadoras y en esta ficha.
          {avatar && (
            <>
              {' '}
              Tu avatar seguirá usándose en la barra superior cuando inicies
              sesión.
            </>
          )}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void acceptFile(f)
            e.target.value = ''
          }}
        />

        {!cropping ? (
          <>
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                const f = e.dataTransfer.files?.[0]
                if (f) void acceptFile(f)
              }}
              onClick={() => !busy && inputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  inputRef.current?.click()
                }
              }}
              className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 cursor-pointer transition outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                dragOver
                  ? 'border-brand-primary bg-brand-primary/10'
                  : 'border-border-subtle bg-surface-elevated hover:border-brand-primary/60 hover:bg-brand-primary/5'
              }`}
            >
              <div className="w-28 h-28 rounded-full overflow-hidden bg-brand-primary text-bg-base flex items-center justify-center text-3xl font-bold ring-2 ring-brand-primary/30">
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={preview}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-text-primary">
                  {preview ? 'Cambiar foto' : 'Subir foto'}
                </p>
                <p className="text-xs text-text-muted mt-0.5">
                  Arrastra una imagen aquí o pulsa para elegirla · JPG, PNG o
                  WebP · máx. 8 MB
                </p>
              </div>
            </div>

            {preview && (
              <div className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface-elevated p-3">
                <span className="text-[10px] uppercase tracking-wide text-text-muted font-semibold shrink-0">
                  Así se verá
                </span>
                <div className="flex items-center gap-3">
                  {[40, 28, 20].map((s) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={s}
                      src={preview}
                      alt=""
                      style={{ width: s, height: s }}
                      className="rounded-full object-cover ring-1 ring-border-subtle"
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-col items-center gap-3">
              <div
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ width: VIEW, height: VIEW, touchAction: 'none' }}
                className={`relative overflow-hidden rounded-full bg-surface-elevated ring-2 ring-brand-primary/40 select-none ${
                  dragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
              >
                {img && workingSrc && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={workingSrc}
                    alt=""
                    draggable={false}
                    style={{
                      position: 'absolute',
                      width: dw,
                      height: dh,
                      left,
                      top,
                      maxWidth: 'none',
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <div className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-white/20" />
              </div>
              <p className="text-[11px] text-text-muted">
                Arrastra para encuadrar · usa el zoom para acercarte
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-text-muted w-12 shrink-0">Zoom</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-brand-primary"
              />
              <span className="text-xs tabular-nums text-text-secondary w-10 text-right">
                {zoom.toFixed(2)}×
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={handleRotate}
                disabled={busy}
              >
                ↻ Girar 90°
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setZoom(1)
                  setOffset({ x: 0, y: 0 })
                }}
                disabled={busy}
              >
                Centrar
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
              >
                Elegir otra
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setWorkingSrc(null)
                  setOriginalSrc(null)
                  setError(null)
                }}
                disabled={busy}
              >
                Cancelar recorte
              </Button>
            </div>
          </>
        )}

        {error && (
          <p className="text-xs text-danger bg-danger/10 border border-danger/30 rounded-lg px-3 py-2">
            ⚠️ {error}
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {preview && !cropping && (
            <Button
              variant="secondary"
              onClick={handleRemove}
              disabled={busy}
              className="!text-danger"
            >
              Quitar foto
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cerrar
          </Button>
          {cropping && (
            <Button onClick={handleSave} loading={busy} disabled={busy || !img}>
              Guardar foto
            </Button>
          )}
        </div>

        {isSelf && !cropping && (
          <p className="text-[11px] text-text-muted border-t border-border-subtle pt-3">
            El avatar de la barra superior se cambia en{' '}
            <span className="text-text-secondary font-medium">
              Editar perfil
            </span>
            .
          </p>
        )}
      </div>
    </Modal>
  )
}