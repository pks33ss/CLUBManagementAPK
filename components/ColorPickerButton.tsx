'use client'

import { useState, useRef, useEffect } from 'react'
import { ColorOption, getContrastRatio } from '@/lib/colors/palette'

interface Props {
  colors: ColorOption[]
  selected: string
  onSelect: (hex: string) => void
  disabled?: boolean
  primaryHex?: string
  showContrastWarning?: boolean
  label?: string
}

export default function ColorPickerButton({
  colors,
  selected,
  onSelect,
  disabled = false,
  primaryHex,
  showContrastWarning = false,
  label,
}: Props) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Cerrar al hacer clic fuera
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  return (
    <div ref={containerRef} className="relative inline-block">
      {label && (
        <label className="block text-xs text-text-secondary mb-1">
          {label}
        </label>
      )}
      <button
        type="button"
        onClick={() => !disabled && setOpen(!open)}
        disabled={disabled}
        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border-subtle bg-surface-elevated hover:border-brand-primary/50 transition disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <div
          className="w-6 h-6 rounded border border-border-subtle shrink-0"
          style={{ backgroundColor: selected }}
        />
        <span className="text-xs text-text-muted font-mono">{selected}</span>
        <span className="text-xs text-text-muted ml-1">
          {open ? '▲' : '▼'}
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-2 p-3 rounded-lg border border-border-subtle bg-surface-elevated shadow-xl min-w-[280px]">
          <div className="grid grid-cols-5 gap-2">
            {colors.map((color) => {
              const isSelected = selected === color.hex
              const isCompatible = primaryHex
                ? getContrastRatio(primaryHex, color.hex) >= 3.0
                : true

              return (
                <button
                  key={color.hex}
                  type="button"
                  onClick={() => {
                    if (!isCompatible && showContrastWarning) return
                    onSelect(color.hex)
                    setOpen(false)
                  }}
                  disabled={disabled || (!isCompatible && showContrastWarning)}
                  className={`
                    relative w-full aspect-square rounded-md border-2 transition-all
                    ${
                      isSelected
                        ? 'border-brand-primary scale-110 shadow-lg ring-2 ring-brand-primary/30'
                        : 'border-border-subtle hover:scale-105'
                    }
                    ${
                      !isCompatible && showContrastWarning
                        ? 'opacity-20 cursor-not-allowed grayscale'
                        : 'cursor-pointer'
                    }
                  `}
                  style={{ backgroundColor: color.hex }}
                  title={`${color.name}${
                    !isCompatible && showContrastWarning
                      ? ' (contraste insuficiente)'
                      : ''
                  }`}
                >
                  {isSelected && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span
                        className="text-sm font-bold drop-shadow-md"
                        style={{
                          color:
                            getContrastRatio('#ffffff', color.hex) > 2
                              ? '#ffffff'
                              : '#000000',
                        }}
                      >
                        ✓
                      </span>
                    </div>
                  )}
                </button>
              )
            })}
          </div>
          {showContrastWarning && (
            <p className="text-[10px] text-text-muted mt-2 text-center">
              Los colores atenuados no tienen contraste suficiente con el primario
            </p>
          )}
        </div>
      )}
    </div>
  )
}