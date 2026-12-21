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
import type { RivalSession, RivalSide, RivalPlayerStats } from '@/lib/api/rivals'
import { computeValuationFromBreakdown } from '@/lib/stats/valuation'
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
  hasClampConflict,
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
import {
  commitImport,
  planImport,
  type ImportMode,
  type ImportOutcome,
} from '@/lib/rivals/importCommit'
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

interface Props {
  open: boolean
  onClose: () => void
  enabled: boolean
  sessionId: string
  teamId: string
  localTeamName?: string
  visitingTeamName?: string
  existingBySide?: { RIVAL: number[]; VERSUS: number[] }
  initialSide?: RivalSide
  opponentName?: string
  onImported: (session: RivalSession, outcome: ImportOutcome) => void | Promise<void>
}

type Step = 'upload' | 'processing' | 'review' | 'done'
type SortMode = 'number' | 'read'
type DelimChoice = '|' | ';' | ',' | '·' | 'tab' | 'custom'
type MarkingMode = 'none' | 'start' | 'end'
type Focus =
  | { kind: 'column'; index: number }
  | { kind: 'numbers' }
  | { kind: 'names' }
  | null

interface Row {
  key: string
  sourceNumber: number | null
  number: number
  name: string
  tokens: ExtractedPlayer['tokens']
  lineNo: number
  source: ExtractedPlayer | null
}

interface Seg {
  text: string
  hit: boolean
  cut: boolean
}

const ES = {
  title: 'Importar acta desde imagen',
  lockedTitle: 'Función PRO',
  lockedSubtitle: 'La lectura automática de actas está disponible en los planes PRO y ENTERPRISE.',
  benefits: 'Con PRO desbloqueas',
  b1: 'Foto del acta o captura → plantilla y estadísticas',
  b2: 'Procesado en tu dispositivo: la imagen nunca se sube',
  b3: 'Sin coste por imagen ni límite de usos',
  b4: 'Datos de rivales, agregados y scouting completo',
  upgrade: 'Mejorar a PRO',
  later: 'Ahora no',
  side: 'Equipo a importar',
  sideRival: 'Local',
  sideVersus: 'Visitante',
  opponent: 'Nombre del equipo',
  noTeamName: 'Sin nombre definido',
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
  imagePanel: 'Imagen',
  imageDirty: 'Ajustes cambiados · pulsa Releer',
  drop: 'Arrastra el acta aquí',
  dropHint: 'Foto, PDF, Excel/CSV · o pega el texto',
  file: 'Elegir archivo',
  camera: 'Cámara',
  tips: 'Para leer mejor',
  tip1: 'Encuadra la tabla de jugadores con sus columnas de estadísticas.',
  tip2: 'Evita reflejos: luz difusa y papel plano.',
  tip3: 'Las capturas de pantalla dan el mejor resultado.',
  processing: 'Leyendo el acta',
  phPreparing: 'Preparando imagen',
  phLoading: 'Descargando motor de lectura (solo la primera vez)',
  phRecognizing: 'Reconociendo palabras y posiciones',
  cancel: 'Cancelar lectura',
  maximize: 'Maximizar',
  restore: 'Restaurar tamaño',
  close: 'Cerrar',
  geometry: 'Reconstrucción por filas',
  geometryHint: 'El texto se reconstruye desde la posición de cada palabra, no del flujo del OCR.',
  rowTolerance: 'Tolerancia de fila',
  colGap: 'Separación de columnas',
  alignColumns: 'Alinear columnas entre filas',
  alignTolerance: 'Solape de columna',
  minConfidence: 'Confianza mínima',
  lockText: 'Bloquear texto editado',
  rebuild: 'Reconstruir',
  noGeometry: 'Sin posiciones de palabra: se usa el texto plano.',
  rows: 'filas',
  words: 'palabras',
  tooManyRows: 'Demasiadas filas para una plantilla. Sube la tolerancia de fila.',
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
  diagPlayers: 'jugadores',
  diagCols: 'columnas',
  diagSkipped: 'ignoradas',
  diagUneven: 'Columnas desiguales en las líneas',
  diagEven: 'Todas las filas tienen las mismas columnas.',
  diagNone: 'No se reconoce ningún dorsal. Revisa el recorte, la reconstrucción o el separador.',
  reasonOk: 'OK',
  reasonHeader: 'Cabecera',
  reasonNoNumber: 'Sin dorsal',
  reasonEmpty: 'Vacía',
  reasonCut: 'Excluida',
  inspector: 'Celdas de la línea',
  inspectorHint: 'Haz clic en una celda para asignar su columna.',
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
  withStats: 'Importar estadísticas',
  detected: 'Jugadores',
  players: 'jugadores',
  search: 'Buscar dorsal o nombre',
  sortNumber: 'Por dorsal',
  sortRead: 'Orden de lectura',
  onlyValid: 'Solo válidos',
  capitalize: 'Capitalizar',
  dedupe: 'Quitar duplicados',
  addRow: 'Añadir fila',
  clear: 'Vaciar',
  reprocess: 'Releer',
  exportCsv: 'Exportar CSV',
  resetTweaks: 'Descartar retoques',
  restoreHidden: 'Restaurar ocultos',
  namePh: 'APELLIDOS, NOMBRE',
  empty: 'Sin jugadores. Ajusta el recorte o añade filas a mano.',
  noMatch: 'Ninguna fila coincide con la búsqueda.',
  noneDetected: 'No se han reconocido dorsales. Ajusta la tolerancia de fila y la separación de columnas.',
  confidence: 'Calidad OCR',
  invalid: 'Inválido',
  duplicate: 'Duplicado',
  exists: 'Ya existe',
  conflict: 'Revisar tiros',
  edited: 'Retocado',
  retry: 'Otra fuente',
  confirm: 'Importar',
  committing: 'Guardando…',
  remove: 'Eliminar fila',
  totals: 'Totales',
  noStats: 'Sin columnas de estadísticas',
  importPanel: 'Importación',
  mode: 'Modo',
  modeAdd: 'Añadir solo nuevos',
  modeUpsert: 'Añadir y actualizar existentes',
  modeReplace: 'Reemplazar toda la plantilla del equipo',
  modeAddHint: 'Los dorsales que ya existen en este equipo se omiten.',
  modeUpsertHint: 'Los dorsales existentes se actualizan con los datos leídos.',
  modeReplaceHint: 'Se borran los jugadores actuales de este equipo antes de importar.',
  planNew: 'Nuevos',
  planUpdate: 'Actualiza',
  planSkip: 'Omite',
  planDelete: 'Borra',
  planStats: 'Con stats',
  nothingToWrite: 'No hay nada que escribir: todos los dorsales ya existen en este equipo. Cambia el modo a «Actualizar» o «Reemplazar».',
  replaceWarn: 'Se eliminarán {n} jugadores de este equipo. Esta acción no se puede deshacer.',
  replaceConfirm: 'Sí, reemplazar',
  replaceCancel: 'Cancelar',
  doneTitle: 'Importación completada',
  doneCreated: 'Creados',
  doneUpdated: 'Actualizados',
  doneSkipped: 'Omitidos',
  doneDeleted: 'Borrados',
  doneStats: 'Stats escritas',
  doneLanded: 'En la sesión',
  viewSession: 'Ver sesión',
  importAnother: 'Importar otra',
  importError: 'No se pudieron guardar los jugadores.',
  importNothing: 'El servidor no registró ningún jugador. Revisa el equipo y el modo de importación.',
  sessionMissing: 'No hay sesión activa. Abre una sesión de scouting antes de importar.',
  cancelled: 'Lectura cancelada.',
  shortcut: 'Ctrl + Enter para importar',
  useImage: 'Usar archivo',
  srcPanel: 'Fuente del documento',
  srcImage: 'Imagen',
  srcExcel: 'Excel / CSV',
  srcPdf: 'PDF',
  srcChars: 'caracteres',
  srcPages: 'páginas',
  srcRows: 'filas',
  srcWords: 'palabras',
  srcTruncated: 'Archivo grande: se analizó solo una parte. Sube los límites y pulsa Releer.',
  maxChars: 'Máx. caracteres (miles)',
  maxPages: 'Máx. páginas PDF',
  badType: 'Tipo de archivo no admitido. Usa imagen, Excel/CSV o PDF.',
  tooBig: 'El archivo supera el tamaño máximo permitido',
  readingSource: 'Leyendo archivo…',
  releerSource: 'Releer archivo',
  cutPanel: 'Recorte de líneas',
  cutHint: 'Marca la primera y la última línea a analizar. El resto sigue visible, atenuado y tachado, pero no entra en las estadísticas. Nada se borra.',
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
  hintStart: 'Haz clic en el texto, en la barra o en una fila de la tabla sobre la PRIMERA línea a analizar.',
  hintEnd: 'Haz clic en el texto, en la barra o en una fila de la tabla sobre la ÚLTIMA línea a analizar.',
  nothingIncluded: 'El recorte no deja ninguna línea. Amplía el rango o pulsa «Restaurar todas».',
  cutCleared: 'Recorte restaurado: vuelve a analizarse todo el texto.',
  liveBadge: 'en vivo',
  rangeTrack: 'Rango analizado · haz clic para saltar a una línea',
}

const EN: Record<keyof typeof ES, string> = {
  title: 'Import scoresheet from image',
  lockedTitle: 'PRO feature',
  lockedSubtitle: 'Automatic scoresheet reading is available on PRO and ENTERPRISE plans.',
  benefits: 'PRO unlocks',
  b1: 'Scoresheet photo or screenshot → roster and stats',
  b2: 'Processed on your device: the image is never uploaded',
  b3: 'No per-image cost, no usage limits',
  b4: 'Rival data, aggregates and full scouting',
  upgrade: 'Upgrade to PRO',
  later: 'Not now',
  side: 'Team to import',
  sideRival: 'Home',
  sideVersus: 'Away',
  opponent: 'Team name',
  noTeamName: 'No name defined',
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
  imagePanel: 'Image',
  imageDirty: 'Settings changed · press Re-read',
  drop: 'Drop the scoresheet here',
  dropHint: 'Photo, PDF, Excel/CSV · or paste the text',
  file: 'Choose file',
  camera: 'Camera',
  tips: 'For better reading',
  tip1: 'Frame the player table together with its stat columns.',
  tip2: 'Avoid glare: diffuse light, flat paper.',
  tip3: 'Screenshots give the best results.',
  processing: 'Reading the scoresheet',
  phPreparing: 'Preparing image',
  phLoading: 'Downloading OCR engine (first time only)',
  phRecognizing: 'Recognising words and positions',
  cancel: 'Cancel reading',
  maximize: 'Maximise',
  restore: 'Restore size',
  close: 'Close',
  geometry: 'Row reconstruction',
  geometryHint: 'Text is rebuilt from each word position, not the OCR flow.',
  rowTolerance: 'Row tolerance',
  colGap: 'Column gap',
  alignColumns: 'Align columns across rows',
  alignTolerance: 'Column overlap',
  minConfidence: 'Min confidence',
  lockText: 'Lock edited text',
  rebuild: 'Rebuild',
  noGeometry: 'No word positions: using the plain text.',
  rows: 'rows',
  words: 'words',
  tooManyRows: 'Too many rows for a roster. Raise row tolerance.',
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
  diagPlayers: 'players',
  diagCols: 'columns',
  diagSkipped: 'skipped',
  diagUneven: 'Uneven column count on lines',
  diagEven: 'Every row has the same columns.',
  diagNone: 'No jersey number recognised. Check the cut, the reconstruction or the separator.',
  reasonOk: 'OK',
  reasonHeader: 'Header',
  reasonNoNumber: 'No number',
  reasonEmpty: 'Empty',
  reasonCut: 'Excluded',
  inspector: 'Cells on line',
  inspectorHint: 'Click a cell to assign its column.',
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
  withStats: 'Import stats',
  detected: 'Players',
  players: 'players',
  search: 'Search number or name',
  sortNumber: 'By number',
  sortRead: 'Reading order',
  onlyValid: 'Valid only',
  capitalize: 'Capitalise',
  dedupe: 'Remove duplicates',
  addRow: 'Add row',
  clear: 'Clear',
  reprocess: 'Re-read',
  exportCsv: 'Export CSV',
  resetTweaks: 'Discard tweaks',
  restoreHidden: 'Restore hidden',
  namePh: 'LASTNAME, NAME',
  empty: 'No players. Adjust the cut or add rows manually.',
  noMatch: 'No row matches your search.',
  noneDetected: 'No jersey numbers recognised. Adjust row tolerance and column gap.',
  confidence: 'OCR quality',
  invalid: 'Invalid',
  duplicate: 'Duplicate',
  exists: 'Exists',
  conflict: 'Check shots',
  edited: 'Edited',
  retry: 'Another source',
  confirm: 'Import',
  committing: 'Saving…',
  remove: 'Remove row',
  totals: 'Totals',
  noStats: 'No stat columns',
  importPanel: 'Import',
  mode: 'Mode',
  modeAdd: 'Add new only',
  modeUpsert: 'Add and update existing',
  modeReplace: 'Replace the whole team roster',
  modeAddHint: 'Numbers already on this team are skipped.',
  modeUpsertHint: 'Existing numbers are updated with the read data.',
  modeReplaceHint: 'Current players on this team are deleted before importing.',
  planNew: 'New',
  planUpdate: 'Updates',
  planSkip: 'Skips',
  planDelete: 'Deletes',
  planStats: 'With stats',
  nothingToWrite: 'Nothing to write: every number already exists on this team. Switch to «Update» or «Replace».',
  replaceWarn: '{n} players on this team will be deleted. This cannot be undone.',
  replaceConfirm: 'Yes, replace',
  replaceCancel: 'Cancel',
  doneTitle: 'Import complete',
  doneCreated: 'Created',
  doneUpdated: 'Updated',
  doneSkipped: 'Skipped',
  doneDeleted: 'Deleted',
  doneStats: 'Stats written',
  doneLanded: 'In session',
  viewSession: 'View session',
  importAnother: 'Import another',
  importError: 'Players could not be saved.',
  importNothing: 'The server registered no players. Check the team and the import mode.',
  sessionMissing: 'No active session. Open a scouting session before importing.',
  cancelled: 'Reading cancelled.',
  shortcut: 'Ctrl + Enter to import',
  useImage: 'Use file',
  srcPanel: 'Document source',
  srcImage: 'Image',
  srcExcel: 'Excel / CSV',
  srcPdf: 'PDF',
  srcChars: 'chars',
  srcPages: 'pages',
  srcRows: 'rows',
  srcWords: 'words',
  srcTruncated: 'Large file: only part of it was analysed. Raise the limits and press Re-read.',
  maxChars: 'Max chars (thousands)',
  maxPages: 'Max PDF pages',
  badType: 'Unsupported file type. Use image, Excel/CSV or PDF.',
  tooBig: 'File exceeds the maximum allowed size',
  readingSource: 'Reading file…',
  releerSource: 'Re-read file',
  cutPanel: 'Line cut',
  cutHint: 'Mark the first and last line to analyse. Everything else stays visible, dimmed and struck through, but never reaches the stats. Nothing is deleted.',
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
  hintStart: 'Click the text, the bar or a table row on the FIRST line to analyse.',
  hintEnd: 'Click the text, the bar or a table row on the LAST line to analyse.',
  nothingIncluded: 'The cut leaves no lines. Widen the range or press «Restore all».',
  cutCleared: 'Cut restored: the whole text is analysed again.',
  liveBadge: 'live',
  rangeTrack: 'Analysed range · click to jump to a line',
}

const TPL_ES: Record<string, string> = {
  panel: 'Plantillas de columnas',
  word: 'plantillas',
  hint: 'Guarda cómo leer un tipo de acta y reutilízalo con un clic.',
  empty: 'Aún no hay plantillas guardadas. Configura las columnas y pulsa Guardar.',
  namePh: 'Nombre (ej. Acta FEB Júnior)',
  save: 'Guardar',
  saving: 'Guardando…',
  apply: 'Aplicar',
  applied: 'Aplicada',
  overwrite: 'Sobrescribir con la configuración actual',
  setDefault: 'Marcar como predeterminada',
  remove: 'Eliminar plantilla',
  defaultMark: '★',
  cols: 'cols',
}

const TPL_EN: Record<string, string> = {
  panel: 'Column templates',
  word: 'templates',
  hint: 'Save how to read a scoresheet type and reuse it with one click.',
  empty: 'No templates saved yet. Configure the columns and press Save.',
  namePh: 'Name (e.g. FEB Junior sheet)',
  save: 'Save',
  saving: 'Saving…',
  apply: 'Apply',
  applied: 'Applied',
  overwrite: 'Overwrite with current settings',
  setDefault: 'Mark as default',
  remove: 'Delete template',
  defaultMark: '★',
  cols: 'cols',
}

const PASTE_ES = {
  button: 'Pegar texto',
  notice:
    'Modo texto: pega o escribe aquí el contenido del acta. Marca las columnas con el separador y asigna cada métrica a la derecha.',
}

const PASTE_EN = {
  button: 'Paste text',
  notice:
    'Text mode: paste or type the scoresheet content here. Mark columns with the separator and assign each metric on the right.',
}

function titleCase(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(
      /(^|[\s,\-’'])(\p{L})/gu,
      (_all: string, prefix: string, letter: string) => prefix + letter.toLocaleUpperCase(),
    )
}

function valuation(s: RivalPlayerStats): number {
  const d = derivedTotals(s)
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

function mmss(s: RivalPlayerStats): string {
  return `${s.minutes ?? 0}:${String(s.seconds ?? 0).padStart(2, '0')}`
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
.ocrw{--ocr-court:#f0872a;--ocr-line:#2f7dff;--ocr-hit:#ff2d95;--ocr-good:#12b76a;--ocr-warn:#f5b301;--ocr-mute:#8b93a7;}
.ocr-scroll{scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--ocr-court) 72%,transparent) color-mix(in srgb,currentColor 8%,transparent);}
.ocr-scroll::-webkit-scrollbar{width:12px;height:12px;}
.ocr-scroll::-webkit-scrollbar-track{background:color-mix(in srgb,currentColor 7%,transparent);border-radius:999px;}
.ocr-scroll::-webkit-scrollbar-thumb{background:linear-gradient(180deg,var(--ocr-court),color-mix(in srgb,var(--ocr-hit) 60%,var(--ocr-court)));border-radius:999px;border:3px solid transparent;background-clip:padding-box;}
.ocr-scroll::-webkit-scrollbar-thumb:hover{background:linear-gradient(180deg,var(--ocr-hit),var(--ocr-court));background-clip:padding-box;}
.ocr-scroll::-webkit-scrollbar-corner{background:transparent;}
.ocr-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-variant-ligatures:none;letter-spacing:0;}
.ocr-editor{color:transparent;caret-color:var(--ocr-court);background:transparent;}
.ocr-editor::selection{background:color-mix(in srgb,var(--ocr-line) 45%,transparent);}
.ocr-editor::placeholder{color:color-mix(in srgb,var(--ocr-court) 62%,var(--ocr-mute));opacity:.95;}
.ocr-pick{cursor:crosshair;}
.ocr-mark{background:linear-gradient(180deg,color-mix(in srgb,var(--ocr-hit) 92%,#fff),var(--ocr-hit));color:#12060f;border-radius:3px;box-shadow:0 0 0 1px color-mix(in srgb,var(--ocr-hit) 70%,transparent),0 0 14px color-mix(in srgb,var(--ocr-hit) 55%,transparent);font-weight:700;}
.ocr-dim{opacity:.3;}
.ocr-strike{text-decoration:line-through;text-decoration-color:color-mix(in srgb,var(--ocr-hit) 88%,transparent);text-decoration-thickness:2px;}
.ocr-band-cut{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ocr-hit) 13%,transparent) 0 7px,color-mix(in srgb,var(--ocr-hit) 3%,transparent) 7px 14px);box-shadow:inset 3px 0 0 0 color-mix(in srgb,var(--ocr-hit) 60%,transparent);}
.ocr-band-start{box-shadow:inset 0 2px 0 0 var(--ocr-good),inset 3px 0 0 0 var(--ocr-good);background:color-mix(in srgb,var(--ocr-good) 10%,transparent);}
.ocr-band-end{box-shadow:inset 0 -2px 0 0 var(--ocr-court),inset 3px 0 0 0 var(--ocr-court);background:color-mix(in srgb,var(--ocr-court) 10%,transparent);}
.ocr-track{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ocr-hit) 26%,transparent) 0 5px,color-mix(in srgb,var(--ocr-hit) 8%,transparent) 5px 10px);}
.ocr-range{-webkit-appearance:none;appearance:none;height:18px;background:transparent;cursor:pointer;width:100%;}
.ocr-range::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:linear-gradient(90deg,color-mix(in srgb,var(--ocr-line) 55%,transparent),color-mix(in srgb,var(--ocr-court) 75%,transparent));}
.ocr-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:16px;height:16px;margin-top:-5px;border-radius:999px;background:var(--ocr-court);border:2px solid #fff2;box-shadow:0 0 0 1px color-mix(in srgb,var(--ocr-court) 70%,transparent),0 2px 8px #0006;transition:transform .12s ease;}
.ocr-range::-webkit-slider-thumb:hover{transform:scale(1.15);background:var(--ocr-hit);}
.ocr-range::-moz-range-track{height:6px;border-radius:999px;background:color-mix(in srgb,var(--ocr-line) 55%,transparent);}
.ocr-range::-moz-range-thumb{width:15px;height:15px;border-radius:999px;background:var(--ocr-court);border:2px solid #fff2;}
@keyframes ocrRise{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:none;}}
@keyframes ocrSweep{0%{transform:translateX(-100%);}100%{transform:translateX(320%);}}
@keyframes ocrPing{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--ocr-hit) 60%,transparent);}100%{box-shadow:0 0 0 12px transparent;}}
@keyframes ocrPop{0%{transform:scale(.86);opacity:0;}60%{transform:scale(1.04);}100%{transform:scale(1);opacity:1;}}
@keyframes ocrSwap{from{opacity:0;transform:translateX(-6px);}to{opacity:1;transform:none;}}
.ocr-rise{animation:ocrRise .26s cubic-bezier(.22,.68,.36,1) both;}
.ocr-pop{animation:ocrPop .42s cubic-bezier(.22,.68,.36,1) both;}
.ocr-swap{animation:ocrSwap .24s cubic-bezier(.22,.68,.36,1) both;}
.ocr-sweep::after{content:'';position:absolute;inset:0;width:32%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:ocrSweep 1.15s linear infinite;}
.ocr-ping{animation:ocrPing .7s ease-out;}
@media (prefers-reduced-motion:reduce){.ocr-rise,.ocr-pop,.ocr-ping,.ocr-swap{animation:none;}.ocr-sweep::after{animation:none;}}
`

let extraSeq = 0

export function RivalImageImportModal({
  open,
  onClose,
  enabled,
  sessionId,
  teamId,
  localTeamName,
  visitingTeamName,
  existingBySide,
  initialSide = 'RIVAL',
  opponentName: initialOpponent = '',
  onImported,
}: Props) {
  const locale = useLocale()
  const L = locale === 'en' ? EN : ES
  const TL = locale === 'en' ? TARGET_LABEL_EN : TARGET_LABEL_ES
  const KL = locale === 'en' ? KIND_LABEL_EN : KIND_LABEL_ES
  const T = locale === 'en' ? TPL_EN : TPL_ES
  const P = locale === 'en' ? PASTE_EN : PASTE_ES

  const { phase, progress, error, busy, extractFromImage, cancel, reset } =
    useRivalImageExtractor()

  const [mounted, setMounted] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [step, setStep] = useState<Step>('upload')
  const [side, setSide] = useState<RivalSide>(initialSide)
  const [dragging, setDragging] = useState(false)
  const [wantFocus, setWantFocus] = useState(false)
  const [detectedOpponent, setDetectedOpponent] = useState<string | null>(null)

  const [templates, setTemplates] = useState<RivalMappingTemplate[]>([])
  const [templateName, setTemplateName] = useState('')
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null)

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
  const xlsxRef = useRef<HTMLInputElement>(null)
  const pdfRef = useRef<HTMLInputElement>(null)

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
  const [withStats, setWithStats] = useState(true)
  const [clamp, setClamp] = useState(true)
  const [autoNote, setAutoNote] = useState(false)

  const [mode, setMode] = useState<ImportMode>('upsert')
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null)

  const [focus, setFocus] = useState<Focus>(null)
  const [activeLine, setActiveLine] = useState(1)
  const [pingKey, setPingKey] = useState(0)

  const [overrides, setOverrides] = useState<
    Record<number, { number?: number; name?: string }>
  >({})
  const [hidden, setHidden] = useState<number[]>([])
  const [extras, setExtras] = useState<Row[]>([])

  const [confidence, setConfidence] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('number')
  const [onlyValid, setOnlyValid] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [inputMode, setInputMode] = useState<'ocr' | 'text'>('ocr')

  const [preview, setPreview] = useState<string | null>(null)
  const previewRef = useRef<string | null>(null)
  const lastFileRef = useRef<File | null>(null)
  const galleryRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const backdropRef = useRef<HTMLPreElement>(null)
  const bandsRef = useRef<HTMLDivElement>(null)
  const noticeTimer = useRef<number | null>(null)

  const sessionTeamName = (side === 'RIVAL' ? localTeamName : visitingTeamName) ?? ''
  const opponentName =
    sessionTeamName.trim() || (detectedOpponent ?? '').trim() || initialOpponent.trim()
  const sideLabel = side === 'RIVAL' ? L.sideRival : L.sideVersus
  const sideIcon = side === 'RIVAL' ? '🏠' : '✈️'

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

  const existingNumbers = useMemo(
    () => (side === 'RIVAL' ? existingBySide?.RIVAL : existingBySide?.VERSUS) ?? [],
    [side, existingBySide],
  )
  const existingSet = useMemo(() => new Set(existingNumbers), [existingNumbers])

  const geometry = useMemo(
    () =>
      rebuildText(ocrWords, {
        delimiter,
        rowTolerance,
        colGap,
        alignColumns,
        alignTolerance,
        minConfidence,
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

  const rows: Row[] = useMemo(() => {
    const hiddenSet = new Set(hidden)
    const out: Row[] = []
    for (const p of parsed) {
      if (hiddenSet.has(p.number)) continue
      const ov = overrides[p.number]
      out.push({
        key: `p${p.number}`,
        sourceNumber: p.number,
        number: ov?.number ?? p.number,
        name: ov?.name ?? p.name,
        tokens: p.tokens,
        lineNo: p.lineNo,
        source: p,
      })
    }
    for (const e of extras) out.push(e)
    return out
  }, [parsed, overrides, hidden, extras])

  const tweaked = Object.keys(overrides).length + hidden.length + extras.length

  const isValid = useCallback(
    (r: Row): boolean => Number.isFinite(r.number) && r.number >= 0 && r.number <= 999,
    [],
  )

  const counts = useMemo(() => {
    const m = new Map<number, number>()
    for (const r of rows) {
      if (!Number.isFinite(r.number)) continue
      m.set(r.number, (m.get(r.number) ?? 0) + 1)
    }
    return m
  }, [rows])

  const statsByKey = useMemo(() => {
    const m = new Map<string, RivalPlayerStats | undefined>()
    for (const r of rows) {
      const src: ExtractedPlayer = r.source ?? {
        number: r.number,
        name: r.name,
        tokens: r.tokens,
        lineNo: r.lineNo,
        numberRange: null,
        nameRange: null,
      }
      m.set(r.key, withStats ? buildStats(src, mapping, clamp) : undefined)
    }
    return m
  }, [rows, mapping, clamp, withStats])

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = rows
    if (onlyValid) list = list.filter((r: Row) => isValid(r))
    if (q) {
      list = list.filter(
        (r: Row) => String(r.number).includes(q) || r.name.toLowerCase().includes(q),
      )
    }
    if (sortMode === 'number') list = list.slice().sort((a: Row, b: Row) => a.number - b.number)
    else list = list.slice().sort((a: Row, b: Row) => a.lineNo - b.lineNo)
    return list
  }, [rows, query, onlyValid, sortMode, isValid])

  const payload = useMemo(() => {
    const seen = new Set<number>()
    const out: ImportPlayer[] = []
    for (const r of rows) {
      if (!isValid(r)) continue
      if (seen.has(r.number)) continue
      seen.add(r.number)
      out.push({ number: r.number, name: r.name.trim(), stats: statsByKey.get(r.key) })
    }
    return out.sort((a: ImportPlayer, b: ImportPlayer) => a.number - b.number)
  }, [rows, isValid, statsByKey])

  const plan = useMemo(
    () => planImport(payload, existingNumbers, mode),
    [payload, existingNumbers, mode],
  )
  const badCount = useMemo(() => rows.filter((r: Row) => !isValid(r)).length, [rows, isValid])
  const dupCount = useMemo(() => {
    let n = 0
    for (const r of rows) if ((counts.get(r.number) ?? 0) > 1) n += 1
    return n
  }, [rows, counts])

  const totals = useMemo(() => {
    const acc = emptyStats()
    for (const p of payload) {
      const s = p.stats
      if (!s) continue
      acc.minutes = (acc.minutes ?? 0) + (s.minutes ?? 0)
      acc.seconds = (acc.seconds ?? 0) + (s.seconds ?? 0)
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
      acc.plusMinus = (acc.plusMinus ?? 0) + (s.plusMinus ?? 0)
    }
    acc.minutes = (acc.minutes ?? 0) + Math.floor((acc.seconds ?? 0) / 60)
    acc.seconds = (acc.seconds ?? 0) % 60
    return acc
  }, [payload])
  const totalDerived = derivedTotals(totals)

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

  useEffect(() => {
    return () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setSide(initialSide)
    setDetectedOpponent(null)
  }, [open, initialSide])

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
    setWithStats(preset !== 'roster')
  }, [preset])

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
    setOverrides({})
    setHidden([])
    setExtras([])
    setMapping([])
    setFocus(null)
    setActiveLine(1)
    setConfidence(null)
    setNotice(null)
    setQuery('')
    setOnlyValid(false)
    setSortMode('number')
    setLocalError(null)
    setCommitting(false)
    setConfirmReplace(false)
    setOutcome(null)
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
    setDetectedOpponent(null)
    lastFileRef.current = null
    setPreviewUrl(null)
    reset()
  }, [reset, setPreviewUrl])

  useEffect(() => {
    if (!open) hardReset()
  }, [open, hardReset])

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    }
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
    [
      mapping,
      preset,
      delimiter,
      keepEmpty,
      skipHeaders,
      firstColNumber,
      rowTolerance,
      colGap,
      alignColumns,
      alignTolerance,
    ],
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
      const msg =
        err?.response?.data?.message ?? err?.message ?? 'No se pudo guardar la plantilla'
      setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
    } finally {
      setSavingTemplate(false)
    }
  }, [templateName, teamId, savingTemplate, buildCurrentConfig, templates.length, loadTemplates])

  const updateTemplate = useCallback(
    async (tpl: RivalMappingTemplate, patch: { isDefault?: boolean }) => {
      if (!teamId) return
      const prev = templates
      setTemplates((list: RivalMappingTemplate[]) =>
        list.map((t: RivalMappingTemplate) => {
          if (patch.isDefault === true) return { ...t, isDefault: t.id === tpl.id }
          return t.id === tpl.id ? { ...t, ...patch } : t
        }),
      )
      setLocalError(null)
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
          isDefault: patch.isDefault ?? tpl.isDefault,
        })
        invalidateCache('/rivals')
        await loadTemplates()
      } catch (err: any) {
        setTemplates(prev)
        const msg =
          err?.response?.data?.message ?? err?.message ?? 'No se pudo actualizar la plantilla'
        setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
      }
    },
    [teamId, templates, loadTemplates],
  )

  const overwriteTemplate = useCallback(
    async (tpl: RivalMappingTemplate) => {
      if (!teamId) return
      setLocalError(null)
      try {
        await rivalsApi.saveMappingTemplate(teamId, {
          name: tpl.name,
          ...buildCurrentConfig(),
          isDefault: tpl.isDefault,
        })
        invalidateCache('/rivals')
        await loadTemplates()
      } catch (err: any) {
        const msg =
          err?.response?.data?.message ?? err?.message ?? 'No se pudo actualizar la plantilla'
        setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
      }
    },
    [teamId, buildCurrentConfig, loadTemplates],
  )

  const deleteTemplate = useCallback(
    async (tpl: RivalMappingTemplate) => {
      if (!teamId) return
      const prev = templates
      setTemplates((list: RivalMappingTemplate[]) =>
        list.filter((t: RivalMappingTemplate) => t.id !== tpl.id),
      )
      setLocalError(null)
      try {
        await rivalsApi.deleteMappingTemplate(teamId, tpl.id)
        invalidateCache('/rivals')
        await loadTemplates()
      } catch (err: any) {
        setTemplates(prev)
        const msg =
          err?.response?.data?.message ?? err?.message ?? 'No se pudo eliminar la plantilla'
        setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
      }
    },
    [teamId, templates, loadTemplates],
  )

  const pushText = useCallback(
    (next: string) => {
      setHistory((h: string[]) => [...h.slice(-24), draftText])
      setDraftText(next)
      setTextLocked(true)
    },
    [draftText],
  )

  const undoText = useCallback(() => {
    setHistory((h: string[]) => {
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
      setPingKey((k: number) => k + 1)
    },
    [draftText, fontSize, lineHeight, syncScroll],
  )

  const scrollToLine = useCallback(
    (lineNo: number) => {
      const ta = textRef.current
      if (!ta) return
      ta.scrollTop = Math.max(0, (lineNo - 1) * lineHeight - ta.clientHeight / 3)
      syncScroll()
      setActiveLine(lineNo)
      setPingKey((k: number) => k + 1)
    },
    [lineHeight, syncScroll],
  )

  const focusColumn = useCallback(
    (index: number) => {
      setFocus({ kind: 'column', index })
      const first = parsed.find((p: ExtractedPlayer) => {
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
    setOverrides({})
    setHidden([])
    setExtras([])
    setFocus(null)
    setActiveLine(1)
    setConfidence(null)
    setLocalError(null)
    setTextLocked(false)
    setStartLine(null)
    setEndLine(null)
    const defaultTpl = templates.find((t: RivalMappingTemplate) => t.isDefault)
    if (defaultTpl) applyTemplate(defaultTpl)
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
    setMapping((prev: MapTarget[]) => {
      const next = prev.slice()
      while (next.length <= index) next.push('IGNORE')
      next[index] = target
      return next
    })

  const shift = (direction: -1 | 1) =>
    setMapping((prev: MapTarget[]) =>
      shiftTargets(prev.length === cols ? prev : guessMapping(parsed, preset), cols, direction),
    )

  const setRowNumber = (r: Row, value: number) => {
    if (r.sourceNumber === null) {
      setExtras((prev: Row[]) =>
        prev.map((x: Row) => (x.key === r.key ? { ...x, number: value } : x)),
      )
      return
    }
    const src = r.sourceNumber
    setOverrides((prev) => ({ ...prev, [src]: { ...prev[src], number: value } }))
  }

  const setRowName = (r: Row, value: string) => {
    if (r.sourceNumber === null) {
      setExtras((prev: Row[]) =>
        prev.map((x: Row) => (x.key === r.key ? { ...x, name: value } : x)),
      )
      return
    }
    const src = r.sourceNumber
    setOverrides((prev) => ({ ...prev, [src]: { ...prev[src], name: value } }))
  }

  const removeRow = (r: Row) => {
    if (r.sourceNumber === null) {
      setExtras((prev: Row[]) => prev.filter((x: Row) => x.key !== r.key))
      return
    }
    const src = r.sourceNumber
    setHidden((prev: number[]) => (prev.includes(src) ? prev : [...prev, src]))
  }

  const addRow = () => {
    let max = 3
    for (const r of rows) if (Number.isFinite(r.number)) max = Math.max(max, r.number)
    setExtras((prev: Row[]) => [
      ...prev,
      {
        key: `x${++extraSeq}`,
        sourceNumber: null,
        number: max + 1,
        name: '',
        tokens: [],
        lineNo: 9999 + extraSeq,
        source: null,
      },
    ])
  }

  const dedupe = () => {
    const seen = new Set<number>()
    const nextHidden: number[] = []
    for (const r of rows) {
      if (!Number.isFinite(r.number)) continue
      if (seen.has(r.number)) {
        if (r.sourceNumber !== null) nextHidden.push(r.sourceNumber)
      } else seen.add(r.number)
    }
    setHidden((prev: number[]) => Array.from(new Set([...prev, ...nextHidden])))
  }

  const capitalize = () => {
    const next: Record<number, { number?: number; name?: string }> = { ...overrides }
    for (const r of rows) {
      if (r.sourceNumber === null) continue
      next[r.sourceNumber] = { ...next[r.sourceNumber], name: titleCase(r.name) }
    }
    setOverrides(next)
    setExtras((prev: Row[]) => prev.map((x: Row) => ({ ...x, name: titleCase(x.name) })))
  }

  const exportCsv = () => {
    const head = [
      'side', 'number', 'name', 'MIN', 'PTS', '2PM', '2PA', '3PM', '3PA', 'FTM', 'FTA',
      'REB_DEF', 'REB_OFF', 'AST', 'STL', 'TO', 'BLK', 'BLK_AG', 'FOULS', 'FOULS_DRAWN', 'PM', 'VAL',
    ]
    const lines = [head.join(',')]
    for (const p of payload) {
      const s = p.stats ?? emptyStats()
      const d = derivedTotals(s)
      lines.push(
        [
          side, p.number, `"${p.name.replace(/"/g, '""')}"`, mmss(s), d.points,
          s.twoPointersMade, s.twoPointersAttempted, s.threePointersMade, s.threePointersAttempted,
          s.freeThrowsMade, s.freeThrowsAttempted, s.reboundsDef, s.reboundsOff, s.assists,
          s.steals, s.turnovers, s.blocks, s.blocksAgainst, s.fouls, s.foulsDrawn,
          s.plusMinus ?? 0, valuation(s),
        ].join(','),
      )
    }
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `scouting_${side.toLowerCase()}_ocr.csv`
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
      setOutcome(null)
      setTextLocked(false)
      setStartLine(null)
      setEndLine(null)
      try {
        const result = await extractFromImage(file, {
          lang, layout, enhance, binarize, threshold, targetSize,
        })
        setLastRun(`${lang}|${layout}|${enhance}|${binarize}|${threshold}|${targetSize}`)
        setOcrWords(result.words)
        setPlainText(result.plainText)
        setHistory([])
        setOverrides({})
        setHidden([])
        setExtras([])
        setFocus(null)
        setActiveLine(1)
        setConfidence(result.confidence)
        if (result.opponentName) setDetectedOpponent(result.opponentName)
        const built =
          result.words.length > 0
            ? rebuildText(result.words, {
                delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence,
              }).text
            : result.plainText
        setDraftText(built)
        const first = parseRosterText(built, {
          delimiter, keepEmptyCells: keepEmpty, skipHeaders,
        }).players
        const defaultTpl = templates.find((t: RivalMappingTemplate) => t.isDefault)
        if (defaultTpl) applyTemplate(defaultTpl)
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
    [
      extractFromImage, lang, layout, enhance, binarize, threshold, targetSize,
      delimiter, rowTolerance, colGap, alignColumns, alignTolerance, minConfidence,
      keepEmpty, skipHeaders, setPreviewUrl, L, templates, applyTemplate,
    ],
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
          setOverrides({})
          setHidden([])
          setExtras([])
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
          const firstPlayers = parseRosterText(built, {
            delimiter, keepEmptyCells: keepEmpty, skipHeaders,
          }).players
          const dTpl = templates.find((t: RivalMappingTemplate) => t.isDefault)
          if (dTpl) applyTemplate(dTpl)
          else setPreset(detectPreset(firstPlayers))
          setNotice(firstPlayers.length === 0 ? L.noneDetected : null)
          setInputMode('ocr')
          setStep('review')
        } else {
          const res = await extractFromXlsx(file, limits, delimiter)
          setOcrWords([])
          setPlainText(res.text)
          setHistory([])
          setOverrides({})
          setHidden([])
          setExtras([])
          setFocus(null)
          setActiveLine(1)
          setTextLocked(true)
          setDraftText(res.text)
          setSourceMeta({
            kind: 'xlsx', fileName: file.name, analyzedChars: res.analyzedChars,
            rawChars: res.rawChars, pages: null, rows: res.rows, words: 0, truncated: res.truncated,
          })
          setInputMode('text')
          const firstPlayers = parseRosterText(res.text, {
            delimiter, keepEmptyCells: keepEmpty, skipHeaders,
          }).players
          const dTpl = templates.find((t: RivalMappingTemplate) => t.isDefault)
          if (dTpl) applyTemplate(dTpl)
          else setPreset(detectPreset(firstPlayers))
          setNotice(firstPlayers.length === 0 ? L.noneDetected : null)
          setStep('review')
        }
      } catch (err: any) {
        setSourceError(err?.message ?? 'No se pudo leer el archivo')
        setStep('upload')
      } finally {
        setReadingSource(false)
      }
    },
    [
      L, limits, runExtraction, delimiter, rowTolerance, colGap, alignColumns,
      alignTolerance, minConfidence, keepEmpty, skipHeaders, templates, applyTemplate,
    ],
  )

  const doCommit = useCallback(async () => {
    if (committing) return
    if (!sessionId) {
      setLocalError(L.sessionMissing)
      return
    }
    if (plan.total === 0) {
      setLocalError(L.nothingToWrite)
      return
    }
    if (mode === 'replace' && plan.delete > 0 && !confirmReplace) {
      setConfirmReplace(true)
      return
    }
    setConfirmReplace(false)
    setCommitting(true)
    setLocalError(null)
    try {
      const result = await commitImport({
        sessionId,
        side,
        players: payload,
        mode,
        opponentName: opponentName.trim() || undefined,
      })
      if (result.outcome.landed === 0) {
        setLocalError(L.importNothing)
        setCommitting(false)
        return
      }
      setOutcome(result.outcome)
      setStep('done')
      setCommitting(false)
      void onImported(result.session, result.outcome)
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? err?.message ?? L.importError
      setLocalError(Array.isArray(msg) ? msg.join(', ') : String(msg))
      setCommitting(false)
    }
  }, [committing, sessionId, plan, mode, confirmReplace, side, payload, opponentName, onImported, L])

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
        setMaximized((v: boolean) => !v)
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
      .filter(
        (d: LineDiagnostic) =>
          d.included && d.reason === 'ok' && (d.player?.tokens.length ?? 0) !== cols,
      )
      .map((d: LineDiagnostic) => d.lineNo)
  }, [diagnostics, cols, parsed.length])

  const skippedCount = useMemo(
    () =>
      diagnostics.filter(
        (d: LineDiagnostic) =>
          d.included && (d.reason === 'header' || d.reason === 'no-number'),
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
    label: string,
    value: number,
    min: number,
    max: number,
    stepVal: number,
    onChange: (n: number) => void,
  ) => (
    <div className="flex items-center gap-1 rounded-md border border-border-subtle bg-surface px-1.5 py-1">
      <span className="text-[10px] font-semibold uppercase text-text-muted">{label}</span>
      <button
        onClick={() => onChange(Math.max(min, value - stepVal))}
        disabled={value <= min}
        className="h-5 w-5 rounded text-xs font-bold text-brand-primary transition hover:bg-brand-primary/10 disabled:opacity-30"
        aria-label={`${label} −`}
      >
        −
      </button>
      <span className="w-10 text-center text-xs font-bold tabular-nums text-text-primary">
        {value}
      </span>
      <button
        onClick={() => onChange(Math.min(max, value + stepVal))}
        disabled={value >= max}
        className="h-5 w-5 rounded text-xs font-bold text-brand-primary transition hover:bg-brand-primary/10 disabled:opacity-30"
        aria-label={`${label} +`}
      >
        +
      </button>
    </div>
  )

  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    stepVal: number,
    onChange: (n: number) => void,
    suffix = '',
  ) => (
    <label className="block min-w-[9.5rem] flex-1">
      <span className="mb-0.5 flex items-baseline justify-between text-[10px] font-bold uppercase text-text-muted">
        {label}
        <span className="tabular-nums text-[var(--ocr-court)]">
          {value.toFixed(2)}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        className="ocr-range"
        min={min}
        max={max}
        step={stepVal}
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(Number(e.target.value))}
      />
    </label>
  )

  const toggle = (
    label: string,
    value: boolean,
    set: (v: boolean) => void,
    accent = 'accent-brand-primary',
  ) => (
    <label
      key={label}
      className="flex cursor-pointer items-center gap-1.5 text-xs text-text-secondary"
    >
      <input
        type="checkbox"
        checked={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(e.target.checked)}
        className={`h-3.5 w-3.5 ${accent}`}
      />
      {label}
    </label>
  )

  const maximizeButton = (
    <button
      onClick={() => setMaximized((v: boolean) => !v)}
      title={maximized ? L.restore : L.maximize}
      aria-label={maximized ? L.restore : L.maximize}
      className="flex h-8 items-center gap-1.5 rounded-md border border-border-subtle bg-surface px-2.5 text-xs font-bold text-text-primary transition hover:border-brand-primary hover:text-brand-primary active:scale-95"
    >
      <span className="text-sm leading-none">{maximized ? '⤡' : '⤢'}</span>
      <span className="hidden sm:inline">{maximized ? L.restore : L.maximize}</span>
    </button>
  )

  const teamPlate = (
    <div
      key={`${side}-${opponentName}`}
      className="ocr-swap flex items-center gap-2 rounded-md border border-[color-mix(in_srgb,var(--ocr-court)_40%,transparent)] bg-[linear-gradient(100deg,color-mix(in_srgb,var(--ocr-court)_16%,transparent),color-mix(in_srgb,var(--ocr-line)_8%,transparent))] px-2.5 py-2"
    >
      <span className="text-base leading-none">{sideIcon}</span>
      <span
        className={`min-w-0 flex-1 truncate text-sm font-bold ${
          opponentName ? 'text-text-primary' : 'italic text-text-muted'
        }`}
        title={opponentName || L.noTeamName}
      >
        {opponentName || L.noTeamName}
      </span>
      <span className="shrink-0 rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-bold uppercase text-text-muted">
        {sideLabel}
      </span>
    </div>
  )

  const teamSelect = (
    <Select
      label={L.side}
      value={side}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
        setSide(e.target.value as RivalSide)
        setConfirmReplace(false)
      }}
    >
      <option value="RIVAL">{localTeamName?.trim() || L.sideRival}</option>
      <option value="VERSUS">{visitingTeamName?.trim() || L.sideVersus}</option>
    </Select>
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

  const extraCols: Array<{
    key: string
    label: string
    get: (s: RivalPlayerStats) => string | number
  }> = [
    { key: '2P', label: '2P', get: (s) => `${s.twoPointersMade}/${s.twoPointersAttempted}` },
    { key: '3P', label: '3P', get: (s) => `${s.threePointersMade}/${s.threePointersAttempted}` },
    { key: 'FT', label: 'TL', get: (s) => `${s.freeThrowsMade}/${s.freeThrowsAttempted}` },
    { key: 'STL', label: 'ROB', get: (s) => s.steals },
    { key: 'TO', label: 'PER', get: (s) => s.turnovers },
    { key: 'BLK', label: 'TAP', get: (s) => s.blocks },
    { key: 'FOULS', label: 'FAL', get: (s) => s.fouls },
    { key: 'PM', label: '+/-', get: (s) => s.plusMinus ?? 0 },
  ]

  const sourcePanel = sourceMeta ? (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ocr-mute)_34%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-line)_7%,transparent),transparent_62%)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base">
          {sourceMeta.kind === 'pdf' ? '📄' : sourceMeta.kind === 'xlsx' ? '📊' : '📷'}
        </span>
        <h4 className="min-w-0 flex-1 truncate text-[11px] font-bold uppercase tracking-wide text-text-secondary">
          {L.srcPanel}
        </h4>
        <Button
          size="sm"
          variant="secondary"
          disabled={readingSource || !lastFileRef.current}
          onClick={() => {
            if (lastFileRef.current) void runAnySource(lastFileRef.current)
          }}
        >
          {L.releerSource}
        </Button>
      </div>
      <p className="mt-1 truncate text-xs font-semibold text-text-primary">{sourceMeta.fileName}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chip(L.srcChars, sourceMeta.analyzedChars || draftText.length, 'border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] text-[var(--ocr-court)]')}
        {(sourceMeta.words || ocrWords.length) > 0 &&
          chip(L.srcWords, sourceMeta.words || ocrWords.length, 'border-border-subtle bg-surface text-text-muted')}
        {sourceMeta.pages !== null &&
          chip(L.srcPages, sourceMeta.pages, 'border-border-subtle bg-surface text-text-muted')}
        {sourceMeta.rows !== null &&
          chip(L.srcRows, sourceMeta.rows, 'border-[color-mix(in_srgb,var(--ocr-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_12%,transparent)] text-[var(--ocr-good)]')}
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
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-text-muted">
          {L.imagePanel}
        </h4>
        {imageDirty && (
          <span className="ocr-rise rounded-full border border-warning/45 bg-warning/12 px-2 py-0.5 text-[10px] font-bold uppercase text-warning">
            {L.imageDirty}
          </span>
        )}
        <Button
          size="sm"
          className="ml-auto"
          variant={imageDirty ? 'primary' : 'secondary'}
          disabled={busy || !lastFileRef.current}
          onClick={() => {
            if (lastFileRef.current) void runAnySource(lastFileRef.current)
          }}
        >
          {L.reprocess}
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <span className="mb-1 block text-[10px] font-bold uppercase text-text-muted">
            {L.lang}
          </span>
          {langSelect}
        </div>
        <div className="min-w-[13rem] flex-1">
          <span className="mb-1 block text-[10px] font-bold uppercase text-text-muted">
            {L.layout}
          </span>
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
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ocr-line)_38%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-line)_10%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ocr-line)]">
          {L.geometry}
        </h4>
        {chip(L.rows, rowCount, 'border-[color-mix(in_srgb,var(--ocr-line)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-line)_12%,transparent)] text-[var(--ocr-line)]')}
        {chip(L.diagCols, geometry.columnCount, 'border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] text-[var(--ocr-court)]')}
        {chip(L.words, geometry.wordCount, 'border-border-subtle bg-surface text-text-muted')}
        <Button
          size="sm"
          variant="secondary"
          className="ml-auto"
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
            {toggle(L.alignColumns, alignColumns, setAlignColumns, 'accent-[var(--ocr-line)]')}
            {toggle(L.lockText, textLocked, setTextLocked, 'accent-[var(--ocr-hit)]')}
          </div>
          {rowCount > 45 && (
            <p className="mt-2 rounded-md border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
              {L.tooManyRows}
            </p>
          )}
        </>
      )}
    </section>
  )

  const cutPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ocr-hit)_36%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-hit)_9%,transparent),transparent_62%)] p-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ocr-hit)]">
          ✂ {L.cutPanel}
        </h4>
        {chip(L.included, keptLines, 'border-[color-mix(in_srgb,var(--ocr-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_12%,transparent)] text-[var(--ocr-good)]')}
        {chip(L.excluded, cutLines, cutLines > 0
          ? 'border-[color-mix(in_srgb,var(--ocr-hit)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-hit)_12%,transparent)] text-[var(--ocr-hit)]'
          : 'border-border-subtle bg-surface text-text-muted')}
        <span className="text-[10px] tabular-nums text-text-muted">
          {L.ofTotal} {totalLines}
        </span>
        <span className="rounded-full border border-[color-mix(in_srgb,var(--ocr-good)_40%,transparent)] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[var(--ocr-good)]">
          {L.liveBadge}
        </span>
        {hasCut && (
          <button
            onClick={clearCut}
            className="ml-auto rounded-md border border-[color-mix(in_srgb,var(--ocr-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_12%,transparent)] px-2 py-1 text-[11px] font-bold text-[var(--ocr-good)] transition hover:bg-[color-mix(in_srgb,var(--ocr-good)_22%,transparent)] active:scale-95"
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
              ? 'border-[var(--ocr-good)] bg-[color-mix(in_srgb,var(--ocr-good)_22%,transparent)] text-[var(--ocr-good)] shadow-[0_0_0_1px_var(--ocr-good)]'
              : 'border-border-subtle bg-surface text-text-secondary hover:border-[var(--ocr-good)] hover:text-[var(--ocr-good)]'
          }`}
        >
          ▼ {L.markStart}
        </button>
        <button
          onClick={() => setMarkingMode(markingMode === 'end' ? 'none' : 'end')}
          className={`rounded-md border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
            markingMode === 'end'
              ? 'border-[var(--ocr-court)] bg-[color-mix(in_srgb,var(--ocr-court)_22%,transparent)] text-[var(--ocr-court)] shadow-[0_0_0_1px_var(--ocr-court)]'
              : 'border-border-subtle bg-surface text-text-secondary hover:border-[var(--ocr-court)] hover:text-[var(--ocr-court)]'
          }`}
        >
          ▲ {L.markEnd}
        </button>

        <div className="flex items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--ocr-good)_40%,transparent)] bg-surface px-1.5 py-1">
          <span className="text-[10px] font-semibold uppercase text-[var(--ocr-good)]">
            {L.startLine}
          </span>
          <input
            type="number"
            min={1}
            max={Math.max(1, totalLines)}
            value={startLine ?? ''}
            placeholder="1"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const v = e.target.value
              if (v === '') {
                setStartLine(null)
                return
              }
              const n = Math.max(1, Math.min(totalLines, Number(v) || 1))
              setStartLine(n)
              if (endLine != null && endLine < n) setEndLine(null)
              scrollToLine(n)
            }}
            className="w-14 bg-transparent text-center text-xs font-bold tabular-nums text-text-primary outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-md border border-[color-mix(in_srgb,var(--ocr-court)_40%,transparent)] bg-surface px-1.5 py-1">
          <span className="text-[10px] font-semibold uppercase text-[var(--ocr-court)]">
            {L.endLine}
          </span>
          <input
            type="number"
            min={1}
            max={Math.max(1, totalLines)}
            value={endLine ?? ''}
            placeholder={String(totalLines)}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const v = e.target.value
              if (v === '') {
                setEndLine(null)
                return
              }
              const n = Math.max(1, Math.min(totalLines, Number(v) || 1))
              setEndLine(n)
              if (startLine != null && startLine > n) setStartLine(null)
              scrollToLine(n)
            }}
            className="w-14 bg-transparent text-center text-xs font-bold tabular-nums text-text-primary outline-none"
          />
        </div>

        {toggle(L.dimCut, dimCut, setDimCut, 'accent-[var(--ocr-hit)]')}
        {toggle(L.strikeCut, strikeCut, setStrikeCut, 'accent-[var(--ocr-hit)]')}
      </div>

      <div className="mt-2.5">
        <div
          role="slider"
          tabIndex={0}
          aria-label={L.rangeTrack}
          aria-valuemin={1}
          aria-valuemax={Math.max(1, totalLines)}
          aria-valuenow={lineSel.from}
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
              const next = Math.min(
                totalLines,
                Math.max(1, activeLine + (e.key === 'ArrowRight' ? 1 : -1)),
              )
              if (markingMode !== 'none') markLine(next)
              scrollToLine(next)
            }
          }}
          className={`ocr-track relative h-3 w-full cursor-pointer overflow-hidden rounded-full border border-border-subtle outline-none transition focus-visible:ring-1 focus-visible:ring-[var(--ocr-court)] ${
            markingMode !== 'none' ? 'ring-1 ring-[var(--ocr-hit)]' : ''
          }`}
        >
          <div
            className="absolute inset-y-0 rounded-full bg-[linear-gradient(90deg,var(--ocr-good),color-mix(in_srgb,var(--ocr-good)_55%,var(--ocr-court)))] transition-all duration-200"
            style={{ left: `${spanFromPct}%`, width: `${spanWidthPct}%` }}
          />
          {totalLines > 0 && (
            <div
              className="absolute inset-y-0 w-[2px] bg-[var(--ocr-hit)] shadow-[0_0_6px_var(--ocr-hit)] transition-all duration-200"
              style={{ left: `${((activeLine - 1) / totalLines) * 100}%` }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between text-[9px] font-bold uppercase tabular-nums text-text-muted">
          <span>1</span>
          <span className="text-[var(--ocr-good)]">
            {keptLines > 0 ? `${lineSel.from} – ${lineSel.to}` : '—'}
          </span>
          <span>{totalLines}</span>
        </div>
      </div>

      {markingMode !== 'none' && (
        <p
          className={`ocr-rise mt-2 rounded-md px-2.5 py-1.5 text-[11px] font-semibold ${
            markingMode === 'start'
              ? 'bg-[color-mix(in_srgb,var(--ocr-good)_14%,transparent)] text-[var(--ocr-good)]'
              : 'bg-[color-mix(in_srgb,var(--ocr-court)_14%,transparent)] text-[var(--ocr-court)]'
          }`}
        >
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
    <section className="flex flex-none flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--ocr-court)_38%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-court)_9%,transparent),transparent_55%,color-mix(in_srgb,var(--ocr-hit)_7%,transparent))] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ocr-court)]">
          {L.textPanel}
        </h4>
        <span className="ocr-mono rounded-md border border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_14%,transparent)] px-2 py-0.5 text-xs font-bold text-[var(--ocr-court)]">
          {visibleDelim}
        </span>
        {focus && (
          <span
            key={pingKey}
            className="ocr-ping rounded-full bg-[var(--ocr-hit)] px-2 py-0.5 text-[10px] font-bold text-[#12060f]"
          >
            {highlightRanges.length} {L.hlCount}
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button
            onClick={() => {
              setFocus({ kind: 'numbers' })
              locate(parsed.find((p: ExtractedPlayer) => p.numberRange)?.numberRange ?? null)
            }}
            className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:border-[var(--ocr-hit)] hover:text-[var(--ocr-hit)]"
          >
            {L.hlNumbers}
          </button>
          <button
            onClick={() => {
              setFocus({ kind: 'names' })
              locate(parsed.find((p: ExtractedPlayer) => p.nameRange)?.nameRange ?? null)
            }}
            className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:border-[var(--ocr-hit)] hover:text-[var(--ocr-hit)]"
          >
            {L.hlNames}
          </button>
          <button
            onClick={() => setFocus(null)}
            disabled={!focus}
            className="rounded-md border border-border-subtle bg-surface px-2 py-1 text-[11px] font-semibold text-text-secondary transition hover:border-danger hover:text-danger disabled:opacity-35"
          >
            {L.hlClear}
          </button>
          {inputMode === 'text' && (
            <button
              onClick={() => setStep('upload')}
              className="rounded-md border border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] px-2 py-1 text-[11px] font-semibold text-[var(--ocr-court)] transition hover:bg-[color-mix(in_srgb,var(--ocr-court)_22%,transparent)]"
            >
              {L.useImage}
            </button>
          )}
        </div>
      </div>

      <p className="mb-2 text-xs text-text-muted">{L.textHint}</p>

      <div className="mb-2 flex flex-wrap items-center gap-2">
        <select
          value={delimChoice}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setDelimChoice(e.target.value as DelimChoice)
          }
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
            className={`${field} ocr-mono w-20 py-1 text-center`}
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
        <Button size="sm" variant="secondary" onClick={undoText} disabled={history.length === 0}>
          {L.undo}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => pushText(plainText)}
          disabled={!plainText || draftText === plainText}
        >
          {L.restoreOcr}
        </Button>
      </div>

      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1.5">
        {toggle(L.keepEmpty, keepEmpty, setKeepEmpty, 'accent-[var(--ocr-court)]')}
        {toggle(L.skipHeaders, skipHeaders, setSkipHeaders, 'accent-[var(--ocr-court)]')}
        {toggle(L.firstColNumber, firstColNumber, setFirstColNumber, 'accent-[var(--ocr-court)]')}
        {toggle(L.wrap, wrap, setWrap, 'accent-[var(--ocr-court)]')}
      </div>

      <div
        className={`relative w-full flex-none overflow-hidden rounded-lg border bg-bg-base transition ${
          markingMode !== 'none'
            ? 'border-[var(--ocr-hit)] shadow-[0_0_0_1px_var(--ocr-hit)]'
            : 'border-border-subtle focus-within:border-[var(--ocr-court)]'
        }`}
        style={{ height: editorHeight }}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          <div ref={bandsRef} className="absolute inset-x-0 top-0 will-change-transform">
            {bands.map((b, i) => (
              <div
                key={`${b.kind}-${b.line}-${i}`}
                className={
                  b.kind === 'cut'
                    ? 'ocr-band-cut absolute left-0 right-0'
                    : b.kind === 'start'
                      ? 'ocr-band-start absolute left-0 right-0'
                      : 'ocr-band-end absolute left-0 right-0'
                }
                style={{
                  top: editorPad + (b.line - 1) * lineHeight,
                  height: lineHeight,
                }}
              />
            ))}
          </div>
        </div>

        <pre
          ref={backdropRef}
          aria-hidden
          className="ocr-mono pointer-events-none absolute inset-0 overflow-hidden text-text-primary"
          style={editorStyle}
        >
          {segments.map((s: Seg, i: number) => {
            const cls = [
              s.hit ? 'ocr-mark' : '',
              s.cut && dimCut ? 'ocr-dim' : '',
              s.cut && strikeCut ? 'ocr-strike' : '',
            ]
              .filter(Boolean)
              .join(' ')
            return (
              <span key={i} className={cls || undefined}>
                {s.text}
              </span>
            )
          })}
        </pre>

        <textarea
          ref={textRef}
          value={draftText}
          placeholder={P.notice}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
            setDraftText(e.target.value)
            setTextLocked(true)
          }}
          onScroll={syncScroll}
          onClick={(e: React.MouseEvent<HTMLTextAreaElement>) => {
            const el = e.currentTarget
            const before = draftText.slice(0, el.selectionStart ?? 0)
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
          className={`ocr-scroll ocr-mono ocr-editor absolute inset-0 h-full w-full resize-none outline-none ${
            markingMode !== 'none' ? 'ocr-pick' : ''
          }`}
          style={editorStyle}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {chip(L.diagPlayers, parsed.length, 'border-[color-mix(in_srgb,var(--ocr-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_12%,transparent)] text-[var(--ocr-good)]')}
        {chip(L.diagCols, cols, 'border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] text-[var(--ocr-court)]')}
        {chip(L.diagSkipped, skippedCount, 'border-border-subtle bg-surface text-text-muted')}
        {cutLines > 0 && chip(L.excluded, cutLines, 'border-[color-mix(in_srgb,var(--ocr-hit)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-hit)_12%,transparent)] text-[var(--ocr-hit)]')}
      </div>

      {parsed.length === 0 ? (
        <p className="mt-2 rounded-md border border-danger/35 bg-danger/10 px-2.5 py-1.5 text-xs text-danger">
          {L.diagNone}
        </p>
      ) : unevenLines.length > 0 ? (
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.diagUneven} {unevenLines.join(', ')}
        </p>
      ) : (
        <p className="mt-2 text-xs text-[var(--ocr-good)]">{L.diagEven}</p>
      )}

      {activeDiag?.player && activeDiag.included && (
        <div className="mt-2 rounded-lg border border-border-subtle bg-surface p-2">
          <div className="mb-1.5 flex flex-wrap items-baseline gap-2">
            <span className="text-[10px] font-bold uppercase text-text-muted">
              {L.inspector} {activeDiag.lineNo}
            </span>
            <span className="text-[11px] text-text-secondary">
              #{activeDiag.player.number} · {activeDiag.player.name || '—'}
            </span>
            <span className="ml-auto text-[10px] text-text-muted">{L.inspectorHint}</span>
          </div>
          <div className="ocr-scroll overflow-x-auto pb-1">
            <div className="flex min-w-max gap-1">
              {activeDiag.player.tokens.map((t, i: number) => {
                const active = focus?.kind === 'column' && focus.index === i
                return (
                  <button
                    key={i}
                    onClick={() => focusColumn(i)}
                    className={`ocr-mono min-w-[3rem] rounded-md border px-2 py-1 text-xs font-bold transition active:scale-95 ${
                      active
                        ? 'border-[var(--ocr-hit)] bg-[color-mix(in_srgb,var(--ocr-hit)_18%,transparent)]'
                        : 'border-border-subtle bg-surface-elevated hover:border-[var(--ocr-court)]'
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

      <div className="ocr-scroll mt-2 max-h-64 flex-none overflow-auto rounded-lg border border-border-subtle bg-surface">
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
                    isStart
                      ? 'bg-[color-mix(in_srgb,var(--ocr-good)_18%,transparent)]'
                      : isEnd
                        ? 'bg-[color-mix(in_srgb,var(--ocr-court)_18%,transparent)]'
                        : excluded
                          ? 'bg-[color-mix(in_srgb,var(--ocr-hit)_7%,transparent)] opacity-45'
                          : d.lineNo === activeLine
                            ? 'bg-[color-mix(in_srgb,var(--ocr-court)_10%,transparent)]'
                            : 'hover:bg-surface-elevated'
                  } ${d.reason === 'ok' ? 'text-text-secondary' : 'text-text-muted'}`}
                >
                  <td className="w-12 px-2 py-1 text-right tabular-nums">
                    <span className="opacity-70">{d.lineNo}</span>
                    {isStart && <span className="ml-1 text-[var(--ocr-good)]">▼</span>}
                    {isEnd && <span className="ml-1 text-[var(--ocr-court)]">▲</span>}
                  </td>
                  <td className="w-[6rem] px-2 py-1">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                        excluded
                          ? 'bg-[color-mix(in_srgb,var(--ocr-hit)_18%,transparent)] text-[var(--ocr-hit)]'
                          : d.reason === 'ok'
                            ? 'bg-[color-mix(in_srgb,var(--ocr-good)_16%,transparent)] text-[var(--ocr-good)]'
                            : d.reason === 'no-number'
                              ? 'bg-danger/15 text-danger'
                              : 'bg-surface-elevated text-text-muted'
                      }`}
                    >
                      {excluded ? L.reasonCut : reasonLabel[d.reason]}
                    </span>
                  </td>
                  <td className="w-11 px-2 py-1 tabular-nums">
                    {d.player ? `#${d.player.number}` : '—'}
                  </td>
                  <td
                    className={`max-w-[9rem] truncate px-2 py-1 ${excluded ? 'line-through' : ''}`}
                  >
                    {d.player?.name || '—'}
                  </td>
                  <td className="w-10 px-2 py-1 text-right tabular-nums">
                    {d.player ? d.player.tokens.length : ''}
                  </td>
                  <td className="w-7 px-2 py-1 text-center">
                    {d.delimited ? (
                      <span className="ocr-mono font-bold text-[var(--ocr-court)]">
                        {visibleDelim}
                      </span>
                    ) : (
                      <span className="opacity-40">␣</span>
                    )}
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
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ocr-line)_32%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-line)_8%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ocr-line)]">
          {L.mapping}
        </h4>
        {autoNote && (
          <span className="ocr-rise rounded-full bg-[color-mix(in_srgb,var(--ocr-line)_16%,transparent)] px-2 py-0.5 text-[10px] font-bold text-[var(--ocr-line)]">
            {L.autoNote}
          </span>
        )}
        <select
          value={preset}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setPreset(e.target.value as MappingPreset)
          }
          className={`${field} ml-auto`}
          aria-label={L.preset}
        >
          <option value="feb">{L.presetFeb}</option>
          <option value="app">{L.presetApp}</option>
          <option value="roster">{L.presetRoster}</option>
        </select>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setMapping(guessMapping(parsed, preset))}
        >
          {L.reguess}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => shift(-1)} disabled={cols === 0}>
          ← {L.shiftLeft}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => shift(1)} disabled={cols === 0}>
          {L.shiftRight} →
        </Button>
        {toggle(L.lockMapping, lockMapping, setLockMapping, 'accent-[var(--ocr-line)]')}
        {toggle(L.withStats, withStats, setWithStats)}
        {toggle(L.clamp, clamp, setClamp)}
      </div>

      {cols === 0 ? (
        <p className="text-xs text-text-muted">{L.noStats}</p>
      ) : (
        <>
          <p className="mb-2 text-xs text-text-muted">
            {L.mappingHint} {L.hlHint}
          </p>
          <div className="ocr-scroll -mx-1 overflow-x-auto px-1 pb-2">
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
                        ? 'border-[var(--ocr-hit)] bg-[color-mix(in_srgb,var(--ocr-hit)_10%,transparent)] shadow-[0_0_0_1px_var(--ocr-hit)]'
                        : active
                          ? 'border-[color-mix(in_srgb,var(--ocr-line)_45%,transparent)] bg-surface'
                          : 'border-border-subtle bg-surface-elevated/50'
                    }`}
                  >
                    <button
                      onClick={() => focusColumn(i)}
                      className="mb-1 flex w-full items-baseline justify-between gap-1 text-left transition hover:opacity-80"
                      title={L.hlHint}
                    >
                      <span className="text-[10px] font-bold uppercase text-text-muted">
                        {L.col} {i + 1}
                      </span>
                      <span
                        className="rounded px-1 text-[9px] font-bold uppercase"
                        style={{
                          color: KIND_COLOR[kind],
                          background: `color-mix(in srgb, ${KIND_COLOR[kind]} 15%, transparent)`,
                        }}
                      >
                        {KL[kind]}
                      </span>
                    </button>
                    <button
                      onClick={() => focusColumn(i)}
                      className="ocr-mono mb-1 flex w-full flex-wrap gap-1 rounded-md border border-border-subtle bg-bg-base px-1.5 py-1 text-left text-[11px] font-bold transition hover:border-[var(--ocr-hit)]"
                    >
                      {samples.length === 0 ? (
                        <span className="text-text-muted">∅</span>
                      ) : (
                        samples.map((s: string, k: number) => (
                          <span key={k} style={{ color: KIND_COLOR[kind] }}>
                            {s}
                          </span>
                        ))
                      )}
                    </button>
                    <select
                      value={value}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
                        setColumn(i, e.target.value as MapTarget)
                      }
                      className={`${field} w-full px-1.5 py-1 text-xs`}
                    >
                      {options.map((t: MapTarget) => (
                        <option key={t} value={t}>
                          {TL[t]}
                        </option>
                      ))}
                    </select>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-elevated">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(3, rate)}%`,
                          background:
                            rate >= 80
                              ? 'var(--ocr-good)'
                              : rate >= 40
                                ? 'var(--ocr-court)'
                                : 'var(--ocr-hit)',
                        }}
                      />
                    </div>
                    <p className="mt-0.5 text-[9px] tabular-nums text-text-muted">
                      {rate}% {L.filled}
                    </p>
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

  const importPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ocr-good)_34%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-good)_9%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ocr-good)]">
          {L.importPanel}
        </h4>
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--ocr-court)_40%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] px-2 py-0.5 text-[11px] font-bold text-text-primary">
          <span>{sideIcon}</span>
          <span className="max-w-[12rem] truncate">{opponentName || L.noTeamName}</span>
        </span>
        <select
          value={mode}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
            setMode(e.target.value as ImportMode)
            setConfirmReplace(false)
            setLocalError(null)
          }}
          className={`${field} ml-auto`}
          aria-label={L.mode}
        >
          <option value="add">{L.modeAdd}</option>
          <option value="upsert">{L.modeUpsert}</option>
          <option value="replace">{L.modeReplace}</option>
        </select>
      </div>
      <p className="mb-2 text-xs text-text-muted">
        {mode === 'add' ? L.modeAddHint : mode === 'upsert' ? L.modeUpsertHint : L.modeReplaceHint}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {chip(L.planNew, plan.create, 'border-[color-mix(in_srgb,var(--ocr-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_12%,transparent)] text-[var(--ocr-good)]')}
        {chip(L.planUpdate, plan.update, 'border-[color-mix(in_srgb,var(--ocr-line)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-line)_12%,transparent)] text-[var(--ocr-line)]')}
        {chip(L.planSkip, plan.skip, 'border-border-subtle bg-surface text-text-muted')}
        {plan.delete > 0 && chip(L.planDelete, plan.delete, 'border-danger/45 bg-danger/12 text-danger')}
        {chip(L.planStats, plan.stats, 'border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] text-[var(--ocr-court)]')}
      </div>
      {plan.total === 0 && payload.length > 0 && (
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          {L.nothingToWrite}
        </p>
      )}
      {confirmReplace && (
        <div className="ocr-rise mt-2 rounded-lg border border-danger/45 bg-danger/10 p-2.5">
          <p className="text-xs font-semibold text-danger">
            {L.replaceWarn.replace('{n}', String(plan.delete))}
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="danger" onClick={doCommit} loading={committing}>
              {L.replaceConfirm}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirmReplace(false)}>
              {L.replaceCancel}
            </Button>
          </div>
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
          <select
            value={sortMode}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              setSortMode(e.target.value as SortMode)
            }
            className={field}
          >
            <option value="number">{L.sortNumber}</option>
            <option value="read">{L.sortRead}</option>
          </select>
          {toggle(L.onlyValid, onlyValid, setOnlyValid)}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={addRow}>+ {L.addRow}</Button>
          <Button size="sm" variant="secondary" onClick={capitalize}>{L.capitalize}</Button>
          <Button size="sm" variant="secondary" onClick={dedupe}>{L.dedupe}</Button>
          <Button size="sm" variant="secondary" onClick={exportCsv} disabled={payload.length === 0}>
            {L.exportCsv}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setOverrides({})
              setHidden([])
              setExtras([])
            }}
            disabled={tweaked === 0}
          >
            {L.resetTweaks}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setHidden([])}
            disabled={hidden.length === 0}
          >
            {L.restoreHidden} ({hidden.length})
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              setHidden(parsed.map((p: ExtractedPlayer) => p.number))
              setExtras([])
            }}
            disabled={rows.length === 0}
          >
            {L.clear}
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-text-primary">
          {L.detected}{' '}
          <span className="font-normal text-text-muted">
            ({payload.length} {L.players})
          </span>
        </p>
        {tweaked > 0 && (
          <span className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-bold uppercase text-warning">
            {tweaked} {L.edited}
          </span>
        )}
      </div>

      <div
        className={`ocr-scroll min-h-0 rounded-lg border border-border-subtle ${
          maximized ? '' : 'max-h-72 overflow-auto'
        }`}
      >
        {visibleRows.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">
            {rows.length === 0 ? L.empty : L.noMatch}
          </p>
        ) : (
          <table className="w-full min-w-max text-xs">
            <thead className="sticky top-0 z-10 bg-surface-elevated">
              <tr className="text-[10px] uppercase text-text-muted">
                <th className="px-2 py-2 text-left">#</th>
                <th className="px-2 py-2 text-left">{L.namePh}</th>
                <th className="px-2 py-2 text-center">MIN</th>
                <th className="px-2 py-2 text-center">PTS</th>
                <th className="px-2 py-2 text-center">REB</th>
                <th className="px-2 py-2 text-center">AST</th>
                {maximized &&
                  extraCols.map((c) => (
                    <th key={c.key} className="px-2 py-2 text-center">{c.label}</th>
                  ))}
                <th className="px-2 py-2 text-center">VAL</th>
                <th className="px-2 py-2 text-left" />
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {visibleRows.map((r: Row, idx: number) => {
                const s = statsByKey.get(r.key)
                const d = s ? derivedTotals(s) : null
                const bad = !isValid(r)
                const dup = (counts.get(r.number) ?? 0) > 1
                const exists = existingSet.has(r.number)
                const conflict = s ? hasClampConflict(s) : false
                const isEdited = r.sourceNumber !== null && Boolean(overrides[r.sourceNumber])
                return (
                  <tr
                    key={r.key}
                    onMouseEnter={() => setActiveLine(r.lineNo)}
                    className={`ocr-rise transition ${
                      bad ? 'bg-danger/5' : dup ? 'bg-warning/5' : 'hover:bg-surface-elevated'
                    } ${
                      activeLine === r.lineNo
                        ? 'bg-[color-mix(in_srgb,var(--ocr-court)_8%,transparent)]'
                        : ''
                    }`}
                    style={{ animationDelay: `${Math.min(idx, 14) * 16}ms` }}
                  >
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={Number.isFinite(r.number) ? r.number : ''}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setRowNumber(r, Number(e.target.value))
                        }
                        className={`${field} w-14 text-center tabular-nums`}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={r.name}
                        placeholder={L.namePh}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          setRowName(r, e.target.value)
                        }
                        className={`${field} ${maximized ? 'w-64' : 'w-52'}`}
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums text-text-secondary">
                      {s ? mmss(s) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-center font-bold tabular-nums text-brand-primary">
                      {d ? d.points : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums">
                      {d ? d.rebounds : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-center tabular-nums">{s ? s.assists : '—'}</td>
                    {maximized &&
                      extraCols.map((c) => (
                        <td
                          key={c.key}
                          className="px-2 py-1.5 text-center tabular-nums text-text-secondary"
                        >
                          {s ? c.get(s) : '—'}
                        </td>
                      ))}
                    <td className="px-2 py-1.5 text-center font-bold tabular-nums text-text-primary">
                      {s ? valuation(s) : '—'}
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex gap-1">
                        {bad && (
                          <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-danger">
                            {L.invalid}
                          </span>
                        )}
                        {!bad && dup && (
                          <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning">
                            {L.duplicate}
                          </span>
                        )}
                        {!bad && !dup && exists && (
                          <span className="rounded bg-[color-mix(in_srgb,var(--ocr-line)_16%,transparent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--ocr-line)]">
                            {L.exists}
                          </span>
                        )}
                        {conflict && (
                          <span className="rounded bg-warning/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning">
                            {L.conflict}
                          </span>
                        )}
                        {isEdited && (
                          <span className="rounded bg-surface-elevated px-1.5 py-0.5 text-[10px] font-bold uppercase text-text-muted">
                            {L.edited}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        onClick={() => removeRow(r)}
                        title={L.remove}
                        aria-label={L.remove}
                        className="rounded bg-danger/10 px-2 py-1 text-xs text-danger transition hover:bg-danger/20 active:scale-95"
                      >
                        🗑️
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {plan.stats > 0 && (
              <tfoot className="sticky bottom-0 border-t-2 border-brand-primary/30 bg-brand-primary/5">
                <tr className="font-bold text-text-primary">
                  <td className="px-2 py-2 text-[10px] uppercase text-brand-primary">{L.totals}</td>
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2 text-center tabular-nums">{mmss(totals)}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{totalDerived.points}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{totalDerived.rebounds}</td>
                  <td className="px-2 py-2 text-center tabular-nums">{totals.assists}</td>
                  {maximized &&
                    extraCols.map((c) => (
                      <td key={c.key} className="px-2 py-2 text-center tabular-nums">
                        {c.get(totals)}
                      </td>
                    ))}
                  <td className="px-2 py-2 text-center tabular-nums">{valuation(totals)}</td>
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2" />
                </tr>
              </tfoot>
            )}
          </table>
        )}
      </div>
    </section>
  )

  const templatesPanel = (
    <section className="rounded-xl border border-[color-mix(in_srgb,var(--ocr-good)_30%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-good)_8%,transparent),transparent_60%)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wide text-[var(--ocr-good)]">
          {T.panel}
        </h4>
        <span className="rounded-full border border-border-subtle bg-surface px-2 py-0.5 text-[10px] font-bold tabular-nums text-text-muted">
          {templates.length} {T.word}
        </span>
      </div>
      <p className="mb-2 text-xs text-text-muted">{T.hint}</p>
      {templates.length === 0 ? (
        <p className="rounded-md border border-dashed border-[color-mix(in_srgb,var(--ocr-good)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_6%,transparent)] px-2.5 py-2 text-xs text-text-secondary">
          {T.empty}
        </p>
      ) : (
        <div className="space-y-1.5">
          {templates.map((tpl: RivalMappingTemplate) => {
            const isApplying = applyingTemplateId === tpl.id
            const mappedCols = (tpl.config?.mapping ?? []).filter(
              (t: string) => t !== 'IGNORE',
            ).length
            return (
              <div
                key={tpl.id}
                className={`flex items-center gap-1.5 rounded-lg border p-1.5 transition ${
                  isApplying
                    ? 'border-[var(--ocr-good)] bg-[color-mix(in_srgb,var(--ocr-good)_14%,transparent)]'
                    : 'border-border-subtle bg-surface hover:border-[var(--ocr-good)]'
                }`}
              >
                <button
                  onClick={() => applyTemplate(tpl)}
                  title={T.apply}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span
                    className={`shrink-0 text-sm ${
                      tpl.isDefault ? 'text-[var(--ocr-court)]' : 'text-text-muted'
                    }`}
                  >
                    {tpl.isDefault ? T.defaultMark : '○'}
                  </span>
                  <span className="truncate text-xs font-semibold text-text-primary">
                    {tpl.name}
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-text-muted">
                    {mappedCols} {T.cols}
                  </span>
                </button>
                {isApplying ? (
                  <span className="shrink-0 rounded bg-[color-mix(in_srgb,var(--ocr-good)_18%,transparent)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--ocr-good)]">
                    {T.applied}
                  </span>
                ) : (
                  <div className="flex shrink-0 items-center gap-1">
                    {!tpl.isDefault && (
                      <button
                        onClick={() => updateTemplate(tpl, { isDefault: true })}
                        title={T.setDefault}
                        className="rounded px-1.5 py-1 text-[11px] text-text-muted transition hover:bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] hover:text-[var(--ocr-court)]"
                      >
                        {T.defaultMark}
                      </button>
                    )}
                    <button
                      onClick={() => overwriteTemplate(tpl)}
                      title={T.overwrite}
                      className="rounded px-1.5 py-1 text-[11px] text-text-muted transition hover:bg-brand-primary/10 hover:text-brand-primary"
                    >
                      ↓
                    </button>
                    <button
                      onClick={() => deleteTemplate(tpl)}
                      title={T.remove}
                      className="rounded px-1.5 py-1 text-[11px] text-danger transition hover:bg-danger/10"
                    >
                      🗑
                    </button>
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
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter') void saveTemplate()
          }}
          placeholder={T.namePh}
          className={`${field} min-w-0 flex-1`}
        />
        <Button
          size="sm"
          onClick={saveTemplate}
          loading={savingTemplate}
          disabled={savingTemplate || !templateName.trim() || cols === 0}
        >
          {savingTemplate ? T.saving : T.save}
        </Button>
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
        <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-2">
          {teamSelect}
          <div>
            <span className="mb-1 block text-sm font-medium text-text-primary">{L.opponent}</span>
            {teamPlate}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {chip(L.diagPlayers, payload.length, 'border-brand-primary/35 bg-brand-primary/10 text-brand-primary')}
          {chip(L.planStats, plan.stats, 'border-border-subtle bg-surface text-text-secondary')}
          {dupCount > 0 && chip(L.duplicate, dupCount, 'border-warning/40 bg-warning/10 text-warning')}
          {badCount > 0 && chip(L.invalid, badCount, 'border-danger/40 bg-danger/10 text-danger')}
          {cutLines > 0 && chip(L.excluded, cutLines, 'border-[color-mix(in_srgb,var(--ocr-hit)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-hit)_12%,transparent)] text-[var(--ocr-hit)]')}
          {confidence !== null && (
            <span className="text-xs text-text-muted">
              {L.confidence}:{' '}
              <span
                className="font-semibold tabular-nums"
                style={{
                  color:
                    confidence >= 80
                      ? 'var(--ocr-good)'
                      : confidence >= 60
                        ? 'var(--ocr-court)'
                        : 'var(--ocr-hit)',
                }}
              >
                {confidence}%
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  )

  const footer = (
    <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle bg-surface pt-3">
      <Button variant="secondary" onClick={hardReset} disabled={committing}>{L.retry}</Button>
      <Button variant="secondary" onClick={addRow} disabled={committing}>{L.addRow}</Button>
      <span className="hidden text-[11px] text-text-muted lg:inline">{L.shortcut}</span>
      <Button
        className="ml-auto flex-1 sm:flex-none"
        onClick={doCommit}
        loading={committing}
        disabled={committing || plan.total === 0}
      >
        {committing
          ? L.committing
          : `${L.confirm} ${plan.total} ${L.players}${plan.stats > 0 ? ` · ${plan.stats} stats` : ''}`}
      </Button>
    </div>
  )

  const donePanel = (
    <div className="space-y-4 py-2">
      <div className="ocr-pop rounded-xl border border-[color-mix(in_srgb,var(--ocr-good)_45%,transparent)] bg-[linear-gradient(150deg,color-mix(in_srgb,var(--ocr-good)_16%,transparent),transparent_65%)] p-5 text-center">
        <div
          className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full text-2xl"
          style={{ background: 'color-mix(in srgb, var(--ocr-good) 20%, transparent)' }}
        >
          ✓
        </div>
        <h3 className="text-lg font-semibold text-text-primary">{L.doneTitle}</h3>
        <p className="mt-1 text-sm text-text-secondary">
          {sideIcon} {opponentName || L.noTeamName} · {sideLabel}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          { label: L.doneCreated, value: outcome?.created ?? 0, color: 'var(--ocr-good)' },
          { label: L.doneUpdated, value: outcome?.updated ?? 0, color: 'var(--ocr-line)' },
          { label: L.doneStats, value: outcome?.statsWritten ?? 0, color: 'var(--ocr-court)' },
          { label: L.doneSkipped, value: outcome?.skipped ?? 0, color: 'var(--ocr-mute)' },
          { label: L.doneDeleted, value: outcome?.deleted ?? 0, color: 'var(--ocr-hit)' },
          { label: L.doneLanded, value: outcome?.landed ?? 0, color: 'var(--ocr-good)' },
        ].map((c, i: number) => (
          <div
            key={c.label}
            className="ocr-rise rounded-lg border border-border-subtle bg-surface p-3 text-center"
            style={{ animationDelay: `${i * 45}ms` }}
          >
            <p className="text-2xl font-bold tabular-nums" style={{ color: c.color }}>
              {c.value}
            </p>
            <p className="mt-0.5 text-[10px] font-bold uppercase tracking-wide text-text-muted">
              {c.label}
            </p>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button className="flex-1" onClick={onClose}>{L.viewSession}</Button>
        <Button variant="secondary" className="flex-1" onClick={hardReset}>
          {L.importAnother}
        </Button>
      </div>
    </div>
  )

  const locked = (
    <div className="space-y-5">
      <div className="ocr-rise rounded-xl border border-warning/30 bg-[linear-gradient(140deg,color-mix(in_srgb,var(--ocr-court)_14%,transparent),transparent_60%,color-mix(in_srgb,var(--ocr-hit)_10%,transparent))] p-5 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-warning/15 text-2xl">
          🔒
        </div>
        <h3 className="text-lg font-semibold text-text-primary">{L.lockedTitle}</h3>
        <p className="mx-auto mt-1 max-w-md text-sm text-text-secondary">{L.lockedSubtitle}</p>
      </div>
      <div className="ocr-rise rounded-xl border border-brand-primary/25 bg-brand-primary/5 p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-brand-primary">
          {L.benefits}
        </p>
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
        >
          {L.upgrade}
        </Button>
        <Button variant="secondary" className="flex-1" onClick={onClose}>{L.later}</Button>
      </div>
    </div>
  )

  const upload = (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {teamSelect}
        <div>
          <label className="mb-1 block text-sm font-medium text-text-primary">{L.lang}</label>
          {langSelect}
        </div>
      </div>

      <div>
        <span className="mb-1 block text-sm font-medium text-text-primary">{L.opponent}</span>
        {teamPlate}
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-text-primary">{L.layout}</label>
        {layoutSelect}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {toggle(L.enhance, enhance, setEnhance)}
        {toggle(L.binarize, binarize, setBinarize)}
        {binarize && stepper(L.threshold, threshold, 60, 220, 10, setThreshold)}
        {stepper(L.targetSize, targetSize, 1000, 3000, 200, setTargetSize)}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {stepper(L.maxChars, Math.round(limits.maxChars / 1000), 20, 500, 20, (n: number) =>
          setLimits((l) => ({ ...l, maxChars: n * 1000 })),
        )}
        {stepper(L.maxPages, limits.maxPdfPages, 1, 60, 1, (n: number) =>
          setLimits((l) => ({ ...l, maxPdfPages: n })),
        )}
      </div>

      {sourceError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {sourceError}
        </div>
      )}

      <div
        onDragOver={(e: React.DragEvent<HTMLDivElement>) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-xl border-2 border-dashed p-7 text-center transition ${
          dragging
            ? 'border-[var(--ocr-court)] bg-[color-mix(in_srgb,var(--ocr-court)_10%,transparent)]'
            : 'border-border-subtle bg-surface-elevated/60 hover:border-[var(--ocr-court)]'
        }`}
      >
        <div className="mb-2 text-4xl">📷</div>
        <p className="text-sm font-semibold text-text-primary">{L.drop}</p>
        <p className="mt-1 text-xs text-text-muted">{L.dropHint}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={() => galleryRef.current?.click()}>{L.srcImage}</Button>
          <Button size="sm" variant="secondary" onClick={() => cameraRef.current?.click()}>
            {L.camera}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => xlsxRef.current?.click()}>
            {L.srcExcel}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => pdfRef.current?.click()}>
            {L.srcPdf}
          </Button>
          <Button size="sm" variant="secondary" onClick={startPasteMode}>{P.button}</Button>
        </div>
        <input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={onPick}
        />
        <input
          ref={xlsxRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={onPick}
        />
        <input
          ref={pdfRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={onPick}
        />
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
        <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-text-muted">
          {L.tips}
        </p>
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
              className="ocr-sweep relative h-full overflow-hidden rounded-full transition-all duration-300"
              style={{
                width: readingSource ? '100%' : `${Math.max(4, progress)}%`,
                background:
                  'linear-gradient(90deg,var(--ocr-line),var(--ocr-court),var(--ocr-hit))',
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
        <div className="ocr-rise rounded-lg border border-[color-mix(in_srgb,var(--ocr-good)_40%,transparent)] bg-[color-mix(in_srgb,var(--ocr-good)_10%,transparent)] px-3 py-2 text-sm text-text-secondary">
          {notice}
        </div>
      )}
      {sourceError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {sourceError}
        </div>
      )}
      {shownError && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {shownError}
        </div>
      )}
    </>
  )

  const review = maximized ? (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      {reviewInner}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto xl:flex-row xl:overflow-hidden">
        <div className="ocr-scroll flex flex-col gap-3 xl:min-h-0 xl:min-w-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
          {sourcePanel}
          {inputMode === 'ocr' && imagePanel}
          {inputMode === 'ocr' && geometryPanel}
          {cutPanel}
          {textPanel}
        </div>
        <div className="ocr-scroll flex flex-col gap-3 xl:min-h-0 xl:min-w-0 xl:flex-1 xl:overflow-y-auto xl:pr-1">
          {templatesPanel}
          {mappingPanel}
          {importPanel}
          {tablePanel}
        </div>
      </div>
      {footer}
    </div>
  ) : (
    <div className="flex max-h-[76vh] flex-col">
      <div className="ocr-scroll -mr-1 flex-1 space-y-3.5 overflow-y-auto pr-1 text-text-secondary">
        {reviewInner}
        {sourcePanel}
        {inputMode === 'ocr' && imagePanel}
        {inputMode === 'ocr' && geometryPanel}
        {cutPanel}
        {textPanel}
        {templatesPanel}
        {mappingPanel}
        {importPanel}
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
      <div className="ocrw fixed inset-0 z-[9999] flex flex-col bg-bg-base text-text-primary">
        <style>{CSS}</style>
        <div className="flex shrink-0 items-center gap-3 border-b border-border-subtle bg-surface px-4 py-2.5">
          <span className="text-lg">📷</span>
          <h2 className="truncate text-base font-bold">{L.title}</h2>
          <span className="hidden max-w-[16rem] items-center gap-1.5 truncate rounded-full border border-[color-mix(in_srgb,var(--ocr-court)_45%,transparent)] bg-[color-mix(in_srgb,var(--ocr-court)_12%,transparent)] px-2 py-0.5 text-[11px] font-bold text-text-primary sm:inline-flex">
            <span>{sideIcon}</span>
            <span className="truncate">{opponentName || L.noTeamName}</span>
          </span>
          <span className="hidden rounded-full border border-border-subtle px-2 py-0.5 text-[10px] font-bold uppercase text-text-muted md:inline">
            {enabled
              ? step === 'review'
                ? `${plan.total} ${L.players}`
                : step === 'done'
                  ? L.doneTitle
                  : L.processing
              : L.lockedTitle}
          </span>
          {step === 'review' && cutLines > 0 && (
            <span className="rounded-full border border-[color-mix(in_srgb,var(--ocr-hit)_50%,transparent)] bg-[color-mix(in_srgb,var(--ocr-hit)_14%,transparent)] px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--ocr-hit)]">
              {cutLines} {L.excluded}
            </span>
          )}
          {markingMode !== 'none' && (
            <span className="ocr-ping rounded-full bg-[var(--ocr-hit)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#12060f]">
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
            >
              ✕
            </button>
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
      <div className="ocrw">
        <style>{CSS}</style>
        {content}
      </div>
    </Modal>
  )
}