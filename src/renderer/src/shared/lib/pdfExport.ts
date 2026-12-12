import { jsPDF } from 'jspdf'
import autoTable, { type RowInput, type UserOptions } from 'jspdf-autotable'
import { isNegativeAmountText, NEGATIVE_AMOUNT_RGB } from './negativeAmount'
import { getReportLogoDataUrl } from './reportLogo'

interface AutoTableDoc extends jsPDF {
  lastAutoTable: { finalY: number }
}

// The ₱ (peso sign, U+20B1) glyph — jsPDF's built-in standard fonts (helvetica/times/courier)
// only support WinAnsiEncoding, which has no peso sign at all: printing it through those fonts
// silently corrupts to "±" instead of throwing, so any report that needs a real peso sign has
// to route that text through the embedded font below (see `ensurePesoFont`/`PESO_FONT`).
export const PESO = '₱'

const PESO_FONT = 'NotoSans'
let cachedPesoFontRegular: Promise<string | null> | null = null
let cachedPesoFontBold: Promise<string | null> | null = null
const pesoFontRegisteredDocs = new WeakSet<jsPDF>()

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    // readAsDataURL is a "data:<mime>;base64,<payload>" string — strip everything up to the
    // comma to get the bare base64 payload addFileToVFS wants (same trick as
    // reportLogo.ts's blobToDataUrl, just unwrapped one step further).
    reader.onload = () => resolve((reader.result as string).split(',')[1])
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}

function fetchFontBase64(filename: string): Promise<string | null> {
  return fetch(`${import.meta.env.BASE_URL}${filename}`)
    .then((res) => (res.ok ? res.blob() : null))
    .then((blob) => (blob ? blobToBase64(blob) : null))
    .catch(() => null)
}

/**
 * Registers the embedded Noto Sans font (OFL-licensed, bundled in `public/` — see
 * NotoSans-OFL.txt) on this doc, in both weights, the first time it's called for that doc.
 * Every other report keeps using jsPDF's built-in helvetica; this is only for the specific
 * text runs that contain a real ₱ sign. Returns the registered font family name to pass as
 * `doc.setFont(name, style)` or an autoTable cell's `styles.font`, or null if the font
 * couldn't be loaded (caller should fall back to a literal "P" in that case).
 */
export async function ensurePesoFont(doc: jsPDF): Promise<string | null> {
  if (pesoFontRegisteredDocs.has(doc)) return PESO_FONT
  if (!cachedPesoFontRegular) cachedPesoFontRegular = fetchFontBase64('NotoSans-Regular.ttf')
  if (!cachedPesoFontBold) cachedPesoFontBold = fetchFontBase64('NotoSans-Bold.ttf')
  const [regular, bold] = await Promise.all([cachedPesoFontRegular, cachedPesoFontBold])
  if (!regular || !bold) {
    cachedPesoFontRegular = null
    cachedPesoFontBold = null
    return null
  }
  doc.addFileToVFS('NotoSans-Regular.ttf', regular)
  doc.addFont('NotoSans-Regular.ttf', PESO_FONT, 'normal')
  doc.addFileToVFS('NotoSans-Bold.ttf', bold)
  doc.addFont('NotoSans-Bold.ttf', PESO_FONT, 'bold')
  pesoFontRegisteredDocs.add(doc)
  return PESO_FONT
}

export type PdfOrientation = 'portrait' | 'landscape'

export interface PdfHeaderLine {
  text: string
  bold?: boolean
  size?: number
  /** Overrides this line's own gap to the next line (defaults to `size + 6`) — e.g. Troop
   *  Registration's own letterhead lines sit tighter than every other report's default
   *  title-line spacing. */
  spacingAfter?: number
}

export function createPdf(orientation: PdfOrientation = 'portrait'): jsPDF {
  return new jsPDF({ orientation, unit: 'pt', format: 'a4' })
}

export interface PdfHeaderLinesOptions {
  /** Set false to skip the trefoil logo entirely — some real paper forms (e.g. the Troop
   *  Registration Form) print no logo at all, unlike most of the others. Defaults to true. */
  logo?: boolean
}

export async function addHeaderLines(
  doc: jsPDF,
  lines: PdfHeaderLine[],
  startY = 36,
  options: PdfHeaderLinesOptions = {}
): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth()
  let y = startY

  const logo = options.logo === false ? null : await getReportLogoDataUrl()
  if (logo) {
    const logoSize = 40
    doc.addImage(logo, 'PNG', pageWidth / 2 - logoSize / 2, y, logoSize, logoSize)
    y += logoSize + 8
  }

  for (const line of lines) {
    const size = line.size ?? 10
    doc.setFont('helvetica', line.bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.text(line.text, pageWidth / 2, y, { align: 'center' })
    y += line.spacingAfter ?? size + 6
  }
  return y + 8
}

export interface PdfTableOptions {
  head: NonNullable<UserOptions['head']>
  // RowInput (not just (string|number)[][]) so a caller can pass a jspdf-autotable CellDef
  // object ({ content, colSpan, styles }) for a group-label row spanning every column — e.g.
  // Troop Registration's "Name of Patrol/Cluster" separator rows inside one continuous member
  // table, matching the real paper form's layout instead of repeating the column head per group.
  body: RowInput[]
  foot?: RowInput[]
  startY: number
  columnStyles?: UserOptions['columnStyles']
  /** Body row indices (0-based, matching `body`) to render bold — for reports that
   *  bold running subtotal/heading lines mixed into the body rather than a single
   *  trailing `foot` row (e.g. SCRD's narrative statement layout). */
  boldBodyRowIndexes?: number[]
  /** Overrides the default 8pt/4pt table density — for forms dense enough that they need a
   *  smaller footprint to fit their real paper original's page count (e.g. Troop
   *  Registration's single-page constraint). Defaults preserve every other report's current
   *  look untouched. */
  fontSize?: number
  cellPadding?: number
  /** Some real paper forms print a section (e.g. Troop Registration's header-info block and
   *  its Council Action Remittance/right-side box) as plain typed fields with an underline to
   *  write on, not a ruled grid table at all — unlike the grid tables every other section of
   *  every form uses. Set true to drop every cell border; pair with `underlineColumns` to draw
   *  just a bottom rule under specific "value" columns, mimicking that blank-line convention.
   *  Defaults preserve every other report's grid-table look untouched. */
  plain?: boolean
  underlineColumns?: number[]
  /** Same underline as `underlineColumns`, but for specific (row, column) cells only — e.g.
   *  Troop Registration's Girls/Leader/Co-Leader sub-rows, whose group-label cell (column 0)
   *  gets its own blank-to-write-on underline same as the paper form's live on-screen replica,
   *  while the A./B./C./D./Total rows sharing that same column never do. `underlineColumns`
   *  alone can't express "this column, but only on these rows" — every other caller's behavior
   *  stays untouched since this defaults to empty. */
  underlineCells?: { row: number; column: number }[]
  /** Overrides the default full-width {left:30, right:30} margin — for forms whose real paper
   *  original has two side-by-side boxes at the same vertical position (e.g. Troop
   *  Registration's Council Action Remittance box on the left and Troop No./Cards Issued box
   *  on the right), constraining a table to just one column's width. */
  margin?: { left: number; right: number }
  /** Font family (from `ensurePesoFont`) to switch a cell to when its text contains the ₱
   *  sign — jsPDF's built-in fonts can't render it (see `PESO`/`ensurePesoFont`), so any
   *  table with peso amounts in its cells needs this instead of a plain `styles.font`
   *  override, which would apply the substitute font to every cell, not just the money ones. */
  moneyFont?: string | null
  /** Escape hatch for one-off vector drawing inside a body cell that doesn't fit the generic
   *  options above — e.g. Troop Registration's RBO/Reg. Status columns, which the real paper
   *  form marks with a bare checkmark (no font glyph survives jsPDF's built-in encoding — see
   *  `drawCheckmark`) rather than any actual cell text. Called once per body cell, after its
   *  own content (if any) is drawn. */
  onDrawBodyCell?: (
    doc: jsPDF,
    cell: { row: number; column: number; x: number; y: number; width: number; height: number }
  ) => void
}

export function addTable(doc: jsPDF, opts: PdfTableOptions): number {
  const boldRows = opts.boldBodyRowIndexes ? new Set(opts.boldBodyRowIndexes) : null
  const underlineCols = opts.underlineColumns ? new Set(opts.underlineColumns) : null
  const underlineCellKeys = opts.underlineCells
    ? new Set(opts.underlineCells.map((c) => `${c.row}:${c.column}`))
    : null
  autoTable(doc, {
    head: opts.head,
    body: opts.body,
    foot: opts.foot,
    startY: opts.startY,
    theme: opts.plain ? 'plain' : 'grid',
    styles: {
      fontSize: opts.fontSize ?? 8,
      cellPadding: opts.cellPadding ?? 4,
      valign: 'middle',
      lineColor: [220, 220, 230],
      // Explicit 0 (not merely omitted) — jspdf-autotable's 'plain' theme normally draws no
      // cell borders at all, but a `styles.lineWidth` we pass always wins over the theme's own
      // default, so leaving this at the grid's 0.5 here would silently redraw a full grid under
      // every "plain" fill-in-blank table (e.g. Troop Registration's header-info block and
      // Council Action Remittance box) instead of the bare underlines those forms call for.
      lineWidth: opts.plain ? 0 : 0.5
    },
    // No fill color on either row — every real GSP paper form's own tables are plain
    // black-on-white with grid lines only; bold text plus (for the foot row) the
    // double-rule drawn by didDrawCell below is what marks a header/total row instead.
    // fillColor must be explicitly `false` here, not merely omitted — jspdf-autotable's own
    // 'grid' theme (see theme below) bakes in its own default emerald fillColor for head/foot
    // rows, and omitting the key only lets that default merge back in silently.
    headStyles: { textColor: [18, 18, 42], fillColor: false, fontStyle: 'bold', halign: 'center' },
    footStyles: { textColor: [18, 18, 42], fillColor: false, fontStyle: 'bold' },
    columnStyles: opts.columnStyles,
    margin: opts.margin ?? { left: 30, right: 30 },
    didParseCell: (data) => {
      if (data.section === 'body' && boldRows?.has(data.row.index)) {
        data.cell.styles.fontStyle = 'bold'
      }
      if (opts.moneyFont) {
        const text = Array.isArray(data.cell.text)
          ? data.cell.text.join('')
          : String(data.cell.text ?? '')
        if (text.includes(PESO)) {
          data.cell.styles.font = opts.moneyFont
        }
      }
      // Every report table comes through here, so this one check prints each negative
      // amount red in all of them (see negativeAmount.ts).
      if (data.section !== 'head') {
        const text = Array.isArray(data.cell.text)
          ? data.cell.text.join('')
          : String(data.cell.text ?? '')
        if (isNegativeAmountText(text)) data.cell.styles.textColor = NEGATIVE_AMOUNT_RGB
      }
    },
    didDrawCell: (data) => {
      // A report's `foot` row is always its one grand-final total (running subtotals
      // stay in `body` — see boldBodyRowIndexes) — an accountant's double rule under it.
      if (data.section === 'foot') {
        const { x, y, width, height } = data.cell
        doc.setDrawColor(18, 18, 42)
        doc.setLineWidth(0.75)
        doc.line(x, y + height + 1.5, x + width, y + height + 1.5)
        doc.line(x, y + height + 3.5, x + width, y + height + 3.5)
        return
      }
      if (
        data.section === 'body' &&
        (underlineCols?.has(data.column.index) ||
          underlineCellKeys?.has(`${data.row.index}:${data.column.index}`))
      ) {
        const { x, y, width, height } = data.cell
        doc.setDrawColor(18, 18, 42)
        doc.setLineWidth(0.4)
        doc.line(x, y + height - 1, x + width, y + height - 1)
      }
      if (data.section === 'body' && opts.onDrawBodyCell) {
        const { x, y, width, height } = data.cell
        opts.onDrawBodyCell(doc, {
          row: data.row.index,
          column: data.column.index,
          x,
          y,
          width,
          height
        })
      }
    }
  })
  return (doc as unknown as AutoTableDoc).lastAutoTable.finalY
}

/** Draws one square checkbox — an actual ☐/☑-style box (vector-drawn, not a Unicode glyph:
 *  jsPDF's built-in fonts don't carry box-drawing characters either, same root cause as the
 *  peso sign), with a checkmark inside when `checked`. `y` is the same baseline `doc.text`
 *  itself anchors to, so a caller can drop this right next to a text label at that label's own
 *  y position — e.g. the Troop Registration Form's age-level/Troop Type/Troop Status
 *  checkboxes, which the real paper form prints as actual checkbox squares, not "[X]" text. */
export function drawCheckbox(doc: jsPDF, x: number, y: number, checked: boolean, size = 6): number {
  const boxY = y - size + 1.5
  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(0.5)
  doc.rect(x, boxY, size, size)
  if (checked) {
    doc.setLineWidth(0.7)
    doc.line(x + size * 0.15, boxY + size * 0.55, x + size * 0.4, boxY + size * 0.85)
    doc.line(x + size * 0.4, boxY + size * 0.85, x + size * 0.85, boxY + size * 0.15)
  }
  return size
}

/** Draws a bare checkmark (no box) centered at (centerX, centerY) — the real paper form's own
 *  convention inside its RBO Status/Reg. Status table columns, unlike the boxed checkboxes
 *  `drawCheckbox` draws for the header-info block's freestanding fields. Vector-drawn for the
 *  same reason as `drawCheckbox`: no checkmark glyph survives jsPDF's built-in font encoding. */
export function drawCheckmark(doc: jsPDF, centerX: number, centerY: number, size = 5): void {
  const x = centerX - size / 2
  const y = centerY - size / 2
  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(0.7)
  doc.line(x, y + size * 0.55, x + size * 0.4, y + size * 0.85)
  doc.line(x + size * 0.4, y + size * 0.85, x + size, y + size * 0.1)
}

export interface PdfSignatoryColumn {
  label: string
  name: string
  role: string
}

export interface PdfSignatoriesOptions {
  /** Shrinks the signature-block's own spacing/font sizes — for forms dense enough that they
   *  need a smaller footprint to fit their real paper original's page count (e.g. Troop
   *  Registration's single-page constraint). Defaults preserve every other report's current
   *  look untouched. */
  compact?: boolean
  /** Centers the bold NAME line and the role line under each column's own label instead of
   *  left-aligning them at the column's start — opt-in (default false, every other caller's
   *  existing left-aligned look stays untouched) since only Troop Registration's on-screen
   *  paper-form replica centers these (see .paper-sig-name/.paper-sig-role in globals.css). */
  center?: boolean
}

export function addSignatories(
  doc: jsPDF,
  startY: number,
  columns: PdfSignatoryColumn[],
  options: PdfSignatoriesOptions = {}
): number {
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 30
  const usableWidth = pageWidth - margin * 2
  const colWidth = usableWidth / columns.length
  // Leave a gap so a long signatory name wraps within its own column instead of
  // bleeding into the next one (e.g. long officer full names on the DV/JV templates).
  const textWidth = colWidth - 14
  const c = options.compact ?? false
  const centered = options.center ?? false
  const textX = (i: number) => margin + colWidth * i + (centered ? textWidth / 2 : 0)
  const textOpts = centered ? ({ align: 'center' } as const) : undefined
  let y = startY + (c ? 9 : 30)

  doc.setFontSize(c ? 5.5 : 8.5)
  doc.setFont('helvetica', 'normal')
  const labelLines = columns.map((col) => doc.splitTextToSize(col.label, textWidth) as string[])
  labelLines.forEach((lines, i) => doc.text(lines, margin + colWidth * i, y))
  y += (c ? 9 : 34) + (Math.max(1, ...labelLines.map((l) => l.length)) - 1) * (c ? 6 : 10)

  doc.setFontSize(c ? 6 : 9.5)
  doc.setFont('helvetica', 'bold')
  const nameLines = columns.map((col) => doc.splitTextToSize(col.name, textWidth) as string[])
  nameLines.forEach((lines, i) => doc.text(lines, textX(i), y, textOpts))
  y += (c ? 6 : 12) + (Math.max(1, ...nameLines.map((l) => l.length)) - 1) * (c ? 6 : 11)

  doc.setFontSize(c ? 6.5 : 8.5)
  doc.setFont('helvetica', 'normal')
  const roleLines = columns.map((col) => doc.splitTextToSize(col.role, textWidth) as string[])
  roleLines.forEach((lines, i) => doc.text(lines, textX(i), y, textOpts))
  y += (Math.max(1, ...roleLines.map((l) => l.length)) - 1) * (c ? 7 : 10)

  return y
}

export function savePdf(doc: jsPDF, filename: string): void {
  doc.save(filename)
}

/** Returns a `blob:` URL for an in-app preview instead of forcing a download — Electron's
 *  Chromium renders PDFs natively from a blob URL in an <iframe>, no extra dependency
 *  needed. Caller owns the URL's lifecycle (URL.revokeObjectURL when the preview closes).
 *  jsPDF's types claim 'bloburl' returns a URL object, but at runtime it's the raw string
 *  from URL.createObjectURL() — casting through unknown to match what actually comes back. */
export function previewPdf(doc: jsPDF): string {
  return doc.output('bloburl') as unknown as string
}
