'use client'
import { useState, useRef, useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { Modal, Button, Input, Select } from '@/components/ui'
import { useRivalImageExtractor, type ExtractedPlayer } from '@/lib/hooks/useRivalImageExtractor'
import type { RivalSide } from '@/lib/api/rivals'

interface Props {
  open: boolean
  onClose: () => void
  onConfirm: (players: ExtractedPlayer[], side: RivalSide, opponentName?: string) => void
  /** Si false, muestra el estado "locked" con mensaje de upgrade */
  enabled: boolean
}

export function RivalImageImportModal({ open, onClose, onConfirm, enabled }: Props) {
  const t = useTranslations('Rivals')
  const {
    loading,
    modelLoaded,
    modelProgress,
    extracting,
    error,
    extractFromImage,
    reset,
  } = useRivalImageExtractor()

  const [step, setStep] = useState<'upload' | 'preview'>('upload')
  const [side, setSide] = useState<RivalSide>('RIVAL')
  const [opponentName, setOpponentName] = useState('')
  const [players, setPlayers] = useState<ExtractedPlayer[]>([])
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Reset al abrir/cerrar
  useEffect(() => {
    if (!open) {
      setStep('upload')
      setPlayers([])
      if (imagePreview) URL.revokeObjectURL(imagePreview)
      setImagePreview(null)
      setOpponentName('')
      setSide('RIVAL')
      reset()
    }
  }, [open, reset, imagePreview])

  const handleFile = async (file: File) => {
    if (!enabled) return
    if (!file) return

    const url = URL.createObjectURL(file)
    setImagePreview(url)

    try {
      const result = await extractFromImage(file)
      setPlayers(result.players)
      if (result.opponentName) setOpponentName(result.opponentName)
      setStep('preview')
    } catch {
      // El error ya lo gestiona el hook
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) void handleFile(file)
    e.target.value = ''
  }

  const updatePlayer = (idx: number, field: keyof ExtractedPlayer, value: string | number) => {
    setPlayers((prev) => {
      const next = [...prev]
      next[idx] = { ...next[idx], [field]: value }
      return next
    })
  }

  const removePlayer = (idx: number) => {
    setPlayers((prev) => prev.filter((_, i) => i !== idx))
  }

  const addEmptyPlayer = () => {
    setPlayers((prev) => [...prev, { number: 0, name: '' }])
  }

  const handleConfirm = () => {
    const valid = players.filter((p) => p.number >= 0 && p.number <= 99)
    onConfirm(valid, side, opponentName || undefined)
    onClose()
  }

  const handleRetry = () => {
    setStep('upload')
    setPlayers([])
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImagePreview(null)
    reset()
  }

  const busy = loading || extracting

  return (
    <Modal
      isOpen={open} 
      onClose={onClose}
      title={t('imageImport.title')}
      size="lg"
    >
      {/* ═══════════════════════════════════════════════════
          ESTADO 1: BLOQUEADO (FREE / BASIC)
          ═══════════════════════════════════════════════════ */}
      {!enabled && (
        <div className="space-y-5 py-2">
          {/* Icono + título */}
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-gradient-to-br from-amber-100 to-orange-100 mb-3">
              <span className="text-3xl">🔒</span>
            </div>
            <h3 className="text-lg font-semibold text-gray-900">
              {t('imageImport.lockedTitle')}
            </h3>
            <p className="text-sm text-gray-600 mt-1">
              {t('imageImport.lockedSubtitle')}
            </p>
          </div>

          {/* Beneficios del upgrade */}
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-100 rounded-lg p-4 space-y-3">
            <p className="text-sm font-semibold text-blue-900">
              {t('imageImport.upgradeBenefitsTitle')}
            </p>
            <ul className="space-y-2">
              {[
                { icon: '📷', text: t('imageImport.benefit1') },
                { icon: '⚡', text: t('imageImport.benefit2') },
                { icon: '🔒', text: t('imageImport.benefit3') },
                { icon: '📊', text: t('imageImport.benefit4') },
              ].map((b, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                  <span className="text-base leading-none mt-0.5">{b.icon}</span>
                  <span>{b.text}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* CTA */}
          <div className="flex flex-col gap-2">
            <Button
              onClick={() => {
                onClose()
                // Aquí puedes navegar a la página de pricing/upgrade
                // router.push('/pricing') o abrir un modal de upgrade
                window.dispatchEvent(new CustomEvent('open-upgrade-modal'))
              }}
              className="w-full"
            >
              {t('imageImport.upgradeCta')}
            </Button>
            <Button variant="secondary" onClick={onClose} className="w-full">
              {t('imageImport.maybeLater')}
            </Button>
          </div>

          <p className="text-xs text-center text-gray-500">
            {t('imageImport.lockedFooter')}
          </p>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════
          ESTADO 2: CARGANDO MODELO IA
          ═══════════════════════════════════════════════════ */}
      {enabled && loading && !modelLoaded && (
        <div className="space-y-4 py-6">
          <p className="text-sm text-gray-600">{t('imageImport.loadingModel')}</p>
          <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${modelProgress}%` }}
            />
          </div>
          <p className="text-xs text-gray-500 text-center">
            {modelProgress}% — {t('imageImport.firstTimeNote')}
          </p>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════
          ESTADO 3: UPLOADER DE IMAGEN
          ═══════════════════════════════════════════════════ */}
      {enabled && !loading && step === 'upload' && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t('imageImport.side')}</label>
            <Select
              value={side}
              onChange={(e) => setSide(e.target.value as RivalSide)}
            >
              <option value="RIVAL">{t('imageImport.sideRival')}</option>
              <option value="VERSUS">{t('imageImport.sideVersus')}</option>
            </Select>
          </div>

          <div
            className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-500 transition-colors cursor-pointer"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const file = e.dataTransfer.files?.[0]
              if (file?.type.startsWith('image/')) void handleFile(file)
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="text-4xl mb-2">📷</div>
            <p className="text-sm font-medium mb-1">
              {t('imageImport.dropzone')}
            </p>
            <p className="text-xs text-gray-500 mb-3">
              {t('imageImport.dropzoneHint')}
            </p>
            <Button
              variant="secondary"
              onClick={(e) => {
                e.stopPropagation()
                fileInputRef.current?.click()
              }}
              disabled={busy}
            >
              {t('imageImport.selectFile')}
            </Button>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="text-xs text-gray-500 bg-blue-50 border border-blue-100 rounded p-3">
            <p className="font-medium mb-1">💡 {t('imageImport.tipsTitle')}</p>
            <ul className="list-disc list-inside space-y-0.5">
              <li>{t('imageImport.tip1')}</li>
              <li>{t('imageImport.tip2')}</li>
              <li>{t('imageImport.tip3')}</li>
            </ul>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════
          ESTADO 4: PREVIEW EDITABLE
          ═══════════════════════════════════════════════════ */}
      {enabled && step === 'preview' && (
        <div className="space-y-4">
          <div className="flex gap-4">
            {imagePreview && (
              <div className="w-32 h-32 flex-shrink-0 rounded overflow-hidden border bg-gray-100">
                <img src={imagePreview} alt="preview" className="w-full h-full object-cover" />
              </div>
            )}
            <div className="flex-1 space-y-2">
              <div>
                <label className="block text-sm font-medium mb-1">{t('imageImport.side')}</label>
                <Select
                  value={side}
                  onChange={(e) => setSide(e.target.value as RivalSide)}
                >
                  <option value="RIVAL">{t('imageImport.sideRival')}</option>
                  <option value="VERSUS">{t('imageImport.sideVersus')}</option>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">{t('imageImport.opponentName')}</label>
                <Input
                  value={opponentName}
                  onChange={(e) => setOpponentName(e.target.value)}
                  placeholder={t('imageImport.opponentNamePlaceholder')}
                />
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium">
                {t('imageImport.detectedPlayers')} ({players.length})
              </p>
              <Button variant="secondary" size="sm" onClick={addEmptyPlayer}>
                + {t('imageImport.addPlayer')}
              </Button>
            </div>

            <div className="max-h-72 overflow-y-auto border rounded divide-y">
              {players.length === 0 ? (
                <p className="p-4 text-sm text-gray-500 text-center">
                  {t('imageImport.noPlayers')}
                </p>
              ) : (
                players.map((p, idx) => (
                  <div key={idx} className="flex gap-2 p-2 items-center">
                    <Input
                      type="number"
                      value={p.number}
                      onChange={(e) => updatePlayer(idx, 'number', parseInt(e.target.value) || 0)}
                      className="w-20"
                      min={0}
                      max={99}
                    />
                    <Input
                      type="text"
                      value={p.name}
                      onChange={(e) => updatePlayer(idx, 'name', e.target.value)}
                      className="flex-1"
                      placeholder={t('imageImport.namePlaceholder')}
                    />
                    <button
                      type="button"
                      onClick={() => removePlayer(idx)}
                      className="text-red-600 hover:text-red-800 px-2"
                      aria-label={t('imageImport.remove')}
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <Button variant="secondary" onClick={handleRetry} disabled={busy}>
              {t('imageImport.retry')}
            </Button>
            <Button
              onClick={handleConfirm}
              className="flex-1"
              disabled={players.length === 0 || busy}
            >
              {t('imageImport.confirm', { count: players.length })}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}