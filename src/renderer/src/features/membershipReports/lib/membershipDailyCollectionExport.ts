import type { jsPDF } from 'jspdf'
import autoTable, { type CellDef, type CellInput, type RowInput } from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  LineRuleType,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  UnderlineType,
  VerticalAlign,
  VerticalMergeType,
  WidthType
} from 'docx'
import ExcelJS from 'exceljs'
import { orgHeader } from '@/shared/data/signatories.data'
import { formatAmount } from '@/shared/lib/utils'
import { createPdf, ensurePesoFont, PESO, savePdf } from '@/shared/lib/pdfExport'
import { pageBreak, saveDocx } from '@/shared/lib/docxExport'
import {
  PERSON_TAG_COLUMNS,
  MEMBERSHIP_REPORT_PAGE_SIZE,
  type PersonTag
} from '../types/membershipDailyCollection.types'

/** One printable line of the Daily Cash Collection Report — an auto/manual
 *  MembershipCollectionRow already merged with its (optional) deposit/remarks override and
 *  formatted for display, see useMembershipDailyCollectionReport.ts's `reportData()`. */
export interface MembershipCollectionExportRow {
  payor: string
  troopNo: string
  district: string
  regFormNo: string
  rorDate: string
  rorNo: string
  amount: number
  counts: Partial<Record<PersonTag, number>>
  totalDeposited: number
  dateDeposited: string
  remarks: string
}

export interface MembershipDailyCollectionData {
  dateLabel: string
  /** The physical booklet page's own "N°" control number — blank on an unused page. */
  controlNo: string
  /** The booklet's own print-run year ("Series 2022" on the physical form). */
  series: string
  preparedBy: string
  approvedByName: string
  notedByName: string
  /** One entry per physical "sheet" (at most MEMBERSHIP_REPORT_PAGE_SIZE rows each) — see
   *  useMembershipDailyCollectionReport.ts's `pages`. N°/Series/Date/the three signatory names
   *  stay the same single value across every page (still one report record per day); each
   *  page's own row numbering and totals are computed fresh from just that page's rows. */
  pages: MembershipCollectionExportRow[][]
  bankBranchCode: string
  remarks: string
}

// ───────────────────────── Shared sheet layout ─────────────────────────
// Every format here — PDF (which the View button previews), Word, and Excel — prints the same
// paper-form replica MembershipReports.tsx renders on screen: no logo; N°/Series top-left and
// "National Copy" top-right beside the letterhead; the 3-row grouped header; ₱ amounts and "—"
// for anything empty; a TOTALS row whose label sits in the R.O.R. No. column; the blank ruled
// row carrying the double dashed grand-total rule; then Prepared/Approved/Noted By beside the
// day's cash summary as that same grid's last five rows.

const PERSON_TAGS: PersonTag[] = PERSON_TAG_COLUMNS.map((c) => c.key)
const ADULT_TAG_COUNT = PERSON_TAG_COLUMNS.filter((c) => c.group === 'adult').length
const GIRL_TAG_COUNT = PERSON_TAGS.length - ADULT_TAG_COUNT

const LEADING_HEAD = [
  'PAYOR',
  'TROOP NO.',
  'DISTRICT',
  'REG. FORM NO.',
  'R.O.R. DATE',
  'R.O.R. NO.',
  'AMOUNT'
]
const TRAILING_HEAD = [
  'TOTAL AMOUNT COLLECTED',
  'TOTAL AMOUNT DEPOSITED',
  'DATE DEPOSITED',
  'REMARKS'
]
const COLUMN_COUNT = LEADING_HEAD.length + PERSON_TAGS.length + TRAILING_HEAD.length
const ROR_NO_COL = LEADING_HEAD.length - 2
const AMOUNT_COL = LEADING_HEAD.length - 1
const FIRST_TAG_COL = LEADING_HEAD.length
const COLLECTED_COL = FIRST_TAG_COL + PERSON_TAGS.length
const REMARKS_COL = COLUMN_COUNT - 1
/** Amount through Date Deposited — what the blank row's double dashed rule spans. */
const DASHED_RULE_SPAN = REMARKS_COL - AMOUNT_COL
/** Every column through the last person-tag column — the on-screen signature cell's span. */
const SIGNATURE_SPAN = COLLECTED_COL
/** Total Amount Collected through Date Deposited — each summary row's label (its value sits
 *  under Remarks). */
const SUMMARY_LABEL_SPAN = REMARKS_COL - COLLECTED_COL
const FORM_TITLE = 'DAILY CASH COLLECTION REPORT'

const sum = (values: number[]): number => values.reduce((s, v) => s + v, 0)

/** The same "—" the on-screen sheet shows for an empty read-only cell. */
function orDash(value: string): string {
  return value || '—'
}

function countText(count: number | undefined): string {
  return count ? String(count) : '—'
}

function pageIndicator(pageIndex: number, pageCount: number): string {
  return `Page ${pageIndex + 1} of ${pageCount}`
}

const NBSP = ' '

/** A fill-in blank for formats that can only underline text rather than draw a fixed-width
 *  line (Word, Excel) — `value` centered between underlined non-breaking spaces, which both
 *  keep underlined even at a run's very edges, unlike regular spaces. `width` is roughly how
 *  many spaces wide the blank runs when empty; typed text eats into it ~2.4 spaces a letter. */
function underlinedBlank(value: string, width: number): string {
  const pad = Math.max(2, Math.round((width - value.length * 2.4) / 2))
  return NBSP.repeat(pad) + value + NBSP.repeat(pad)
}

function filenameBase(data: MembershipDailyCollectionData): string {
  return `Membership_Daily_Cash_Collection_${data.dateLabel.replace(/[^0-9a-z]/gi, '_')}`
}

function pageSheetName(index: number, total: number): string {
  return total > 1 ? `Page ${index + 1}` : 'Daily Cash Collection'
}

function totalsOf(rows: MembershipCollectionExportRow[]) {
  const counts: Partial<Record<PersonTag, number>> = {}
  let amount = 0
  let deposited = 0
  for (const r of rows) {
    amount += r.amount
    deposited += r.totalDeposited
    for (const tag of PERSON_TAGS) {
      if (r.counts[tag]) counts[tag] = (counts[tag] ?? 0) + (r.counts[tag] ?? 0)
    }
  }
  return { counts, amount, deposited }
}

/** Prepared By (Registration Processor/Cashier) / Approved By (Council Executive) / Noted By
 *  (Membership-Finance Division) — matches the paper form's own three-signature footer,
 *  distinct from Accounting's own two-tier Prepared/Certified + Verified Correct block. All
 *  three are blank until someone actually types a name in on the report itself (see
 *  MembershipDailyCollectionReport.preparedBy/approvedByName/notedByName) — same "nobody's
 *  confirmed this yet" treatment, not a hardcoded officer name assumed in advance. The same
 *  three names repeat on every page of a multi-page day (see MembershipDailyCollectionData's
 *  own doc comment). */
function reportSignatories(data: MembershipDailyCollectionData) {
  return [
    {
      label: 'Prepared By:',
      name: data.preparedBy.toUpperCase(),
      role: 'Registration Processor / Cashier'
    },
    { label: 'Approved By:', name: data.approvedByName.toUpperCase(), role: 'Council Executive' },
    {
      label: 'Noted By:',
      name: data.notedByName.toUpperCase(),
      role: 'Membership / Finance Division'
    }
  ]
}

interface SummaryLine {
  label: string
  /** A number prints as a bold ₱ amount; a string (Bank Branch Code/Remarks) as typed. */
  value: number | string
  bold?: boolean
}

// Cash totals come from THIS page's own rows (totalsOf(pageRows)) — bankBranchCode/remarks stay
// the single shared value across every page of the day (see MembershipDailyCollectionData).
function summaryLines(
  pageRows: MembershipCollectionExportRow[],
  data: MembershipDailyCollectionData
): SummaryLine[] {
  const t = totalsOf(pageRows)
  return [
    { label: 'Total Cash Collection for the Day', value: t.amount },
    { label: 'Less Total Deposit for the Day', value: t.deposited },
    { label: '(Under) Over Deposit', value: t.amount - t.deposited, bold: true },
    { label: 'Bank Branch Code', value: data.bankBranchCode },
    { label: 'Remarks', value: data.remarks }
  ]
}

// ───────────────────────── Excel ─────────────────────────

const XL_FONT = 'Arial'
const XL_INK = 'FF12122A'
const XL_MUTED = 'FF6B7280'
const XL_HEAD_FILL = 'FFF2F2F6'
/** Negative as ₱-1.00 (not Excel's default -₱1.00) — same as the on-screen/PDF/Word figures. */
const XL_PESO_FORMAT = '"₱"#,##0.00;[Red]"₱"-#,##0.00'
const XL_THIN = { style: 'thin' as const, color: { argb: XL_INK } }
/** Character widths, same column order as the on-screen table. */
const XL_COLUMN_WIDTHS = [26, 8, 11, 10, 12, 8, 12, ...PERSON_TAGS.map(() => 5), 13, 13, 12, 18]

interface XlStyle {
  bold?: boolean
  size?: number
  color?: string
  underline?: boolean
  align?: 'left' | 'center' | 'right' | 'fill'
  wrap?: boolean
  numFmt?: string
}

const XL_MONEY: XlStyle = { bold: true, align: 'center', numFmt: XL_PESO_FORMAT }

function xlFont(style: XlStyle = {}): Partial<ExcelJS.Font> {
  return {
    name: XL_FONT,
    size: style.size ?? 9,
    bold: style.bold,
    underline: style.underline,
    color: { argb: style.color ?? XL_INK }
  }
}

/** Writes one (optionally merged) cell — `span`/`rowSpan` merge rightward/downward from it. */
function xlPut(
  sheet: ExcelJS.Worksheet,
  row: number,
  col: number,
  value: ExcelJS.CellValue,
  style: XlStyle = {},
  span = 1,
  rowSpan = 1
): void {
  if (span > 1 || rowSpan > 1) sheet.mergeCells(row, col, row + rowSpan - 1, col + span - 1)
  const cell = sheet.getCell(row, col)
  cell.value = value
  cell.font = xlFont(style)
  cell.alignment = { horizontal: style.align ?? 'left', vertical: 'middle', wrapText: style.wrap }
  if (style.numFmt) cell.numFmt = style.numFmt
}

// ExcelJS needs the border set on every cell of a merged range for the box to render, not just
// the anchor cell — both helpers below walk every cell in their range.
function xlGrid(
  sheet: ExcelJS.Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  headFill = false
): void {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const cell = sheet.getCell(r, c)
      cell.border = { top: XL_THIN, left: XL_THIN, bottom: XL_THIN, right: XL_THIN }
      if (headFill)
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XL_HEAD_FILL } }
    }
  }
}

/** One box around the whole range with no lines inside — the on-screen signature block is a
 *  single merged cell, not a grid. */
function xlOutline(sheet: ExcelJS.Worksheet, r1: number, c1: number, r2: number, c2: number): void {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      sheet.getCell(r, c).border = {
        ...(r === r1 ? { top: XL_THIN } : {}),
        ...(r === r2 ? { bottom: XL_THIN } : {}),
        ...(c === c1 ? { left: XL_THIN } : {}),
        ...(c === c2 ? { right: XL_THIN } : {})
      }
    }
  }
}

/** Splits `widths` into `parts` contiguous column runs of roughly equal total width — Excel's
 *  stand-in for the on-screen signature block's three equal flex columns, since a spreadsheet
 *  can only merge whole columns. Returns each run's [first, last] column index. */
function splitColumnsEvenly(widths: number[], parts: number): [number, number][] {
  const total = sum(widths)
  const runs: [number, number][] = []
  let start = 0
  let running = 0
  for (let i = 0; i < widths.length && runs.length < parts - 1; i++) {
    running += widths[i]
    if (running >= (total * (runs.length + 1)) / parts) {
      runs.push([start, i])
      start = i + 1
    }
  }
  runs.push([start, widths.length - 1])
  return runs
}

function buildPageWorksheet(
  wb: ExcelJS.Workbook,
  pageRows: MembershipCollectionExportRow[],
  data: MembershipDailyCollectionData,
  pageIndex: number
): void {
  const pageCount = data.pages.length
  const sheet = wb.addWorksheet(pageSheetName(pageIndex, pageCount), {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true
    }
  })
  // Column A is a narrow left margin — the form itself starts at column B.
  const at = (formCol: number) => formCol + 2
  const firstCol = at(0)
  const lastCol = at(COLUMN_COUNT - 1)
  sheet.columns = [{ width: 2 }, ...XL_COLUMN_WIDTHS.map((width) => ({ width }))]
  const t = totalsOf(pageRows)

  let r = 1
  if (pageCount > 1) {
    xlPut(
      sheet,
      r,
      firstCol,
      pageIndicator(pageIndex, pageCount),
      { bold: true, size: 8, color: XL_MUTED, align: 'center' },
      COLUMN_COUNT
    )
    r++
  }

  // Letterhead — N°/Series and "National Copy" take the two outermost columns on each side,
  // beside the org lines centered over everything between them (the on-screen sheet's own
  // corner-label placement).
  const middleCol = at(2)
  const middleSpan = COLUMN_COUNT - 4
  xlPut(
    sheet,
    r,
    firstCol,
    {
      richText: [
        { text: 'N° ', font: xlFont() },
        { text: underlinedBlank(data.controlNo, 22), font: xlFont({ underline: true }) }
      ]
    },
    {},
    2
  )
  xlPut(
    sheet,
    r,
    middleCol,
    orgHeader.orgName,
    { bold: true, size: 14, align: 'center' },
    middleSpan
  )
  xlPut(sheet, r, at(COLUMN_COUNT - 2), 'National Copy', { align: 'right' }, 2)
  sheet.getRow(r).height = 20
  r++
  xlPut(
    sheet,
    r,
    firstCol,
    {
      richText: [
        { text: 'Series ', font: xlFont() },
        { text: underlinedBlank(data.series, 16), font: xlFont({ underline: true }) }
      ]
    },
    {},
    2
  )
  xlPut(sheet, r, middleCol, FORM_TITLE, { bold: true, size: 12, align: 'center' }, middleSpan)
  sheet.getRow(r).height = 17
  r++
  xlPut(
    sheet,
    r,
    middleCol,
    orgHeader.region,
    { size: 10, underline: true, align: 'center' },
    middleSpan
  )
  r++
  xlPut(
    sheet,
    r,
    middleCol,
    orgHeader.council,
    { size: 10, underline: true, align: 'center' },
    middleSpan
  )
  r++
  xlPut(
    sheet,
    r,
    middleCol,
    {
      richText: [
        { text: 'Date  ', font: xlFont({ bold: true, size: 10 }) },
        { text: underlinedBlank(data.dateLabel, 44), font: xlFont({ size: 10, underline: true }) }
      ]
    },
    { align: 'center' },
    middleSpan
  )
  r += 2

  // Header — same three rows/merges as the on-screen <thead>.
  const head: XlStyle = { bold: true, size: 8, align: 'center', wrap: true }
  LEADING_HEAD.forEach((label, i) => xlPut(sheet, r, at(i), label, head, 1, 3))
  xlPut(sheet, r, at(FIRST_TAG_COL), 'NUMBER OF PERSONS REGISTERING', head, PERSON_TAGS.length)
  xlPut(sheet, r + 1, at(FIRST_TAG_COL), 'ADULT MEMBERS', head, ADULT_TAG_COUNT)
  xlPut(
    sheet,
    r + 1,
    at(FIRST_TAG_COL + ADULT_TAG_COUNT),
    'YOUNG GIRL SCOUTS',
    head,
    GIRL_TAG_COUNT
  )
  PERSON_TAGS.forEach((tag, i) => xlPut(sheet, r + 2, at(FIRST_TAG_COL + i), tag, head))
  TRAILING_HEAD.forEach((label, i) => xlPut(sheet, r, at(COLLECTED_COL + i), label, head, 1, 3))
  xlGrid(sheet, r, firstCol, r + 2, lastCol, true)
  r += 3

  const bodyTop = r
  pageRows.forEach((row, i) => {
    // Row number (muted) then payor, same as the on-screen Payor cell — wrapped, like the PDF
    // and Word exports, instead of a long name getting cut off at the column edge.
    xlPut(
      sheet,
      r,
      at(0),
      {
        richText: [
          { text: `${i + 1}  `, font: xlFont({ size: 8, color: XL_MUTED }) },
          { text: row.payor, font: xlFont() }
        ]
      },
      { wrap: true }
    )
    ;[row.troopNo, row.district, row.regFormNo, row.rorDate, row.rorNo].forEach((value, j) =>
      xlPut(sheet, r, at(1 + j), orDash(value))
    )
    xlPut(sheet, r, at(AMOUNT_COL), row.amount, XL_MONEY)
    PERSON_TAGS.forEach((tag, j) =>
      xlPut(sheet, r, at(FIRST_TAG_COL + j), row.counts[tag] || '—', { align: 'center' })
    )
    xlPut(sheet, r, at(COLLECTED_COL), row.amount, XL_MONEY)
    if (row.totalDeposited) xlPut(sheet, r, at(COLLECTED_COL + 1), row.totalDeposited, XL_MONEY)
    else xlPut(sheet, r, at(COLLECTED_COL + 1), '—', { bold: true, align: 'center' })
    xlPut(sheet, r, at(COLLECTED_COL + 2), row.dateDeposited)
    xlPut(sheet, r, at(REMARKS_COL), row.remarks, { wrap: true })
    r++
  })

  // The physical booklet page prints all 20 numbered lines whether or not they're filled in —
  // these just continue the numbering with every other cell left blank, matching that
  // pre-printed grid instead of stopping short at the last real entry.
  for (let i = pageRows.length; i < MEMBERSHIP_REPORT_PAGE_SIZE; i++) {
    xlPut(sheet, r, at(0), String(i + 1), { size: 8, color: XL_MUTED })
    r++
  }

  xlPut(sheet, r, at(ROR_NO_COL), 'TOTALS', { bold: true, align: 'center' })
  xlPut(sheet, r, at(AMOUNT_COL), t.amount, XL_MONEY)
  PERSON_TAGS.forEach((tag, j) =>
    xlPut(sheet, r, at(FIRST_TAG_COL + j), t.counts[tag] || '—', { bold: true, align: 'center' })
  )
  xlPut(sheet, r, at(COLLECTED_COL), t.amount, XL_MONEY)
  xlPut(sheet, r, at(COLLECTED_COL + 1), t.deposited, XL_MONEY)
  r++

  // Blank ruled row — "=" repeated edge to edge by Excel's Fill alignment, the closest a
  // spreadsheet cell gets to the on-screen double dashed rule across Amount..Date Deposited.
  xlPut(sheet, r, at(AMOUNT_COL), '=', { align: 'fill' }, DASHED_RULE_SPAN)
  xlGrid(sheet, bodyTop, firstCol, r, lastCol)
  r++

  // Footer — Prepared/Approved/Noted By (label, pen gap, NAME on its line, role) beside the
  // day's cash summary, one summary line per row.
  const summary = summaryLines(pageRows, data)
  const signatories = reportSignatories(data)
  const blocks = splitColumnsEvenly(XL_COLUMN_WIDTHS.slice(0, SIGNATURE_SPAN), signatories.length)
  // Outlined BEFORE the merges below — ExcelJS hands every cell of a merged range the first
  // cell's style object (cell.merge), so per-cell edges set afterwards would just overwrite each
  // other; set first, each merge keeps its first cell's edges (left on the leftmost block, top
  // on the label row).
  xlOutline(sheet, r, firstCol, r + summary.length - 1, at(SIGNATURE_SPAN - 1))
  signatories.forEach((s, i) => {
    const [from, to] = blocks[i]
    const span = to - from + 1
    const blockWidth = sum(XL_COLUMN_WIDTHS.slice(from, to + 1))
    xlPut(sheet, r, at(from), s.label, { bold: true, align: 'center' }, span)
    xlPut(
      sheet,
      r + 2,
      at(from),
      {
        richText: [
          {
            text: underlinedBlank(s.name, blockWidth * 2),
            font: xlFont({ bold: true, underline: true })
          }
        ]
      },
      { align: 'center' },
      span
    )
    xlPut(sheet, r + 3, at(from), s.role, { size: 8, align: 'center' }, span)
  })
  summary.forEach((line, i) => {
    xlPut(sheet, r + i, at(COLLECTED_COL), line.label, { bold: line.bold }, SUMMARY_LABEL_SPAN)
    if (typeof line.value === 'number') xlPut(sheet, r + i, at(REMARKS_COL), line.value, XL_MONEY)
    else xlPut(sheet, r + i, at(REMARKS_COL), line.value, { align: 'center' })
  })
  xlGrid(sheet, r, at(COLLECTED_COL), r + summary.length - 1, lastCol)
}

function downloadWorkbook(wb: ExcelJS.Workbook, filename: string): void {
  wb.xlsx.writeBuffer().then((buffer) => {
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  })
}

export async function exportMembershipDailyCollectionExcel(
  data: MembershipDailyCollectionData
): Promise<void> {
  const wb = new ExcelJS.Workbook()
  data.pages.forEach((pageRows, i) => buildPageWorksheet(wb, pageRows, data, i))
  downloadWorkbook(wb, `${filenameBase(data)}.xlsx`)
}

// ───────────────────────── PDF (also the View preview) ─────────────────────────

type Rgb = [number, number, number]
const PDF_INK: Rgb = [18, 18, 42]
const PDF_MUTED: Rgb = [107, 114, 128]
const PDF_HEAD_FILL: Rgb = [242, 242, 246]
const PDF_MARGIN = 30
/** Landscape A4's printable width (842pt less both margins). */
const PDF_TABLE_WIDTH = 782
const PDF_CELL_PADDING = { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 }
const TAG_COLUMN_WIDTH = 16
const LEADING_WIDTHS_AFTER_PAYOR = [32, 44, 40, 46, 36, 46]
const TRAILING_WIDTHS = [52, 52, 46, 60]
/** Column widths in PDF points, same order as the on-screen table — Payor takes whatever's left,
 *  so another person-tag column narrows Payor instead of pushing the table off the page. Word
 *  scales these same proportions to its own page width (DOCX_COLUMN_WIDTHS). */
const COLUMN_WIDTHS = [
  PDF_TABLE_WIDTH -
    sum(LEADING_WIDTHS_AFTER_PAYOR) -
    TAG_COLUMN_WIDTH * PERSON_TAGS.length -
    sum(TRAILING_WIDTHS),
  ...LEADING_WIDTHS_AFTER_PAYOR,
  ...PERSON_TAGS.map(() => TAG_COLUMN_WIDTH),
  ...TRAILING_WIDTHS
]

/** A label followed by a fixed-width underline blank with `value` centered on it. */
function pdfBlank(
  doc: jsPDF,
  label: string,
  value: string,
  x: number,
  y: number,
  width: number
): void {
  doc.text(label, x, y)
  const start = x + doc.getTextWidth(label) + 3
  doc.line(start, y + 1.5, start + width, y + 1.5)
  if (value) doc.text(value, start + width / 2, y, { align: 'center' })
}

function pdfUnderlinedCenter(doc: jsPDF, text: string, centerX: number, y: number): void {
  doc.text(text, centerX, y, { align: 'center' })
  const width = doc.getTextWidth(text)
  doc.line(centerX - width / 2, y + 1.2, centerX + width / 2, y + 1.2)
}

/** Draws the letterhead and returns the Y the table starts at. */
function drawPdfLetterhead(
  doc: jsPDF,
  data: MembershipDailyCollectionData,
  font: string,
  pageIndex: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth()
  const mid = pageWidth / 2
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.5)

  if (data.pages.length > 1) {
    doc.setFont(font, 'bold')
    doc.setFontSize(7)
    doc.setTextColor(...PDF_MUTED)
    doc.text(pageIndicator(pageIndex, data.pages.length), mid, 20, { align: 'center' })
  }
  doc.setTextColor(...PDF_INK)

  doc.setFont(font, 'normal')
  doc.setFontSize(7)
  pdfBlank(doc, 'N°', data.controlNo, PDF_MARGIN, 34, 50)
  pdfBlank(doc, 'Series', data.series, PDF_MARGIN, 45, 36)
  doc.text('National Copy', pageWidth - PDF_MARGIN, 34, { align: 'right' })

  doc.setFont(font, 'bold')
  doc.setFontSize(11)
  doc.text(orgHeader.orgName, mid, 38, { align: 'center' })
  doc.setFontSize(9.5)
  doc.text(FORM_TITLE, mid, 51, { align: 'center' })
  doc.setFont(font, 'normal')
  doc.setFontSize(7.5)
  pdfUnderlinedCenter(doc, orgHeader.region, mid, 61)
  pdfUnderlinedCenter(doc, orgHeader.council, mid, 70.5)

  // "Date" then a blank with the date centered on it, the pair centered as one unit.
  const dateY = 84
  const blankWidth = 110
  doc.setFont(font, 'bold')
  const labelWidth = doc.getTextWidth('Date')
  const labelX = mid - (labelWidth + 6 + blankWidth) / 2
  doc.text('Date', labelX, dateY)
  const blankX = labelX + labelWidth + 6
  doc.line(blankX, dateY + 1.5, blankX + blankWidth, dateY + 1.5)
  doc.setFont(font, 'normal')
  doc.text(data.dateLabel, blankX + blankWidth / 2, dateY, { align: 'center' })
  return dateY + 9
}

/** The three signatories inside the footer's merged cell — label, pen gap, NAME sitting on its
 *  line, role under it — each in its own equal third, like the on-screen flex columns. */
function drawPdfSignatures(
  doc: jsPDF,
  data: MembershipDailyCollectionData,
  font: string,
  box: { x: number; y: number; width: number }
): void {
  const signatories = reportSignatories(data)
  const columnWidth = box.width / signatories.length
  doc.setTextColor(...PDF_INK)
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.5)
  signatories.forEach((s, i) => {
    const left = box.x + columnWidth * i + 6
    const right = box.x + columnWidth * (i + 1) - 6
    const mid = (left + right) / 2
    const lineY = box.y + 31
    doc.setFont(font, 'bold')
    doc.setFontSize(7)
    doc.text(s.label, mid, box.y + 9, { align: 'center' })
    doc.setFontSize(7.5)
    if (s.name) doc.text(s.name, mid, lineY - 2.5, { align: 'center' })
    doc.line(left, lineY, right, lineY)
    doc.setFont(font, 'normal')
    doc.setFontSize(6.5)
    doc.text(s.role, mid, lineY + 7.5, { align: 'center' })
  })
}

function drawPdfSheet(
  doc: jsPDF,
  pageRows: MembershipCollectionExportRow[],
  data: MembershipDailyCollectionData,
  font: string,
  money: (n: number) => string,
  startY: number
): void {
  const t = totalsOf(pageRows)
  const summary = summaryLines(pageRows, data)
  const centered = { halign: 'center' } as const
  const boldCentered = { halign: 'center', fontStyle: 'bold' } as const
  const blankRowCount = MEMBERSHIP_REPORT_PAGE_SIZE - pageRows.length
  const dashedRuleRow = MEMBERSHIP_REPORT_PAGE_SIZE + 1
  const footerRow = MEMBERSHIP_REPORT_PAGE_SIZE + 2

  const head: RowInput[] = [
    [
      ...LEADING_HEAD.map((content): CellDef => ({ content, rowSpan: 3 })),
      { content: 'NUMBER OF PERSONS REGISTERING', colSpan: PERSON_TAGS.length },
      ...TRAILING_HEAD.map((content): CellDef => ({ content, rowSpan: 3 }))
    ],
    [
      { content: 'ADULT MEMBERS', colSpan: ADULT_TAG_COUNT },
      { content: 'YOUNG GIRL SCOUTS', colSpan: GIRL_TAG_COUNT }
    ],
    PERSON_TAGS.map(
      (content): CellDef => ({
        content,
        styles: { cellPadding: { ...PDF_CELL_PADDING, left: 0.5, right: 0.5 } }
      })
    )
  ]

  const body: RowInput[] = [
    ...pageRows.map((r): CellInput[] => [
      // Left room for the row's own 1-20 number, drawn muted by didDrawCell below.
      { content: r.payor, styles: { cellPadding: { ...PDF_CELL_PADDING, left: 13 } } },
      orDash(r.troopNo),
      orDash(r.district),
      orDash(r.regFormNo),
      orDash(r.rorDate),
      orDash(r.rorNo),
      { content: money(r.amount), styles: boldCentered },
      ...PERSON_TAGS.map(
        (tag): CellDef => ({ content: countText(r.counts[tag]), styles: centered })
      ),
      { content: money(r.amount), styles: boldCentered },
      { content: r.totalDeposited ? money(r.totalDeposited) : '—', styles: boldCentered },
      r.dateDeposited,
      r.remarks
    ]),
    // The physical booklet page prints all 20 numbered lines whether or not they're filled in —
    // these continue the numbering (drawn muted by didDrawCell below) with every other cell left
    // blank, matching that pre-printed grid instead of stopping short at the last real entry.
    ...Array.from({ length: blankRowCount }, (): CellInput[] =>
      Array.from({ length: COLUMN_COUNT }, () => '')
    ),
    [
      ...Array.from({ length: ROR_NO_COL }, () => ''),
      { content: 'TOTALS', styles: boldCentered },
      { content: money(t.amount), styles: boldCentered },
      ...PERSON_TAGS.map(
        (tag): CellDef => ({ content: countText(t.counts[tag]), styles: boldCentered })
      ),
      { content: money(t.amount), styles: boldCentered },
      { content: money(t.deposited), styles: boldCentered },
      '',
      ''
    ],
    [
      ...Array.from({ length: AMOUNT_COL }, () => ''),
      { content: '', colSpan: DASHED_RULE_SPAN },
      ''
    ],
    ...summary.map((line, i): CellInput[] => [
      ...(i === 0 ? [{ content: '', colSpan: SIGNATURE_SPAN, rowSpan: summary.length }] : []),
      {
        content: line.label,
        colSpan: SUMMARY_LABEL_SPAN,
        styles: { fontStyle: line.bold ? 'bold' : 'normal' }
      },
      typeof line.value === 'number'
        ? { content: money(line.value), styles: boldCentered }
        : { content: line.value, styles: centered }
    ])
  ]

  autoTable(doc, {
    startY,
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    theme: 'grid',
    head,
    body,
    rowPageBreak: 'avoid',
    styles: {
      font,
      fontSize: 7,
      textColor: PDF_INK,
      lineColor: PDF_INK,
      lineWidth: 0.5,
      cellPadding: PDF_CELL_PADDING,
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: {
      fontStyle: 'bold',
      fontSize: 6.5,
      fillColor: PDF_HEAD_FILL,
      textColor: PDF_INK,
      halign: 'center'
    },
    columnStyles: Object.fromEntries(COLUMN_WIDTHS.map((cellWidth, i) => [i, { cellWidth }])),
    didDrawCell: ({ section, row, column, cell }) => {
      if (section !== 'body') return
      if (row.index < MEMBERSHIP_REPORT_PAGE_SIZE && column.index === 0) {
        doc.setFont(font, 'normal')
        doc.setFontSize(6)
        doc.setTextColor(...PDF_MUTED)
        doc.text(String(row.index + 1), cell.x + 2.5, cell.y + cell.height / 2, {
          baseline: 'middle'
        })
        doc.setTextColor(...PDF_INK)
      } else if (row.index === dashedRuleRow && column.index === AMOUNT_COL) {
        const midY = cell.y + cell.height / 2
        doc.setDrawColor(...PDF_INK)
        doc.setLineWidth(0.5)
        doc.setLineDashPattern([3, 2], 0)
        for (const offset of [-1.3, 1.3]) {
          doc.line(cell.x + 2.5, midY + offset, cell.x + cell.width - 2.5, midY + offset)
        }
        doc.setLineDashPattern([], 0)
      } else if (row.index === footerRow && column.index === 0) {
        drawPdfSignatures(doc, data, font, cell)
      }
    }
  })
}

export async function buildMembershipDailyCollectionPdfDoc(data: MembershipDailyCollectionData) {
  const doc = createPdf('landscape')
  // The whole sheet in the embedded Noto Sans (see ensurePesoFont) so ₱ amounts render in the
  // same face as every other cell — helvetica with a literal "P" only if it fails to load.
  const pesoFont = await ensurePesoFont(doc)
  const font = pesoFont ?? 'helvetica'
  const money = (n: number) => `${pesoFont ? PESO : 'P'}${formatAmount(n)}`

  // Each page is a complete standalone sheet (own letterhead, own table+Totals, own signature
  // footer) — a day whose entries pass the booklet's 20-row-per-page limit renders as that many
  // separate physical pages, matching a real second (third, …) sheet pulled from the booklet.
  data.pages.forEach((pageRows, i) => {
    if (i > 0) doc.addPage('a4', 'landscape')
    const startY = drawPdfLetterhead(doc, data, font, i)
    drawPdfSheet(doc, pageRows, data, font, money, startY)
  })
  return doc
}

export async function exportMembershipDailyCollectionPdf(
  data: MembershipDailyCollectionData
): Promise<void> {
  const doc = await buildMembershipDailyCollectionPdfDoc(data)
  savePdf(doc, `${filenameBase(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────

const DOCX_FONT = 'Arial'
const DOCX_INK = '12122A'
const DOCX_MUTED = '6B7280'
const DOCX_HEAD_FILL = 'F2F2F6'
/** Half an inch — this form's 25 columns need more of landscape A4's width than Word's default
 *  1in margins leave. */
const DOCX_PAGE_MARGIN = 720
/** Landscape A4 (16838 twips wide) less both margins. */
const DOCX_TABLE_WIDTH = 16838 - DOCX_PAGE_MARGIN * 2
const DOCX_COLUMN_WIDTHS = (() => {
  const widths = COLUMN_WIDTHS.map((w) => Math.floor((w / PDF_TABLE_WIDTH) * DOCX_TABLE_WIDTH))
  widths[0] += DOCX_TABLE_WIDTH - sum(widths)
  return widths
})()
const DOCX_TIGHT = { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO } as const
const DOCX_NO_LINE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const DOCX_NO_BORDERS = {
  top: DOCX_NO_LINE,
  bottom: DOCX_NO_LINE,
  left: DOCX_NO_LINE,
  right: DOCX_NO_LINE,
  insideHorizontal: DOCX_NO_LINE,
  insideVertical: DOCX_NO_LINE
}

function docxText(
  text: string,
  opts: { bold?: boolean; size?: number; color?: string; underline?: boolean } = {}
): TextRun {
  return new TextRun({
    text,
    font: DOCX_FONT,
    bold: opts.bold,
    size: opts.size ?? 14,
    color: opts.color ?? DOCX_INK,
    underline: opts.underline ? { type: UnderlineType.SINGLE, color: DOCX_INK } : undefined
  })
}

/** An empty paragraph pinned to an exact line height — without one, Word sizes an empty cell's
 *  line by its default (much larger) font, inflating every row that has a blank cell. */
function docxEmptyParagraph(lineTwips = 160): Paragraph {
  return new Paragraph({
    spacing: { before: 0, after: 0, line: lineTwips, lineRule: LineRuleType.EXACT }
  })
}

interface DocxCellSpec {
  content?: string | TextRun[]
  span?: number
  /** Explicit vertical merges (not docx's own rowSpan) so the merged-over cells keep the
   *  header's fill too, instead of Word painting them white under the first cell. */
  vMerge?: 'restart' | 'continue'
  center?: boolean
  bold?: boolean
  head?: boolean
  /** Replaces the cell's text paragraph outright — the dashed rule, the signature block. */
  children?: (Paragraph | Table)[]
  alignTop?: boolean
}

/** One row's cells laid out left to right across every column — merged-over cells included as
 *  their own `vMerge: 'continue'` spec, so each spec's starting column is just a running sum. */
function docxCells(specs: DocxCellSpec[]): TableCell[] {
  let col = 0
  return specs.map((spec) => {
    const span = spec.span ?? 1
    const width = sum(DOCX_COLUMN_WIDTHS.slice(col, col + span))
    const isTagColumn = span === 1 && col >= FIRST_TAG_COL && col < COLLECTED_COL
    col += span
    const content = spec.content ?? ''
    const text =
      typeof content === 'string'
        ? content
          ? [docxText(content, { bold: spec.bold || spec.head, size: spec.head ? 13 : 14 })]
          : null
        : content
    return new TableCell({
      columnSpan: span > 1 ? span : undefined,
      verticalMerge:
        spec.vMerge === 'restart'
          ? VerticalMergeType.RESTART
          : spec.vMerge === 'continue'
            ? VerticalMergeType.CONTINUE
            : undefined,
      width: { size: width, type: WidthType.DXA },
      verticalAlign: spec.alignTop ? VerticalAlign.TOP : VerticalAlign.CENTER,
      // Narrow person-tag columns get thinner side margins so "CDT" fits on one line.
      margins: { top: 30, bottom: 30, left: isTagColumn ? 10 : 40, right: isTagColumn ? 10 : 40 },
      shading: spec.head
        ? { type: ShadingType.CLEAR, color: 'auto', fill: DOCX_HEAD_FILL }
        : undefined,
      children: spec.children ?? [
        text
          ? new Paragraph({
              alignment: spec.center || spec.head ? AlignmentType.CENTER : AlignmentType.LEFT,
              spacing: DOCX_TIGHT,
              children: text
            })
          : docxEmptyParagraph()
      ]
    })
  })
}

/** Two dashed lines a hair apart — the blank row's double dashed grand-total rule. */
function docxDashedRule(): Paragraph {
  const dashed = { style: BorderStyle.DASHED, size: 4, color: DOCX_INK, space: 0 }
  return new Paragraph({
    spacing: { before: 0, after: 0, line: 50, lineRule: LineRuleType.EXACT },
    border: { top: dashed, bottom: dashed }
  })
}

/** The three signatories side by side inside the footer's merged cell — label, pen gap, NAME
 *  on its own line, role — as a borderless nested table of equal thirds. */
function docxSignatureBlock(data: MembershipDailyCollectionData): Table {
  const signatories = reportSignatories(data)
  const columnWidth = Math.floor(
    sum(DOCX_COLUMN_WIDTHS.slice(0, SIGNATURE_SPAN)) / signatories.length
  )
  return new Table({
    width: { size: columnWidth * signatories.length, type: WidthType.DXA },
    columnWidths: signatories.map(() => columnWidth),
    layout: TableLayoutType.FIXED,
    borders: DOCX_NO_BORDERS,
    rows: [
      new TableRow({
        children: signatories.map(
          (s) =>
            new TableCell({
              width: { size: columnWidth, type: WidthType.DXA },
              margins: { top: 40, bottom: 40, left: 120, right: 120 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: DOCX_TIGHT,
                  children: [docxText(s.label, { bold: true })]
                }),
                docxEmptyParagraph(300),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 0, line: 200, lineRule: LineRuleType.EXACT },
                  border: {
                    bottom: { style: BorderStyle.SINGLE, size: 6, color: DOCX_INK, space: 1 }
                  },
                  children: [docxText(s.name, { bold: true, size: 15 })]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: DOCX_TIGHT,
                  children: [docxText(s.role, { size: 13 })]
                })
              ]
            })
        )
      })
    ]
  })
}

function docxLetterhead(data: MembershipDailyCollectionData, pageIndex: number): Paragraph[] {
  // N°/Series on the left, the org lines centered, "National Copy" on the right — one line
  // each via center/right tab stops, the same corner labels beside the letterhead as on screen.
  const tabStops = [
    { type: TabStopType.CENTER, position: Math.round(DOCX_TABLE_WIDTH / 2) },
    { type: TabStopType.RIGHT, position: DOCX_TABLE_WIDTH }
  ]
  const tab = () => new TextRun({ children: [new Tab()] })
  const centered = (children: TextRun[], after = 0) =>
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { ...DOCX_TIGHT, after }, children })
  return [
    ...(data.pages.length > 1
      ? [
          centered(
            [
              docxText(pageIndicator(pageIndex, data.pages.length), {
                bold: true,
                color: DOCX_MUTED
              })
            ],
            60
          )
        ]
      : []),
    new Paragraph({
      tabStops,
      spacing: DOCX_TIGHT,
      children: [
        docxText('N° '),
        docxText(underlinedBlank(data.controlNo, 22), { underline: true }),
        tab(),
        docxText(orgHeader.orgName, { bold: true, size: 22 }),
        tab(),
        docxText('National Copy')
      ]
    }),
    new Paragraph({
      tabStops,
      spacing: DOCX_TIGHT,
      children: [
        docxText('Series '),
        docxText(underlinedBlank(data.series, 16), { underline: true }),
        tab(),
        docxText(FORM_TITLE, { bold: true, size: 19 })
      ]
    }),
    centered([docxText(orgHeader.region, { size: 15, underline: true })]),
    centered([docxText(orgHeader.council, { size: 15, underline: true })], 80),
    centered(
      [
        docxText('Date  ', { bold: true, size: 15 }),
        docxText(underlinedBlank(data.dateLabel, 44), { size: 15, underline: true })
      ],
      120
    )
  ]
}

function docxSheetTable(
  pageRows: MembershipCollectionExportRow[],
  data: MembershipDailyCollectionData
): Table {
  const t = totalsOf(pageRows)
  const money = (n: number) => `${PESO}${formatAmount(n)}`
  const leadingContinue = LEADING_HEAD.map((): DocxCellSpec => ({ head: true, vMerge: 'continue' }))
  const trailingContinue = TRAILING_HEAD.map(
    (): DocxCellSpec => ({ head: true, vMerge: 'continue' })
  )
  const blanks = (count: number) => Array.from({ length: count }, (): DocxCellSpec => ({}))
  const summary = summaryLines(pageRows, data)

  const rows = [
    new TableRow({
      tableHeader: true,
      children: docxCells([
        ...LEADING_HEAD.map(
          (content): DocxCellSpec => ({ content, head: true, vMerge: 'restart' })
        ),
        { content: 'NUMBER OF PERSONS REGISTERING', span: PERSON_TAGS.length, head: true },
        ...TRAILING_HEAD.map(
          (content): DocxCellSpec => ({ content, head: true, vMerge: 'restart' })
        )
      ])
    }),
    new TableRow({
      tableHeader: true,
      children: docxCells([
        ...leadingContinue,
        { content: 'ADULT MEMBERS', span: ADULT_TAG_COUNT, head: true },
        { content: 'YOUNG GIRL SCOUTS', span: GIRL_TAG_COUNT, head: true },
        ...trailingContinue
      ])
    }),
    new TableRow({
      tableHeader: true,
      children: docxCells([
        ...leadingContinue,
        ...PERSON_TAGS.map((content): DocxCellSpec => ({ content, head: true })),
        ...trailingContinue
      ])
    }),
    ...pageRows.map(
      (r, i) =>
        new TableRow({
          children: docxCells([
            {
              content: [docxText(`${i + 1}  `, { size: 12, color: DOCX_MUTED }), docxText(r.payor)]
            },
            { content: orDash(r.troopNo) },
            { content: orDash(r.district) },
            { content: orDash(r.regFormNo) },
            { content: orDash(r.rorDate) },
            { content: orDash(r.rorNo) },
            { content: money(r.amount), center: true, bold: true },
            ...PERSON_TAGS.map(
              (tag): DocxCellSpec => ({ content: countText(r.counts[tag]), center: true })
            ),
            { content: money(r.amount), center: true, bold: true },
            { content: r.totalDeposited ? money(r.totalDeposited) : '—', center: true, bold: true },
            { content: r.dateDeposited },
            { content: r.remarks }
          ])
        })
    ),
    // The physical booklet page prints all 20 numbered lines whether or not they're filled in —
    // these continue the numbering with every other cell left blank, matching that pre-printed
    // grid instead of stopping short at the last real entry.
    ...Array.from(
      { length: MEMBERSHIP_REPORT_PAGE_SIZE - pageRows.length },
      (_, i) =>
        new TableRow({
          children: docxCells([
            {
              content: [docxText(String(pageRows.length + i + 1), { size: 12, color: DOCX_MUTED })]
            },
            ...blanks(COLUMN_COUNT - 1)
          ])
        })
    ),
    new TableRow({
      children: docxCells([
        ...blanks(ROR_NO_COL),
        { content: 'TOTALS', center: true, bold: true },
        { content: money(t.amount), center: true, bold: true },
        ...PERSON_TAGS.map(
          (tag): DocxCellSpec => ({ content: countText(t.counts[tag]), center: true, bold: true })
        ),
        { content: money(t.amount), center: true, bold: true },
        { content: money(t.deposited), center: true, bold: true },
        ...blanks(2)
      ])
    }),
    new TableRow({
      children: docxCells([
        ...blanks(AMOUNT_COL),
        { span: DASHED_RULE_SPAN, children: [docxDashedRule()] },
        ...blanks(1)
      ])
    }),
    ...summary.map(
      (line, i) =>
        new TableRow({
          children: docxCells([
            i === 0
              ? {
                  span: SIGNATURE_SPAN,
                  vMerge: 'restart',
                  alignTop: true,
                  children: [docxSignatureBlock(data)]
                }
              : { span: SIGNATURE_SPAN, vMerge: 'continue' },
            { content: line.label, span: SUMMARY_LABEL_SPAN, bold: line.bold },
            typeof line.value === 'number'
              ? { content: money(line.value), center: true, bold: true }
              : { content: line.value, center: true }
          ])
        })
    )
  ]

  return new Table({
    width: { size: DOCX_TABLE_WIDTH, type: WidthType.DXA },
    columnWidths: DOCX_COLUMN_WIDTHS,
    layout: TableLayoutType.FIXED,
    rows
  })
}

export async function exportMembershipDailyCollectionDocx(
  data: MembershipDailyCollectionData
): Promise<void> {
  const children: (Paragraph | Table)[] = []
  // Same "each page is a complete standalone sheet" treatment as the PDF export — a hard page
  // break before every page after the first so each one starts on its own physical sheet
  // instead of however Word's own text flow happens to split it.
  data.pages.forEach((pageRows, i) => {
    if (i > 0) children.push(pageBreak())
    children.push(...docxLetterhead(data, i), docxSheetTable(pageRows, data))
  })
  await saveDocx(children, `${filenameBase(data)}.docx`, true, {
    top: DOCX_PAGE_MARGIN,
    right: DOCX_PAGE_MARGIN,
    bottom: DOCX_PAGE_MARGIN,
    left: DOCX_PAGE_MARGIN
  })
}
