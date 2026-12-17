import {
  rebuildText,
  type OcrWord,
} from '@/lib/hooks/useRivalImageExtractor'

export type SourceKind = 'image' | 'pdf' | 'xlsx'

export interface SourceLimits {
  maxChars: number
  maxPdfPages: number
  maxWords: number
  maxImageMb: number
  maxPdfMb: number
  maxXlsxMb: number
}

export const DEFAULT_LIMITS: SourceLimits = {
  maxChars: 120000,
  maxPdfPages: 12,
  maxWords: 20000,
  maxImageMb: 15,
  maxPdfMb: 12,
  maxXlsxMb: 6,
}

export interface SourceMeta {
  kind: SourceKind
  fileName: string
  analyzedChars: number
  rawChars: number
  pages: number | null
  rows: number | null
  words: number
  truncated: boolean
}

const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif']
const XLSX_EXT = ['xlsx', 'xls', 'csv']
const PDF_EXT = ['pdf']

export function detectKind(file: File): SourceKind | null {
  const name = (file.name || '').toLowerCase()
  const ext = name.includes('.') ? (name.split('.').pop() ?? '') : ''
  const mime = (file.type || '').toLowerCase()
  if (IMAGE_EXT.includes(ext) || mime.startsWith('image/')) return 'image'
  if (PDF_EXT.includes(ext) || mime === 'application/pdf') return 'pdf'
  if (
    XLSX_EXT.includes(ext) ||
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    mime === 'text/csv'
  )
    return 'xlsx'
  return null
}

export function validateFile(
  file: File,
  kind: SourceKind,
  limits: SourceLimits,
): boolean {
  const mb = file.size / (1024 * 1024)
  const cap =
    kind === 'image' ? limits.maxImageMb : kind === 'pdf' ? limits.maxPdfMb : limits.maxXlsxMb
  return mb <= cap
}

/** Recorta la lista de palabras para no analizar más caracteres de los permitidos. */
export function capWords(
  words: OcrWord[],
  maxChars: number,
  maxWords: number,
): { words: OcrWord[]; chars: number; truncated: boolean } {
  let chars = 0
  const out: OcrWord[] = []
  for (const w of words) {
    if (out.length >= maxWords || chars + w.text.length > maxChars) {
      return { words: out, chars, truncated: true }
    }
    out.push(w)
    chars += w.text.length + 1
  }
  return { words: out, chars, truncated: false }
}

let pdfjsPromise: Promise<any> | null = null

async function loadPdfjs(): Promise<any> {
  if (pdfjsPromise) return pdfjsPromise
  pdfjsPromise = (async () => {
    const lib: any = await import('pdfjs-dist')
    try {
      lib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString()
    } catch {
      /* se reintenta con CDN en extractFromPdf */
    }
    return lib
  })()
  pdfjsPromise.catch(() => {
    pdfjsPromise = null
  })
  return pdfjsPromise
}

export async function extractFromPdf(
  file: File,
  limits: SourceLimits,
): Promise<{ words: OcrWord[]; pages: number; rawChars: number; truncated: boolean }> {
  const lib = await loadPdfjs()
  let doc: any
  try {
    doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise
  } catch {
    lib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${lib.version}/build/pdf.worker.min.mjs`
    doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise
  }

  const totalPages: number = doc.numPages ?? 0
  const pages = Math.min(totalPages, limits.maxPdfPages)
  const words: OcrWord[] = []
  let rawChars = 0
  let truncated = totalPages > pages

  for (let p = 1; p <= pages; p += 1) {
    const page = await doc.getPage(p)
    const vp = page.getViewport({ scale: 1 })
    const tc = await page.getTextContent()
    for (const item of tc.items as any[]) {
      const str = String(item?.str ?? '')
      if (!str.trim()) continue
      if (words.length >= limits.maxWords || rawChars + str.length > limits.maxChars) {
        truncated = true
        break
      }
      const x = Number(item.transform?.[4] ?? 0)
      const yTop = vp.height - Number(item.transform?.[5] ?? 0)
      const y = (p - 1) * 1000000 + yTop
      const w = Number(item.width ?? 0) || str.length * 6
      const h = Number(item.height ?? 8) || 8
      words.push({ text: str, x0: x, y0: y, x1: x + w, y1: y + h, confidence: 100 })
      rawChars += str.length + 1
    }
    if (truncated) break
    page.cleanup?.()
  }

  await doc.destroy?.()
  return { words, pages, rawChars, truncated }
}

export async function extractFromXlsx(
  file: File,
  limits: SourceLimits,
  delimiter: string,
): Promise<{
  text: string
  rows: number
  rawChars: number
  analyzedChars: number
  truncated: boolean
}> {
  const XLSX: any = await import('xlsx')
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const sheetName: string | undefined = wb.SheetNames?.[0]
  if (!sheetName) {
    return { text: '', rows: 0, rawChars: 0, analyzedChars: 0, truncated: false }
  }
  const ws = wb.Sheets[sheetName]
  const matrix: any[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    raw: false,
    defval: '',
  })

  const lines: string[] = []
  let analyzed = 0
  let raw = 0
  let rows = 0
  let truncated = false

  for (const row of matrix) {
    const cells = (Array.isArray(row) ? row : []).map((c: any) =>
      String(c ?? '').replace(/\s+/g, ' ').trim(),
    )
    raw += cells.join(' ').length + 1
    if (cells.every((c: string) => c === '')) continue
    const line = cells.join(delimiter)
    if (analyzed + line.length > limits.maxChars) {
      truncated = true
      break
    }
    lines.push(line)
    analyzed += line.length + 1
    rows += 1
  }

  return { text: lines.join('\n'), rows, rawChars: raw, analyzedChars: analyzed, truncated }
}

export { rebuildText }