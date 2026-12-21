'use client'

import { useCallback, useRef, useState } from 'react'

export type TokenKind = 'time' | 'pair' | 'percent' | 'signed' | 'int' | 'empty'

export interface SourceRange {
  start: number
  end: number
}

export interface StatToken {
  raw: string
  kind: TokenKind
  a: number
  b: number | null
  range: SourceRange
}

export interface ExtractedPlayer {
  number: number
  name: string
  tokens: StatToken[]
  lineNo: number
  numberRange: SourceRange | null
  nameRange: SourceRange | null
}

export interface OcrWord {
  text: string
  x0: number
  y0: number
  x1: number
  y1: number
  confidence: number
}

export interface RebuildOptions {
  delimiter?: string
  rowTolerance?: number
  colGap?: number
  alignColumns?: boolean
  alignTolerance?: number
  minConfidence?: number
}

export interface RebuildResult {
  text: string
  rowCount: number
  wordCount: number
  columnCount: number
  medianHeight: number
}

export interface ExtractionResult {
  players: ExtractedPlayer[]
  opponentName?: string
  rawText: string
  plainText: string
  words: OcrWord[]
  confidence: number | null
  rowCount: number
  columnCount: number
}

export type LineReason = 'ok' | 'empty' | 'header' | 'no-number'

export interface LineDiagnostic {
  lineNo: number
  raw: string
  start: number
  reason: LineReason
  player: ExtractedPlayer | null
  delimited: boolean
  included: boolean
}

export interface ParseOptions {
  delimiter?: string
  keepEmptyCells?: boolean
  skipHeaders?: boolean
  firstColIsNumber?: boolean
  /** 1-indexed, absoluto sobre el texto original. `null` = sin marcar. */
  startLine?: number | null
  /** 1-indexed, inclusivo, absoluto sobre el texto original. `null` = sin marcar. */
  endLine?: number | null
}

export interface LineSelection {
  from: number
  to: number
  total: number
}

export type OcrLang = 'spa' | 'eng' | 'spa+eng'
export type OcrLayout = 'auto' | 'block' | 'column' | 'sparse' | 'line'

export interface ExtractOptions {
  lang?: OcrLang
  layout?: OcrLayout
  enhance?: boolean
  binarize?: boolean
  threshold?: number
  targetSize?: number
}

export type ExtractPhase =
  | 'idle'
  | 'preparing'
  | 'loading'
  | 'recognizing'
  | 'done'
  | 'error'

interface ExtractorState {
  phase: ExtractPhase
  progress: number
  status: string
  error: string | null
  busy: boolean
}

export const DEFAULT_DELIMITER = '|'

const PSM_VALUE: Record<OcrLayout, string> = {
  auto: '3',
  column: '4',
  block: '6',
  line: '7',
  sparse: '11',
}

const CDN_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js'

const SKIP_LINE =
  /^(totales?|equipo|team|club|jugador|player|dorsal|no\.?|n[ºo°]|min|pts|val|coach|entrenador|staff|titular|suplente|starter|bench|quinteto|reservas|parcial|cuarto|quarter)/i

const STAT_RE =
  /(\d{1,2}:\d{2})|([+-]?\d+\s*\/\s*\d+)|([+-]?\d+(?:[.,]\d+)?\s*%)|([+-]\d+)|(\d+)/g

const LEAD_RE = /^#?\s*(\d{1,3})\s*[.\-–):]?\s*(.*)$/
const TRAIL_RE = /^([\p{L}'’.,\- ]{4,}?)\s{2,}#?(\d{1,3})\b/u
const HASH_RE = /#(\d{1,3})\s+([\p{L}][\p{L}'’.,\- ]{2,40})/u

const workers = new Map<string, Promise<any>>()
let currentWorker: any = null
let cancelToken = 0
let libPromise: Promise<any> | null = null
let sink: ((pct: number, status: string) => void) | null = null

function loadLib(): Promise<any> {
  if (libPromise) return libPromise

  libPromise = (async () => {
    try {
      const mod: any = await import('tesseract.js')
      const fn = mod?.createWorker ?? mod?.default?.createWorker
      if (typeof fn === 'function') return { createWorker: fn }
    } catch {
      /* CDN fallback */
    }

    const w = window as any
    if (typeof w.Tesseract?.createWorker === 'function') return w.Tesseract

    await new Promise<void>(
      (resolve: () => void, reject: (e: Error) => void) => {
        const existing = document.querySelector<HTMLScriptElement>(
          'script[data-tesseract-ocr]',
        )
        if (existing) {
          existing.addEventListener('load', () => resolve())
          existing.addEventListener('error', () =>
            reject(new Error('No se pudo cargar el motor OCR')),
          )
          return
        }
        const script = document.createElement('script')
        script.src = CDN_URL
        script.async = true
        script.dataset.tesseractOcr = '1'
        script.onload = () => resolve()
        script.onerror = () => reject(new Error('No se pudo cargar el motor OCR'))
        document.head.appendChild(script)
      },
    )

    if (typeof w.Tesseract?.createWorker !== 'function') {
      throw new Error('No se pudo cargar el motor OCR')
    }
    return w.Tesseract
  })()

  libPromise.catch(() => {
    libPromise = null
  })
  return libPromise
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = values.slice().sort((a: number, b: number) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

interface GridCell {
  text: string
  x0: number
  x1: number
}

export function rebuildText(
  words: OcrWord[],
  opts: RebuildOptions = {},
): RebuildResult {
  const delimiter = opts.delimiter ?? DEFAULT_DELIMITER
  const rowTol = opts.rowTolerance ?? 0.55
  const colGap = opts.colGap ?? 0.9
  const align = opts.alignColumns !== false
  const alignTol = opts.alignTolerance ?? 0.5
  const minConf = opts.minConfidence ?? 0

  const usable = words.filter(
    (w: OcrWord) => w.text.trim().length > 0 && w.confidence >= minConf,
  )
  if (usable.length === 0) {
    return { text: '', rowCount: 0, wordCount: 0, columnCount: 0, medianHeight: 0 }
  }

  const medH = median(usable.map((w: OcrWord) => Math.max(1, w.y1 - w.y0))) || 12
  const tol = Math.max(2, medH * rowTol)

  const sorted = usable
    .slice()
    .sort(
      (a: OcrWord, b: OcrWord) =>
        (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0,
    )

  const rows: OcrWord[][] = []
  let cur: OcrWord[] = []
  let curY = 0
  for (const w of sorted) {
    const cy = (w.y0 + w.y1) / 2
    if (cur.length === 0) {
      cur = [w]
      curY = cy
      continue
    }
    if (Math.abs(cy - curY) <= tol) {
      cur.push(w)
      curY = (curY * (cur.length - 1) + cy) / cur.length
    } else {
      rows.push(cur)
      cur = [w]
      curY = cy
    }
  }
  if (cur.length > 0) rows.push(cur)

  const gapPx = Math.max(3, medH * colGap)

  const rowCells: GridCell[][] = rows.map((row: OcrWord[]) => {
    const ws = row.slice().sort((a: OcrWord, b: OcrWord) => a.x0 - b.x0)
    const cells: GridCell[] = []
    let acc: GridCell | null = null
    for (const w of ws) {
      if (!acc) {
        acc = { text: w.text, x0: w.x0, x1: w.x1 }
        continue
      }
      if (w.x0 - acc.x1 > gapPx) {
        cells.push(acc)
        acc = { text: w.text, x0: w.x0, x1: w.x1 }
      } else {
        acc.text += ` ${w.text}`
        acc.x1 = w.x1
      }
    }
    if (acc) cells.push(acc)
    return cells
  })

  let grid: string[][] = []

  if (align) {
    const cols: Array<{ sum0: number; sum1: number; n: number }> = []
    const index = new Map<GridCell, number>()
    const flat: GridCell[] = []
    for (const cells of rowCells) for (const c of cells) flat.push(c)
    flat.sort((a: GridCell, b: GridCell) => a.x0 - b.x0)

    for (const cell of flat) {
      const width = Math.max(1, cell.x1 - cell.x0)
      let best = -1
      let bestRatio = 0
      for (let i = 0; i < cols.length; i += 1) {
        const c0 = cols[i].sum0 / cols[i].n
        const c1 = cols[i].sum1 / cols[i].n
        const overlap = Math.min(cell.x1, c1) - Math.max(cell.x0, c0)
        const ratio = overlap / Math.max(1, Math.min(width, c1 - c0))
        if (ratio > bestRatio) {
          bestRatio = ratio
          best = i
        }
      }
      if (best >= 0 && bestRatio >= alignTol) {
        cols[best].sum0 += cell.x0
        cols[best].sum1 += cell.x1
        cols[best].n += 1
        index.set(cell, best)
      } else {
        cols.push({ sum0: cell.x0, sum1: cell.x1, n: 1 })
        index.set(cell, cols.length - 1)
      }
    }

    const order = cols
      .map((c, i: number) => ({ i, x: c.sum0 / c.n }))
      .sort((a, b) => a.x - b.x)
      .map((o) => o.i)
    const rank = new Map<number, number>()
    order.forEach((ci: number, r: number) => rank.set(ci, r))

    const width = cols.length
    grid = rowCells.map((cells: GridCell[]) => {
      const arr: string[] = new Array(width).fill('')
      for (const c of cells) {
        const ci = index.get(c)
        if (ci === undefined) continue
        const r = rank.get(ci)
        if (r === undefined) continue
        arr[r] = arr[r] ? `${arr[r]} ${c.text}` : c.text
      }
      return arr
    })
  } else {
    grid = rowCells.map((cells: GridCell[]) => cells.map((c: GridCell) => c.text))
  }

  const rawWidth = grid.reduce((m: number, r: string[]) => Math.max(m, r.length), 0)

  const keep: number[] = []
  for (let c = 0; c < rawWidth; c += 1) {
    let hasData = false
    for (const row of grid) {
      if ((row[c] ?? '').trim().length > 0) {
        hasData = true
        break
      }
    }
    if (hasData) keep.push(c)
  }

  if (keep.length === 0) {
    return {
      text: '',
      rowCount: 0,
      wordCount: usable.length,
      columnCount: 0,
      medianHeight: medH,
    }
  }

  const compact = grid.map((row: string[]) => {
    const aligned = keep.map((c: number) => row[c] ?? '')
    let start = 0
    while (start < aligned.length && aligned[start].trim().length === 0) start += 1
    const shifted = aligned.slice(start)
    while (shifted.length < keep.length) shifted.push('')
    return shifted
  })

  const lines = compact.map((row: string[]) => row.join(delimiter))

  return {
    text: lines.join('\n'),
    rowCount: lines.length,
    wordCount: usable.length,
    columnCount: keep.length,
    medianHeight: medH,
  }
}

function collectWords(data: any): OcrWord[] {
  const out: OcrWord[] = []
  const blocks: any[] = Array.isArray(data?.blocks) ? data.blocks : []
  for (const block of blocks) {
    const paragraphs: any[] = Array.isArray(block?.paragraphs) ? block.paragraphs : []
    for (const paragraph of paragraphs) {
      const lines: any[] = Array.isArray(paragraph?.lines) ? paragraph.lines : []
      for (const line of lines) {
        const words: any[] = Array.isArray(line?.words) ? line.words : []
        for (const word of words) {
          const text = String(word?.text ?? '').trim()
          const bbox = word?.bbox
          if (!text || !bbox) continue
          out.push({
            text,
            x0: Number(bbox.x0) || 0,
            y0: Number(bbox.y0) || 0,
            x1: Number(bbox.x1) || 0,
            y1: Number(bbox.y1) || 0,
            confidence: Number(word?.confidence) || 0,
          })
        }
      }
    }
  }
  return out
}

function lettersCount(value: string): number {
  const found = value.match(/\p{L}/gu)
  return found ? found.length : 0
}

function cleanName(raw: string): string {
  let s = raw.replace(/[|_~`^*<>[\]{}\\/]+/g, ' ')
  s = s.replace(/[^\p{L}'’.,\- ]+/gu, ' ')
  s = s.replace(/\s{2,}/g, ' ').trim()
  s = s.replace(/^[.,\-’'\s]+/, '')
  s = s.replace(/[.,\-’'\s]+$/, '')
  return s.trim()
}

function toNumber(raw: string): number {
  const n = Number.parseFloat(raw.replace(',', '.').replace(/\s|%/g, ''))
  return Number.isFinite(n) ? n : 0
}

function tokenKindOf(clean: string): TokenKind {
  if (!/\d/.test(clean)) return 'empty'
  if (/^\d{1,2}:\d{2}$/.test(clean)) return 'time'
  if (clean.includes('/')) return 'pair'
  if (clean.endsWith('%')) return 'percent'
  if (/^[+-]\d+$/.test(clean)) return 'signed'
  return 'int'
}

export function makeToken(raw: string, range: SourceRange): StatToken {
  const clean = raw.replace(/\s/g, '')
  const kind = tokenKindOf(clean)
  if (kind === 'empty') return { raw: '', kind, a: 0, b: null, range }
  if (kind === 'time') {
    const parts = clean.split(':')
    return {
      raw: clean,
      kind,
      a: toNumber(parts[0]),
      b: Math.min(59, toNumber(parts[1])),
      range,
    }
  }
  if (kind === 'pair') {
    const parts = clean.split('/')
    return { raw: clean, kind, a: toNumber(parts[0]), b: toNumber(parts[1]), range }
  }
  if (kind === 'percent') return { raw: clean, kind, a: toNumber(clean), b: null, range }
  if (kind === 'signed') return { raw: clean, kind, a: toNumber(clean), b: null, range }
  return { raw: clean, kind, a: toNumber(clean), b: null, range }
}

interface RestSplit {
  name: string
  nameRange: SourceRange | null
  tokens: StatToken[]
}

function splitNameAndStats(rest: string, base: number): RestSplit {
  const hits: number[] = []
  STAT_RE.lastIndex = 0
  let m: RegExpExecArray | null = STAT_RE.exec(rest)
  while (m !== null) {
    hits.push(m.index)
    m = STAT_RE.exec(rest)
  }

  if (hits.length === 0) {
    return {
      name: cleanName(rest),
      nameRange: { start: base, end: base + rest.length },
      tokens: [],
    }
  }

  let cutIndex = -1
  for (const index of hits) {
    if (rest.slice(0, index).trim().length === 0) continue
    if (lettersCount(rest.slice(index).replace(STAT_RE, ' ')) < 2) {
      cutIndex = index
      break
    }
  }
  if (cutIndex < 0) {
    const gap = rest.search(/\s{2,}\d|\t\d/)
    if (gap > 0) cutIndex = gap
  }
  if (cutIndex < 0) {
    return {
      name: cleanName(rest),
      nameRange: { start: base, end: base + rest.length },
      tokens: [],
    }
  }

  const name = cleanName(rest.slice(0, cutIndex))
  const tail = rest.slice(cutIndex)
  const tailBase = base + cutIndex
  const tokens: StatToken[] = []
  STAT_RE.lastIndex = 0
  let t: RegExpExecArray | null = STAT_RE.exec(tail)
  while (t !== null) {
    tokens.push(
      makeToken(t[0], {
        start: tailBase + t.index,
        end: tailBase + t.index + t[0].length,
      }),
    )
    t = STAT_RE.exec(tail)
  }

  const nameRange: SourceRange = { start: base, end: base + cutIndex }
  if (lettersCount(name) >= 2) return { name, nameRange, tokens }

  const runs = rest.match(/[\p{L}'’.,\- ]{3,}/gu)
  if (runs && runs.length > 0) {
    const sorted = runs
      .slice()
      .sort((a: string, b: string) => b.trim().length - a.trim().length)
    const fallback = cleanName(sorted[0])
    if (lettersCount(fallback) >= 2) return { name: fallback, nameRange, tokens }
  }
  return { name: '', nameRange: null, tokens }
}

interface TextCell {
  text: string
  range: SourceRange
}

function splitCells(line: string, delimiter: string, base: number): TextCell[] {
  const out: TextCell[] = []
  let cursor = 0
  for (const part of line.split(delimiter)) {
    const lead = part.length - part.trimStart().length
    const trimmed = part.trim()
    out.push({
      text: trimmed,
      range: {
        start: base + cursor + lead,
        end: base + cursor + lead + trimmed.length,
      },
    })
    cursor += part.length + delimiter.length
  }
  return out
}

interface LineParse {
  player: ExtractedPlayer | null
  reason: LineReason
  delimited: boolean
}

function parseDelimited(
  line: string,
  base: number,
  lineNo: number,
  delimiter: string,
  opts: ParseOptions,
): LineParse {
  const cells = splitCells(line, delimiter, base)
  const keepEmpty = opts.keepEmptyCells !== false
  const firstIsNumber = opts.firstColIsNumber === true

  let number = Number.NaN
  let numberRange: SourceRange | null = null
  let name = ''
  let nameRange: SourceRange | null = null
  let statStart = 1

  const head = cells[0]?.text ?? ''
  const lead = head.match(/^#?\s*(\d{1,3})\s*[.\-–):]?\s*(.*)$/)

  if (firstIsNumber) {
    number = Number.parseInt(head, 10)
    numberRange = cells[0]?.range ?? null
    name = cleanName(cells[1]?.text ?? '')
    nameRange = cells[1]?.range ?? null
    statStart = 2
  } else if (lead && /\d/.test(head)) {
    number = Number.parseInt(lead[1], 10)
    const digitsAt = head.indexOf(lead[1])
    numberRange = {
      start: (cells[0]?.range.start ?? base) + digitsAt,
      end: (cells[0]?.range.start ?? base) + digitsAt + lead[1].length,
    }
    const rest = (lead[2] ?? '').trim()
    if (lettersCount(rest) >= 2) {
      name = cleanName(rest)
      const at = head.length - (lead[2] ?? '').length
      nameRange = {
        start: (cells[0]?.range.start ?? base) + at,
        end: cells[0]?.range.end ?? base,
      }
      statStart = 1
    } else if (lettersCount(cells[1]?.text ?? '') >= 2) {
      name = cleanName(cells[1]?.text ?? '')
      nameRange = cells[1]?.range ?? null
      statStart = 2
    } else {
      statStart = 1
    }
  } else if (lettersCount(head) >= 2 && /^\d{1,3}$/.test(cells[1]?.text ?? '')) {
    name = cleanName(head)
    nameRange = cells[0]?.range ?? null
    number = Number.parseInt(cells[1]?.text ?? '', 10)
    numberRange = cells[1]?.range ?? null
    statStart = 2
  } else {
    return { player: null, reason: 'no-number', delimited: true }
  }

  if (!Number.isFinite(number) || number < 0 || number > 999) {
    return { player: null, reason: 'no-number', delimited: true }
  }

  const tokens: StatToken[] = []
  for (let i = statStart; i < cells.length; i += 1) {
    const cell = cells[i]
    const token = makeToken(cell.text, cell.range)
    if (token.kind === 'empty' && !keepEmpty) continue
    tokens.push(token)
  }

  return {
    player: { number, name, tokens, lineNo, numberRange, nameRange },
    reason: 'ok',
    delimited: true,
  }
}

export function parseLineAt(
  raw: string,
  base: number,
  lineNo: number,
  opts: ParseOptions = {},
): LineParse {
  const delimiter = opts.delimiter ?? ''
  const line = delimiter === '\t' ? raw.trim() : raw.replace(/\t/g, '  ').trim()
  const lead = raw.length - raw.trimStart().length
  const lineBase = base + lead

  if (!line) return { player: null, reason: 'empty', delimited: false }

  const delimited = delimiter.length > 0 && line.includes(delimiter)
  if (opts.skipHeaders !== false && SKIP_LINE.test(line)) {
    return { player: null, reason: 'header', delimited }
  }
  if (delimited) return parseDelimited(line, lineBase, lineNo, delimiter, opts)

  const leadMatch = line.match(LEAD_RE)
  if (leadMatch) {
    const number = Number.parseInt(leadMatch[1], 10)
    if (Number.isFinite(number) && number >= 0 && number <= 999) {
      const rest = leadMatch[2] ?? ''
      const restStart = lineBase + line.length - rest.length
      const cut = rest
        ? splitNameAndStats(rest, restStart)
        : { name: '', nameRange: null, tokens: [] }
      const digitsAt = line.indexOf(leadMatch[1])
      return {
        player: {
          number,
          name: cut.name,
          tokens: cut.tokens,
          lineNo,
          numberRange: {
            start: lineBase + digitsAt,
            end: lineBase + digitsAt + leadMatch[1].length,
          },
          nameRange: cut.nameRange,
        },
        reason: 'ok',
        delimited: false,
      }
    }
  }

  const trail = line.match(TRAIL_RE)
  if (trail) {
    const name = cleanName(trail[1])
    const number = Number.parseInt(trail[2], 10)
    if (lettersCount(name) >= 2 && Number.isFinite(number)) {
      const digitsAt = line.lastIndexOf(trail[2])
      return {
        player: {
          number,
          name,
          tokens: [],
          lineNo,
          numberRange: {
            start: lineBase + digitsAt,
            end: lineBase + digitsAt + trail[2].length,
          },
          nameRange: { start: lineBase, end: lineBase + trail[1].length },
        },
        reason: 'ok',
        delimited: false,
      }
    }
  }

  const hash = line.match(HASH_RE)
  if (hash && hash.index !== undefined) {
    const name = cleanName(hash[2])
    const number = Number.parseInt(hash[1], 10)
    if (lettersCount(name) >= 2 && Number.isFinite(number)) {
      const digitsAt = hash.index + 1
      const nameAt = hash.index + hash[0].length - hash[2].length
      return {
        player: {
          number,
          name,
          tokens: [],
          lineNo,
          numberRange: {
            start: lineBase + digitsAt,
            end: lineBase + digitsAt + hash[1].length,
          },
          nameRange: {
            start: lineBase + nameAt,
            end: lineBase + nameAt + hash[2].length,
          },
        },
        reason: 'ok',
        delimited: false,
      }
    }
  }

  return { player: null, reason: 'no-number', delimited }
}

interface RawLine {
  raw: string
  start: number
  lineNo: number
}

export function splitLinesWithOffsets(text: string): RawLine[] {
  const out: RawLine[] = []
  const re = /\r\n|\n|\r/g
  let last = 0
  let lineNo = 1
  let m: RegExpExecArray | null = re.exec(text)
  while (m !== null) {
    out.push({ raw: text.slice(last, m.index), start: last, lineNo })
    last = m.index + m[0].length
    lineNo += 1
    m = re.exec(text)
  }
  out.push({ raw: text.slice(last), start: last, lineNo })
  return out
}

/**
 * Fuente única de verdad del recorte: primera y última línea (1-indexed,
 * absolutas sobre el texto original). `null`/`undefined` significan «sin marcar».
 * El texto nunca se mutila; solo se decide qué líneas entran en el análisis.
 */
export function resolveLineSelection(
  total: number,
  opts: ParseOptions = {},
): LineSelection {
  const pick = (v: number | null | undefined): number | null => {
    if (v == null) return null
    const n = Math.floor(Number(v))
    return Number.isFinite(n) ? n : null
  }

  const start = pick(opts.startLine)
  const end = pick(opts.endLine)

  let from = start != null ? start : 1
  let to = end != null ? end : total

  from = Math.max(1, from)
  to = Math.min(total, to)

  return { from, to, total }
}

export function isLineIncluded(lineNo: number, sel: LineSelection): boolean {
  return lineNo >= sel.from && lineNo <= sel.to
}

export function includedLineCount(sel: LineSelection): number {
  return Math.max(0, sel.to - sel.from + 1)
}

function putPlayer(map: Map<number, ExtractedPlayer>, player: ExtractedPlayer): void {
  const prev = map.get(player.number)
  if (!prev) {
    map.set(player.number, player)
    return
  }
  const better =
    player.tokens.length > prev.tokens.length ||
    (player.tokens.length === prev.tokens.length && player.name.length > prev.name.length)
  if (better) map.set(player.number, player)
}

function detectOpponent(lines: string[]): string | undefined {
  for (const line of lines) {
    if (!/\bvs\.?\b|\bcontra\b/i.test(line)) continue
    const parts = line.split(/\bvs\.?\b|\bcontra\b/i)
    if (parts.length < 2) continue
    const candidate = cleanName(parts[parts.length - 1])
    if (candidate.length >= 3 && lettersCount(candidate) >= 3) return candidate
  }
  return undefined
}

export function parseRosterText(
  text: string,
  opts: ParseOptions = {},
): ExtractionResult {
  const rawLines = splitLinesWithOffsets(text)
  const sel = resolveLineSelection(rawLines.length, opts)

  const map = new Map<number, ExtractedPlayer>()
  const kept: string[] = []

  for (const line of rawLines) {
    if (!isLineIncluded(line.lineNo, sel)) continue
    kept.push(line.raw)
    const parsed = parseLineAt(line.raw, line.start, line.lineNo, opts)
    if (parsed.player) putPlayer(map, parsed.player)
  }

  const players = Array.from(map.values()).sort(
    (a: ExtractedPlayer, b: ExtractedPlayer) => a.number - b.number,
  )

  return {
    players,
    opponentName: detectOpponent(kept),
    rawText: text,
    plainText: text,
    words: [],
    confidence: null,
    rowCount: kept.length,
    columnCount: 0,
  }
}

export function analyzeLines(
  text: string,
  opts: ParseOptions = {},
): LineDiagnostic[] {
  const rawLines = splitLinesWithOffsets(text)
  const sel = resolveLineSelection(rawLines.length, opts)
  return rawLines.map((line: RawLine) => {
    const parsed = parseLineAt(line.raw, line.start, line.lineNo, opts)
    return {
      lineNo: line.lineNo,
      raw: line.raw,
      start: line.start,
      reason: parsed.reason,
      player: parsed.player,
      delimited: parsed.delimited,
      included: isLineIncluded(line.lineNo, sel),
    }
  })
}

async function preprocess(
  file: File,
  opts: Required<Pick<ExtractOptions, 'enhance' | 'binarize' | 'threshold' | 'targetSize'>>,
): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>(
      (resolve: (i: HTMLImageElement) => void, reject: (e: Error) => void) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = () => reject(new Error('Imagen no válida'))
        image.src = url
      },
    )

    const longest = Math.max(img.width, img.height)
    const scale = Math.min(3, Math.max(0.4, opts.targetSize / Math.max(1, longest)))
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('No se pudo preparar la imagen')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, w, h)

    if (opts.enhance || opts.binarize) {
      const frame = ctx.getImageData(0, 0, w, h)
      const px = frame.data
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
        let v = opts.enhance ? (lum - 128) * 1.4 + 134 : lum
        if (opts.binarize) v = v >= opts.threshold ? 255 : 0
        if (v < 0) v = 0
        else if (v > 255) v = 255
        px[i] = v
        px[i + 1] = v
        px[i + 2] = v
      }
      ctx.putImageData(frame, 0, 0)
    }
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function getWorker(lang: OcrLang): Promise<any> {
  const cached = workers.get(lang)
  if (cached) return cached
  const promise = (async () => {
    const lib = await loadLib()
    return await lib.createWorker(lang, 1, {
      logger: (m: { status?: string; progress?: number }) => {
        if (!sink) return
        const raw = typeof m?.progress === 'number' ? m.progress : 0
        const status = m?.status ?? ''
        sink(/recogniz/i.test(status) ? 60 + raw * 40 : raw * 60, status)
      },
      errorHandler: (err: any) => {
        console.error('[OCR]', err)
      },
    })
  })()
  workers.set(lang, promise)
  promise.catch(() => workers.delete(lang))
  return promise
}

export function useRivalImageExtractor() {
  const [state, setState] = useState<ExtractorState>({
    phase: 'idle',
    progress: 0,
    status: '',
    error: null,
    busy: false,
  })
  const runRef = useRef(0)

  const cancel = useCallback(() => {
    cancelToken += 1
    runRef.current = cancelToken
    sink = null
    const w = currentWorker
    currentWorker = null
    workers.clear()
    if (w) {
      try {
        void w.terminate()
      } catch {
        /* noop */
      }
    }
    setState({ phase: 'idle', progress: 0, status: '', error: null, busy: false })
  }, [])

  const reset = useCallback(() => {
    setState((s: ExtractorState) => ({ ...s, error: null, status: '' }))
  }, [])

  const extractFromImage = useCallback(
    async (file: File, options?: ExtractOptions): Promise<ExtractionResult> => {
      const lang: OcrLang = options?.lang ?? 'spa+eng'
      const layout: OcrLayout = options?.layout ?? 'block'
      const enhance = options?.enhance ?? true
      const binarize = options?.binarize ?? false
      const threshold = options?.threshold ?? 150
      const targetSize = options?.targetSize ?? 2000

      cancelToken += 1
      const token = cancelToken
      runRef.current = token
      const alive = (): boolean => token === cancelToken

      sink = (pct: number, status: string) => {
        if (!alive()) return
        setState((s: ExtractorState) => ({
          ...s,
          phase: /recogniz/i.test(status) ? 'recognizing' : 'loading',
          progress: Math.max(3, Math.min(99, Math.round(pct))),
          status,
        }))
      }

      setState({ phase: 'preparing', progress: 3, status: 'preparing', error: null, busy: true })

      try {
        const canvas = await preprocess(file, { enhance, binarize, threshold, targetSize })
        if (!alive()) throw new Error('CANCELLED')
        setState((s: ExtractorState) => ({ ...s, phase: 'loading', progress: 6, status: 'loading' }))

        const worker = await getWorker(lang)
        if (!alive()) throw new Error('CANCELLED')
        currentWorker = worker
        await worker.setParameters({
          tessedit_pageseg_mode: PSM_VALUE[layout],
          preserve_interword_spaces: '1',
          user_defined_dpi: '300',
        })

        setState((s: ExtractorState) => ({
          ...s,
          phase: 'recognizing',
          progress: 62,
          status: 'recognizing text',
        }))

        const result: any = await worker.recognize(canvas, {}, { text: true, blocks: true })
        if (!alive()) throw new Error('CANCELLED')

        const plainText = String(result?.data?.text ?? '')
        const words = collectWords(result?.data)
        const rebuilt = rebuildText(words, { delimiter: DEFAULT_DELIMITER })
        const rawText = rebuilt.text.trim().length > 0 ? rebuilt.text : plainText
        const rawConfidence = result?.data?.confidence

        sink = null
        currentWorker = null
        setState({ phase: 'done', progress: 100, status: 'done', error: null, busy: false })

        const parsed = parseRosterText(rawText, {
          delimiter: DEFAULT_DELIMITER,
          keepEmptyCells: true,
          skipHeaders: true,
        })

        return {
          ...parsed,
          rawText,
          plainText,
          words,
          rowCount: rebuilt.rowCount || plainText.split(/\r?\n/).length,
          columnCount: rebuilt.columnCount,
          confidence:
            typeof rawConfidence === 'number' && Number.isFinite(rawConfidence)
              ? Math.round(rawConfidence)
              : null,
        }
      } catch (err: any) {
        const message = String(err?.message ?? '')
        sink = null
        currentWorker = null
        if (message === 'CANCELLED' || !alive()) {
          setState({ phase: 'idle', progress: 0, status: '', error: null, busy: false })
          throw new Error('CANCELLED')
        }
        setState({
          phase: 'error',
          progress: 0,
          status: '',
          error: message || 'No se pudo procesar la imagen',
          busy: false,
        })
        throw err
      }
    },
    [],
  )

  return { ...state, modelLoaded: workers.size > 0, extractFromImage, cancel, reset }
}