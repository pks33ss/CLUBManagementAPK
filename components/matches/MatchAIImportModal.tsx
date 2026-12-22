'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useLocale } from 'next-intl'
import { Modal, Button, Select } from '@/components/ui'
import {
  useRivalImageExtractor,
  analyzeLines,
  parseRosterText,
  rebuildText,
  splitLinesWithOffsets,
  resolveLineSelection,
  isLineIncluded,
  includedLineCount,
  DEFAULT_DELIMITER,
  type ExtractedPlayer,
  type LineDiagnostic,
  type OcrWord,
  type SourceRange,
  type OcrLang,
  type OcrLayout,
} from '@/lib/hooks/useRivalImageExtractor'
import {
  buildStats,
  columnCount,
  columnSignature,
  derivedTotals,
  detectPreset,
  emptyStats,
  fillRate,
  guessMapping,
  kindAt,
  KIND_COLOR,
  KIND_LABEL_EN,
  KIND_LABEL_ES,
  samplesAt,
  shiftTargets,
  targetsForKind,
  TARGET_LABEL_EN,
  TARGET_LABEL_ES,
  type ImportPlayer,
  type MapTarget,
  type MappingPreset,
} from '@/lib/rivals/importMapping'
import { rivalsApi, type RivalMappingTemplate } from '@/lib/api/rivals'
import { invalidateCache } from '@/lib/api'
import {
  detectKind,
  validateFile,
  extractFromPdf,
  extractFromXlsx,
  capWords,
  DEFAULT_LIMITS,
  type SourceLimits,
  type SourceMeta,
} from '@/lib/rivals/fileSources'
import {
  buildMatchPlan,
  commitMatchPlan,
  hasAnyStat,
  statsToCsv,
  toMatchStats,
  type MatchCommitResult,
  type MatchImportMode,
  type MatchImportRow,
  type MatchPlayerLite,
  type MatchStatInput,
} from '@/lib/matches/aiStatsImport'
import { computeValuationFromBreakdown } from '@/lib/stats/valuation'

interface Props {
  open: boolean
  onClose: () => void
  enabled: boolean
  teamId: string
  matchLabel: string
  players: MatchPlayerLite[]
  onSaveStats: (playerId: string, stats: MatchStatInput) => Promise<void>
  onCreatePlayers?: (rows: { number: number; name: string }[]) => Promise<MatchPlayerLite[]>
  onFinished?: (result: MatchCommitResult) => void | Promise<void>
}

type Step = 'upload' | 'processing' | 'review' | 'done'
type DelimChoice = '|' | ';' | ',' | '·' | 'tab' | 'custom'
type MarkingMode = 'none' | 'start' | 'end'
type Focus = { kind: 'column'; index: number } | { kind: 'numbers' } | { kind: 'names' } | null

interface Seg {
  text: string
  hit: boolean
  cut: boolean
}

const ES = {
  title: 'Importar estadísticas con IA',
  lockedTitle: 'Función PRO',
  lockedSubtitle: 'La lectura automática de actas está disponible en los planes PRO y ENTERPRISE.',
  upgrade: 'Mejorar a PRO',
  later: 'Ahora no',
  benefits: 'Con PRO desbloqueas',
  b1: 'Foto del acta, PDF o Excel → estadísticas del partido',
  b2: 'Procesado en tu dispositivo: la imagen nunca se sube',
  b3: 'Emparejado automático con la plantilla del partido',
  b4: 'Plantillas de columnas compartidas con el scouting',
  match: 'Partido',
  roster: 'Plantilla del partido',
  rosterCount: 'jugadores convocados',
  drop: 'Arrastra el acta aquí',
  dropHint: 'Foto, PDF, Excel/CSV · o pega el texto',
  srcImage: 'Imagen',
  camera: 'Cámara',
  srcExcel: 'Excel / CSV',
  srcPdf: 'PDF',
  paste: 'Pegar texto',
  pasteNotice:
    'Modo texto: pega aquí el acta del partido. Marca las columnas con el separador y asigna cada métrica a la derecha.',
  tips: 'Para leer mejor',
  tip1: 'Encuadra la tabla de jugadores con sus columnas de estadísticas.',
  tip2: 'Evita reflejos: luz difusa y papel plano.',
  tip3: 'Las capturas de pantalla dan el mejor resultado.',
  lang: 'Idioma',
  langBoth: 'Español + Inglés',
  langSpa: 'Español',
  langEng: 'Inglés',
  layout: 'Segmentación',
  layoutBlock: 'Bloque de tabla (recomendado)',
  layoutAuto: 'Página completa',
  layoutColumn: 'Columna única',
  layoutLine: 'Línea única',
  layoutSparse: 'Texto disperso',
  enhance: 'Contraste',
  binarize: 'Blanco y negro',
  threshold: 'Umbral',
  targetSize: 'Resolución',
  maxChars: 'Máx. caracteres (miles)',
  maxPages: 'Máx. páginas PDF',
  processing: 'Leyendo el acta',
  readingSource: 'Leyendo archivo…',
  phPreparing: 'Preparando imagen',
  phLoading: 'Descargando motor de lectura (solo la primera vez)',
  phRecognizing: 'Reconociendo palabras y posiciones',
  cancel: 'Cancelar lectura',
  cancelled: 'Lectura cancelada.',
  maximize: 'Maximizar',
  restore: 'Restaurar tamaño',
  close: 'Cerrar',
  srcPanel: 'Fuente del documento',
  srcChars: 'caracteres',
  srcPages: 'páginas',
  srcRows: 'filas',
  srcWords: 'palabras',
  srcTruncated: 'Archivo grande: se analizó solo una parte. Sube los límites y pulsa Releer.',
  releerSource: 'Releer archivo',
  badType: 'Tipo de archivo no admitido. Usa imagen, Excel/CSV o PDF.',
  tooBig: 'El archivo supera el tamaño máximo permitido',
  imagePanel: 'Imagen',
  imageDirty: 'Ajustes cambiados · pulsa Releer',
  reprocess: 'Releer',
  geometry: 'Reconstrucción por filas',
  geometryHint: 'El texto se reconstruye desde la posición de cada palabra, no del flujo del OCR.',
  rowTolerance: 'Tolerancia de fila',
  colGap: 'Separación de columnas',
  alignTolerance: 'Solape de columna',
  minConfidence: 'Confianza mínima',
  alignColumns: 'Alinear columnas entre filas',
  lockText: 'Bloquear texto editado',
  rebuild: 'Reconstruir',
  noGeometry: 'Sin posiciones de palabra: se usa el texto plano.',
  rows: 'filas',
  words: 'palabras',
  cols: 'columnas',
  cutPanel: 'Recorte de líneas',
  cutHint: 'Marca la primera y la última línea a analizar. El resto queda atenuado y tachado, pero no se borra.',
  markStart: 'Marcar inicio',
  markEnd: 'Marcar fin',
  startLine: 'Inicio',
  endLine: 'Fin',
  clearCut: 'Restaurar todas',
  dimCut: 'Atenuar',
  strikeCut: 'Tachar',
  included: 'analizadas',
  excluded: 'excluidas',
  ofTotal: 'de',
  hintStart: 'Haz clic en el texto, en la barra o en una fila de la tabla sobre la PRIMERA línea.',
  hintEnd: 'Haz clic en el texto, en la barra o en una fila de la tabla sobre la ÚLTIMA línea.',
  nothingIncluded: 'El recorte no deja ninguna línea. Amplía el rango o pulsa «Restaurar todas».',
  cutCleared: 'Recorte restaurado: vuelve a analizarse todo el texto.',
  live: 'en vivo',
  rangeTrack: 'Rango analizado · haz clic para saltar a una línea',
  textPanel: 'Texto reconstruido',
  textHint: 'Corrige el texto o mueve los controles. Todo se recalcula al instante.',
  delimiter: 'Separador',
  delimTab: 'Tabulador',
  delimCustom: 'Otro',
  customDelim: 'Separador',
  minSpaces: 'Espacios',
  fontSize: 'Letra',
  editorRows: 'Alto',
  spacesToDelim: 'Espacios → separador',
  tabsToDelim: 'Tabuladores → separador',
  insertDelim: 'Insertar en cursor',
  splitNumber: 'Separar dorsal',
  stripDelim: 'Quitar separadores',
  restoreOcr: 'Texto original',
  undo: 'Deshacer',
  keepEmpty: 'Mantener celdas vacías',
  skipHeaders: 'Omitir cabeceras y totales',
  firstColNumber: '1ª columna es el dorsal',
  wrap: 'Ajustar líneas',
  hlNumbers: 'Dorsales',
  hlNames: 'Nombres',
  hlClear: 'Quitar resaltado',
  hlHint: 'Haz clic en una columna para ver sus valores en el texto.',
  hlEmpty: 'Esa columna no tiene valores legibles.',
  hlCount: 'coincidencias',
  players: 'jugadores',
  skipped: 'ignoradas',
  uneven: 'Columnas desiguales en las líneas',
  even: 'Todas las filas tienen las mismas columnas.',
  noneDetected: 'No se reconoce ningún dorsal. Revisa el recorte, la reconstrucción o el separador.',
  reasonOk: 'OK',
  reasonHeader: 'Cabecera',
  reasonNoNumber: 'Sin dorsal',
  reasonEmpty: 'Vacía',
  reasonCut: 'Excluida',
  mapping: 'Asignación de columnas',
  mappingHint: 'Cada columna es una posición entre separadores.',
  preset: 'Formato',
  presetFeb: 'Acta oficial (FEB)',
  presetApp: 'App (GM24 / iScore)',
  presetRoster: 'Solo plantilla',
  col: 'Col',
  filled: 'con datos',
  lockMapping: 'Bloquear asignación',
  reguess: 'Reasignar',
  shiftLeft: 'Desplazar izquierda',
  shiftRight: 'Desplazar derecha',
  autoNote: 'Asignación recalculada al cambiar las columnas',
  clamp: 'Corregir anotados > intentados',
  noStats: 'Sin columnas de estadísticas',
  tplPanel: 'Plantillas de columnas',
  tplHint: 'Las mismas plantillas del scouting: guarda cómo leer un acta y reutilízala aquí.',
  tplEmpty: 'Aún no hay plantillas. Configura las columnas y guarda la primera.',
  tplNamePh: 'Nombre (ej. Acta FEB Júnior)',
  tplSave: 'Guardar',
  tplSaving: 'Guardando…',
  tplApply: 'Aplicar',
  tplApplied: 'Aplicada',
  tplDefault: 'Marcar como predeterminada',
  tplOverwrite: 'Sobrescribir con la configuración actual',
  tplRemove: 'Eliminar plantilla',
  tplWord: 'plantillas',
  tplCols: 'cols',
  matchPanel: 'Emparejado con el partido',
  matchHint: 'Cada jugador decodificado se empareja por dorsal y, si no coincide, por nombre.',
  mode: 'Modo',
  modeUpdate: 'Solo actualizar convocados',
  modeBoth: 'Actualizar y añadir nuevos',
  modeCreate: 'Solo añadir nuevos',
  planUpdate: 'Actualiza',
  planCreate: 'Nuevos',
  planSkip: 'Omite',
  planBad: 'Revisar',
  planStats: 'Con stats',
  nothingToWrite: 'No hay nada que escribir con este modo. Cambia el modo o revisa el emparejado.',
  noRoster: 'Este partido todavía no tiene jugadores. Añádelos antes o usa «Actualizar y añadir nuevos».',
  search: 'Buscar dorsal o nombre',
  onlyMatched: 'Solo emparejados',
  exportCsv: 'Exportar CSV',
  stUpdate: 'Actualiza',
  stCreate: 'Nuevo',
  stSkip: 'Omite',
  stInvalid: 'Inválido',
  stDuplicate: 'Duplicado',
  byNumber: 'por dorsal',
  byName: 'por nombre',
  unmatched: 'sin emparejar',
  totals: 'Totales',
  confirm: 'Guardar en el partido',
  committing: 'Guardando…',
  retry: 'Otra fuente',
  shortcut: 'Ctrl + Enter para guardar',
  doneTitle: 'Estadísticas guardadas',
  doneUpdated: 'Actualizados',
  doneCreated: 'Creados',
  doneSkipped: 'Omitidos',
  doneFailed: 'Fallidos',
  viewMatch: 'Volver al partido',
  importAnother: 'Importar otra',
  errorsTitle: 'Incidencias',
  useFile: 'Usar archivo',
  val: 'VAL',
  pts: 'PTS',
  reb: 'REB',
  ast: 'AST',
  min: 'MIN',
  name: 'JUGADOR',
}

const EN: Record<keyof typeof ES, string> = {
  title: 'Import stats with AI',
  lockedTitle: 'PRO feature',
  lockedSubtitle: 'Automatic scoresheet reading is available on PRO and ENTERPRISE plans.',
  upgrade: 'Upgrade to PRO',
  later: 'Not now',
  benefits: 'PRO unlocks',
  b1: 'Scoresheet photo, PDF or Excel → match stats',
  b2: 'Processed on your device: the image is never uploaded',
  b3: 'Automatic matching against the match roster',
  b4: 'Column templates shared with scouting',
  match: 'Match',
  roster: 'Match roster',
  rosterCount: 'called-up players',
  drop: 'Drop the scoresheet here',
  dropHint: 'Photo, PDF, Excel/CSV · or paste the text',
  srcImage: 'Image',
  camera: 'Camera',
  srcExcel: 'Excel / CSV',
  srcPdf: 'PDF',
  paste: 'Paste text',
  pasteNotice:
    'Text mode: paste the match scoresheet here. Mark columns with the separator and assign each metric on the right.',
  tips: 'For better reading',
  tip1: 'Frame the player table together with its stat columns.',
  tip2: 'Avoid glare: diffuse light, flat paper.',
  tip3: 'Screenshots give the best results.',
  lang: 'Language',
  langBoth: 'Spanish + English',
  langSpa: 'Spanish',
  langEng: 'English',
  layout: 'Segmentation',
  layoutBlock: 'Table block (recommended)',
  layoutAuto: 'Full page',
  layoutColumn: 'Single column',
  layoutLine: 'Single line',
  layoutSparse: 'Sparse text',
  enhance: 'Contrast',
  binarize: 'Black & white',
  threshold: 'Threshold',
  targetSize: 'Resolution',
  maxChars: 'Max chars (thousands)',
  maxPages: 'Max PDF pages',
  processing: 'Reading the scoresheet',
  readingSource: 'Reading file…',
  phPreparing: 'Preparing image',
  phLoading: 'Downloading OCR engine (first time only)',
  phRecognizing: 'Recognising words and positions',
  cancel: 'Cancel reading',
  cancelled: 'Reading cancelled.',
  maximize: 'Maximise',
  restore: 'Restore size',
  close: 'Close',
  srcPanel: 'Document source',
  srcChars: 'chars',
  srcPages: 'pages',
  srcRows: 'rows',
  srcWords: 'words',
  srcTruncated: 'Large file: only part of it was analysed. Raise the limits and press Re-read.',
  releerSource: 'Re-read file',
  badType: 'Unsupported file type. Use image, Excel/CSV or PDF.',
  tooBig: 'File exceeds the maximum allowed size',
  imagePanel: 'Image',
  imageDirty: 'Settings changed · press Re-read',
  reprocess: 'Re-read',
  geometry: 'Row reconstruction',
  geometryHint: 'Text is rebuilt from each word position, not the OCR flow.',
  rowTolerance: 'Row tolerance',
  colGap: 'Column gap',
  alignTolerance: 'Column overlap',
  minConfidence: 'Min confidence',
  alignColumns: 'Align columns across rows',
  lockText: 'Lock edited text',
  rebuild: 'Rebuild',
  noGeometry: 'No word positions: using the plain text.',
  rows: 'rows',
  words: 'words',
  cols: 'columns',
  cutPanel: 'Line cut',
  cutHint: 'Mark the first and last line to analyse. The rest is dimmed and struck through, never deleted.',
  markStart: 'Mark start',
  markEnd: 'Mark end',
  startLine: 'Start',
  endLine: 'End',
  clearCut: 'Restore all',
  dimCut: 'Dim',
  strikeCut: 'Strike',
  included: 'analysed',
  excluded: 'excluded',
  ofTotal: 'of',
  hintStart: 'Click the text, the bar or a table row on the FIRST line.',
  hintEnd: 'Click the text, the bar or a table row on the LAST line.',
  nothingIncluded: 'The cut leaves no lines. Widen the range or press «Restore all».',
  cutCleared: 'Cut restored: the whole text is analysed again.',
  live: 'live',
  rangeTrack: 'Analysed range · click to jump to a line',
  textPanel: 'Rebuilt text',
  textHint: 'Fix the text or move the controls. Everything recalculates instantly.',
  delimiter: 'Separator',
  delimTab: 'Tab',
  delimCustom: 'Other',
  customDelim: 'Separator',
  minSpaces: 'Spaces',
  fontSize: 'Font',
  editorRows: 'Height',
  spacesToDelim: 'Spaces → separator',
  tabsToDelim: 'Tabs → separator',
  insertDelim: 'Insert at cursor',
  splitNumber: 'Split jersey no.',
  stripDelim: 'Remove separators',
  restoreOcr: 'Original text',
  undo: 'Undo',
  keepEmpty: 'Keep empty cells',
  skipHeaders: 'Skip headers and totals',
  firstColNumber: '1st column is jersey no.',
  wrap: 'Wrap lines',
  hlNumbers: 'Numbers',
  hlNames: 'Names',
  hlClear: 'Clear highlight',
  hlHint: 'Click a column to see its values inside the text.',
  hlEmpty: 'That column has no readable values.',
  hlCount: 'matches',
  players: 'players',
  skipped: 'skipped',
  uneven: 'Uneven column count on lines',
  even: 'Every row has the same columns.',
  noneDetected: 'No jersey number recognised. Check the cut, the reconstruction or the separator.',
  reasonOk: 'OK',
  reasonHeader: 'Header',
  reasonNoNumber: 'No number',
  reasonEmpty: 'Empty',
  reasonCut: 'Excluded',
  mapping: 'Column mapping',
  mappingHint: 'Each column is a position between separators.',
  preset: 'Format',
  presetFeb: 'Official sheet (FEB)',
  presetApp: 'App (GM24 / iScore)',
  presetRoster: 'Roster only',
  col: 'Col',
  filled: 'filled',
  lockMapping: 'Lock mapping',
  reguess: 'Reassign',
  shiftLeft: 'Shift left',
  shiftRight: 'Shift right',
  autoNote: 'Mapping recalculated when columns changed',
  clamp: 'Fix made > attempted',
  noStats: 'No stat columns',
  tplPanel: 'Column templates',
  tplHint: 'The same scouting templates: save how to read a sheet and reuse it here.',
  tplEmpty: 'No templates yet. Configure the columns and save the first one.',
  tplNamePh: 'Name (e.g. FEB Junior sheet)',
  tplSave: 'Save',
  tplSaving: 'Saving…',
  tplApply: 'Apply',
  tplApplied: 'Applied',
  tplDefault: 'Mark as default',
  tplOverwrite: 'Overwrite with current settings',
  tplRemove: 'Delete template',
  tplWord: 'templates',
  tplCols: 'cols',
  matchPanel: 'Match matching',
  matchHint: 'Each decoded player is matched by number and, if that fails, by name.',
  mode: 'Mode',
  modeUpdate: 'Update called-up only',
  modeBoth: 'Update and add new',
  modeCreate: 'Add new only',
  planUpdate: 'Updates',
  planCreate: 'New',
  planSkip: 'Skips',
  planBad: 'Review',
  planStats: 'With stats',
  nothingToWrite: 'Nothing to write in this mode. Change the mode or review the matching.',
  noRoster: 'This match has no players yet. Add them first or use «Update and add new».',
  search: 'Search number or name',
  onlyMatched: 'Matched only',
  exportCsv: 'Export CSV',
  stUpdate: 'Updates',
  stCreate: 'New',
  stSkip: 'Skips',
  stInvalid: 'Invalid',
  stDuplicate: 'Duplicate',
  byNumber: 'by number',
  byName: 'by name',
  unmatched: 'unmatched',
  totals: 'Totals',
  confirm: 'Save into match',
  committing: 'Saving…',
  retry: 'Another source',
  shortcut: 'Ctrl + Enter to save',
  doneTitle: 'Stats saved',
  doneUpdated: 'Updated',
  doneCreated: 'Created',
  doneSkipped: 'Skipped',
  doneFailed: 'Failed',
  viewMatch: 'Back to match',
  importAnother: 'Import another',
  errorsTitle: 'Issues',
  useFile: 'Use file',
  val: 'VAL',
  pts: 'PTS',
  reb: 'REB',
  ast: 'AST',
  min: 'MIN',
  name: 'PLAYER',
}

function valuation(s: MatchStatInput): number {
  const d = derivedTotals(s as never)
  return computeValuationFromBreakdown({
    points: d.points,
    rebounds: d.rebounds,
    assists: s.assists,
    steals: s.steals,
    blocks: s.blocks,
    foulsDrawn: s.foulsDrawn,
    twoPointersMade: s.twoPointersMade,
    twoPointersAttempted: s.twoPointersAttempted,
    threePointersMade: s.threePointersMade,
    threePointersAttempted: s.threePointersAttempted,
    freeThrowsMade: s.freeThrowsMade,
    freeThrowsAttempted: s.freeThrowsAttempted,
    turnovers: s.turnovers,
    blocksAgainst: s.blocksAgainst,
    fouls: s.fouls,
  })
}

function mmss(s: MatchStatInput): string {
  return `${s.minutes}:${String(s.seconds).padStart(2, '0')}`
}

function buildSegments(
  text: string,
  ranges: SourceRange[],
  sel: { from: number; to: number },
): Seg[] {
  const lines = splitLinesWithOffsets(text)
  const out: Seg[] = []
  lines.forEach((l, idx) => {
    if (idx > 0) out.push({ text: '\n', hit: false, cut: false })
    const cut = !(l.lineNo >= sel.from && l.lineNo <= sel.to)
    const lineStart = l.start
    const lineEnd = l.start + l.raw.length
    let cursor = lineStart
    let wrote = false
    for (const r of ranges) {
      const s = Math.max(r.start, lineStart)
      const e = Math.min(r.end, lineEnd)
      if (e <= s) continue
      if (s > cursor) {
        out.push({ text: text.slice(cursor, s), hit: false, cut })
        wrote = true
      }
      out.push({ text: text.slice(s, e), hit: true, cut })
      wrote = true
      cursor = e
    }
    if (cursor < lineEnd) {
      out.push({ text: text.slice(cursor, lineEnd), hit: false, cut })
      wrote = true
    }
    if (!wrote) out.push({ text: '', hit: false, cut })
  })
  if (out.length === 0) out.push({ text: ' ', hit: false, cut: false })
  return out
}

const field =
  'bg-surface border border-border-subtle text-text-primary rounded-md px-2 py-1.5 text-sm focus:border-brand-primary focus:ring-1 focus:ring-brand-primary focus:outline-none transition'

const CSS = `
.maiw{--ai-court:#f0872a;--ai-line:#2f7dff;--ai-hit:#ff2d95;--ai-good:#12b76a;--ai-warn:#f5b301;--ai-mute:#8b93a7;}
.ai-scroll{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ai-court) 72%,transparent) color-mix(in srgb,currentColor 8%,transparent);}
.ai-scroll::-webkit-scrollbar{width:12px;height:12px;}
.ai-scroll::-webkit-scrollbar-track{background:color-mix(in srgb,currentColor 7%,transparent);border-radius:999px;}
.ai-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--ai-court),color-mix(in srgb,var(--ai-hit) 60%,var(--ai-court)));border-radius:999px;border:3px solid transparent;background-clip:padding-box;}
.ai-scroll::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--ai-hit),var(--ai-court));background-clip:padding-box;}
.ai-scroll::-webkit-scrollbar-corner{background:transparent;}
.ai-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-variant-ligatures:none;letter-spacing:0;}
.ai-editor{color:transparent;caret-color:var(--ai-court);background:transparent;}
.ai-editor::selection{background:color-mix(in srgb,var(--ai-line) 45%,transparent);}
.ai-editor::placeholder{color:color-mix(in srgb,var(--ai-court) 62%,var(--ai-mute));opacity:.95;}
.ai-pick{cursor:crosshair;}
.ai-mark{background:linear-gradient(180deg,color-mix(in srgb,var(--ai-hit) 92%,#fff),var(--ai-hit));color:#12060f;border-radius:3px;box-shadow:0 0 0 1px color-mix(in srgb,var(--ai-hit) 70%,transparent),0 0 14px color-mix(in srgb,var(--ai-hit) 55%,transparent);font-weight:700;}
.ai-dim{opacity:.3;}
.ai-strike{text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--ai-hit) 88%,transparent);text-decoration-thickness:2px;}
.ai-band-cut{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ai-hit) 13%,transparent) 0 7px,color-mix(in srgb,var(--ai-hit) 3%,transparent) 7px 14px);box-shadow:inset 3px 0 0 0 color-mix(in srgb,var(--ai-hit) 60%,transparent);}
.ai-band-start{box-shadow:inset 0 2px 0 0 var(--ai-good),inset 3px 0 0 0 var(--ai-good);background:color-mix(in srgb,var(--ai-good) 10%,transparent);}
.ai-band-end{box-shadow:inset 0 -2px 0 0 var(--ai-court),inset 3px 0 0 0 var(--ai-court);background:color-mix(in srgb,var(--ai-court) 10%,transparent);}
.ai-track{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ai-hit) 26%,transparent) 0 5px,color-mix(in srgb,var(--ai-hit) 8%,transparent) 5px 10px);}
.ai-range{-webkit-appearance:none;appearance:none;height:18px;background:transparent;cursor:pointer;width:100%;}
.ai-range::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:linear-gradient(90deg,color-mix(in srgb,var(--ai-line) 55%,transparent),color-mix(in srgb,var(--ai-court) 75%,transparent));}
.ai-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:16px;height:16px;margin-top:-5px;border-radius:999px;background:var(--ai-court);border:2px solid #fff2;box-shadow:0 0 0 1px color-mix(in srgb,var(--ai-court) 70%,transparent),0 2px 8px #0006;transition:transform .12s ease;}
.ai-range::-webkit-slider-thumb:hover{transform:scale(1.15);background:var(--ai-hit);}
.ai-range::-moz-range-track{height:6px;border-radius:999px;background:color-mix(in srgb,var(--ai-line) 55%,transparent);}
.ai-range::-moz-range-thumb{width:15px;height:15px;border-radius:999px;background:var(--ai-court);border:2px solid #fff2;}
@keyframes aiRise{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:none;}}
@keyframes aiSweep{0%{transform:translateX(-100%);}100%{transform:translateX(320%);}}
@keyframes aiPing{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ai-hit) 60%,transparent);}100%{box-shadow:0 0 0 12px transparent;}}
@keyframes aiPop{0%{transform:scale(.86);opacity:0;}60%{transform:scale(1.04);}100%{transform:scale(1);opacity:1;}}
.ai-rise{animation:aiRise .26s cubic-bezier(.22,.68,.36,1) both;}
.ai-pop{animation:aiPop .42s cubic-bezier(.22,.68,.36,1) both;}
.ai-sweep::after{content:'';position:absolute;inset:0;width:32%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:aiSweep 1.15s linear infinite;}
.ai-ping{animation:aiPing .7s ease-out;}
@media (prefers-reduced-motion:reduce){.ai-rise,.ai-pop,.ai-ping{animation:none;}.ai-sweep::after{animation:none;}}
`

export function MatchAIImportModal({
  open,
  onClose,
  enabled,
  teamId,
  matchLabel,
  players,
  onSaveStats,
  onCreatePlayers,
  onFinished,
}: Props) {
  const locale = useLocale()
  const L = locale === 'en' ? EN : ES
  const TL = locale === 'en' ? TARGET_LABEL_EN : TARGET_LABEL_ES
  const KL = locale === 'en' ? KIND_LABEL_EN : KIND_LABEL_ES

  const { phase, progress, error, busy, extractFromImage, cancel, reset } =
    useRivalImageExtractor()

  const [mounted, setMounted] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [step, setStep] = useState<Step>('upload')
  const [dragging, setDragging] = useState(false)
  const [wantFocus, setWantFocus] = useState(false)
  const [inputMode, setInputMode] = useState<'ocr' | 'text'>('ocr')

  const [lang, setLang] = useState<OcrLang>('spa+eng')
  const [layout, setLayout] = useState<OcrLayout>('block')
  const [enhance, setEnhance] = useState(true)
  const [binarize, setBinarize] = useState(false)
  const [threshold, setThreshold] = useState(150)
  const [targetSize, setTargetSize] = useState(2000)
  const [lastRun, setLastRun] = useState('')

  const [limits, setLimits] = useState<SourceLimits>(DEFAULT_LIMITS)
  const [sourceMeta, setSourceMeta] = useState<SourceMeta | null>(null)
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [readingSource, setReadingSource] = useState(false)

  const [ocrWords, setOcrWords] = useState<OcrWord[]>([])
  const [plainText, setPlainText] = useState('')
  const [rowTolerance, setRowTolerance] = useState(0.55)
  const [colGap, setColGap] = useState(0.9)
  const [alignColumns, setAlignColumns] = useState(true)
  const [alignTolerance, setAlignTolerance] = useState(0.5)
  const [minConfidence, setMinConfidence] = useState(0)
  const [textLocked, setTextLocked] = useState(false)

  const [draftText, setDraftText] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [delimChoice, setDelimChoice] = useState<DelimChoice>('|')
  const [customDelim, setCustomDelim] = useState('::')
  const [minSpaces, setMinSpaces] = useState(2)
  const [keepEmpty, setKeepEmpty] = useState(true)
  const [skipHeaders, setSkipHeaders] = useState(true)
  const [firstColNumber, setFirstColNumber] = useState(false)
  const [fontSize, setFontSize] = useState(13)
  const [editorRows, setEditorRows] = useState(10)
  const [wrap, setWrap] = useState(false)

  const [startLine, setStartLine] = useState<number | null>(null)
  const [endLine, setEndLine] = useState<number | null>(null)
  const [markingMode, setMarkingMode] = useState<MarkingMode>('none')
  const [dimCut, setDimCut] = useState(true)
  const [strikeCut, setStrikeCut] = useState(true)

  const [mapping, setMapping] = useState<MapTarget[]>([])
  const [preset, setPreset] = useState<MappingPreset>('feb')
  const [lockMapping, setLockMapping] = useState(false)
  const [clamp, setClamp] = useState(true)
  const [autoNote, setAutoNote] = useState(false)

  const [templates, setTemplates] = useState<RivalMappingTemplate[]>([])
  const [templateName, setTemplateName] = useState('')
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null)

  const [mode, setMode] = useState<MatchImportMode>('both')
  const [query, setQuery] = useState('')
  const [onlyMatched, setOnlyMatched] = useState(false)
  const [focus, setFocus] = useState<Focus>(null)
  const [activeLine, setActiveLine] = useState(1)
  const [pingKey, setPingKey] = useState(0)

  const [committing, setCommitting] = useState(false)
  const [commitDone, setCommitDone] = useState(0)
  const [commitTotal, setCommitTotal] = useState(0)
  const [commitLabel, setCommitLabel] = useState('')
  const [result, setResult] = useState<MatchCommitResult | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [preview, setPreview] = useState<string | null>(null)
  const previewRef = useRef<string | null>(null)
  const lastFileRef = useRef<File | null>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const xlsxRef = useRef<HTMLInputElement>(null)
  const pdfRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const backdropRef = useRef<HTMLPreElement>(null)
  const bandsRef = useRef<HTMLDivElement>(null)
  const noticeTimer = useRef<number | null>(null)

  const delimiter =
    delimChoice === 'tab'
      ? '\t'
      : delimChoice === 'custom'
        ? customDelim || DEFAULT_DELIMITER
        : delimChoice
  const visibleDelim = delimiter === '\t' ? '⇥' : delimiter
  const lineHeight = Math.round(fontSize * 1.65)
  const editorPad = 12
  const editorHeight = editorRows * lineHeight + editorPad * 2
  const imageSignature = `${lang}|${layout}|${enhance}|${binarize}|${threshold}|${targetSize}`
  const imageDirty = lastRun !== '' && lastRun !== imageSignature

  const totalLines = useMemo(() => splitLinesWithOffsets(draftText).length, [draftText])
  const lineSel = useMemo(
    () => resolveLineSelection(totalLines, { startLine, endLine }),
    [totalLines, startLine, endLine],
  )
  const keptLines = includedLineCount(lineSel)
  const cutLines = Math.max(0, totalLines - keptLines)
  const hasCut = startLine != null || endLine != null
  const spanFromPct = totalLines > 0 ? ((lineSel.from - 1) / totalLines) * 100 : 0
  const spanWidthPct = totalLines > 0 ? (keptLines / totalLines) * 100 : 0

  const geometry = useMemo(
    () =>
      rebuildText(ocrWords, {
        delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence,
      }),
    [ocrWords, delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence],
  )

  const parseOpts = useMemo(
    () => ({
      delimiter,
      keepEmptyCells: keepEmpty,
      skipHeaders,
      firstColIsNumber: firstColNumber,
      startLine: startLine ?? undefined,
      endLine: endLine ?? undefined,
    }),
    [delimiter, keepEmpty, skipHeaders, firstColNumber, startLine, endLine],
  )

  const parsed = useMemo(
    () => parseRosterText(draftText, parseOpts).players,
    [draftText, parseOpts],
  )
  const diagnostics = useMemo(
    () => analyzeLines(draftText, parseOpts),
    [draftText, parseOpts],
  )
  const cols = columnCount(parsed)
  const signature = useMemo(() => columnSignature(parsed), [parsed])

  const decoded: ImportPlayer[] = useMemo(
    () =>
      parsed.map((p) => ({
        number: p.number,
        name: p.name,
        stats: toMatchStats(p, { number: p.number, name: p.name }, mapping, clamp) as never,
      })),
    [parsed, mapping, clamp],
  )

  const plan = useMemo(
    () => buildMatchPlan(decoded, players, onCreatePlayers ? mode : mode === 'create' ? 'update' : mode),
    [decoded, players, mode, onCreatePlayers],
  )

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = plan.rows
    if (onlyMatched) list = list.filter((r) => r.status === 'update')
    if (q) {
      list = list.filter(
        (r) => String(r.number).includes(q) || r.name.toLowerCase().includes(q),
      )
    }
    return list
  }, [plan.rows, query, onlyMatched])

  const totals = useMemo(() => {
    const acc = emptyStats()
    for (const r of plan.rows) {
      if (r.status !== 'update' && r.status !== 'create') continue
      const s = r.stats
      acc.minutes = (acc.minutes ?? 0) + s.minutes
      acc.seconds = (acc.seconds ?? 0) + s.seconds
      acc.twoPointersMade += s.twoPointersMade
      acc.twoPointersAttempted += s.twoPointersAttempted
      acc.threePointersMade += s.threePointersMade
      acc.threePointersAttempted += s.threePointersAttempted
      acc.freeThrowsMade += s.freeThrowsMade
      acc.freeThrowsAttempted += s.freeThrowsAttempted
      acc.reboundsOff += s.reboundsOff
      acc.reboundsDef += s.reboundsDef
      acc.assists += s.assists
      acc.steals += s.steals
      acc.blocks += s.blocks
      acc.turnovers += s.turnovers
      acc.fouls += s.fouls
      acc.blocksAgainst += s.blocksAgainst
      acc.foulsDrawn += s.foulsDrawn
      acc.plusMinus = (acc.plusMinus ?? 0) + s.plusMinus
    }
    acc.minutes = (acc.minutes ?? 0) + Math.floor((acc.seconds ?? 0) / 60)
    acc.seconds = (acc.seconds ?? 0) % 60
    return acc as unknown as MatchStatInput
  }, [plan.rows])
  const totalDerived = derivedTotals(totals as never)

  const highlightRanges = useMemo(() => {
    if (!focus) return []
    const out: SourceRange[] = []
    for (const p of parsed) {
      if (focus.kind === 'numbers') {
        if (p.numberRange) out.push(p.numberRange)
      } else if (focus.kind === 'names') {
        if (p.nameRange && p.nameRange.end > p.nameRange.start) out.push(p.nameRange)
      } else {
        const t = p.tokens[focus.index]
        if (t && t.kind !== 'empty' && t.range.end > t.range.start) out.push(t.range)
      }
    }
    return out.sort((a: SourceRange, b: SourceRange) => a.start - b.start)
  }, [focus, parsed])

  const segments = useMemo(
    () => buildSegments(draftText, highlightRanges, lineSel),
    [draftText, highlightRanges, lineSel],
  )

  const bands = useMemo(() => {
    const out: Array<{ line: number; kind: 'cut' | 'start' | 'end' }> = []
    for (let i = 1; i <= totalLines; i += 1) {
      if (!isLineIncluded(i, lineSel)) out.push({ line: i, kind: 'cut' })
      if (out.length > 1400) break
    }
    if (hasCut && keptLines > 0) {
      out.push({ line: lineSel.from, kind: 'start' })
      out.push({ line: lineSel.to, kind: 'end' })
    }
    return out
  }, [totalLines, lineSel, hasCut, keptLines])

  const syncScroll = useCallback(() => {
    const ta = textRef.current
    if (!ta) return
    if (backdropRef.current) {
      backdropRef.current.scrollTop = ta.scrollTop
      backdropRef.current.scrollLeft = ta.scrollLeft
    }
    if (bandsRef.current) {
      bandsRef.current.style.transform = `translate3d(0, ${-ta.scrollTop}px, 0)`
    }
  }, [])

  useLayoutEffect(() => {
    syncScroll()
  }, [draftText, fontSize, editorRows, wrap, segments, bands, syncScroll])

  const flash = useCallback((msg: string) => {
    setNotice(msg)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2600)
  }, [])

  useEffect(() => setMounted(true), [])
  useEffect(() => () => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
  }, [])

  useEffect(() => {
    if (!wantFocus || step !== 'review') return
    const t = window.setTimeout(() => {
      textRef.current?.focus()
      setWantFocus(false)
    }, 80)
    return () => window.clearTimeout(t)
  }, [wantFocus, step])

  useEffect(() => {
    if (step !== 'review' || textLocked || ocrWords.length === 0) return
    setDraftText(geometry.text)
  }, [geometry.text, step, textLocked, ocrWords.length])

  useEffect(() => {
    if (lockMapping) return
    setMapping(guessMapping(parsed, preset))
    setAutoNote(true)
    const t = window.setTimeout(() => setAutoNote(false), 2000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, preset, lockMapping])

  useEffect(() => {
    if (startLine != null && startLine > totalLines) setStartLine(null)
    if (endLine != null && endLine > totalLines) setEndLine(null)
  }, [totalLines, startLine, endLine])

  const setPreviewUrl = useCallback((file: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    if (!file) {
      previewRef.current = null
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    previewRef.current = url
    setPreview(url)
  }, [])

  const hardReset = useCallback(() => {
    setStep('upload')
    setOcrWords([])
    setPlainText('')
    setDraftText('')
    setHistory([])
    setMapping([])
    setFocus(null)
    setActiveLine(1)
    setNotice(null)
    setQuery('')
    setOnlyMatched(false)
    setLocalError(null)
    setCommitting(false)
    setCommitDone(0)
    setCommitTotal(0)
    setCommitLabel('')
    setResult(null)
    setDragging(false)
    setTextLocked(false)
    setLastRun('')
    setSourceMeta(null)
    setSourceError(null)
    setReadingSource(false)
    setLimits(DEFAULT_LIMITS)
    setInputMode('ocr')
    setStartLine(null)
    setEndLine(null)
    setMarkingMode('none')
    lastFileRef.current = null
    setPreviewUrl(null)
    reset()
  }, [reset, setPreviewUrl])

  useEffect(() => {
    if (!open) hardReset()
  }, [open, hardReset])

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  useEffect(() => {
    if (!open || !maximized || !mounted) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open, maximized, mounted])

  const loadTemplates = useCallback(async () => {
    if (!teamId) return
    const data = await rivalsApi.getMappingTemplates(teamId)
    setTemplates(data)
  }, [teamId])

  useEffect(() => {
    if (open) void loadTemplates()
  }, [open, loadTemplates])

  const applyTemplate = useCallback((tpl: RivalMappingTemplate) => {
    const cfg = tpl.config
    setApplyingTemplateId(tpl.id)
    if (cfg.delimiter === '\t') setDelimChoice('tab')
    else if (['|', ';', ',', '·'].includes(cfg.delimiter))
      setDelimChoice(cfg.delimiter as DelimChoice)
    else {
      setDelimChoice('custom')
      setCustomDelim(cfg.delimiter)
    }
    setKeepEmpty(!!cfg.keepEmpty)
    setSkipHeaders(cfg.skipHeaders !== false)
    setFirstColNumber(!!cfg.firstColNumber)
    if (cfg.geometry) {
      setRowTolerance(Number(cfg.geometry.rowTolerance ?? 0.55))
      setColGap(Number(cfg.geometry.colGap ?? 0.9))
      setAlignColumns(cfg.geometry.alignColumns !== false)
      setAlignTolerance(Number(cfg.geometry.alignTolerance ?? 0.5))
    }
    setPreset((cfg.preset as MappingPreset) || 'feb')
    setMapping((cfg.mapping ?? []) as MapTarget[])
    setLockMapping(true)
    window.setTimeout(() => setApplyingTemplateId(null), 900)
  }, [])

  const buildCurrentConfig = useCallback(
    () => ({
      mapping: mapping as string[],
      preset,
      delimiter,
      keepEmpty,
      skipHeaders,
      firstColNumber,
      geometry: { rowTolerance, colGap, alignColumns, alignTolerance },
    }),
    [mapping, preset, delimiter, keepEmpty, skipHeaders, firstColNumber,
      rowTolerance, colGap, alignColumns, alignTolerance],
  )

  const saveTemplate = useCallback(async () => {
    const name = templateName.trim()
    if (!name || !teamId || savingTemplate) return
    setSavingTemplate(true)
    setLocalError(null)
    try {
      await rivalsApi.saveMappingTemplate(teamId, {
        name,
        ...buildCurrentConfig(),
        isDefault: templates.length === 0,
      })
      invalidateCache('/rivals')
      await loadTemplates()
      setTemplateName('')
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? err?.message ?? 'No se pudo guardar la plantilla'
      setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
    } finally {
      setSavingTemplate(false)
    }
  }, [templateName, teamId, savingTemplate, buildCurrentConfig, templates.length, loadTemplates])

  const setDefaultTemplate = useCallback(
    async (tpl: RivalMappingTemplate) => {
      if (!teamId) return
      const prev = templates
      setTemplates((list) => list.map((t) => ({ ...t, isDefault: t.id === tpl.id })))
      try {
        await rivalsApi.saveMappingTemplate(teamId, {
          name: tpl.name,
          mapping: tpl.config.mapping,
          preset: tpl.config.preset,
          delimiter: tpl.config.delimiter,
          keepEmpty: tpl.config.keepEmpty,
          skipHeaders: tpl.config.skipHeaders,
          firstColNumber: tpl.config.firstColNumber,
          geometry: tpl.config.geometry,
          isDefault: true,
        })
        invalidateCache('/rivals')
        await loadTemplates()
      } catch (err: any) {
        setTemplates(prev)
        setLocalError(err?.response?.data?.message ?? err?.message ?? 'No se pudo actualizar')
      }
    },
    [teamId, templates, loadTemplates],
  )

  const overwriteTemplate = useCallback(
    async (tpl: RivalMappingTemplate) => {
      if (!teamId) return
      try {
        await rivalsApi.saveMappingTemplate(teamId, {
          name: tpl.name,
          ...buildCurrentConfig(),
          isDefault: tpl.isDefault,
        })
        invalidateCache('/rivals')
        await loadTemplates()
      } catch (err: any) {
        setLocalError(err?.response?.data?.message ?? err?.message ?? 'No se pudo sobrescribir')
      }
    },
    [teamId, buildCurrentConfig, loadTemplates],
  )

  const deleteTemplate = useCallback(
    async (tpl: RivalMappingTemplate) => {
      if (!teamId) return
      const prev = templates
      setTemplates((list) => list.filter((t) => t.id !== tpl.id))
      try {
        await rivalsApi.deleteMappingTemplate(teamId, tpl.id)
        invalidateCache('/rivals')
        await loadTemplates()
      } catch (err: any) {
        setTemplates(prev)
        setLocalError(err?.response?.data?.message ?? err?.message ?? 'No se pudo eliminar')
      }
    },
    [teamId, templates, loadTemplates],
  )

  const pushText = useCallback(
    (next: string) => {
      setHistory((h) => [...h.slice(-24), draftText])
      setDraftText(next)
      setTextLocked(true)
    },
    [draftText],
  )

  const undoText = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h
      setDraftText(h[h.length - 1])
      return h.slice(0, -1)
    })
    setTextLocked(true)
  }, [])

  const clearCut = useCallback(() => {
    setStartLine(null)
    setEndLine(null)
    setMarkingMode('none')
    flash(L.cutCleared)
  }, [flash, L.cutCleared])

  const markLine = useCallback(
    (lineNo: number) => {
      if (markingMode === 'start') {
        setStartLine(lineNo)
        if (endLine != null && endLine < lineNo) setEndLine(null)
        setMarkingMode('none')
      } else if (markingMode === 'end') {
        setEndLine(lineNo)
        if (startLine != null && startLine > lineNo) setStartLine(null)
        setMarkingMode('none')
      }
    },
    [markingMode, endLine, startLine],
  )

  const scrollToLine = useCallback(
    (lineNo: number) => {
      const ta = textRef.current
      if (!ta) return
      ta.scrollTop = Math.max(0, (lineNo - 1) * lineHeight - ta.clientHeight / 3)
      syncScroll()
      setActiveLine(lineNo)
      setPingKey((k) => k + 1)
    },
    [lineHeight, syncScroll],
  )

  const locate = useCallback(
    (range: SourceRange | null) => {
      if (!range) return
      const ta = textRef.current
      if (!ta) return
      const before = draftText.slice(0, range.start)
      const lineIdx = before.split('\n').length - 1
      const charOffset = before.length - (before.lastIndexOf('\n') + 1)
      ta.scrollTop = Math.max(0, lineIdx * lineHeight - ta.clientHeight / 3)
      ta.scrollLeft = Math.max(0, charOffset * fontSize * 0.6 - ta.clientWidth / 3)
      syncScroll()
      setActiveLine(lineIdx + 1)
      setPingKey((k) => k + 1)
    },
    [draftText, fontSize, lineHeight, syncScroll],
  )

  const focusColumn = useCallback(
    (index: number) => {
      setFocus({ kind: 'column', index })
      const first = parsed.find((p) => {
        const t = p.tokens[index]
        return t && t.kind !== 'empty'
      })
      locate(first?.tokens[index]?.range ?? null)
    },
    [parsed, locate],
  )

  const startPasteMode = useCallback(() => {
    setOcrWords([])
    setPlainText('')
    setDraftText('')
    setHistory([])
    setFocus(null)
    setActiveLine(1)
    setLocalError(null)
    setTextLocked(false)
    setStartLine(null)
    setEndLine(null)
    const dTpl = templates.find((t) => t.isDefault)
    if (dTpl) applyTemplate(dTpl)
    setInputMode('text')
    setStep('review')
    setWantFocus(true)
  }, [templates, applyTemplate])

  const spacesToDelim = () =>
    pushText(draftText.replace(new RegExp(`[ \\t]{${minSpaces},}`, 'g'), delimiter))
  const tabsToDelim = () => pushText(draftText.replace(/\t+/g, delimiter))
  const stripDelim = () => pushText(draftText.split(delimiter).join('  '))

  const splitLeadingNumber = () => {
    const out = splitLinesWithOffsets(draftText).map((line) => {
      const cells = line.raw.split(delimiter)
      const m = cells[0]?.match(/^\s*#?(\d{1,3})\s+(\S.*)$/)
      if (!m) return line.raw
      cells[0] = m[1]
      cells.splice(1, 0, m[2].trim())
      return cells.join(delimiter)
    })
    pushText(out.join('\n'))
  }

  const insertAtCursor = () => {
    const el = textRef.current
    if (!el) {
      pushText(draftText + delimiter)
      return
    }
    const start = el.selectionStart ?? draftText.length
    const end = el.selectionEnd ?? start
    pushText(draftText.slice(0, start) + delimiter + draftText.slice(end))
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + delimiter.length
      el.setSelectionRange(pos, pos)
      syncScroll()
    })
  }

  const setColumn = (index: number, target: MapTarget) =>
    setMapping((prev) => {
      const next = prev.slice()
      while (next.length <= index) next.push('IGNORE')
      next[index] = target
      return next
    })

  const shift = (direction: -1 | 1) =>
    setMapping((prev) =>
      shiftTargets(prev.length === cols ? prev : guessMapping(parsed, preset), cols, direction),
    )

  const exportCsv = () => {
    const blob = new Blob([statsToCsv(plan.rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'match_ai_import.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const runExtraction = useCallback(
    async (file: File) => {
      lastFileRef.current = file
      setPreviewUrl(file)
      setStep('processing')
      setNotice(null)
      setLocalError(null)
      setResult(null)
      setTextLocked(false)
      setStartLine(null)
      setEndLine(null)
      try {
        const res = await extractFromImage(file, {
          lang, layout, enhance, binarize, threshold, targetSize,
        })
        setLastRun(`${lang}|${layout}|${enhance}|${binarize}|${threshold}|${targetSize}`)
        setOcrWords(res.words)
        setPlainText(res.plainText)
        setHistory([])
        setFocus(null)
        setActiveLine(1)
        const built =
          res.words.length > 0
            ? rebuildText(res.words, {
                delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence,
              }).text
            : res.plainText
        setDraftText(built)
        const first = parseRosterText(built, {
          delimiter, keepEmptyCells: keepEmpty, skipHeaders,
        }).players
        const dTpl = templates.find((t) => t.isDefault)
        if (dTpl) applyTemplate(dTpl)
        else setPreset(detectPreset(first))
        setNotice(first.length === 0 ? L.noneDetected : null)
        setInputMode('ocr')
        setStep('review')
      } catch (err: any) {
        if (String(err?.message) === 'CANCELLED') {
          setStep('upload')
          setNotice(L.cancelled)
          return
        }
        setNotice(L.noneDetected)
        setInputMode('ocr')
        setStep('review')
      }
    },
    [extractFromImage, lang, layout, enhance, binarize, threshold, targetSize,
      delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence,
      keepEmpty, skipHeaders, setPreviewUrl, L, templates, applyTemplate],
  )

  const runAnySource = useCallback(
    async (file: File) => {
      setSourceError(null)
      setLocalError(null)
      const kind = detectKind(file)
      if (!kind) {
        setSourceError(L.badType)
        return
      }
      if (!validateFile(file, kind, limits)) {
        setSourceError(`${L.tooBig} (${(file.size / 1048576).toFixed(1)} MB)`)
        return
      }
      lastFileRef.current = file

      if (kind === 'image') {
        setSourceMeta({
          kind: 'image', fileName: file.name, analyzedChars: 0, rawChars: 0,
          pages: null, rows: null, words: 0, truncated: false,
        })
        await runExtraction(file)
        return
      }

      setReadingSource(true)
      setStep('processing')
      setStartLine(null)
      setEndLine(null)
      try {
        if (kind === 'pdf') {
          const res = await extractFromPdf(file, limits)
          const capped = capWords(res.words, limits.maxChars, limits.maxWords)
          setOcrWords(capped.words)
          setPlainText('')
          setHistory([])
          setFocus(null)
          setActiveLine(1)
          setTextLocked(false)
          const built = rebuildText(capped.words, {
            delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence,
          }).text
          setDraftText(built)
          setSourceMeta({
            kind: 'pdf', fileName: file.name, analyzedChars: built.length, rawChars: res.rawChars,
            pages: res.pages, rows: null, words: capped.words.length,
            truncated: capped.truncated || res.truncated,
          })
          const first = parseRosterText(built, {
            delimiter, keepEmptyCells: keepEmpty, skipHeaders,
          }).players
          const dTpl = templates.find((t) => t.isDefault)
          if (dTpl) applyTemplate(dTpl)
          else setPreset(detectPreset(first))
          setNotice(first.length === 0 ? L.noneDetected : null)
          setInputMode('ocr')
          setStep('review')
        } else {
          const res = await extractFromXlsx(file, limits, delimiter)
          setOcrWords([])
          setPlainText(res.text)
          setHistory([])
          setFocus(null)
          setActiveLine(1)
          setTextLocked(true)
          setDraftText(res.text)
          setSourceMeta({
            kind: 'xlsx', fileName: file.name, analyzedChars: res.analyzedChars,
            rawChars: res.rawChars, pages: null, rows: res.rows, words: 0, truncated: res.truncated,
          })
          setInputMode('text')
          const first = parseRosterText(res.text, {
            delimiter, keepEmptyCells: keepEmpty, skipHeaders,
          }).players
          const dTpl = templates.find((t) => t.isDefault)
          if (dTpl) applyTemplate(dTpl)
          else setPreset(detectPreset(first))
          setNotice(first.length === 0 ? L.noneDetected : null)
          setStep('review')
        }
      } catch (err: any) {
        setSourceError(err?.message ?? 'No se pudo leer el archivo')
        setStep('upload')
      } finally {
        setReadingSource(false)
      }
    },
    [L, limits, runExtraction, delimiter, rowTolerance, colGap, alignColumns,
      alignTolerance, minConfidence, keepEmpty, skipHeaders, templates, applyTemplate],
  )

  const doCommit = useCallback(async () => {
    if (committing) return
    if (plan.total === 0) {
      setLocalError(L.nothingToWrite)
      return
    }
    setCommitting(true)
    setLocalError(null)
    setCommitDone(0)
    setCommitTotal(plan.total)
    setCommitLabel('')
    try {
      const res = await commitMatchPlan(
        plan,
        { onSaveStats, onCreatePlayers },
        (done, total, label) => {
          setCommitDone(done)
          setCommitTotal(total)
          setCommitLabel(label)
        },
      )
      setResult(res)
      setStep('done')
      setCommitting(false)
      if (onFinished) await onFinished(res)
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? err?.message ?? 'No se pudieron guardar las estadísticas'
      setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
      setCommitting(false)
    }
  }, [committing, plan, onSaveStats, onCreatePlayers, onFinished, L.nothingToWrite])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (markingMode !== 'none') {
          e.preventDefault()
          setMarkingMode('none')
          return
        }
        if (maximized) {
          e.preventDefault()
          setMaximized(false)
          return
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && step === 'review' && enabled) {
        e.preventDefault()
        void doCommit()
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        setMaximized((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, maximized, step, enabled, doCommit, markingMode])

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void runAnySource(file)
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void runAnySource(file)
  }

  const activeDiag =
    diagnostics.find((d: LineDiagnostic) => d.lineNo === activeLine) ??
    diagnostics.find((d: LineDiagnostic) => d.reason === 'ok' && d.included) ??
    null

  const unevenLines = useMemo(() => {
    if (parsed.length < 2) return []
    return diagnostics
      .filter((d) => d.included && d.reason === 'ok' && (d.player?.tokens.length ?? 0) !== cols)
      .map((d) => d.lineNo)
  }, [diagnostics, cols, parsed.length])

  const skippedCount = useMemo(
    () =>
      diagnostics.filter(
        (d) => d.included && (d.reason === 'header' || d.reason === 'no-number'),
      ).length,
    [diagnostics],
  )

  const reasonLabel: Record<string, string> = {
    ok: L.reasonOk,
    header: L.reasonHeader,
    'no-number': L.reasonNoNumber,
    empty: L.reasonEmpty,
  }

  const phaseLabel =
    phase === 'preparing' ? L.phPreparing : phase === 'recognizing' ? L.phRecognizing : L.phLoading
  const shownError = localError ?? error
  const rowCount = geometry.rowCount || totalLines

  const chip = (label: string, value: number | string, tone: string) => (
    <span
      key={label}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${tone}`}
    >
      <span className="opacity-70">{label}</span>
      <span className="tabular-nums">{value}</span>
    </span>
  )

  const stepper = (
    label: string, value: number, min: number, max: number, stepVal: number,
    onChange: (n: number) => void,
  ) => (
    <div className="flex items-center gap-1 rounded-md border border-border-subtle bg-surface px-1.5 py-1">
      <span className="text-[10px] font-semibold uppercase text-text-muted">{label}</span>
      <button
        onClick={() => onChange(Math.max(min, value - stepVal))}
        disabled={value <= min}
        className="h-5 w-5 rounded text-xs font-bold text-brand-primary transition hover:bg-brand-primary/10 disabled:opacity-30"
        aria-label={`${label} −`}
      >−</button>
      <span className="w-10 text-center text-xs font-bold tabular-nums text-text-primary">{value}</span>
      <button
        onClick={() => onChange(Math.min(max, value + stepVal))}
        disabled={value >= max}
        className="h-5 w-5 rounded text-xs font-bold text-brand-primary transition hover:bg-brand-primary/10 disabled:opacity-30"
        aria-label={`${label} +`}
      >+</button>
    </div>
  )

  const slider = (
    label: string, value: number, min: number, max: number, stepVal: number,
    onChange: (n: number) => void, suffix = '',
  ) => (
    <label className="block min-w-[9.5rem] flex-1">
      <span className="mb-0.5 flex items-baseline justify-between text-[10px] font-bold uppercase text-text-muted">
        {label}
        <span className="tabular-nums text-[var(--ai-court)]">{value.toFixed(2)}{suffix}</span>
      </span>
      <input
        type="range" className="ai-range" min={min} max={max} step={stepVal} value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value))}
      />
    </label>
  )

  const toggle = (
    label: string, value: boolean, set: (v: boolean) => void, accent = 'accent-brand-primary',
  ) => (
    <label key={label} className="flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary">
      <input
        type="checkbox" checked={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(e.target.checked)}
        className={`h-3.5 w-3.5 ${accent}`}
      />
      {label}
    </label>
  )

  const maximizeButton = (
    <button
      onClick={() => setMaximized((v) => !v)}
      title={maximized ? L.restore : L.maximize}
      aria-label={maximized ? L.restore : L.maximize}
      className="flex h-8 items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 text-xs font-bold text-text-primary transition hover:border-brand-primary hover:text-brand-primary active:scale-95"
    >
      <span className="text-sm leading-none">{maximized ? '⤡' : '⤢'}</span>
      <span className="hidden sm:inline">{maximized ? L.restore : L.maximize}</span>
    </button>
  )

  const langSelect = (
    <select
      value={lang}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setLang(e.target.value as OcrLang)}
      className={field}
      aria-label={L.lang}
    >
      <option value="spa+eng">{L.langBoth}</option>
      <option value="spa">{L.langSpa}</option>
      <option value="eng">{L.langEng}</option>
    </select>
  )

  const layoutSelect = (
    <select
      value={layout}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setLayout(e.target.value as OcrLayout)}
      className={field}
      aria-label={L.layout}
    >
      <option value="block">{L.layoutBlock}</option>
      <option value="auto">{L.layoutAuto}</option>
      <option value="column">{L.layoutColumn}</option>
      <option value="line">{L.layoutLine}</option>
      <option value="sparse">{L.layoutSparse}</option>
    </select>
  )

  const editorStyle: React.CSSProperties = {
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}px`,
    padding: `${editorPad}px`,
    tabSize: 4,
    whiteSpace: wrap ? 'pre-wrap' : 'pre',
    overflowWrap: wrap ? 'break-word' : 'normal',
    margin: 0,
    border: 0,
    boxSizing: 'border-box',
  }

  const statusChip = (r: MatchImportRow) => {
    const map: Record<string, { label: string; cls: string }> = {
      update: { label: L.stUpdate, cls: 'bg-[color-mix(in_srgb,var(--ai-line)_18%,transparent)] text-[var(--ai-line)]' },
      create: { label: L.stCreate, cls: 'bg-[color-mix(in_srgb,var(--ai-good)_18%,transparent)] text-[var(--ai-good)]' },
      skip: { label: L.stSkip, cls: 'bg-surface-elevated text-text-muted' },
      invalid: { label: L.stInvalid, cls: 'bg-danger/15 text-danger' },
      duplicate: { label: L.stDuplicate, cls: 'bg-warning/15 text-warning' },
    }
    const m = map[r.status]
    return (
      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${m.cls}`}>
        {m.label}
      </span>
    )
  }

  const sourcePanel = sourceMeta ? (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ai-mute)_34%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-line)_7%,transparent),transparent_62%)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base">
          {sourceMeta.kind === 'pdf' ? '📄' : sourceMeta.kind === 'xlsx' ? '📊' : '📷'}
        </span>
        <h4 className="min-w-0 flex-1 truncate text-[11px] font-bold uppercase tracking-wide text-text-secondary">
          {L.srcPanel}
        </h4>
        <Button
          size="sm" variant="secondary"
          disabled={readingSource || !lastFileRef.current}
          onClick={() => { if (lastFileRef.current) void runAnySource(lastFileRef.current) }}
        >
          {L.releerSource}
        </Button>
      </div>
      <p className="mt-1 truncate text-xs font-semibold text-text-primary">{sourceMeta.fileName}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chip(L.srcChars, sourceMeta.analyzedChars || draftText.length, 'border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] text-[var(--ai-court)]')}
        {(sourceMeta.words || ocrWords.length) > 0 &&
          chip(L.srcWords, sourceMeta.words || ocrWords.length, 'border-border-subtle bg-surface text-text-muted')}
        {sourceMeta.pages !== null && chip(L.srcPages, sourceMeta.pages, 'border-border-subtle bg-surface text-text-muted')}
        {sourceMeta.rows !== null &&
          chip(L.srcRows, sourceMeta.rows, 'border-[color-mix(in_srgb,var(--ai-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_12%,transparent)] text-[var(--ai-good)]')}
      </div>
      {sourceMeta.truncated && (
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.srcTruncated}
        </p>
      )}
    </section>
  ) : null

  const imagePanel = (
    <section className="rounded-xl border border-border-subtle bg-surface p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-text-muted">{L.imagePanel}</h4>
        {imageDirty && (
          <span className="ai-rise rounded-full border border-warning/45 bg-warning/12 px-2 py-0.5 text-[10px] font-bold uppercase text-warning">
            {L.imageDirty}
          </span>
        )}
        <Button
          size="sm" className="ml-auto" variant={imageDirty ? 'primary' : 'secondary'}
          disabled={busy || !lastFileRef.current}
          onClick={() => { if (lastFileRef.current) void runAnySource(lastFileRef.current) }}
        >
          {L.reprocess}
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase text-text-muted">{L.lang}</span>
          {langSelect}
        </div>
        <div className="min-w-[13rem] flex-1">
          <span className="mb-1 block text-[10px] font-bold uppercase text-text-muted">{L.layout}</span>
          {layoutSelect}
        </div>
        {stepper(L.targetSize, targetSize, 1000, 3000, 200, setTargetSize)}
        {binarize && stepper(L.threshold, threshold, 60, 220, 10, setThreshold)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
        {toggle(L.enhance, enhance, setEnhance)}
        {toggle(L.binarize, binarize, setBinarize)}
      </div>
    </section>
  )

  const geometryPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ai-line)_38%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-line)_10%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ai-line)]">{L.geometry}</h4>
        {chip(L.rows, rowCount, 'border-[color-mix(in_srgb,var(--ai-line)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-line)_12%,transparent)] text-[var(--ai-line)]')}
        {chip(L.cols, geometry.columnCount, 'border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] text-[var(--ai-court)]')}
        {chip(L.words, geometry.wordCount, 'border-border-subtle bg-surface text-text-muted')}
        <Button
          size="sm" variant="secondary" className="ml-auto"
          disabled={ocrWords.length === 0}
          onClick={() => {
            setTextLocked(false)
            setDraftText(geometry.text)
            setStartLine(null)
            setEndLine(null)
          }}
        >
          {L.rebuild}
        </Button>
      </div>
      <p className="mb-2 text-xs text-text-muted">{L.geometryHint}</p>
      {ocrWords.length === 0 ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.noGeometry}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3">
            {slider(L.rowTolerance, rowTolerance, 0.2, 1.6, 0.05, setRowTolerance, '×')}
            {slider(L.colGap, colGap, 0.3, 3, 0.1, setColGap, '×')}
            {slider(L.alignTolerance, alignTolerance, 0.2, 0.9, 0.05, setAlignTolerance)}
            {slider(L.minConfidence, minConfidence, 0, 90, 5, setMinConfidence, '%')}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {toggle(L.alignColumns, alignColumns, setAlignColumns, 'accent-[var(--ai-line)]')}
            {toggle(L.lockText, textLocked, setTextLocked, 'accent-[var(--ai-hit)]')}
          </div>
        </>
      )}
    </section>
  )

  const cutPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ai-hit)_36%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-hit)_9%,transparent),transparent_62%)] p-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ai-hit)]">
          ✂ {L.cutPanel}
        </h4>
        {chip(L.included, keptLines, 'border-[color-mix(in_srgb,var(--ai-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_12%,transparent)] text-[var(--ai-good)]')}
        {chip(L.excluded, cutLines, cutLines > 0
          ? 'border-[color-mix(in_srgb,var(--ai-hit)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-hit)_12%,transparent)] text-[var(--ai-hit)]'
          : 'border-border-subtle bg-surface text-text-muted')}
        <span className="text-[10px] tabular-nums text-text-muted">{L.ofTotal} {totalLines}</span>
        <span className="rounded-full border border-[color-mix(in_srgb,var(--ai-good)_40%,transparent)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--ai-good)]">
          {L.live}
        </span>
        {hasCut && (
          <button
            onClick={clearCut}
            className="ml-auto rounded-md border border-[color-mix(in_srgb,var(--ai-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_12%,transparent)] px-2 py-1 text-[11px] font-bold text-[var(--ai-good)] transition hover:bg-[color-mix(in_srgb,var(--ai-good)_22%,transparent)] active:scale-95"
          >
            ↺ {L.clearCut}
          </button>
        )}
      </div>
      <p className="mb-2 text-xs text-text-muted">{L.cutHint}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setMarkingMode(markingMode === 'start' ? 'none' : 'start')}
          className={`rounded-md border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
            markingMode === 'start'
              ? 'border-[var(--ai-good)] bg-[color-mix(in_srgb,var(--ai-good)_22%,transparent)] text-[var(--ai-good)] shadow-[0_0_0_1px_var(--ai-good)]'
              : 'border-border-subtle bg-surface text-text-secondary hover:border-[var(--ai-good)] hover:text-[var(--ai-good)]'
          }`}
        >▼ {L.markStart}</button>
        <button
          onClick={() => setMarkingMode(markingMode === 'end' ? 'none' : 'end')}
          className={`rounded-md border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
            markingMode === 'end'
              ? 'border-[var(--ai-court)] bg-[color-mix(in_srgb,var(--ai-court)_22%,transparent)] text-[var(--ai-court)] shadow-[0_0_0_1px_var(--ai-court)]'
              : 'border-border-subtle bg-surface text-text-secondary hover:border-[var(--ai-court)] hover:text-[var(--ai-court)]'
          }`}
        >▲ {L.markEnd}</button>

        <div className="flex items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--ai-good)_40%,transparent)] bg-surface px-1.5 py-1">
          <span className="text-[10px] font-semibold uppercase text-[var(--ai-good)]">{L.startLine}</span>
          <input
            type="number" min={1} max={Math.max(1, totalLines)}
            value={startLine ?? ''} placeholder="1"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const v = e.target.value
              if (v === '') { setStartLine(null); return }
              const n = Math.max(1, Math.min(totalLines, Number(v) || 1))
              setStartLine(n)
              if (endLine != null && endLine < n) setEndLine(null)
              scrollToLine(n)
            }}
            className="w-14 bg-transparent text-center text-xs font-bold tabular-nums text-text-primary outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--ai-court)_40%,transparent)] bg-surface px-1.5 py-1">
          <span className="text-[10px] font-semibold uppercase text-[var(--ai-court)]">{L.endLine}</span>
          <input
            type="number" min={1} max={Math.max(1, totalLines)}
            value={endLine ?? ''} placeholder={String(totalLines)}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const v = e.target.value
              if (v === '') { setEndLine(null); return }
              const n = Math.max(1, Math.min(totalLines, Number(v) || 1))
              setEndLine(n)
              if (startLine != null && startLine > n) setStartLine(null)
              scrollToLine(n)
            }}
            className="w-14 bg-transparent text-center text-xs font-bold tabular-nums text-text-primary outline-none"
          />
        </div>

        {toggle(L.dimCut, dimCut, setDimCut, 'accent-[var(--ai-hit)]')}
        {toggle(L.strikeCut, strikeCut, setStrikeCut, 'accent-[var(--ai-hit)]')}
      </div>

      <div className="mt-2.5">
        <div
          role="slider" tabIndex={0}
          aria-label={L.rangeTrack}
          aria-valuemin={1} aria-valuemax={Math.max(1, totalLines)} aria-valuenow={lineSel.from}
          title={L.rangeTrack}
          onClick={(e: React.MouseEvent<HTMLDivElement>) => {
            if (totalLines === 0) return
            const box = e.currentTarget.getBoundingClientRect()
            const ratio = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
            const lineNo = Math.min(totalLines, Math.max(1, Math.round(ratio * totalLines) + 1))
            if (markingMode !== 'none') markLine(lineNo)
            scrollToLine(lineNo)
          }}
          onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
            if (totalLines === 0) return
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              const next = Math.min(totalLines, Math.max(1, activeLine + (e.key === 'ArrowRight' ? 1 : -1)))
              if (markingMode !== 'none') markLine(next)
              scrollToLine(next)
            }
          }}
          className={`ai-track relative h-3 w-full cursor-pointer overflow-hidden rounded-full border border-border-subtle outline-none transition focus-visible:ring-1 focus-visible:ring-[var(--ai-court)] ${
            markingMode !== 'none' ? 'ring-1 ring-[var(--ai-hit)]' : ''
          }`}
        >
          <div
            className="absolute inset-y-0 rounded-full bg-[linear-gradient(90deg,var(--ai-good),color-mix(in_srgb,var(--ai-good)_55%,var(--ai-court)))] transition-all duration-200"
            style={{ left: `${spanFromPct}%`, width: `${spanWidthPct}%` }}
          />
          {totalLines > 0 && (
            <div
              className="absolute inset-y-0 w-[2px] bg-[var(--ai-hit)] shadow-[0_0_6px_var(--ai-hit)] transition-all duration-200"
              style={{ left: `${((activeLine - 1) / totalLines) * 100}%` }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between text-[9px] font-bold uppercase tabular-nums text-text-muted">
          <span>1</span>
          <span className="text-[var(--ai-good)]">{keptLines > 0 ? `${lineSel.from} – ${lineSel.to}` : '—'}</span>
          <span>{totalLines}</span>
        </div>
      </div>

      {markingMode !== 'none' && (
        <p className={`ai-rise mt-2 rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
          markingMode === 'start'
            ? 'bg-[color-mix(in_srgb,var(--ai-good)_14%,transparent)] text-[var(--ai-good)]'
            : 'bg-[color-mix(in_srgb,var(--ai-court)_14%,transparent)] text-[var(--ai-court)]'
        }`}>
          {markingMode === 'start' ? L.hintStart : L.hintEnd}
        </p>
      )}
      {hasCut && keptLines === 0 && (
        <p className="mt-2 rounded-md border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {L.nothingIncluded}
        </p>
      )}
    </section>
  )

  const textPanel = (
    <section className="flex flex-none flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--ai-court)_38%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-court)_9%,transparent),transparent_55%,color-mix(in_srgb,var(--ai-hit)_7%,transparent))] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ai-court)]">{L.textPanel}</h4>
        <span className="ai-mono rounded-md border border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_14%,transparent)] px-2 py-0.5 text-xs font-bold text-[var(--ai-court)]">
          {visibleDelim}
        </span>
        {focus && (
          <span key={pingKey} className="ai-ping rounded-full bg-[var(--ai-hit)] px-2 py-0.5 text-[10px] font-bold text-[#12060f]">
            {highlightRanges.length} {L.hlCount}
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button
            onClick={() => {
              setFocus({ kind: 'numbers' })
              locate(parsed.find((p) => p.numberRange)?.numberRange ?? null)
            }}
            className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:border-[var(--ai-hit)] hover:text-[var(--ai-hit)]"
          >{L.hlNumbers}</button>
          <button
            onClick={() => {
              setFocus({ kind: 'names' })
              locate(parsed.find((p) => p.nameRange)?.nameRange ?? null)
            }}
            className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:border-[var(--ai-hit)] hover:text-[var(--ai-hit)]"
          >{L.hlNames}</button>
          <button
            onClick={() => setFocus(null)} disabled={!focus}
            className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:border-danger hover:text-danger disabled:opacity-35"
          >{L.hlClear}</button>
          {inputMode === 'text' && (
            <button
              onClick={() => setStep('upload')}
              className="rounded-md border border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] px-2 py-1 text-[11px] font-semibold text-[var(--ai-court)] transition hover:bg-[color-mix(in_srgb,var(--ai-court)_22%,transparent)]"
            >{L.useFile}</button>
          )}
        </div>
      </div>

      <p className="mb-2 text-xs text-text-muted">{L.textHint}</p>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <select
          value={delimChoice}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDelimChoice(e.target.value as DelimChoice)}
          className={`${field} py-1`}
          aria-label={L.delimiter}
        >
          <option value="|">|</option>
          <option value=";">;</option>
          <option value=",">,</option>
          <option value="·">·</option>
          <option value="tab">{L.delimTab}</option>
          <option value="custom">{L.delimCustom}</option>
        </select>
        {delimChoice === 'custom' && (
          <input
            value={customDelim}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCustomDelim(e.target.value)}
            placeholder={L.customDelim}
            className={`${field} ai-mono w-20 py-1 text-center`}
          />
        )}
        {stepper(L.minSpaces, minSpaces, 1, 8, 1, setMinSpaces)}
        {stepper(L.fontSize, fontSize, 10, 20, 1, setFontSize)}
        {stepper(L.editorRows, editorRows, 5, 40, 1, setEditorRows)}
      </div>

      <div className="mb-2 flex flex-wrap gap-1.5">
        <Button size="sm" variant="secondary" onClick={spacesToDelim}>{L.spacesToDelim}</Button>
        <Button size="sm" variant="secondary" onClick={tabsToDelim}>{L.tabsToDelim}</Button>
        <Button size="sm" variant="secondary" onClick={insertAtCursor}>{L.insertDelim}</Button>
        <Button size="sm" variant="secondary" onClick={splitLeadingNumber}>{L.splitNumber}</Button>
        <Button size="sm" variant="secondary" onClick={stripDelim}>{L.stripDelim}</Button>
        <Button size="sm" variant="secondary" onClick={undoText} disabled={history.length === 0}>{L.undo}</Button>
        <Button
          size="sm" variant="secondary"
          onClick={() => pushText(plainText)}
          disabled={!plainText || draftText === plainText}
        >{L.restoreOcr}</Button>
      </div>

      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1.5">
        {toggle(L.keepEmpty, keepEmpty, setKeepEmpty, 'accent-[var(--ai-court)]')}
        {toggle(L.skipHeaders, skipHeaders, setSkipHeaders, 'accent-[var(--ai-court)]')}
        {toggle(L.firstColNumber, firstColNumber, setFirstColNumber, 'accent-[var(--ai-court)]')}
        {toggle(L.wrap, wrap, setWrap, 'accent-[var(--ai-court)]')}
      </div>

      <div
        className={`relative w-full flex-none overflow-hidden rounded-lg border bg-bg-base transition ${
          markingMode !== 'none'
            ? 'border-[var(--ai-hit)] shadow-[0_0_0_1px_var(--ai-hit)]'
            : 'border-border-subtle focus-within:border-[var(--ai-court)]'
        }`}
        style={{ height: editorHeight }}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div ref={bandsRef} className="absolute inset-x-0 top-0 will-change-transform">
            {bands.map((b, i) => (
              <div
                key={`${b.kind}-${b.line}-${i}`}
                className={
                  b.kind === 'cut' ? 'ai-band-cut absolute left-0 right-0'
                    : b.kind === 'start' ? 'ai-band-start absolute left-0 right-0'
                      : 'ai-band-end absolute left-0 right-0'
                }
                style={{ top: editorPad + (b.line - 1) * lineHeight, height: lineHeight }}
              />
            ))}
          </div>
        </div>

        <pre
          ref={backdropRef} aria-hidden
          className="ai-mono pointer-events-none absolute inset-0 overflow-hidden text-text-primary"
          style={editorStyle}
        >
          {segments.map((s: Seg, i: number) => {
            const cls = [
              s.hit ? 'ai-mark' : '',
              s.cut && dimCut ? 'ai-dim' : '',
              s.cut && strikeCut ? 'ai-strike' : '',
            ].filter(Boolean).join(' ')
            return <span key={i} className={cls || undefined}>{s.text}</span>
          })}
        </pre>

        <textarea
          ref={textRef}
          value={draftText}
          placeholder={L.pasteNotice}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
            setDraftText(e.target.value)
            setTextLocked(true)
          }}
          onScroll={syncScroll}
          onClick={(e: React.MouseEvent<HTMLTextAreaElement>) => {
            const before = draftText.slice(0, e.currentTarget.selectionStart ?? 0)
            const lineNo = before.split('\n').length
            setActiveLine(lineNo)
            if (markingMode !== 'none') markLine(lineNo)
          }}
          onKeyUp={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
            const before = draftText.slice(0, e.currentTarget.selectionStart ?? 0)
            setActiveLine(before.split('\n').length)
          }}
          spellCheck={false}
          wrap={wrap ? 'soft' : 'off'}
          className={`ai-scroll ai-mono ai-editor absolute inset-0 h-full w-full resize-none outline-none ${
            markingMode !== 'none' ? 'ai-pick' : ''
          }`}
          style={editorStyle}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {chip(L.players, parsed.length, 'border-[color-mix(in_srgb,var(--ai-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_12%,transparent)] text-[var(--ai-good)]')}
        {chip(L.cols, cols, 'border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] text-[var(--ai-court)]')}
        {chip(L.skipped, skippedCount, 'border-border-subtle bg-surface text-text-muted')}
        {cutLines > 0 && chip(L.excluded, cutLines, 'border-[color-mix(in_srgb,var(--ai-hit)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-hit)_12%,transparent)] text-[var(--ai-hit)]')}
      </div>

      {parsed.length === 0 ? (
        <p className="mt-2 rounded-md border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {L.noneDetected}
        </p>
      ) : unevenLines.length > 0 ? (
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.uneven} {unevenLines.join(', ')}
        </p>
      ) : (
        <p className="mt-2 text-xs text-[var(--ai-good)]">{L.even}</p>
      )}

      {activeDiag?.player && activeDiag.included && (
        <div className="mt-2 rounded-lg border border-border-subtle bg-surface p-2">
          <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
            <span className="text-[10px] font-bold uppercase text-text-muted">{activeDiag.lineNo}</span>
            <span className="text-[11px] text-text-secondary">
              #{activeDiag.player.number} · {activeDiag.player.name || '—'}
            </span>
          </div>
          <div className="ai-scroll overflow-x-auto pb-1">
            <div className="flex min-w-max gap-1">
              {activeDiag.player.tokens.map((t, i: number) => {
                const active = focus?.kind === 'column' && focus.index === i
                return (
                  <button
                    key={i}
                    onClick={() => focusColumn(i)}
                    className={`ai-mono min-w-[3rem] rounded-md border px-2 py-1 text-xs font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ai-hit)] bg-[color-mix(in_srgb,var(--ai-hit)_18%,transparent)]'
                        : 'border-border-subtle bg-surface-elevated hover:border-[var(--ai-court)]'
                    }`}
                    style={{ color: KIND_COLOR[t.kind] }}
                  >
                    {t.raw || '∅'}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      <div className="ai-scroll mt-2 max-h-64 flex-none overflow-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full text-[11px]">
          <tbody className="divide-y divide-border-subtle">
            {diagnostics.map((d: LineDiagnostic) => {
              const isStart = hasCut && keptLines > 0 && d.lineNo === lineSel.from
              const isEnd = hasCut && keptLines > 0 && d.lineNo === lineSel.to
              const excluded = !d.included
              return (
                <tr
                  key={d.lineNo}
                  onClick={() => {
                    if (markingMode !== 'none') markLine(d.lineNo)
                    else setActiveLine(d.lineNo)
                    scrollToLine(d.lineNo)
                  }}
                  className={`cursor-pointer transition ${
                    isStart ? 'bg-[color-mix(in_srgb,var(--ai-good)_18%,transparent)]'
                      : isEnd ? 'bg-[color-mix(in_srgb,var(--ai-court)_18%,transparent)]'
                        : excluded ? 'bg-[color-mix(in_srgb,var(--ai-hit)_7%,transparent)] opacity-45'
                          : d.lineNo === activeLine ? 'bg-[color-mix(in_srgb,var(--ai-court)_10%,transparent)]'
                            : 'hover:bg-surface-elevated'
                  } ${d.reason === 'ok' ? 'text-text-secondary' : 'text-text-muted'}`}
                >
                  <td className="w-12 px-2 py-1 text-right tabular-nums">
                    <span className="opacity-70">{d.lineNo}</span>
                    {isStart && <span className="ml-1 text-[var(--ai-good)]">▼</span>}
                    {isEnd && <span className="ml-1 text-[var(--ai-court)]">▲</span>}
                  </td>
                  <td className="w-[6rem] px-2 py-1">
                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      excluded ? 'bg-[color-mix(in_srgb,var(--ai-hit)_18%,transparent)] text-[var(--ai-hit)]'
                        : d.reason === 'ok' ? 'bg-[color-mix(in_srgb,var(--ai-good)_16%,transparent)] text-[var(--ai-good)]'
                          : d.reason === 'no-number' ? 'bg-danger/15 text-danger'
                            : 'bg-surface-elevated text-text-muted'
                    }`}>
                      {excluded ? L.reasonCut : reasonLabel[d.reason]}
                    </span>
                  </td>
                  <td className="w-11 px-2 py-1 tabular-nums">{d.player ? `#${d.player.number}` : '—'}</td>
                  <td className={`max-w-[9rem] truncate px-2 py-1 ${excluded ? 'line-through' : ''}`}>
                    {d.player?.name || '—'}
                  </td>
                  <td className="w-10 px-2 py-1 text-right tabular-nums">
                    {d.player ? d.player.tokens.length : ''}
                  </td>
                  <td className="w-7 px-2 py-1 text-center">
                    {d.delimited
                      ? <span className="ai-mono font-bold text-[var(--ai-court)]">{visibleDelim}</span>
                      : <span className="opacity-40">␣</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )

  const mappingPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ai-line)_32%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-line)_8%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ai-line)]">{L.mapping}</h4>
        {autoNote && (
          <span className="ai-rise rounded-full bg-[color-mix(in_srgb,var(--ai-line)_16%,transparent)] px-2 py-0.5 text-[10px] font-bold text-[var(--ai-line)]">
            {L.autoNote}
          </span>
        )}
        <select
          value={preset}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPreset(e.target.value as MappingPreset)}
          className={`${field} ml-auto`}
          aria-label={L.preset}
        >
          <option value="feb">{L.presetFeb}</option>
          <option value="app">{L.presetApp}</option>
          <option value="roster">{L.presetRoster}</option>
        </select>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => setMapping(guessMapping(parsed, preset))}>
          {L.reguess}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => shift(-1)} disabled={cols === 0}>← {L.shiftLeft}</Button>
        <Button size="sm" variant="secondary" onClick={() => shift(1)} disabled={cols === 0}>{L.shiftRight} →</Button>
        {toggle(L.lockMapping, lockMapping, setLockMapping, 'accent-[var(--ai-line)]')}
        {toggle(L.clamp, clamp, setClamp)}
      </div>
      {cols === 0 ? (
        <p className="text-xs text-text-muted">{L.noStats}</p>
      ) : (
        <>
          <p className="mb-2 text-xs text-text-muted">{L.mappingHint} {L.hlHint}</p>
          <div className="ai-scroll -mx-1 overflow-x-auto px-1 pb-2">
            <div className="flex min-w-max gap-2">
              {Array.from({ length: cols }).map((_v: unknown, i: number) => {
                const kind = kindAt(parsed, i)
                const options = targetsForKind(kind)
                const value = mapping[i] ?? 'IGNORE'
                const active = value !== 'IGNORE'
                const rate = fillRate(parsed, i)
                const focused = focus?.kind === 'column' && focus.index === i
                const samples = samplesAt(parsed, i, 3)
                return (
                  <div
                    key={i}
                    className={`w-[8.25rem] shrink-0 rounded-lg border p-2 transition ${
                      focused
                        ? 'border-[var(--ai-hit)] bg-[color-mix(in_srgb,var(--ai-hit)_10%,transparent)] shadow-[0_0_0_1px_var(--ai-hit)]'
                        : active
                          ? 'border-[color-mix(in_srgb,var(--ai-line)_45%,transparent)] bg-surface'
                          : 'border-border-subtle bg-surface-elevated/50'
                    }`}
                  >
                    <button
                      onClick={() => focusColumn(i)}
                      className="mb-1 flex w-full items-baseline justify-between gap-1 text-left transition hover:opacity-80"
                      title={L.hlHint}
                    >
                      <span className="text-[10px] font-bold uppercase text-text-muted">{L.col} {i + 1}</span>
                      <span
                        className="rounded px-1 text-[9px] font-bold uppercase"
                        style={{
                          color: KIND_COLOR[kind],
                          background: `color-mix(in srgb, ${KIND_COLOR[kind]} 15%, transparent)`,
                        }}
                      >{KL[kind]}</span>
                    </button>
                    <button
                      onClick={() => focusColumn(i)}
                      className="ai-mono mb-1 flex w-full flex-wrap gap-1 rounded-md border border-border-subtle bg-bg-base px-1.5 py-1 text-left text-[11px] font-bold transition hover:border-[var(--ai-hit)]"
                    >
                      {samples.length === 0
                        ? <span className="text-text-muted">∅</span>
                        : samples.map((s: string, k: number) => (
                          <span key={k} style={{ color: KIND_COLOR[kind] }}>{s}</span>
                        ))}
                    </button>
                    <select
                      value={value}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setColumn(i, e.target.value as MapTarget)}
                      className={`${field} w-full px-1.5 py-1 text-xs`}
                    >
                      {options.map((t: MapTarget) => <option key={t} value={t}>{TL[t]}</option>)}
                    </select>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-elevated">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(3, rate)}%`,
                          background: rate >= 80 ? 'var(--ai-good)' : rate >= 40 ? 'var(--ai-court)' : 'var(--ai-hit)',
                        }}
                      />
                    </div>
                    <p className="mt-0.5 text-[9px] tabular-nums text-text-muted">{rate}% {L.filled}</p>
                  </div>
                )
              })}
            </div>
          </div>
          {focus?.kind === 'column' && highlightRanges.length === 0 && (
            <p className="text-xs text-warning">{L.hlEmpty}</p>
          )}
        </>
      )}
    </section>
  )

  const templatesPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ai-good)_30%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-good)_8%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ai-good)]">{L.tplPanel}</h4>
        <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-bold tabular-nums text-text-muted">
          {templates.length} {L.tplWord}
        </span>
      </div>
      <p className="mb-2 text-xs text-text-muted">{L.tplHint}</p>
      {templates.length === 0 ? (
        <p className="rounded-md border border-dashed border-[color-mix(in_srgb,var(--ai-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_6%,transparent)] px-2.5 py-2 text-xs text-text-secondary">
          {L.tplEmpty}
        </p>
      ) : (
        <div className="space-y-1.5">
          {templates.map((tpl) => {
            const isApplying = applyingTemplateId === tpl.id
            const mappedCols = (tpl.config?.mapping ?? []).filter((t: string) => t !== 'IGNORE').length
            return (
              <div
                key={tpl.id}
                className={`flex items-center gap-1.5 rounded-lg border p-1.5 transition ${
                  isApplying
                    ? 'border-[var(--ai-good)] bg-[color-mix(in_srgb,var(--ai-good)_14%,transparent)]'
                    : 'border-border-subtle bg-surface hover:border-[var(--ai-good)]'
                }`}
              >
                <button
                  onClick={() => applyTemplate(tpl)}
                  title={L.tplApply}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span className={`shrink-0 text-sm ${tpl.isDefault ? 'text-[var(--ai-court)]' : 'text-text-muted'}`}>
                    {tpl.isDefault ? '★' : '○'}
                  </span>
                  <span className="truncate text-xs font-semibold text-text-primary">{tpl.name}</span>
                  <span className="shrink-0 text-[10px] tabular-nums text-text-muted">
                    {mappedCols} {L.tplCols}
                  </span>
                </button>
                {isApplying ? (
                  <span className="shrink-0 rounded bg-[color-mix(in_srgb,var(--ai-good)_18%,transparent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--ai-good)]">
                    {L.tplApplied}
                  </span>
                ) : (
                  <div className="flex shrink-0 items-center gap-1">
                    {!tpl.isDefault && (
                      <button
                        onClick={() => setDefaultTemplate(tpl)}
                        title={L.tplDefault}
                        className="rounded px-1.5 py-1 text-[11px] text-text-muted transition hover:bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] hover:text-[var(--ai-court)]"
                      >★</button>
                    )}
                    <button
                      onClick={() => overwriteTemplate(tpl)}
                      title={L.tplOverwrite}
                      className="rounded px-1.5 py-1 text-[11px] text-text-muted transition hover:bg-brand-primary/10 hover:text-brand-primary"
                    >↓</button>
                    <button
                      onClick={() => deleteTemplate(tpl)}
                      title={L.tplRemove}
                      className="rounded px-1.5 py-1 text-[11px] text-danger transition hover:bg-danger/10"
                    >🗑</button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      <div className="mt-2 flex gap-1.5">
        <input
          value={templateName}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTemplateName(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') void saveTemplate() }}
          placeholder={L.tplNamePh}
          className={`${field} min-w-0 flex-1`}
        />
        <Button
          size="sm" onClick={saveTemplate} loading={savingTemplate}
          disabled={savingTemplate || !templateName.trim() || cols === 0}
        >
          {savingTemplate ? L.tplSaving : L.tplSave}
        </Button>
      </div>
    </section>
  )

  const matchPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ai-good)_34%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-good)_9%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ai-good)]">{L.matchPanel}</h4>
        <select
          value={mode}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setMode(e.target.value as MatchImportMode)}
          className={`${field} ml-auto`}
          aria-label={L.mode}
        >
          <option value="update">{L.modeUpdate}</option>
          {onCreatePlayers && <option value="both">{L.modeBoth}</option>}
          {onCreatePlayers && <option value="create">{L.modeCreate}</option>}
        </select>
      </div>
      <p className="mb-2 text-xs text-text-muted">{L.matchHint}</p>
      <div className="flex flex-wrap gap-1.5">
        {chip(L.planUpdate, plan.update, 'border-[color-mix(in_srgb,var(--ai-line)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-line)_12%,transparent)] text-[var(--ai-line)]')}
        {chip(L.planCreate, plan.create, 'border-[color-mix(in_srgb,var(--ai-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_12%,transparent)] text-[var(--ai-good)]')}
        {chip(L.planSkip, plan.skip, 'border-border-subtle bg-surface text-text-muted')}
        {(plan.invalid + plan.duplicate) > 0 &&
          chip(L.planBad, plan.invalid + plan.duplicate, 'border-danger/45 bg-danger/12 text-danger')}
        {chip(L.planStats, plan.withStats, 'border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] text-[var(--ai-court)]')}
      </div>
      {players.length === 0 && (
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.noRoster}
        </p>
      )}
      {plan.total === 0 && plan.rows.length > 0 && (
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.nothingToWrite}
        </p>
      )}
      {committing && (
        <div className="ai-rise mt-2 rounded-lg border border-[color-mix(in_srgb,var(--ai-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_8%,transparent)] p-2.5">
          <div className="mb-1 flex items-baseline justify-between text-xs">
            <span className="font-semibold text-text-primary">{L.committing}</span>
            <span className="tabular-nums text-text-muted">{commitDone}/{commitTotal}</span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className="ai-sweep relative h-full overflow-hidden rounded-full transition-all duration-200"
              style={{
                width: `${commitTotal > 0 ? Math.max(4, (commitDone / commitTotal) * 100) : 4}%`,
                background: 'linear-gradient(90deg,var(--ai-line),var(--ai-good))',
              }}
            />
          </div>
          {commitLabel && <p className="mt-1 truncate text-[11px] text-text-muted">{commitLabel}</p>}
        </div>
      )}
    </section>
  )

  const tablePanel = (
    <section className="flex min-h-0 flex-col gap-2">
      <div className="space-y-2 rounded-lg border border-border-subtle bg-surface p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            placeholder={L.search}
            className={`${field} min-w-[9rem] flex-1`}
          />
          {toggle(L.onlyMatched, onlyMatched, setOnlyMatched)}
          <Button size="sm" variant="secondary" onClick={exportCsv} disabled={plan.rows.length === 0}>
            {L.exportCsv}
          </Button>
        </div>
      </div>

      <div className={`ai-scroll min-h-0 rounded-lg border border-border-subtle ${maximized ? '' : 'max-h-72 overflow-auto'}`}>
        {visibleRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">{L.noneDetected}</p>
        ) : (
          <table className="w-full min-w-max text-xs">
            <thead className="sticky top-0 z-10 bg-surface-elevated">
              <tr className="text-[10px] uppercase text-text-muted">
                <th className="px-2 py-2 text-left">#</th>
                <th className="px-2 py-2 text-left">{L.name}</th>
                <th className="px-2 py-2 text-left">{L.match}</th>
                <th className="px-2 py-2 text-center">{L.min}</th>
                <th className="px-2 py-2 text-center">{L.pts}</th>
                <th className="px-2 py-2 text-center">{L.reb}</th>
                <th className="px-2 py-2 text-center">{L.ast}</th>
                <th className="px-2 py-2 text-center">{L.val}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {visibleRows.map((r: MatchImportRow, idx: number) => {
                const d = derivedTotals(r.stats as never)
                const dim = r.status === 'skip' || r.status === 'invalid' || r.status === 'duplicate'
                return (
                  <tr
                    key={r.key}
                    onMouseEnter={() => setActiveLine(r.lineNo)}
                    className={`ai-rise transition ${dim ? 'opacity-55' : 'hover:bg-surface-elevated'} ${
                      activeLine === r.lineNo ? 'bg-[color-mix(in_srgb,var(--ai-court)_8%,transparent)]' : ''
                    }`}
                    style={{ animationDelay: `${Math.min(idx, 14) * 16}ms` }}
                  >
                    <td className="px-2 py-1.5 font-bold tabular-nums text-text-primary">{r.number}</td>
                    <td className="px-2 py-1.5 text-text-primary">{r.name || '—'}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center gap-1.5">
                        {statusChip(r)}
                        <span className="text-[10px] text-text-muted">
                          {r.matchedBy === 'number' ? L.byNumber
                            : r.matchedBy === 'name' ? L.byName
                              : L.unmatched}
                        </span>
                      </div>
                      {r.targetName && (
                        <span className="mt-0.5 block truncate text-[10px] text-text-secondary">
                          {r.targetName}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums text-text-secondary">{mmss(r.stats)}</td>
                    <td className="px-2 py-1.5 text-center font-bold tabular-nums text-brand-primary">{d.points}</td>
                    <td className="px-2 py-1.5 text-center tabular-nums">{d.rebounds}</td>
                    <td className="px-2 py-1.5 text-center tabular-nums">{r.stats.assists}</td>
                    <td className="px-2 py-1.5 text-center font-bold tabular-nums text-text-primary">
                      {hasAnyStat(r.stats) ? valuation(r.stats) : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {plan.total > 0 && (
              <tfoot className="sticky bottom-0 border-t-2 border-brand-primary/30 bg-brand-primary/5">
                <tr className="font-bold text-text-primary">
                  <td className="px-2 py-2 text-[10px] uppercase text-brand-primary">{L.totals}</td>
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2 text-center tabular-nums">{mmss(totals)}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{totalDerived.points}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{totalDerived.rebounds}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{totals.assists}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{valuation(totals)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
    </section>
  )

  const header = (
    <div className="flex flex-col gap-3 sm:flex-row">
      {preview && (
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-surface-elevated">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="" className="h-full w-full object-cover" />
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-center gap-2 rounded-md border border-[color-mix(in_srgb,var(--ai-court)_40%,transparent)] bg-[linear-gradient(100deg,color-mix(in_srgb,var(--ai-court)_16%,transparent),color-mix(in_srgb,var(--ai-line)_8%,transparent))] px-2.5 py-2">
          <span className="text-base leading-none">🏀</span>
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-text-primary" title={matchLabel}>
            {matchLabel}
          </span>
          <span className="shrink-0 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-bold uppercase text-text-muted">
            {players.length} {L.rosterCount}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {chip(L.players, plan.rows.length, 'border-brand-primary/35 bg-brand-primary/10 text-brand-primary')}
          {chip(L.planStats, plan.withStats, 'border-border-subtle bg-surface text-text-secondary')}
          {cutLines > 0 && chip(L.excluded, cutLines, 'border-[color-mix(in_srgb,var(--ai-hit)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-hit)_12%,transparent)] text-[var(--ai-hit)]')}
        </div>
      </div>
    </div>
  )

  const footer = (
    <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface pt-3">
      <Button variant="secondary" onClick={hardReset} disabled={committing}>{L.retry}</Button>
      <span className="hidden text-[11px] text-text-muted lg:inline">{L.shortcut}</span>
      <Button
        className="ml-auto flex-1 sm:flex-none"
        onClick={doCommit}
        loading={committing}
        disabled={committing || plan.total === 0}
      >
        {committing ? L.committing : `${L.confirm} · ${plan.total}`}
      </Button>
    </div>
  )

  const donePanel = (
    <div className="space-y-4 py-2">
      <div className="ai-pop rounded-xl border border-[color-mix(in_srgb,var(--ai-good)_45%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ai-good)_16%,transparent),transparent_65%)] p-5 text-center">
        <div
          className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full text-2xl"
          style={{ background: 'color-mix(in srgb, var(--ai-good) 20%, transparent)' }}
        >✓</div>
        <h3 className="text-lg font-semibold text-text-primary">{L.doneTitle}</h3>
        <p className="mt-1 text-sm text-text-secondary">{matchLabel}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: L.doneUpdated, value: result?.updated ?? 0, color: 'var(--ai-line)' },
          { label: L.doneCreated, value: result?.created ?? 0, color: 'var(--ai-good)' },
          { label: L.doneSkipped, value: result?.skipped ?? 0, color: 'var(--ai-mute)' },
          { label: L.doneFailed, value: result?.failed ?? 0, color: 'var(--ai-hit)' },
        ].map((c, i: number) => (
          <div
            key={c.label}
            className="ai-rise rounded-lg border border-border-subtle bg-surface p-3 text-center"
            style={{ animationDelay: `${i * 45}ms` }}
          >
            <p className="text-2xl font-bold tabular-nums" style={{ color: c.color }}>{c.value}</p>
            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-text-muted">{c.label}</p>
          </div>
        ))}
      </div>
      {result && result.errors.length > 0 && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 p-3">
          <p className="mb-1 text-xs font-bold uppercase text-danger">{L.errorsTitle}</p>
          <ul className="ai-scroll max-h-40 space-y-1 overflow-auto text-xs text-text-secondary">
            {result.errors.map((e, i) => <li key={i}>· {e}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="flex-1" onClick={onClose}>{L.viewMatch}</Button>
        <Button variant="secondary" className="flex-1" onClick={hardReset}>{L.importAnother}</Button>
      </div>
    </div>
  )

  const locked = (
    <div className="space-y-5">
      <div className="ai-rise rounded-xl border border-warning/30 bg-[linear-gradient(140deg,color-mix(in_srgb,var(--ai-court)_14%,transparent),transparent_60%,color-mix(in_srgb,var(--ai-hit)_10%,transparent))] p-5 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-warning/15 text-2xl">🔒</div>
        <h3 className="text-lg font-semibold text-text-primary">{L.lockedTitle}</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">{L.lockedSubtitle}</p>
      </div>
      <div className="ai-rise rounded-xl border border-brand-primary/25 bg-brand-primary/5 p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-brand-primary">{L.benefits}</p>
        <ul className="space-y-2">
          {[L.b1, L.b2, L.b3, L.b4].map((text: string, i: number) => (
            <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
              <span className="mt-0.5 text-brand-primary">✓</span>
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          className="flex-1"
          onClick={() => {
            window.dispatchEvent(new CustomEvent('open-upgrade-modal'))
            onClose()
          }}
        >{L.upgrade}</Button>
        <Button variant="secondary" className="flex-1" onClick={onClose}>{L.later}</Button>
      </div>
    </div>
  )

  const upload = (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-md border border-[color-mix(in_srgb,var(--ai-court)_40%,transparent)] bg-[linear-gradient(100deg,color-mix(in_srgb,var(--ai-court)_16%,transparent),color-mix(in_srgb,var(--ai-line)_8%,transparent))] px-2.5 py-2">
        <span className="text-base leading-none">🏀</span>
        <span className="min-w-0 flex-1 truncate text-sm font-bold text-text-primary">{matchLabel}</span>
        <span className="shrink-0 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-bold uppercase text-text-muted">
          {players.length} {L.rosterCount}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm font-medium text-text-primary">{L.lang}</label>
          {langSelect}
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-text-primary">{L.layout}</label>
          {layoutSelect}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {toggle(L.enhance, enhance, setEnhance)}
        {toggle(L.binarize, binarize, setBinarize)}
        {binarize && stepper(L.threshold, threshold, 60, 220, 10, setThreshold)}
        {stepper(L.targetSize, targetSize, 1000, 3000, 200, setTargetSize)}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {stepper(L.maxChars, Math.round(limits.maxChars / 1000), 20, 500, 20, (n: number) =>
          setLimits((l) => ({ ...l, maxChars: n * 1000 })))}
        {stepper(L.maxPages, limits.maxPdfPages, 1, 60, 1, (n: number) =>
          setLimits((l) => ({ ...l, maxPdfPages: n })))}
      </div>

      {sourceError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {sourceError}
        </div>
      )}

      <div
        onDragOver={(e: React.DragEvent<HTMLDivElement>) => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-xl border-2 border-dashed p-7 text-center transition ${
          dragging
            ? 'border-[var(--ai-court)] bg-[color-mix(in_srgb,var(--ai-court)_10%,transparent)]'
            : 'border-border-subtle bg-surface-elevated/60 hover:border-[var(--ai-court)]'
        }`}
      >
        <div className="mb-2 text-4xl">📷</div>
        <p className="text-sm font-semibold text-text-primary">{L.drop}</p>
        <p className="mt-1 text-xs text-text-muted">{L.dropHint}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={() => galleryRef.current?.click()}>{L.srcImage}</Button>
          <Button size="sm" variant="secondary" onClick={() => cameraRef.current?.click()}>{L.camera}</Button>
          <Button size="sm" variant="secondary" onClick={() => xlsxRef.current?.click()}>{L.srcExcel}</Button>
          <Button size="sm" variant="secondary" onClick={() => pdfRef.current?.click()}>{L.srcPdf}</Button>
          <Button size="sm" variant="secondary" onClick={startPasteMode}>{L.paste}</Button>
        </div>
        <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPick} />
        <input ref={xlsxRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onPick} />
        <input ref={pdfRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={onPick} />
      </div>

      {notice && (
        <div className="rounded-lg border border-brand-primary/30 bg-brand-primary/5 px-3 py-2 text-sm text-text-secondary">
          {notice}
        </div>
      )}
      {shownError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {shownError}
        </div>
      )}

      <div className="rounded-lg border border-border-subtle bg-surface px-3 py-2.5">
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-text-muted">{L.tips}</p>
        <ul className="space-y-0.5 text-xs text-text-secondary">
          <li>· {L.tip1}</li>
          <li>· {L.tip2}</li>
          <li>· {L.tip3}</li>
        </ul>
      </div>
    </div>
  )

  const processingPanel = (
    <div className="space-y-4 py-2">
      <div className="flex items-center gap-4">
        {preview && (
          <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border-subtle bg-surface-elevated">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="" className="h-full w-full object-cover" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-text-primary">{L.processing}</p>
          <p className="mt-0.5 truncate text-xs text-text-muted">
            {readingSource ? L.readingSource : phaseLabel}
          </p>
          <div className="relative mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
            <div
              className="ai-sweep relative h-full overflow-hidden rounded-full transition-all duration-300"
              style={{
                width: readingSource ? '100%' : `${Math.max(4, progress)}%`,
                background: 'linear-gradient(90deg,var(--ai-line),var(--ai-court),var(--ai-hit))',
              }}
            />
          </div>
          <p className="mt-1 text-right text-[11px] tabular-nums text-text-muted">{progress}%</p>
        </div>
      </div>
      <Button variant="secondary" className="w-full" onClick={cancel}>{L.cancel}</Button>
    </div>
  )

  const reviewInner = (
    <>
      {header}
      {notice && (
        <div className="ai-rise rounded-lg border border-[color-mix(in_srgb,var(--ai-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--ai-good)_10%,transparent)] px-3 py-2 text-sm text-text-secondary">
          {notice}
        </div>
      )}
      {sourceError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{sourceError}</div>
      )}
      {shownError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{shownError}</div>
      )}
    </>
  )

  const review = maximized ? (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      {reviewInner}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto xl:flex-row xl:overflow-hidden">
        <div className="ai-scroll flex flex-col gap-3 xl:min-h-0 xl:min-w-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
          {sourcePanel}
          {inputMode === 'ocr' && imagePanel}
          {inputMode === 'ocr' && geometryPanel}
          {cutPanel}
          {textPanel}
        </div>
        <div className="ai-scroll flex flex-col gap-3 xl:min-h-0 xl:min-w-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
          {templatesPanel}
          {mappingPanel}
          {matchPanel}
          {tablePanel}
        </div>
      </div>
      {footer}
    </div>
  ) : (
    <div className="flex max-h-[76vh] flex-col">
      <div className="ai-scroll -mr-1 flex-1 space-y-3.5 overflow-y-auto pr-1 text-text-secondary">
        {reviewInner}
        {sourcePanel}
        {inputMode === 'ocr' && imagePanel}
        {inputMode === 'ocr' && geometryPanel}
        {cutPanel}
        {textPanel}
        {templatesPanel}
        {mappingPanel}
        {matchPanel}
        {tablePanel}
      </div>
      <div className="mt-3">{footer}</div>
    </div>
  )

  const content = !enabled
    ? locked
    : step === 'upload'
      ? upload
      : step === 'processing'
        ? processingPanel
        : step === 'done'
          ? donePanel
          : review

  if (open && maximized && mounted && typeof document !== 'undefined') {
    return createPortal(
      <div className="maiw fixed inset-0 z-[9999] flex flex-col bg-bg-base text-text-primary">
        <style>{CSS}</style>
        <div className="flex shrink-0 items-center gap-3 border-b border-border-subtle bg-surface px-4 py-2.5">
          <span className="text-lg">🤖</span>
          <h2 className="truncate text-base font-bold">{L.title}</h2>
          <span className="hidden max-w-[18rem] truncate rounded-full border border-[color-mix(in_srgb,var(--ai-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ai-court)_12%,transparent)] px-2 py-0.5 text-[11px] font-bold text-text-primary sm:inline">
            {matchLabel}
          </span>
          {step === 'review' && (
            <span className="hidden rounded-full border border-border-subtle px-2 py-0.5 text-[10px] font-bold uppercase text-text-muted md:inline">
              {plan.total}
            </span>
          )}
          {markingMode !== 'none' && (
            <span className="ai-ping rounded-full bg-[var(--ai-hit)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#12060f]">
              {markingMode === 'start' ? L.markStart : L.markEnd}
            </span>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {maximizeButton}
            <button
              onClick={onClose}
              aria-label={L.close}
              title={L.close}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-border-subtle bg-surface text-sm font-bold text-text-secondary transition hover:border-danger hover:text-danger active:scale-95"
            >✕</button>
          </div>
        </div>
        {content}
      </div>,
      document.body,
    )
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      size="lg"
      title={
        <span className="flex w-full items-center justify-between gap-3">
          <span className="truncate">{L.title}</span>
          {maximizeButton}
        </span>
      }
    >
      <div className="maiw">
        <style>{CSS}</style>
        {content}
      </div>
    </Modal>
  )
}