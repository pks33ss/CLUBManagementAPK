import * as XLSX from 'xlsx'
import type { RivalPlayer, RivalSession } from '@/lib/api/rivals'

const COLUMNS = [
  'side', 'number', 'name',
  'minutes', 'seconds',
  'twoPointersMade', 'twoPointersAttempted',
  'threePointersMade', 'threePointersAttempted',
  'freeThrowsMade', 'freeThrowsAttempted',
  'reboundsOff', 'reboundsDef',
  'assists', 'steals', 'blocks', 'turnovers',
  'fouls', 'blocksAgainst', 'foulsDrawn', 'plusMinus',
] as const

const INSTRUCTIONS_SHEET = [
  ['INSTRUCCIONES PARA IMPORTAR DATOS DE SCOUTING'],
  [],
  ['Este archivo contiene DOS pestañas:'],
  ['  1. Instrucciones (esta que estás leyendo)'],
  ['  2. Datos (donde debes rellenar la información)'],
  [],
  ['COLUMNAS OBLIGATORIAS:'],
  ['  • side: RIVAL (equipo analizado) o VERSUS (su contrincante)'],
  ['  • number: dorsal del jugador (número)'],
  ['  • name: nombre del jugador (opcional)'],
  [],
  ['COLUMNAS DE ESTADÍSTICAS (todas numéricas, 0 si no aplica):'],
  ['  • minutes, seconds: tiempo de juego'],
  ['  • twoPointersMade / twoPointersAttempted: tiros de 2 (anotados/intentados)'],
  ['  • threePointersMade / threePointersAttempted: tiros de 3'],
  ['  • freeThrowsMade / freeThrowsAttempted: tiros libres'],
  ['  • reboundsOff / reboundsDef: rebotes ofensivos/defensivos'],
  ['  • assists: asistencias'],
  ['  • steals: robos'],
  ['  • blocks: tapones'],
  ['  • turnovers: pérdidas'],
  ['  • fouls: faltas cometidas'],
  ['  • blocksAgainst: tapones recibidos'],
  ['  • foulsDrawn: faltas recibidas'],
  ['  • plusMinus: diferencial +/- (opcional)'],
  [],
  ['REGLAS IMPORTANTES:'],
  ['  • NO borres la fila de cabecera (la primera fila de la pestaña Datos)'],
  ['  • El campo "side" debe ser exactamente RIVAL o VERSUS (en mayúsculas)'],
  ['  • Si un jugador no tiene estadísticas, deja las celdas en 0 o vacías'],
  ['  • Al importar, se BORRARÁN todos los jugadores existentes de la sesión'],
  ['    y se reemplazarán por los de este archivo'],
  ['  • Los dorsales deben ser únicos dentro de cada bando (RIVAL/VERSUS)'],
  [],
  ['EJEMPLO DE FILA VÁLIDA:'],
  ['  RIVAL | 4 | Juan Pérez | 32 | 0 | 5 | 9 | 2 | 5 | 3 | 4 | 3 | 6 | 4 | 2 | 1 | 3 | 2 | 1 | 0 | 5'],
]

function sessionToRows(session: RivalSession): (string | number)[][] {
  const players = [...(session.players ?? [])].sort(
    (a, b) => a.side.localeCompare(b.side) || a.number - b.number,
  )
  return players.map((p) => {
    const s = p.stats
    return COLUMNS.map((key) => {
      if (key === 'side') return p.side
      if (key === 'number') return p.number
      if (key === 'name') return p.name ?? ''
      return (s as any)?.[key] ?? 0
    })
  })
}

export function sessionToXlsx(session: RivalSession): ArrayBuffer {
  const wb = XLSX.utils.book_new()

  // Hoja 1: Instrucciones
  const wsInstructions = XLSX.utils.aoa_to_sheet(INSTRUCTIONS_SHEET)
  wsInstructions['!cols'] = [{ wch: 80 }]
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instrucciones')

  // Hoja 2: Datos
    const dataRows = [[...COLUMNS], ...sessionToRows(session)]
  const wsData = XLSX.utils.aoa_to_sheet(dataRows)
  wsData['!cols'] = COLUMNS.map(() => ({ wch: 14 }))
  XLSX.utils.book_append_sheet(wb, wsData, 'Datos')

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

export function xlsxTemplate(): ArrayBuffer {
  const wb = XLSX.utils.book_new()

  const wsInstructions = XLSX.utils.aoa_to_sheet(INSTRUCTIONS_SHEET)
  wsInstructions['!cols'] = [{ wch: 80 }]
  XLSX.utils.book_append_sheet(wb, wsInstructions, 'Instrucciones')

  const sampleData = [
    [...COLUMNS],
    ['RIVAL', 4, 'Base rival', 32, 0, 5, 9, 2, 5, 3, 4, 3, 6, 4, 2, 1, 3, 2, 1, 0, 5],
    ['VERSUS', 7, 'Escolta contrario', 28, 0, 4, 8, 1, 4, 2, 2, 2, 5, 3, 1, 0, 2, 3, 0, 0, -3],
  ]
  const wsData = XLSX.utils.aoa_to_sheet(sampleData)
  wsData['!cols'] = COLUMNS.map(() => ({ wch: 14 }))
  XLSX.utils.book_append_sheet(wb, wsData, 'Datos')

  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}

export function downloadXlsx(filename: string, buffer: ArrayBuffer) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

export function xlsxToRows(buffer: ArrayBuffer): Record<string, any>[] {
  const wb = XLSX.read(buffer, { type: 'array' })
  const ws = wb.Sheets['Datos']
  if (!ws) return []

  const rows: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1 })
  if (rows.length < 2) return []

  const headers = (rows[0] as any[]).map((h) => String(h ?? '').trim())
  const out: Record<string, any>[] = []

  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i] as any[]
    if (!cells || cells.length === 0) continue
    // Ignorar filas completamente vacías
    if (cells.every((c) => c == null || c === '')) continue

    const row: Record<string, any> = {}
    headers.forEach((h, idx) => {
      const raw = cells[idx]
      if (h === 'side') {
        row[h] = String(raw ?? '').toUpperCase() === 'VERSUS' ? 'VERSUS' : 'RIVAL'
      } else if (h === 'name') {
        row[h] = String(raw ?? '')
      } else if (h === 'number') {
        row[h] = Number(raw) || 0
      } else {
        row[h] = raw == null || raw === '' ? 0 : Number(raw) || 0
      }
    })
    if (row.number != null) out.push(row)
  }
  return out
}