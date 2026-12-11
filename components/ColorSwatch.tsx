'use client'

import { ColorOption, getContrastRatio } from '@/lib/colors/palette'

interface Props {
  colors: ColorOption[]
  selected: string
  onSelect: (hex: string) => void
  disabled?: boolean
  primaryHex?: string
  showContrastWarning?: boolean
}

export default function ColorSwatch({
  colors,
  selected,
  onSelect,
  disabled = false,
  primaryHex,
  showContrastWarning = false,
}: Props) {
  return (
    <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
      {colors.map((color) => {
        const isSelected = selected === color.hex
        const isCompatible = primaryHex
          ? getContrastRatio(primaryHex, color.hex) >= 4.5
          : true

        return (
          <button
            key={color.hex}
            type="button"
            onClick={() => {
              if (!disabled && isCompatible) onSelect(color.hex)
            }}
            disabled={disabled || (!isCompatible && showContrastWarning)}
            className={`
              relative w-full aspect-square rounded-lg border-2 transition-all
              ${isSelected
                ? 'border-brand-primary scale-110 shadow-lg ring-2 ring-brand-primary/30'
                : 'border-border-subtle hover:scale-105'
              }
              ${!isCompatible && showContrastWarning
                ? 'opacity-20 cursor-not-allowed grayscale'
                : ''
              }
              ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
            `}
            style={{ backgroundColor: color.hex }}
            title={`${color.name}${!isCompatible && showContrastWarning ? ' (contraste insuficiente)' : ''}`}
          >
            {isSelected && (
              <div className="absolute inset-0 flex items-center justify-center">
                <span
                  className="text-lg font-bold drop-shadow-md"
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
  )
}