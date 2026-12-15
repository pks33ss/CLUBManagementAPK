import type { RivalPlayer, RivalSession } from '@/lib/api/rivals'

export const CSV_COLUMNS = [
  'side',
  'number',
  'name',
  'minutes',
  'seconds',
  'twoPointersMade',
  'twoPointersAttempted',
  'threePointersMade',
  'threePointersAttempted',
  'freeThrowsMade',
  'freeThrowsAttempted',
  'reboundsOff',
  'reboundsDef',
  'assists',
  'steals',
  'blocks',
  'turnovers',
  'fouls',
  'blocksAgainst',
  'foulsDrawn',
  'plusMinus',
] as const

const SEP = ';'

function esc(v: any): string {
  const s = v == null ? '' : String(v)
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV UTF-8 con BOM y ';' → Excel lo abre directamente y sirve de plantilla. */
export function sessionToCsv(session: RivalSession): string {
  const lines = [CSV_COLUMNS.join(SEP)]
  const players = [...(session.players ?? [])].sort(
    (a, b) => a.side.localeCompare(b.side) || a.number - b.number,
  )
  for (const p of players) {
    const s = p.stats
    const row = CSV_COLUMNS.map((key) => {
      if (key === 'side') return esc(p.side)
      if (key === 'number') return esc(p.number)
      if (key === 'name') return esc(p.name ?? '')
      return esc((s as any)?.[key] ?? 0)
    })
    lines.push(row.join(SEP))
  }
  return '\uFEFF' + lines.join('\r\n')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function splitLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"'
          i++
        } else quoted = false
      } else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

export function csvToRows(text: string): Record<string, any>[] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = clean.split('\n').filter((l) => l.trim().length > 0)
  if (lines.length < 2) return []

  const header = lines[0]
  const sep = header.includes(';') ? ';' : header.includes('\t') ? '\t' : ','
  const keys = splitLine(header, sep).map((k) => k.replace(/^"|"$/g, ''))

  const rows: Record<string, any>[] = []
  for (let i = 1; i < lines.length; i++) {
    const cells = splitLine(lines[i], sep)
    const row: Record<string, any> = {}
    keys.forEach((k, idx) => {
      const raw = (cells[idx] ?? '').replace(/^"|"$/g, '')
      if (k === 'side') row[k] = raw.toUpperCase() === 'VERSUS' ? 'VERSUS' : 'RIVAL'
      else if (k === 'name') row[k] = raw
      else if (k === 'number') row[k] = Number(raw) || 0
      else row[k] = raw === '' ? 0 : Number(raw.replace(',', '.')) || 0
    })
    if (row.number != null) rows.push(row)
  }
  return rows
}

export function csvTemplate(): string {
  const sample = [
    'RIVAL;4;Base rival;32;0;5;9;2;5;3;4;3;6;4;2;1;3;2;1;0;5',
    'VERSUS;7;Escolta contrario;28;0;4;8;1;4;2;2;2;5;3;1;0;2;3;0;0;-3',
  ]
  return '\uFEFF' + [CSV_COLUMNS.join(SEP), ...sample].join('\r\n')
}