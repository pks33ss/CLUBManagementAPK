export interface ColorOption {
  name: string
  hex: string
}

export const COLOR_PALETTE: ColorOption[] = [
  { name: 'Verde esmeralda', hex: '#00E676' },
  { name: 'Verde lima', hex: '#76FF03' },
  { name: 'Verde azulado', hex: '#1DE9B6' },
  { name: 'Cyan', hex: '#00E5FF' },
  { name: 'Azul claro', hex: '#40C4FF' },
  { name: 'Azul', hex: '#2979FF' },
  { name: 'Azul índigo', hex: '#536DFE' },
  { name: 'Violeta', hex: '#7C4DFF' },
  { name: 'Púrpura', hex: '#E040FB' },
  { name: 'Rosa', hex: '#FF4081' },
  { name: 'Rojo', hex: '#FF5252' },
  { name: 'Rojo oscuro', hex: '#D50000' },
  { name: 'Naranja', hex: '#FF6E40' },
  { name: 'Ámbar', hex: '#FFAB00' },
  { name: 'Amarillo', hex: '#FFD600' },
  { name: 'Lima', hex: '#AEEA00' },
  { name: 'Blanco', hex: '#FFFFFF' },
  { name: 'Gris claro', hex: '#E0E0E0' },
  { name: 'Negro', hex: '#000000' },
  { name: 'Gris oscuro', hex: '#212121' },
]

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (!result) return { r: 0, g: 0, b: 0 }
  return {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  }
}

function getLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const sRGB = c / 255
    return sRGB <= 0.03928
      ? sRGB / 12.92
      : Math.pow((sRGB + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs
}

export function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getLuminance(hex1)
  const l2 = getLuminance(hex2)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

export function getCompatibleSecondaries(primaryHex: string): ColorOption[] {
  return COLOR_PALETTE.filter((color) => {
    const ratio = getContrastRatio(primaryHex, color.hex)
    return ratio >= 3.0
  })
}