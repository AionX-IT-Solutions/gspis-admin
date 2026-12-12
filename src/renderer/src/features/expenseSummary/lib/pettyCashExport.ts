import ExcelJS from 'exceljs'
import autoTable, { type CellHookData } from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  ImageRun,
  Paragraph,
  Tab,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType
} from 'docx'
import { orgHeader } from '@/shared/data/signatories.data'
import { formatAmount } from '@/shared/lib/utils'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import { addHeaderLines, createPdf, ensurePesoFont, PESO } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import type { Voucher } from '@/features/vouchers/types/vouchers.types'
import {
  emptyExpenseSummaryItem,
  PETTY_CASH_COLUMNS,
  type ExpenseSummaryItem
} from '../types/expenseSummary.types'

// The Petty Cash Fund Expenses sheet — a Petty Cash voucher's backup (see isPettyCashVoucher),
// laid out exactly like the Council's own workbook: the logo and three letterhead lines, the
// title in its own box, DATE / PCV NO. / PARTICULARS / OR NO. and one column per expense
// category, rules down every column (none across), the ₱ sign only on each column's first
// figure, then a Subtotal row and the grand TOTAL under the first category. No signature
// block — the Council's sheet has none.

const TITLE = 'PETTY CASH FUND EXPENSES'
// The Council's sheet prints its letterhead as "ILOCOS SUR COUNCIL", not the full
// "Ilocos Sur Girl Scout Council" the other reports use.
const COUNCIL_LINE = orgHeader.council
  .replace(/\s*girl scouts?\s*/i, ' ')
  .trim()
  .toUpperCase()
const FIXED_HEADERS = ['DATE', 'PCV NO.', 'PARTICULARS', 'OR NO.']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

interface SheetRow {
  date: string
  pcvNumber: string
  particulars: string
  orNumber: string
  // One slot per category column — the row's amount in its own column, null elsewhere.
  amounts: (number | null)[]
}

interface PettyCashSheet {
  categories: string[]
  rows: SheetRow[]
  // Per column, the index of the first row with a figure in it — the one figure in that
  // column printed with the ₱ sign, as on the Council's sheet.
  firstFigureRow: number[]
  subtotals: number[]
  total: number
}

// Blank category -> "Other", the same name derivePettyCashLines gives that voucher line.
function categoryOf(item: ExpenseSummaryItem): string {
  return item.category.trim() || 'Other'
}

// The Council's four fixed columns, in their order, always printed (PETTY_CASH_COLUMNS). A
// row charged to anything else — only possible on a record saved before the columns were
// fixed — gets its own column after the fixed ones but before Miscellaneous, which stays last.
function orderedCategories(items: ExpenseSummaryItem[]): string[] {
  const fixed: string[] = [...PETTY_CASH_COLUMNS]
  const extras = [...new Set(items.filter((i) => i.amount).map(categoryOf))].filter(
    (c) => !fixed.includes(c)
  )
  return [...fixed.slice(0, -1), ...extras, fixed[fixed.length - 1]]
}

// "2026-11-17" -> "17-Nov-26". Parsed by hand so a date-only value never shifts a day with
// the time zone.
function sheetDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  const month = MONTHS[Number(m) - 1]
  return y && month && d ? `${d}-${month}-${y.slice(2)}` : iso
}

function buildSheet(items: ExpenseSummaryItem[]): PettyCashSheet {
  const source = items.length > 0 ? items : [emptyExpenseSummaryItem()]
  const categories = orderedCategories(source)
  const rows = source.map((item, i): SheetRow => {
    const previous = source[i - 1]
    const pcv = item.pcvNumber?.trim() ?? ''
    return {
      // A date, or a PCV No., is written only where it changes from the row above — PCVs
      // paid out the same day share the first one's date, and the particulars under one PCV
      // share its number.
      date: item.date && item.date !== previous?.date ? item.date : '',
      pcvNumber: pcv && pcv !== previous?.pcvNumber?.trim() ? pcv : '',
      particulars: item.particulars,
      orNumber: item.orNumber,
      amounts: categories.map((c) => (item.amount && categoryOf(item) === c ? item.amount : null))
    }
  })
  const subtotals = categories.map((_, c) => rows.reduce((sum, r) => sum + (r.amounts[c] ?? 0), 0))
  return {
    categories,
    rows,
    firstFigureRow: categories.map((_, c) => rows.findIndex((r) => r.amounts[c] !== null)),
    subtotals,
    total: subtotals.reduce((sum, v) => sum + v, 0)
  }
}

// An empty column's Subtotal reads "-" next to its ₱, the way Excel's accounting format
// shows a zero, so the PDF and Word copies match the workbook.
function subtotalText(amount: number): string {
  return amount === 0 ? '-' : formatAmount(amount)
}

// Excel column widths (characters) — the Council's sheet's proportions; the last category
// column runs a little wider, as there. The PDF and Word tables scale the same proportions.
function columnWidths(categories: string[]): number[] {
  return [10, 10, 17, 10, ...categories.map((_, i) => (i === categories.length - 1 ? 16 : 13))]
}

// More than four category columns no longer fit a portrait page legibly.
function isLandscape(categories: string[]): boolean {
  return categories.length > 4
}

export function pettyCashFilename(voucher: Voucher, ext: string): string {
  return `PCF_${voucher.voucherNumber.replace(/[^0-9a-z]/gi, '_')}.${ext}`
}

// The Council keeps one sheet per replenishment in a single workbook, each tab named by the
// DV number's sequence part ("2026 - 12 - 203860" -> "203860").
function sheetName(voucher: Voucher): string {
  const short = voucher.voucherNumber.split('-').pop()?.trim() ?? ''
  return short.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Petty Cash Fund Expenses'
}

// ── Excel ──────────────────────────────────────────────────────────────────────────────

const THIN: Partial<ExcelJS.Border> = { style: 'thin' }
// Accounting layouts: the ₱ hugs the cell's left edge, the figure its right.
const PESO_ACCOUNTING_FMT = '_("₱"* #,##0.00_);[Red]_("₱"* -#,##0.00_);_("₱"* "-"??_);_(@_)'
const ACCOUNTING_FMT = '_(* #,##0.00_);[Red]_(* -#,##0.00_);_(* "-"??_);_(@_)'
const TOTAL_FMT = '"₱"#,##0.00;[Red]-"₱"#,##0.00'
const LOGO_PX = 64

function columnPx(width: number): number {
  return Math.round(width * 7 + 5)
}

// The logo centred over the whole table in its own row, larger than the other reports' 40px
// mark — the Council's sheet gives the seal real presence above the letterhead.
async function addLogoRow(wb: ExcelJS.Workbook, ws: ExcelJS.Worksheet, widths: number[]) {
  const logo = await getReportLogoDataUrl()
  ws.getRow(1).height = LOGO_PX * 0.75 + 6
  if (!logo) return
  const px = widths.map(columnPx)
  const target = Math.max(0, (px.reduce((s, w) => s + w, 0) - LOGO_PX) / 2)
  let col = 0
  let left = 0
  while (col < px.length - 1 && left + px[col] <= target) {
    left += px[col]
    col++
  }
  const imageId = wb.addImage({ base64: logo, extension: 'png' })
  ws.addImage(imageId, {
    tl: { col: col + (target - left) / px[col], row: 0.05 },
    ext: { width: LOGO_PX, height: LOGO_PX }
  })
}

function downloadWorkbook(wb: ExcelJS.Workbook, filename: string) {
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

export async function exportPettyCashExcel(voucher: Voucher, items: ExpenseSummaryItem[]) {
  const sheet = buildSheet(items)
  const { categories, rows } = sheet
  const span = FIXED_HEADERS.length + categories.length
  const widths = columnWidths(categories)
  const wb = new ExcelJS.Workbook()
  // Excel recomputes every Subtotal/TOTAL formula on open — ExcelJS leaves a zero result
  // (an empty column's Subtotal) uncached, which would otherwise show blank.
  wb.calcProperties.fullCalcOnLoad = true
  const ws = wb.addWorksheet(sheetName(voucher), {
    pageSetup: {
      paperSize: 9,
      orientation: isLandscape(categories) ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true
    }
  })
  ws.columns = widths.map((width) => ({ width }))

  await addLogoRow(wb, ws, widths)

  const letterhead: [string, Partial<ExcelJS.Font>][] = [
    [orgHeader.orgName.toUpperCase(), { bold: true, size: 11 }],
    [COUNCIL_LINE, { size: 10 }],
    [orgHeader.city, { size: 10 }]
  ]
  letterhead.forEach(([text, font], i) => {
    const r = i + 2
    ws.mergeCells(r, 1, r, span)
    const cell = ws.getCell(r, 1)
    cell.value = text
    cell.font = font
    cell.alignment = { horizontal: 'center' }
  })

  const titleRow = 5
  ws.mergeCells(titleRow, 1, titleRow, span)
  ws.getRow(titleRow).height = 27
  const title = ws.getCell(titleRow, 1)
  title.value = TITLE
  title.font = { bold: true, size: 16 }
  title.alignment = { horizontal: 'center', vertical: 'middle' }
  for (let c = 1; c <= span; c++) {
    ws.getCell(titleRow, c).border = {
      top: THIN,
      bottom: THIN,
      ...(c === 1 ? { left: THIN } : {}),
      ...(c === span ? { right: THIN } : {})
    }
  }

  const headerRow = 6
  ws.getRow(headerRow).height = 30
  ;[...FIXED_HEADERS, ...categories].forEach((label, i) => {
    const cell = ws.getCell(headerRow, i + 1)
    cell.value = label
    cell.font = { bold: true, size: 9 }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.border = { top: THIN, bottom: THIN, left: THIN, right: THIN }
  })

  const firstDataRow = headerRow + 1
  const lastDataRow = firstDataRow + rows.length - 1
  rows.forEach((row, i) => {
    const r = firstDataRow + i
    const dateCell = ws.getCell(r, 1)
    if (row.date) dateCell.value = new Date(row.date)
    dateCell.numFmt = 'dd-mmm-yy'
    ws.getCell(r, 2).value = row.pcvNumber
    ws.getCell(r, 2).alignment = { horizontal: 'center' }
    ws.getCell(r, 3).value = row.particulars
    ws.getCell(r, 4).value = row.orNumber
    ws.getCell(r, 4).alignment = { horizontal: 'center' }
    row.amounts.forEach((amount, c) => {
      if (amount === null) return
      const cell = ws.getCell(r, 5 + c)
      cell.value = amount
      cell.numFmt = sheet.firstFigureRow[c] === i ? PESO_ACCOUNTING_FMT : ACCOUNTING_FMT
    })
    for (let c = 1; c <= span; c++) {
      ws.getCell(r, c).border = {
        left: THIN,
        right: THIN,
        ...(r === lastDataRow ? { bottom: THIN } : {})
      }
    }
  })

  const subtotalRow = lastDataRow + 1
  ws.getCell(subtotalRow, 4).value = 'Subtotal'
  categories.forEach((_, c) => {
    const col = 5 + c
    const letter = ws.getColumn(col).letter
    const cell = ws.getCell(subtotalRow, col)
    cell.value = {
      formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`,
      result: sheet.subtotals[c]
    }
    cell.numFmt = PESO_ACCOUNTING_FMT
  })

  const totalRow = subtotalRow + 1
  ws.getCell(totalRow, 4).value = 'TOTAL'
  const totalCell = ws.getCell(totalRow, 5)
  totalCell.value = {
    formula: `SUM(E${subtotalRow}:${ws.getColumn(span).letter}${subtotalRow})`,
    result: sheet.total
  }
  totalCell.numFmt = TOTAL_FMT
  totalCell.font = { bold: true, size: 12 }
  totalCell.alignment = { horizontal: 'right' }
  totalCell.border = { bottom: { style: 'double' } }

  // Arial throughout, 10pt unless set otherwise above — the Council's sheet's own typeface.
  ws.eachRow({ includeEmpty: true }, (row) => {
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { size: 10, ...cell.font, name: 'Arial' }
    })
  })

  downloadWorkbook(wb, pettyCashFilename(voucher, 'xlsx'))
}

// ── PDF ────────────────────────────────────────────────────────────────────────────────

const PDF_MARGIN = 30

export async function buildPettyCashPdfDoc(items: ExpenseSummaryItem[]) {
  const sheet = buildSheet(items)
  const { categories, rows } = sheet
  const doc = createPdf(isLandscape(categories) ? 'landscape' : 'portrait')
  const tableWidth = doc.internal.pageSize.getWidth() - PDF_MARGIN * 2
  const widths = columnWidths(categories)
  const scale = tableWidth / widths.reduce((s, w) => s + w, 0)

  let y = await addHeaderLines(doc, [
    { text: orgHeader.orgName.toUpperCase(), bold: true, size: 11, spacingAfter: 13 },
    { text: COUNCIL_LINE, size: 10, spacingAfter: 12 },
    { text: orgHeader.city, size: 10, spacingAfter: 4 }
  ])

  // The title in its own box, the table's full width, sitting right on the column headers.
  const titleHeight = 24
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.5)
  doc.rect(PDF_MARGIN, y, tableWidth, titleHeight)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(0, 0, 0)
  doc.text(TITLE, PDF_MARGIN + tableWidth / 2, y + titleHeight / 2 + 5, { align: 'center' })
  y += titleHeight

  // jsPDF's built-in fonts can't draw ₱ (see ensurePesoFont) — "P" if the embedded font
  // can't be loaded.
  const pesoFont = await ensurePesoFont(doc)
  const peso = pesoFont ? PESO : 'P'
  const subtotalIndex = rows.length
  const totalIndex = rows.length + 1
  const amountText = (v: number | null) => (v === null ? '' : formatAmount(v))
  const body: string[][] = [
    ...rows.map((r) => [
      r.date ? sheetDate(r.date) : '',
      r.pcvNumber,
      r.particulars,
      r.orNumber,
      ...r.amounts.map(amountText)
    ]),
    ['', '', '', 'Subtotal', ...sheet.subtotals.map(subtotalText)],
    [
      '',
      '',
      '',
      'TOTAL',
      `${peso}${formatAmount(sheet.total)}`,
      ...categories.slice(1).map(() => '')
    ]
  ]
  // The figures printed with a ₱ hugging the cell's left edge — each column's first figure
  // and every Subtotal (accounting style, as on the Council's sheet).
  const pesoLeft = (row: number, col: number) => {
    const c = col - FIXED_HEADERS.length
    if (c < 0) return false
    return row === subtotalIndex || (row < rows.length && sheet.firstFigureRow[c] === row)
  }

  const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right' }> =
    {}
  widths.forEach((w, i) => {
    columnStyles[i] = {
      cellWidth: w * scale,
      halign: i === 0 || i >= FIXED_HEADERS.length ? 'right' : i === 2 ? 'left' : 'center'
    }
  })

  autoTable(doc, {
    head: [[...FIXED_HEADERS, ...categories]],
    body,
    startY: y,
    theme: 'plain',
    margin: { left: PDF_MARGIN, right: PDF_MARGIN },
    tableWidth,
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0,
      cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 },
      valign: 'middle'
    },
    headStyles: { fontStyle: 'bold', halign: 'center', lineWidth: 0.5, minCellHeight: 24 },
    columnStyles,
    didParseCell: (data: CellHookData) => {
      if (data.section !== 'body') return
      const { index } = data.row
      const col = data.column.index
      if (index < rows.length) {
        // Rules down every column through the PCV rows, closed off under the last one.
        data.cell.styles.lineWidth = {
          left: 0.5,
          right: 0.5,
          top: 0,
          bottom: index === rows.length - 1 ? 0.5 : 0
        }
      } else if (col === 3) {
        data.cell.styles.halign = 'left'
      }
      if (index === totalIndex && col === FIXED_HEADERS.length) {
        data.cell.styles.fontStyle = 'bold'
        data.cell.styles.fontSize = 10
        if (pesoFont) data.cell.styles.font = pesoFont
      }
    },
    didDrawCell: (data: CellHookData) => {
      if (data.section !== 'body') return
      const { x, y: top, width, height } = data.cell
      if (pesoLeft(data.row.index, data.column.index) && data.cell.raw) {
        doc.setFont(pesoFont ?? 'helvetica', 'normal')
        doc.setFontSize(8)
        doc.setTextColor(0, 0, 0)
        doc.text(peso, x + 3, top + height / 2 + 2.8)
      }
      if (data.row.index === totalIndex && data.column.index === FIXED_HEADERS.length) {
        // The grand total's double rule.
        doc.setDrawColor(0, 0, 0)
        doc.setLineWidth(0.6)
        doc.line(x + 3, top + height, x + width - 3, top + height)
        doc.line(x + 3, top + height + 2, x + width - 3, top + height + 2)
      }
    }
  })
  return doc
}

// ── Word ───────────────────────────────────────────────────────────────────────────────

const RULE = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const NO_RULE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const CELL_MARGIN = 70
// Narrower side margins than Word's 1in default so the sheet's eight columns fit without
// breaking words (twips); the usable width is A4 less these.
const WORD_MARGINS = { top: 1080, right: 864, bottom: 1080, left: 864 }
const PORTRAIT_WIDTH = 11906 - WORD_MARGINS.left - WORD_MARGINS.right
const LANDSCAPE_WIDTH = 16838 - WORD_MARGINS.left - WORD_MARGINS.right
const LOGO_WORD_PX = 64

// The logo and letterhead lines in Arial, like the sheet — the shared headerParagraphs
// helper prints them in Word's default serif face.
async function wordLetterhead(): Promise<Paragraph[]> {
  const logo = await getReportLogoDataUrl()
  const spacing = { before: 0, after: 20, line: 240 }
  const line = (text: string, bold: boolean, size: number, after = spacing.after) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { ...spacing, after },
      children: [new TextRun({ text, bold, size, font: 'Arial' })]
    })
  return [
    ...(logo
      ? [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { ...spacing, after: 60 },
            children: [
              new ImageRun({
                type: 'png',
                data: logo,
                transformation: { width: LOGO_WORD_PX, height: LOGO_WORD_PX }
              })
            ]
          })
        ]
      : []),
    line(orgHeader.orgName.toUpperCase(), true, 22),
    line(COUNCIL_LINE, false, 20),
    line(orgHeader.city, false, 20, 60)
  ]
}

interface WordCellOptions {
  width: number
  align?: (typeof AlignmentType)[keyof typeof AlignmentType]
  bold?: boolean
  size?: number
  borders?: { top?: boolean; bottom?: boolean; left?: boolean; right?: boolean }
  doubleBottom?: boolean
  columnSpan?: number
  // Accounting style — the ₱ at the cell's left edge, the figure at its right.
  pesoLeft?: boolean
}

function wordCell(text: string, opts: WordCellOptions): TableCell {
  const b = opts.borders ?? {}
  const run = { font: 'Arial', bold: opts.bold, size: opts.size ?? 16 }
  const paragraph = opts.pesoLeft
    ? new Paragraph({
        tabStops: [{ type: TabStopType.RIGHT, position: opts.width - CELL_MARGIN * 2 }],
        children: [new TextRun({ ...run, children: ['₱', new Tab(), text] })]
      })
    : new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        children: [new TextRun({ ...run, text })]
      })
  return new TableCell({
    columnSpan: opts.columnSpan,
    width: { size: opts.width, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 30, bottom: 30, left: CELL_MARGIN, right: CELL_MARGIN },
    borders: {
      top: b.top ? RULE : NO_RULE,
      bottom: opts.doubleBottom
        ? { style: BorderStyle.DOUBLE, size: 6, color: '000000' }
        : b.bottom
          ? RULE
          : NO_RULE,
      left: b.left ? RULE : NO_RULE,
      right: b.right ? RULE : NO_RULE
    },
    children: [paragraph]
  })
}

export async function exportPettyCashDocx(voucher: Voucher, items: ExpenseSummaryItem[]) {
  const sheet = buildSheet(items)
  const { categories, rows } = sheet
  const landscape = isLandscape(categories)
  const pageWidth = landscape ? LANDSCAPE_WIDTH : PORTRAIT_WIDTH
  const proportions = columnWidths(categories)
  const scale = pageWidth / proportions.reduce((s, w) => s + w, 0)
  const widths = proportions.map((w) => Math.floor(w * scale))
  const tableWidth = widths.reduce((s, w) => s + w, 0)
  const box = { top: true, bottom: true, left: true, right: true }
  const fixedAlign = [
    AlignmentType.RIGHT,
    AlignmentType.CENTER,
    AlignmentType.LEFT,
    AlignmentType.CENTER
  ]
  const blankFixed = (label = '') =>
    [0, 1, 2, 3].map((i) => wordCell(i === 3 ? label : '', { width: widths[i] }))

  const tableRows = [
    new TableRow({
      children: [
        wordCell(TITLE, {
          width: tableWidth,
          columnSpan: widths.length,
          align: AlignmentType.CENTER,
          bold: true,
          size: 30,
          borders: box
        })
      ]
    }),
    new TableRow({
      tableHeader: true,
      children: [...FIXED_HEADERS, ...categories].map((label, i) =>
        wordCell(label, { width: widths[i], align: AlignmentType.CENTER, bold: true, borders: box })
      )
    }),
    ...rows.map(
      (row, i) =>
        new TableRow({
          children: [
            ...[
              row.date ? sheetDate(row.date) : '',
              row.pcvNumber,
              row.particulars,
              row.orNumber
            ].map((text, c) =>
              wordCell(text, {
                width: widths[c],
                align: fixedAlign[c],
                borders: { left: true, right: true, bottom: i === rows.length - 1 }
              })
            ),
            ...row.amounts.map((amount, c) =>
              wordCell(amount === null ? '' : formatAmount(amount), {
                width: widths[FIXED_HEADERS.length + c],
                align: AlignmentType.RIGHT,
                pesoLeft: amount !== null && sheet.firstFigureRow[c] === i,
                borders: { left: true, right: true, bottom: i === rows.length - 1 }
              })
            )
          ]
        })
    ),
    new TableRow({
      children: [
        ...blankFixed('Subtotal'),
        ...sheet.subtotals.map((v, c) =>
          wordCell(subtotalText(v), { width: widths[FIXED_HEADERS.length + c], pesoLeft: true })
        )
      ]
    }),
    new TableRow({
      children: [
        ...blankFixed('TOTAL'),
        wordCell(`₱${formatAmount(sheet.total)}`, {
          width: widths[FIXED_HEADERS.length],
          align: AlignmentType.RIGHT,
          bold: true,
          size: 20,
          doubleBottom: true
        }),
        ...categories
          .slice(1)
          .map((_, c) => wordCell('', { width: widths[FIXED_HEADERS.length + 1 + c] }))
      ]
    })
  ]

  const children = [
    ...(await wordLetterhead()),
    new Table({
      width: { size: tableWidth, type: WidthType.DXA },
      columnWidths: widths,
      layout: TableLayoutType.FIXED,
      borders: {
        top: NO_RULE,
        bottom: NO_RULE,
        left: NO_RULE,
        right: NO_RULE,
        insideHorizontal: NO_RULE,
        insideVertical: NO_RULE
      },
      rows: tableRows
    })
  ]
  await saveDocx(children, pettyCashFilename(voucher, 'docx'), landscape, WORD_MARGINS)
}
