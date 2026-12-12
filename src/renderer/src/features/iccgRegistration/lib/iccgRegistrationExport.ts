import type { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType
} from 'docx'
import { orgHeader } from '@/shared/data/signatories.data'
import { formatDate } from '@/shared/lib/utils'
import type { Troop } from '@/features/troops/types/troop.types'
import { createPdf, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import type { IccgAdultMember, IccgFee, IccgGirlMember } from '../types/iccgRegistration.types'

// ───────────────────────── Shared layout ─────────────────────────
// Mirrors the Council's real "Catholic Guiding Section Membership Registration Form" exactly:
// ICCG No./Series corner boxes, the GSP letterhead addressed to National (this form files
// straight to the CGS desk there, not the Council's own regional office), the School/Region/Age
// Level/Council/Troop No./Troop Name info grid, a fixed 40-row Girl Members table and 2-row
// Adult Members table (same "blank with caption below" vs "ruled grid" distinction as every
// other recently-redesigned module — see IccgGirlsTable.tsx/IccgAdultsTable.tsx's own on-screen
// equivalents), the CGS Registration Fee box, then the two signature-pair rows.

// Decoupled from the persisted `IccgRegistration` record (troopId only) so the same builders
// work from either a saved record (looked up + joined with its Troop) or the in-progress form
// state (which already holds the full Troop object) — same pattern as
// features/troopRegistration/lib/troopRegistrationExport.ts.
export interface IccgRegistrationExportData {
  troop: Troop
  school: string
  ageLevel?: string
  schoolYear: string
  dateApplied: string
  formNo?: string
  seriesYear?: string
  girls: IccgGirlMember[]
  adults: IccgAdultMember[]
  submittedByName: string
  submittedByDate?: string
  notedByName?: string
  notedByDate?: string
  processedByName?: string
  processedByDate?: string
  approvedByName?: string
  fee: IccgFee
}

function peso(n: number | undefined): string {
  return (n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function filenameFor(data: IccgRegistrationExportData): string {
  return `CGSRegistration_${data.troop.troopNumber}_${data.schoolYear}`.replace(
    /[^0-9a-z_-]/gi,
    '_'
  )
}

interface PdfSignatureEntry {
  label: string
  name: string
  role: string
  /** Left undefined for a signature with no real Date field in the data model (Approved By —
   *  its blank still draws, just always empty, matching RegistrationSignatureBlock.tsx's own
   *  on-screen equivalent: omitting `setDate` renders a non-interactive blank rather than no
   *  date slot at all). */
  date?: string
}

// Submitted/Noted/Approved By stack vertically down the LEFT half of the footer (see
// pdfSignatureStack) — Processed By lives on the RIGHT half instead, as the last line of the
// Fee box itself (see drawFeeBox), matching exactly where the printed form signs it.
function leftSignatures(data: IccgRegistrationExportData): PdfSignatureEntry[] {
  return [
    {
      label: 'SUBMITTED BY:',
      name: data.submittedByName,
      role: 'CGS Adult Leader',
      date: data.submittedByDate
    },
    {
      label: 'NOTED BY:',
      name: data.notedByName ?? '',
      role: 'School Principal',
      date: data.notedByDate
    },
    { label: 'APPROVED BY:', name: data.approvedByName ?? '', role: 'Council Executive' }
  ]
}

// ─── PDF ───

const PDF_PAGE_WIDTH = 595.28
const PDF_PAGE_HEIGHT = 841.89
const PDF_MARGIN = 34
const PDF_RIGHT = PDF_PAGE_WIDTH - PDF_MARGIN
const PDF_MID = (PDF_MARGIN + PDF_RIGHT) / 2
const SERIF = 'times'
const SANS = 'helvetica'
const PDF_INK: [number, number, number] = [18, 18, 42]

interface PdfTextOptions {
  size?: number
  bold?: boolean
  font?: string
  align?: 'left' | 'center' | 'right'
}

/** Draws `text` (when non-empty) and returns its width in the given font. */
function pdfText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  opts: PdfTextOptions = {}
): number {
  doc.setFont(opts.font ?? SERIF, opts.bold ? 'bold' : 'normal')
  doc.setFontSize(opts.size ?? 9)
  if (text) doc.text(text, x, y, { align: opts.align ?? 'left' })
  return doc.getTextWidth(text)
}

/** A fill-in blank — an underline from x1 to x2 just under baseline y, `value` typed on it. */
function pdfBlank(doc: jsPDF, x1: number, x2: number, y: number, value = ''): void {
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.5)
  doc.line(x1, y + 1.5, x2, y + 1.5)
  if (!value) return
  pdfText(doc, value, (x1 + x2) / 2, y, { font: SANS, size: 8, align: 'center' })
}

/** One or more label-then-blank pairs on the same baseline, each blank ending at its own
 *  explicit x — mirrors IccgInfoGrid.tsx's own inline label/blank convention (adapted from
 *  districtCommitteeRegistrationExport.ts's own pdfFillLine). */
function pdfFillLine(
  doc: jsPDF,
  y: number,
  parts: [label: string, value: string, end: number][],
  startX: number = PDF_MARGIN
): void {
  let x = startX
  for (const [label, value, end] of parts) {
    x += pdfText(doc, label, x, y, { size: 8.5, bold: true }) + 4
    pdfBlank(doc, x, Math.max(end, x + 12), y, value)
    x = end + 10
  }
}

/** Draws one Submitted/Noted/Approved/Processed By block confined to [x1, x2] — bold label, a
 *  bare pen-signature gap, then a NAME blank (most of the width) paired with a narrower DATE
 *  blank, then Role/"Date" captions centered under each. Mirrors
 *  RegistrationSignatureBlock.tsx's own on-screen grid exactly (and the same shape
 *  troopRegistrationExport.ts's own drawSignatureColumn already established), adapted to this
 *  file's own PDF_INK/SERIF/SANS conventions. The date blank/caption always draw — even with no
 *  value — matching the on-screen component, which renders a blank non-interactive date slot
 *  for Approved By rather than omitting it (no `setDate` passed just means it's never bound to
 *  state, not that the slot disappears). Returns the Y position after the drawn block. */
function pdfSignatureBlock(
  doc: jsPDF,
  x1: number,
  x2: number,
  y: number,
  entry: PdfSignatureEntry
): number {
  pdfText(doc, entry.label, x1, y, { size: 8.5, bold: true })
  y += 16

  const dateWidth = 56
  const gap = 6
  const dateX = x2 - dateWidth
  const nameEnd = dateX - gap

  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.4)
  doc.line(x1, y, nameEnd, y)
  doc.line(dateX, y, x2, y)

  if (entry.name) {
    pdfText(doc, entry.name.toUpperCase(), x1 + (nameEnd - x1) / 2, y - 1.5, {
      font: SANS,
      size: 7.5,
      bold: true,
      align: 'center'
    })
  }
  if (entry.date) {
    pdfText(doc, formatDate(entry.date), dateX + dateWidth / 2, y - 1.5, {
      font: SANS,
      size: 6.5,
      align: 'center'
    })
  }

  y += 10
  pdfText(doc, entry.role, x1 + (nameEnd - x1) / 2, y, { size: 7, align: 'center' })
  pdfText(doc, 'Date', dateX + dateWidth / 2, y, { size: 7, align: 'center' })

  return y + 4
}

/** Submitted/Noted/Approved By stacked vertically, confined to [x1, x2] — the left half of the
 *  footer. Returns the Y position after the last drawn block. */
function pdfSignatureStack(
  doc: jsPDF,
  x1: number,
  x2: number,
  y: number,
  entries: PdfSignatureEntry[]
): number {
  for (const entry of entries) {
    y = pdfSignatureBlock(doc, x1, x2, y, entry) + 10
  }
  return y
}

/** ICCG No./Series corner boxes, the trefoil beside "GIRL SCOUTS OF THE PHILIPPINES" as one
 *  centered unit (not stacked above the title), National Headquarters/address beneath, then
 *  the two-line form title. Returns the Y the body content can safely start from. */
async function drawPdfHeader(doc: jsPDF, data: IccgRegistrationExportData): Promise<number> {
  const mid = PDF_PAGE_WIDTH / 2
  doc.setTextColor(...PDF_INK)

  const noWidth = pdfText(doc, 'CGS No.', PDF_MARGIN, 42, { size: 10, bold: true })
  pdfBlank(doc, PDF_MARGIN + noWidth + 4, PDF_MARGIN + noWidth + 64, 42, data.formNo)

  const seriesLabel = 'Series'
  doc.setFont(SERIF, 'bold')
  doc.setFontSize(10)
  const seriesWidth = doc.getTextWidth(seriesLabel)
  const seriesX = PDF_RIGHT - seriesWidth - 44
  pdfText(doc, seriesLabel, seriesX, 42, { size: 10, bold: true })
  pdfBlank(doc, seriesX + seriesWidth + 4, PDF_RIGHT, 42, data.seriesYear)

  const logo = await getReportLogoDataUrl()
  const title = 'GIRL SCOUTS OF THE PHILIPPINES'
  doc.setFont(SERIF, 'bold')
  doc.setFontSize(13)
  const titleWidth = doc.getTextWidth(title)
  const logoWidth = 28
  const logoHeight = 29
  const gap = 7
  const unitX = mid - (logoWidth + gap + titleWidth) / 2
  if (logo) doc.addImage(logo, 'PNG', unitX, 54, logoWidth, logoHeight, undefined, 'FAST')
  const titleX = unitX + logoWidth + gap
  const titleMid = titleX + titleWidth / 2
  pdfText(doc, title, titleX, 72, { size: 13, bold: true })
  pdfText(doc, 'National Headquarters', titleMid, 83, { size: 8, align: 'center' })
  pdfText(doc, '901 Padre Faura St., Ermita, Manila', titleMid, 93, { size: 8, align: 'center' })

  pdfText(doc, 'CATHOLIC GUIDING SECTION', mid, 111, { size: 11, bold: true, align: 'center' })
  pdfText(doc, 'MEMBERSHIP REGISTRATION FORM', mid, 124, {
    size: 11,
    bold: true,
    align: 'center'
  })

  return 142
}

function drawInfoGrid(doc: jsPDF, y: number, data: IccgRegistrationExportData): number {
  pdfFillLine(doc, y, [
    ['School', data.school, PDF_MID - 8],
    ['Region', orgHeader.region, PDF_RIGHT]
  ])
  y += 15
  pdfFillLine(doc, y, [
    ['Age Level', data.ageLevel ?? '', PDF_MID - 8],
    ['Council', orgHeader.council, PDF_RIGHT]
  ])
  y += 15
  pdfFillLine(doc, y, [
    ['Registered with GSP Troop No.', data.troop.troopNumber, PDF_MID - 8],
    ['GSP Troop Name', data.troop.troopName ?? '', PDF_RIGHT]
  ])
  y += 15
  pdfFillLine(doc, y, [
    ['School Year', data.schoolYear, PDF_MID - 8],
    ['Date Applied', data.dateApplied ? formatDate(data.dateApplied) : '', PDF_RIGHT]
  ])
  return y + 14
}

const GIRL_COL_WIDTHS = [24, 219, 66, 0]
const ADULT_COL_WIDTHS = [24, 280, 0]
// Last column in each row takes whatever's left of the content width — autoTable's own
// `cellWidth: 'auto'` sizing on that one column, rather than a fixed number, so the table still
// exactly fills PDF_MARGIN..PDF_RIGHT regardless of small rounding in the widths above.

/** The fixed 40-row "CGS REGISTERED GIRL MEMBERS" table — same bordered-grid look the real form
 *  prints (unlike the info grid's own plain fill-in-the-blank convention), via the same direct
 *  autoTable technique districtCommitteeRegistrationExport.ts uses for its own fixed-row roster,
 *  tuned to a tighter row height so all 40+ rows have a realistic chance of fitting one page. */
function drawGirlsTable(doc: jsPDF, y: number, girls: IccgGirlMember[]): number {
  pdfText(doc, 'CGS REGISTERED GIRL MEMBERS', PDF_MARGIN, y, { size: 9, bold: true })
  autoTable(doc, {
    startY: y + 6,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    theme: 'grid',
    head: [['#', 'NAME (Last Name, First Name, M.I.)', 'Grade/Year', 'e-mail address']],
    body: girls.map((g, i) => [String(i + 1), g.fullName, g.gradeYear ?? '', g.email ?? '']),
    rowPageBreak: 'avoid',
    styles: {
      font: SANS,
      fontSize: 6.8,
      textColor: PDF_INK,
      lineColor: PDF_INK,
      lineWidth: 0.4,
      fillColor: false,
      cellPadding: { top: 1, bottom: 1, left: 3, right: 3 },
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: { fontSize: 6.8, fontStyle: 'bold', halign: 'center', minCellHeight: 13 },
    bodyStyles: { minCellHeight: 12.6 },
    columnStyles: {
      0: { cellWidth: GIRL_COL_WIDTHS[0], halign: 'center' },
      1: { cellWidth: GIRL_COL_WIDTHS[1] },
      2: { cellWidth: GIRL_COL_WIDTHS[2], halign: 'center' },
      3: { cellWidth: 'auto' }
    }
  })
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
}

function drawAdultsTable(doc: jsPDF, y: number, adults: IccgAdultMember[]): number {
  pdfText(doc, 'CGS REGISTERED ADULT MEMBERS (at least 2)', PDF_MARGIN, y, {
    size: 9,
    bold: true
  })
  autoTable(doc, {
    startY: y + 6,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    theme: 'grid',
    head: [['#', 'NAME (Last Name, First Name, M.I.)', 'e-mail address']],
    body: adults.map((a, i) => [String(i + 1), a.fullName, a.email ?? '']),
    rowPageBreak: 'avoid',
    styles: {
      font: SANS,
      fontSize: 7.5,
      textColor: PDF_INK,
      lineColor: PDF_INK,
      lineWidth: 0.4,
      fillColor: false,
      cellPadding: { top: 2, bottom: 2, left: 3, right: 3 },
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: { fontSize: 7.5, fontStyle: 'bold', halign: 'center', minCellHeight: 14 },
    bodyStyles: { minCellHeight: 16 },
    columnStyles: {
      0: { cellWidth: ADULT_COL_WIDTHS[0], halign: 'center' },
      1: { cellWidth: ADULT_COL_WIDTHS[1] },
      2: { cellWidth: 'auto' }
    }
  })
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
}

/** Ensures at least `needed` points remain before the page bottom, starting a fresh page first
 *  if not — same pattern districtCommitteeRegistrationExport.ts's own drawPdfFooter uses. */
function ensureSpace(doc: jsPDF, y: number, needed: number): number {
  if (y + needed <= PDF_PAGE_HEIGHT - PDF_MARGIN) return y
  doc.addPage('a4', 'portrait')
  return PDF_MARGIN
}

// Confined to [x1, x2] — the right half of the footer, matching IccgFeeBox.tsx's own column in
// the on-screen .paper-footer-grid exactly, including Processed By's signature living HERE
// (the box's own final element) rather than grouped with Submitted/Noted/Approved By on the
// left (see pdfSignatureStack). Total now shows the combined headcount alongside the amount,
// and AR No. pairs with its own Date — both matching the printed form's filled-in right side.
function drawFeeBox(
  doc: jsPDF,
  x1: number,
  x2: number,
  y: number,
  data: IccgRegistrationExportData
): number {
  const { fee } = data
  pdfText(doc, 'CGS REGISTRATION FEE', x1, y, { size: 9, bold: true })
  y += 16

  // "P" not the peso sign — jsPDF's standard fonts have no glyph for ₱ (renders as a stray
  // "±"), same documented workaround districtCommitteeRegistrationExport.ts/oavfExport.ts
  // already use.
  const countEnd = x1 + 92
  const amountX = countEnd + 14
  pdfText(doc, 'No. of Girls:', x1, y, { size: 8 })
  pdfBlank(doc, x1 + 62, countEnd, y, String(data.girls.length))
  pdfText(doc, 'P', amountX, y, { size: 8, bold: true })
  pdfBlank(doc, amountX + 9, x2, y, peso(fee.amountGirls))
  y += 14

  pdfText(doc, 'No. of Adult:', x1, y, { size: 8 })
  pdfBlank(doc, x1 + 62, countEnd, y, String(data.adults.length))
  pdfText(doc, 'P', amountX, y, { size: 8, bold: true })
  pdfBlank(doc, amountX + 9, x2, y, peso(fee.amountAdults))
  y += 16

  pdfText(doc, 'Total', x1, y, { size: 8.5, bold: true })
  pdfBlank(doc, x1 + 62, countEnd, y, String(data.girls.length + data.adults.length))
  pdfText(doc, 'P', amountX, y, { size: 8.5, bold: true })
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.4)
  doc.line(amountX + 9, y + 1.5, x2, y + 1.5)
  doc.line(amountX + 9, y + 3.5, x2, y + 3.5)
  pdfText(doc, peso(fee.total), (amountX + 9 + x2) / 2, y, {
    font: SANS,
    size: 8,
    bold: true,
    align: 'center'
  })
  y += 18

  pdfFillLine(
    doc,
    y,
    [
      ['AR No.', fee.arNo ?? '', x1 + 140],
      ['Date', fee.arDate ? formatDate(fee.arDate) : '', x2]
    ],
    x1
  )
  y += 14
  pdfFillLine(
    doc,
    y,
    [
      ['Date Deposited', fee.dateOfDeposit ? formatDate(fee.dateOfDeposit) : '', x1 + 130],
      ['DCCR No.', fee.dccrNo ?? '', x2]
    ],
    x1
  )
  y += 16

  return pdfSignatureBlock(doc, x1, x2, y, {
    label: 'PROCESSED BY:',
    name: data.processedByName ?? '',
    role: 'GSP Council Registration Processor',
    date: data.processedByDate
  })
}

export async function buildIccgRegistrationPdfDoc(data: IccgRegistrationExportData) {
  const doc = createPdf('portrait')
  let y = await drawPdfHeader(doc, data)
  y = drawInfoGrid(doc, y, data)
  y = drawGirlsTable(doc, y, data.girls)
  y += 14
  y = ensureSpace(doc, y, 60)
  y = drawAdultsTable(doc, y, data.adults)
  y += 18

  // Left signature stack (Submitted/Noted/Approved) and the Fee box (ending in its own
  // Processed By signature) start at the same Y and run side by side, matching the printed
  // form's own left/right footer split exactly.
  y = ensureSpace(doc, y, 170)
  const leftX2 = PDF_MID - 10
  const rightX1 = PDF_MID + 10
  const leftFinalY = pdfSignatureStack(doc, PDF_MARGIN, leftX2, y, leftSignatures(data))
  const rightFinalY = drawFeeBox(doc, rightX1, PDF_RIGHT, y, data)
  y = Math.max(leftFinalY, rightFinalY)

  return doc
}

export async function exportIccgRegistrationPdf(data: IccgRegistrationExportData) {
  const doc = await buildIccgRegistrationPdfDoc(data)
  savePdf(doc, `${filenameFor(data)}.pdf`)
}

// ─── Word ───

const twips = (pt: number): number => Math.round(pt * 20)
// A4 (docx's own default page size, 595.3pt wide) minus the 31pt left/right margins the
// saveDocx call below sets explicitly — Word's own un-overridden default is a full 1in (72pt)
// per side, which left these tables overflowing past the right margin when this assumed a
// narrower, unverified default (same mistake already caught once in oavfExport.ts).
const W_CONTENT_WIDTH = 533

const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 4, color: '12122A' }
const W_GRID = { style: BorderStyle.SINGLE, size: 3, color: '12122A' }
const W_NO_BORDERS = { top: W_NONE, bottom: W_NONE, left: W_NONE, right: W_NONE }
const W_VALUE_BORDERS = { top: W_NONE, bottom: W_RULE, left: W_NONE, right: W_NONE }
const W_GRID_BORDERS = { top: W_GRID, bottom: W_GRID, left: W_GRID, right: W_GRID }

function wLogoAndTitle(logo: string | null, data: IccgRegistrationExportData): Table {
  const corner = (label: string, value: string | undefined, align: 'left' | 'right'): Paragraph =>
    new Paragraph({
      alignment: align === 'left' ? AlignmentType.LEFT : AlignmentType.RIGHT,
      children: [
        new TextRun({ text: `${label} `, bold: true, size: 18 }),
        new TextRun({ text: value ?? '', size: 16, underline: value ? undefined : {} })
      ]
    })

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { ...W_NO_BORDERS, insideHorizontal: W_NONE, insideVertical: W_NONE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [corner('CGS No.', data.formNo, 'left')]
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [corner('Series', data.seriesYear, 'right')]
          })
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 18, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: logo
                  ? [
                      new ImageRun({
                        type: 'png',
                        data: logo,
                        transformation: { width: 42, height: 44 }
                      })
                    ]
                  : []
              })
            ]
          }),
          new TableCell({
            width: { size: 82, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                spacing: { before: 60, after: 0 },
                children: [
                  new TextRun({ text: 'GIRL SCOUTS OF THE PHILIPPINES', bold: true, size: 26 })
                ]
              }),
              new Paragraph({
                children: [new TextRun({ text: 'National Headquarters', size: 16 })]
              }),
              new Paragraph({
                children: [new TextRun({ text: '901 Padre Faura St., Ermita, Manila', size: 16 })]
              })
            ]
          })
        ]
      })
    ]
  })
}

function wLabelCell(text: string, width: number): TableCell {
  return new TableCell({
    width: { size: twips(width), type: WidthType.DXA },
    borders: W_NO_BORDERS,
    children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 16 })] })]
  })
}
function wValueCell(text: string, width: number): TableCell {
  return new TableCell({
    width: { size: twips(width), type: WidthType.DXA },
    borders: W_VALUE_BORDERS,
    children: [new Paragraph({ children: [new TextRun({ text, size: 16 })] })]
  })
}
function wInfoRow(
  left: [string, string],
  right: [string, string],
  widths: [number, number, number, number],
  tableWidth: number = W_CONTENT_WIDTH
): Table {
  return new Table({
    width: { size: twips(tableWidth), type: WidthType.DXA },
    columnWidths: widths.map(twips),
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          wLabelCell(left[0], widths[0]),
          wValueCell(left[1], widths[1]),
          wLabelCell(right[0], widths[2]),
          wValueCell(right[1], widths[3])
        ]
      })
    ]
  })
}

function wInfoGrid(data: IccgRegistrationExportData): Table[] {
  const w: [number, number, number, number] = [70, 197, 50, 218]
  return [
    wInfoRow(['School', data.school], ['Region', orgHeader.region], w),
    wInfoRow(['Age Level', data.ageLevel ?? ''], ['Council', orgHeader.council], w),
    wInfoRow(
      ['Troop No.', data.troop.troopNumber],
      ['Troop Name', data.troop.troopName ?? ''],
      [55, 212, 60, 208]
    ),
    wInfoRow(
      ['School Year', data.schoolYear],
      ['Date Applied', data.dateApplied ? formatDate(data.dateApplied) : ''],
      w
    )
  ]
}

/** One Submitted/Noted/Approved/Processed By block, confined to `width` — bold label, a bare
 *  pen-signature paragraph gap, then a NAME cell (bold, bottom-ruled) paired with a narrower
 *  DATE cell (also bottom-ruled), then Role/"Date" captions centered under each. Mirrors
 *  RegistrationSignatureBlock.tsx's own on-screen grid exactly, same shape as
 *  pdfSignatureBlock's PDF equivalent. The date cell/caption always draw, even empty — matching
 *  the on-screen component, which renders a blank non-interactive date slot for Approved By
 *  rather than omitting it. */
function wSignatureBlock(entry: PdfSignatureEntry, width: number): (Paragraph | Table)[] {
  const dateWidth = 72
  const nameWidth = width - dateWidth
  return [
    new Paragraph({
      spacing: { before: 140, after: 0 },
      children: [new TextRun({ text: entry.label, bold: true, size: 15 })]
    }),
    new Paragraph({ spacing: { before: 220, after: 0 }, children: [] }),
    new Table({
      width: { size: twips(width), type: WidthType.DXA },
      columnWidths: [nameWidth, dateWidth].map(twips),
      layout: TableLayoutType.FIXED,
      borders: W_NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: twips(nameWidth), type: WidthType.DXA },
              borders: W_VALUE_BORDERS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: entry.name.toUpperCase(), bold: true, size: 14 })]
                })
              ]
            }),
            new TableCell({
              width: { size: twips(dateWidth), type: WidthType.DXA },
              borders: W_VALUE_BORDERS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({ text: entry.date ? formatDate(entry.date) : '', size: 13 })
                  ]
                })
              ]
            })
          ]
        }),
        new TableRow({
          children: [
            new TableCell({
              width: { size: twips(nameWidth), type: WidthType.DXA },
              borders: W_NO_BORDERS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: entry.role, size: 13 })]
                })
              ]
            }),
            new TableCell({
              width: { size: twips(dateWidth), type: WidthType.DXA },
              borders: W_NO_BORDERS,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [new TextRun({ text: 'Date', size: 13 })]
                })
              ]
            })
          ]
        })
      ]
    })
  ]
}

/** Submitted/Noted/Approved By stacked vertically, confined to `width` — the left column of
 *  the footer (see wFooterRow). */
function wSignatureStack(entries: PdfSignatureEntry[], width: number): (Paragraph | Table)[] {
  return entries.flatMap((entry) => wSignatureBlock(entry, width))
}

function wGridCell(text: string, width: number, bold = false, center = false): TableCell {
  return new TableCell({
    width: { size: twips(width), type: WidthType.DXA },
    borders: W_GRID_BORDERS,
    margins: { top: 20, bottom: 20, left: 40, right: 40 },
    children: [
      new Paragraph({
        alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
        children: [new TextRun({ text, bold, size: 14 })]
      })
    ]
  })
}

/** The fixed-row "CGS REGISTERED GIRL/ADULT MEMBERS" tables — a real ruled grid (unlike the
 *  info grid's own underline-only blanks), same ruled-grid look the printed form uses for its
 *  own roster. */
function wRosterTable(
  heading: string,
  head: string[],
  rows: string[][],
  widths: number[]
): (Paragraph | Table)[] {
  return [
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [new TextRun({ text: heading, bold: true, size: 15 })]
    }),
    new Table({
      width: { size: twips(W_CONTENT_WIDTH), type: WidthType.DXA },
      columnWidths: widths.map(twips),
      layout: TableLayoutType.FIXED,
      borders: W_GRID_BORDERS,
      rows: [
        new TableRow({
          children: head.map((h, i) => wGridCell(h, widths[i], true, true))
        }),
        ...rows.map(
          (cells) =>
            new TableRow({
              children: cells.map((c, i) => wGridCell(c, widths[i], false, i === 0))
            })
        )
      ]
    })
  ]
}

// Confined to `width` — the right column of the footer (see wFooterRow), matching
// IccgFeeBox.tsx's own column in the on-screen .paper-footer-grid exactly, including Processed
// By's signature living HERE (the box's own final element) rather than grouped with
// Submitted/Noted/Approved By on the left (see wSignatureStack). Total now shows the combined
// headcount alongside the amount, and AR No. pairs with its own Date — both matching the
// printed form's filled-in right side.
function wFeeBox(data: IccgRegistrationExportData, width: number): (Paragraph | Table)[] {
  const { fee } = data
  const feeRow = (label: string, count: number, amount: number): Table =>
    wInfoRow([label, String(count)], ['₱', peso(amount)], [100, 32, 20, width - 152], width)
  return [
    new Paragraph({
      spacing: { before: 140, after: 60 },
      children: [new TextRun({ text: 'CGS REGISTRATION FEE', bold: true, size: 15 })]
    }),
    feeRow('No. of Girls:', data.girls.length, fee.amountGirls),
    feeRow('No. of Adult:', data.adults.length, fee.amountAdults),
    new Paragraph({
      spacing: { before: 40, after: 40 },
      children: [
        new TextRun({
          text: `Total:   ${data.girls.length + data.adults.length}   `,
          bold: true,
          size: 15
        }),
        new TextRun({ text: `₱ ${peso(fee.total)}`, bold: true, size: 15, underline: {} })
      ]
    }),
    wInfoRow(
      ['AR No.', fee.arNo ?? ''],
      ['Date', fee.arDate ? formatDate(fee.arDate) : ''],
      [32, width - 32 - 22 - 60, 22, 60],
      width
    ),
    wInfoRow(
      ['Date Deposited', fee.dateOfDeposit ? formatDate(fee.dateOfDeposit) : ''],
      ['DCCR No.', fee.dccrNo ?? ''],
      [70, width - 70 - 46 - 75, 46, 75],
      width
    ),
    ...wSignatureBlock(
      {
        label: 'PROCESSED BY:',
        name: data.processedByName ?? '',
        role: 'GSP Council Registration Processor',
        date: data.processedByDate
      },
      width
    )
  ]
}

/** The footer's left/right split — the left cell holds the Submitted/Noted/Approved By
 *  signature stack, the right cell holds the Fee box (which ends with its own Processed By
 *  signature) — matching buildIccgRegistrationPdfDoc's identical side-by-side PDF layout. */
function wFooterRow(data: IccgRegistrationExportData): Table {
  const half = W_CONTENT_WIDTH / 2 - 10
  return new Table({
    width: { size: twips(W_CONTENT_WIDTH), type: WidthType.DXA },
    columnWidths: [half, 20, half].map(twips),
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: twips(half), type: WidthType.DXA },
            borders: W_NO_BORDERS,
            children: wSignatureStack(leftSignatures(data), half)
          }),
          new TableCell({
            width: { size: twips(20), type: WidthType.DXA },
            borders: W_NO_BORDERS,
            children: [new Paragraph({})]
          }),
          new TableCell({
            width: { size: twips(half), type: WidthType.DXA },
            borders: W_NO_BORDERS,
            children: wFeeBox(data, half)
          })
        ]
      })
    ]
  })
}

export async function exportIccgRegistrationDocx(data: IccgRegistrationExportData) {
  const logo = await getReportLogoDataUrl()
  const girlsWidths = [26, 280, 70, W_CONTENT_WIDTH - 26 - 280 - 70]
  const adultsWidths = [26, 320, W_CONTENT_WIDTH - 26 - 320]

  const children: (Paragraph | Table)[] = [
    wLogoAndTitle(logo, data),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 140, after: 40 },
      children: [new TextRun({ text: 'CATHOLIC GUIDING SECTION', bold: true, size: 22 })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [new TextRun({ text: 'MEMBERSHIP REGISTRATION FORM', bold: true, size: 22 })]
    }),
    ...wInfoGrid(data),
    ...wRosterTable(
      'CGS Registered Girl Members',
      ['#', 'Name (Last Name, First Name, M.I.)', 'Grade/Year', 'e-mail address'],
      data.girls.map((g, i) => [String(i + 1), g.fullName, g.gradeYear ?? '', g.email ?? '']),
      girlsWidths
    ),
    ...wRosterTable(
      'CGS Registered Adult Members (at least 2)',
      ['#', 'Name (Last Name, First Name, M.I.)', 'e-mail address'],
      data.adults.map((a, i) => [String(i + 1), a.fullName, a.email ?? '']),
      adultsWidths
    ),
    new Paragraph({ spacing: { before: 160 }, children: [] }),
    wFooterRow(data)
  ]

  // Narrower than Word's own 1in default — the 40-row girls table needs the room, same margin
  // oavfExport.ts's own saveDocx call uses.
  await saveDocx(children, `${filenameFor(data)}.docx`, false, {
    top: 620,
    right: 620,
    bottom: 620,
    left: 620
  })
}
