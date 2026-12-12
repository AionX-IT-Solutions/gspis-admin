import { formatAmount, formatDate } from '@/shared/lib/utils'
import { integerToWords } from '@/shared/lib/numberToWords'
import { MEMBERSHIP_FEE_CATEGORIES } from '@/shared/lib/receiptCategories'
import type { Sale, SaleItem } from '@/features/pos/types/pos.types'
import type { ReceiptRecord } from '@/shared/types/receipt.types'
import {
  DEFAULT_FORM_CALIBRATION,
  type FormCalibration,
  type PreprintedForm,
  type PrinterConfig,
  type SilentPrintResult
} from '../../../../shared/printing-types'

// Fills in the Council's real pre-printed booklet pages: one absolutely positioned value per
// blank, nothing else. Every position below is in millimetres from the page's top-left corner,
// read off perspective-corrected photos of actual pages at the `page` size each layout states —
// a calibrated page size (Settings → Receipt & Invoice Printer) scales them proportionally, so
// a truer measurement never means re-measuring the blanks.
//
// Deliberately sets no @page size and asks for no custom paper: the LX-310's Windows driver only
// knows Letter and A4, and a size it can't honor gets the page scaled or centered. Measured from
// the top-left corner, a value lands in the same spot whatever paper the driver believes it has.

type Align = 'left' | 'right' | 'center'

/** A blank on the form: `y` is the text baseline, `w` how wide the value may run. */
interface Slot {
  x: number
  y: number
  w: number
  align?: Align
}

export interface FormFill {
  slot: Slot
  text: string
}

interface PageSize {
  widthMm: number
  heightMm: number
}

/** A figure split across the ledger's pesos column and its narrow centavos column. */
interface LedgerColumns {
  pesoX: number
  pesoW: number
  centavoX: number
  centavoW: number
}

// Exported so a test can name a row rather than repeat its coordinate.
export const ACKNOWLEDGMENT_RECEIPT = {
  // The sheet's full extent in these coordinates: the see-through rules on a real printout put
  // its right edge past 120, and the text printed on that page measures it at about 116.5mm.
  page: { widthMm: 121.3, heightMm: 170 },
  // Measured off a real printout: text struck at known positions gave the scale, and the form's
  // own rules gave the targets.
  region: { x: 28.8, y: 30.2, w: 44, align: 'center' },
  council: { x: 92.5, y: 30.7, w: 44, align: 'center' },
  date: { x: 89.5, y: 54.9, w: 26.5 },
  payor: { x: 69.2, y: 59.9, w: 47 },
  tin: { x: 22.5, y: 64.8, w: 25 },
  address: { x: 71.4, y: 65.1, w: 45 },
  businessStyle: { x: 56.2, y: 70.1, w: 60 },
  wordsFirstLine: { x: 24.8, y: 74.5, w: 91.5 },
  wordsSecondLine: { x: 7, y: 79.5, w: 44 },
  figure: { x: 68, y: 79.5, w: 45 },
  // One baseline per MEMBERSHIP_FEE_CATEGORIES row, top to bottom, centred between the rules.
  feeRowY: [98.9, 103.9, 108.9, 113.8, 118.8, 123.8],
  othersRowY: 128.8,
  totalRowY: 134.6,
  othersLabel: { x: 26.5, y: 129.1, w: 37.5 },
  ledger: { pesoX: 105, pesoW: 32, centavoX: 111.1, centavoW: 8.5 },
  cashMark: { x: 8.5, y: 140.2, w: 3.5, align: 'center' },
  checkMark: { x: 8.5, y: 145.1, w: 3.5, align: 'center' }
} as const

/** Measured off a real print on a spare page, with the values struck at known positions as the
 *  ruler and the form's own rules as the targets. That also put the sheet at 203mm wide, not the
 *  216mm an earlier photo suggested. */
export const SERVICE_INVOICE = {
  page: { widthMm: 203, heightMm: 140 },
  date: { x: 157, y: 57.1, w: 37.5 },
  payor: { x: 109.4, y: 62.7, w: 42.5 },
  tin: { x: 169.8, y: 62.8, w: 24.5 },
  address: { x: 107.3, y: 68.4, w: 87 },
  businessStyle: { x: 135, y: 74.4, w: 58 },
  wordsFirstLine: { x: 100.9, y: 80.3, w: 93.5 },
  wordsSecondLine: { x: 81.8, y: 86, w: 70 },
  figure: { x: 167.3, y: 86, w: 24.8 },
  paymentFor: { x: 128.6, y: 91.7, w: 65.9 },
  lineRowY: [54.2, 58.5, 62.9, 67.2, 71.6, 75.9, 80.2],
  lineLabelX: 10.3,
  lineLabelW: 36,
  totalSalesY: 84.6,
  totalDueY: 94,
  cashY: 107,
  checkY: 112.2,
  ledger: { pesoX: 65.4, pesoW: 17, centavoX: 70.7, centavoW: 7 }
} as const

// Real millimetres: measured from a sharp photo of a printed page, scaled by text the LX-310 struck
// at known distances.
export const SALES_INVOICE = {
  page: { widthMm: 108.7, heightMm: 197 },
  soldTo: { x: 24, y: 58.9, w: 49 },
  date: { x: 83.5, y: 58.3, w: 20.5 },
  address: { x: 24, y: 68.4, w: 79.5 },
  itemRowY: [90.8, 95.6, 100.2, 104.7, 109.5, 114.5, 119.4, 124.3, 129, 133.9],
  quantity: { x: 15.9, w: 13.5, align: 'center' },
  unit: { x: 27.3, w: 7, align: 'center' },
  article: { x: 32.2, w: 37.6 },
  amount: { x: 103, w: 21.5, align: 'right' },
  discountY: 143.9,
  totalDueY: 148.7
} as const

const FORM_PAGE: Record<PreprintedForm, PageSize> = {
  acknowledgment_receipt: ACKNOWLEDGMENT_RECEIPT.page,
  service_invoice: SERVICE_INVOICE.page,
  sales_invoice: SALES_INVOICE.page
}

const FORM_TITLE: Record<PreprintedForm, string> = {
  acknowledgment_receipt: 'Acknowledgment Receipt',
  service_invoice: 'Service Invoice',
  sales_invoice: 'Sales Invoice'
}

// Written by hand on every Acknowledgment Receipt — the Council itself, so never varies.
const REGION = 'I'
const COUNCIL = 'ILOCOS SUR'

const CHECK_MARK = 'X'

// Arial Regular, not bold: an impact dot is about 0.3mm across, so at this size a bold letter
// prints with its insides filled in.
const BASE_PT = 9
const MIN_PT = 6.5
const MM_PER_PT = 25.4 / 72
/** Where Arial's baseline sits inside a `line-height: 1` box, from the top, in ems. */
const BASELINE_EM = 0.85

/** How far right the LX-310's head can go, from the page's left edge: its 8in line, past the 3mm
 *  the driver can't reach on the left. A sheet sitting further right than the page's edge
 *  loses this much of its right side, and a value printed past it simply never appears. */
const PRINT_HEAD_REACH_MM = 206

/** The LX-310's finest mode. Its driver defaults to 120×72, where small letters clog — on the
 *  first real printout "Barangay" read as "Burangay". */
const FINEST_DPI = { horizontal: 240, vertical: 144 }

/** A deliberately generous estimate of Arial's advance widths — this runs inside a pure HTML
 *  string builder with no DOM to measure against, and a little spare room on a blank costs
 *  nothing whereas a value running off the page loses it. */
function widthEm(text: string): number {
  let em = 0
  for (const ch of text) {
    if (ch === ' ') em += 0.28
    else if (/\p{Lu}/u.test(ch)) em += 0.72
    else if (/[\p{Ll}\p{N}]/u.test(ch)) em += 0.58
    else em += 0.36
  }
  return em
}

function widthMm(text: string, pt: number): number {
  return widthEm(text) * pt * MM_PER_PT
}

/** Fits a value to its blank: smaller type first, then squeezed sideways once it's as small as
 *  stays legible on a 9-pin head. A long name is never cut off — it's the person's name on an
 *  accountable form. */
export function fitText(text: string, maxMm: number): { pt: number; squeeze: number } {
  let pt = BASE_PT
  while (pt > MIN_PT && widthMm(text, pt) > maxMm) pt -= 0.5
  const width = widthMm(text, pt)
  return { pt, squeeze: width > maxMm ? maxMm / width : 1 }
}

/** The amount in words for the blank right before the form's own printed "Pesos" — so unlike
 *  amountToWords(), it stops short of saying "PESOS ONLY" itself. */
export function amountWordsForBlank(amount: number): string {
  const cents = Math.round(Math.max(0, amount) * 100)
  const words = integerToWords(Math.floor(cents / 100))
  const centavos = cents % 100
  return centavos ? `${words} & ${String(centavos).padStart(2, '0')}/100` : words
}

/** Breaks the amount in words between the form's two blanks, at a word boundary. */
function splitForBlanks(text: string, firstLineMm: number): [string, string] {
  const words = text.split(' ')
  let first = words[0]
  for (let i = 1; i < words.length; i++) {
    const next = `${first} ${words[i]}`
    if (widthMm(next, BASE_PT) > firstLineMm) return [first, words.slice(i).join(' ')]
    first = next
  }
  return [first, '']
}

function wordsFills(amount: number, firstLine: Slot, secondLine: Slot): FormFill[] {
  const [first, second] = splitForBlanks(amountWordsForBlank(amount), firstLine.w)
  return [
    { slot: firstLine, text: first },
    { slot: secondLine, text: second }
  ]
}

function ledgerFills(amount: number, y: number, columns: LedgerColumns): FormFill[] {
  const cents = Math.round(amount * 100)
  return [
    {
      slot: { x: columns.pesoX, y, w: columns.pesoW, align: 'right' },
      text: Math.floor(cents / 100).toLocaleString('en-PH')
    },
    {
      slot: { x: columns.centavoX, y, w: columns.centavoW, align: 'center' },
      text: String(cents % 100).padStart(2, '0')
    }
  ]
}

/** A booklet's table has a fixed number of rows: past that, the last row carries the rest as one
 *  line, so the rows printed still add up to the total printed below them. */
function fitRows<T>(rows: T[], capacity: number, summarize: (overflow: T[]) => T): T[] {
  if (rows.length <= capacity) return rows
  return [...rows.slice(0, capacity - 1), summarize(rows.slice(capacity - 1))]
}

export function acknowledgmentReceiptFills(receipt: ReceiptRecord): FormFill[] {
  const form = ACKNOWLEDGMENT_RECEIPT
  const total = receipt.lines.reduce((sum, l) => sum + l.amount, 0)
  const categories: readonly string[] = MEMBERSHIP_FEE_CATEGORIES
  const others = receipt.lines.filter((l) => !categories.includes(l.label))
  const othersAmount = others.reduce((sum, l) => sum + l.amount, 0)

  const feeRows = MEMBERSHIP_FEE_CATEGORIES.flatMap((category, i) => {
    const amount = receipt.lines.find((l) => l.label === category)?.amount ?? 0
    return amount > 0 ? ledgerFills(amount, form.feeRowY[i], form.ledger) : []
  })

  return [
    { slot: form.region, text: REGION },
    { slot: form.council, text: COUNCIL },
    { slot: form.date, text: formatDate(receipt.date) },
    { slot: form.payor, text: receipt.payorName },
    { slot: form.tin, text: receipt.tin ?? '' },
    { slot: form.address, text: receipt.address ?? '' },
    { slot: form.businessStyle, text: receipt.businessStyle ?? '' },
    ...wordsFills(total, form.wordsFirstLine, form.wordsSecondLine),
    { slot: form.figure, text: formatAmount(total) },
    ...feeRows,
    { slot: form.othersLabel, text: others.map((l) => l.label).join(', ') },
    ...(othersAmount > 0 ? ledgerFills(othersAmount, form.othersRowY, form.ledger) : []),
    ...ledgerFills(total, form.totalRowY, form.ledger),
    { slot: receipt.modeOfPayment === 'cash' ? form.cashMark : form.checkMark, text: CHECK_MARK }
  ]
}

export function serviceInvoiceFills(receipt: ReceiptRecord): FormFill[] {
  const form = SERVICE_INVOICE
  const total = receipt.lines.reduce((sum, l) => sum + l.amount, 0)
  const rows = fitRows(receipt.lines, form.lineRowY.length, (overflow) => ({
    label: `+${overflow.length} MORE`,
    amount: overflow.reduce((sum, l) => sum + l.amount, 0)
  }))

  return [
    { slot: form.date, text: formatDate(receipt.date) },
    { slot: form.payor, text: receipt.payorName },
    { slot: form.tin, text: receipt.tin ?? '' },
    { slot: form.address, text: receipt.address ?? '' },
    { slot: form.businessStyle, text: receipt.businessStyle ?? '' },
    ...wordsFills(total, form.wordsFirstLine, form.wordsSecondLine),
    { slot: form.figure, text: formatAmount(total) },
    { slot: form.paymentFor, text: receipt.referenceNote ?? '' },
    ...rows.flatMap((row, i) => [
      {
        slot: { x: form.lineLabelX, y: form.lineRowY[i], w: form.lineLabelW },
        text: row.label
      },
      ...ledgerFills(row.amount, form.lineRowY[i], form.ledger)
    ]),
    ...ledgerFills(total, form.totalSalesY, form.ledger),
    ...ledgerFills(total, form.totalDueY, form.ledger),
    ...ledgerFills(total, receipt.modeOfPayment === 'cash' ? form.cashY : form.checkY, form.ledger)
  ]
}

type SalesInvoiceInput = Pick<
  Sale,
  'memberName' | 'customerAddress' | 'createdAt' | 'discountAmount' | 'totalAmount'
> & {
  items: Pick<SaleItem, 'name' | 'unit' | 'quantity' | 'subtotal'>[]
}

/** Fills what the cashier writes by hand on this booklet. TIN, Term, Business Style, Unit Price
 *  and Total Sales stay blank; Less: Discount prints only for a sale that has one, since without
 *  it the rows wouldn't add up to the Total Amount Due below them. */
export function salesInvoiceFills(sale: SalesInvoiceInput): FormFill[] {
  const form = SALES_INVOICE
  const rows = fitRows(
    sale.items.map((item) => ({
      quantity: String(item.quantity),
      unit: item.unit,
      article: item.name,
      amount: item.subtotal
    })),
    form.itemRowY.length,
    (overflow) => ({
      quantity: '',
      unit: '',
      article: `+${overflow.length} MORE ITEMS`,
      amount: overflow.reduce((sum, row) => sum + row.amount, 0)
    })
  )

  const amountSlot = (y: number): Slot => ({ ...form.amount, y })

  return [
    { slot: form.soldTo, text: sale.memberName ?? '' },
    { slot: form.date, text: formatDate(sale.createdAt) },
    { slot: form.address, text: sale.customerAddress ?? '' },
    ...rows.flatMap((row, i) => {
      const y = form.itemRowY[i]
      return [
        { slot: { ...form.quantity, y }, text: row.quantity },
        { slot: { ...form.unit, y }, text: row.unit },
        { slot: { ...form.article, y }, text: row.article },
        { slot: amountSlot(y), text: formatAmount(row.amount) }
      ]
    }),
    {
      slot: amountSlot(form.discountY),
      text: sale.discountAmount > 0 ? formatAmount(sale.discountAmount) : ''
    },
    { slot: amountSlot(form.totalDueY), text: formatAmount(sale.totalAmount) }
  ]
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function mm(value: number): string {
  return `${value.toFixed(2)}mm`
}

function renderFill(
  { slot, text }: FormFill,
  scaleX: number,
  scaleY: number,
  calibration: FormCalibration
): string {
  const align = slot.align ?? 'left'
  const anchor = slot.x * scaleX + calibration.xMm
  const blankWidth = Math.min(slot.w * scaleX, Math.max(PRINT_HEAD_REACH_MM - anchor, 1))
  const { pt, squeeze } = fitText(text, blankWidth)
  // The box stays as wide as the unsqueezed text, so scaleX() brings it back to the blank's width.
  const width = blankWidth / squeeze
  const left = align === 'left' ? anchor : align === 'right' ? anchor - width : anchor - width / 2
  const top = slot.y * scaleY + calibration.yMm - pt * MM_PER_PT * BASELINE_EM
  const fit =
    squeeze < 1 ? `transform:scaleX(${squeeze.toFixed(3)});transform-origin:${align};` : ''
  return `<div class="fill" style="left:${mm(left)};top:${mm(top)};width:${mm(width)};font-size:${pt}pt;text-align:${align};${fit}">${escapeHtml(text)}</div>`
}

export function renderPreprintedHtml(
  form: PreprintedForm,
  fills: FormFill[],
  calibration: FormCalibration
): string {
  const page = FORM_PAGE[form]
  const scaleX = calibration.widthMm > 0 ? calibration.widthMm / page.widthMm : 1
  const scaleY = calibration.heightMm > 0 ? calibration.heightMm / page.heightMm : 1

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${FORM_TITLE[form]}</title>
        <style>
          @page { margin: 0; }
          html, body { margin: 0; padding: 0; background: #fff; }
          .fill {
            position: absolute;
            white-space: nowrap;
            line-height: 1;
            color: #000;
            font-family: Arial, Helvetica, sans-serif;
          }
        </style>
      </head>
      <body>${fills
        .filter((fill) => fill.text)
        .map((fill) => renderFill(fill, scaleX, scaleY, calibration))
        .join('')}</body>
    </html>
  `
}

function calibrationFor(config: PrinterConfig, form: PreprintedForm): FormCalibration {
  return config.formCalibration?.[form] ?? DEFAULT_FORM_CALIBRATION[form]
}

function printFills(
  form: PreprintedForm,
  fills: FormFill[],
  config: PrinterConfig,
  deviceName?: string | null
): Promise<SilentPrintResult> {
  const html = renderPreprintedHtml(form, fills, calibrationFor(config, form))
  return window.api.printer.silentPrint({ html, deviceName, dpi: FINEST_DPI })
}

export function printPreprintedReceipt(
  receipt: ReceiptRecord,
  config: PrinterConfig,
  deviceName?: string | null
): Promise<SilentPrintResult> {
  const form = receipt.receiptType
  const fills =
    form === 'acknowledgment_receipt'
      ? acknowledgmentReceiptFills(receipt)
      : serviceInvoiceFills(receipt)
  return printFills(form, fills, config, deviceName)
}

export function printPreprintedSalesInvoice(
  sale: Sale,
  config: PrinterConfig,
  deviceName?: string | null
): Promise<SilentPrintResult> {
  return printFills('sales_invoice', salesInvoiceFills(sale), config, deviceName)
}

// Big enough that the amount in words runs onto the form's second blank, so one test page shows
// where both land, and every table row is filled so any drift down the page is plain to see.
const SAMPLE_AMOUNT = 123456.78

function alignmentTestFills(form: PreprintedForm): FormFill[] {
  const date = new Date().toISOString()
  const payor = {
    date,
    payorName: 'JUAN DELA CRUZ',
    tin: '123-456-789-000',
    address: 'PLAZA BURGOS, VIGAN CITY',
    businessStyle: 'SAMPLE BUSINESS STYLE',
    modeOfPayment: 'cash' as const,
    receiptNumber: 'TEST',
    cashierName: 'CASHIER'
  }

  if (form === 'sales_invoice') {
    const items = SALES_INVOICE.itemRowY.map((_, i) => ({
      name: `SAMPLE ITEM ${i + 1}`,
      unit: 'PC',
      quantity: 12,
      subtotal: SAMPLE_AMOUNT
    }))
    return salesInvoiceFills({
      memberName: payor.payorName,
      customerAddress: payor.address,
      createdAt: date,
      items,
      discountAmount: 100,
      totalAmount: SAMPLE_AMOUNT * items.length - 100
    })
  }

  if (form === 'acknowledgment_receipt') {
    return acknowledgmentReceiptFills({
      ...payor,
      receiptType: form,
      lines: [...MEMBERSHIP_FEE_CATEGORIES, 'SAMPLE OTHERS'].map((label) => ({
        label,
        amount: SAMPLE_AMOUNT
      }))
    })
  }

  return serviceInvoiceFills({
    ...payor,
    receiptType: form,
    referenceNote: 'ALIGNMENT TEST',
    lines: SERVICE_INVOICE.lineRowY.map((_, i) => ({
      label: `SAMPLE LINE ${i + 1}`,
      amount: SAMPLE_AMOUNT
    }))
  })
}

/** Settings' Test Print: sample details on every blank of the chosen booklet, whatever the
 *  pre-printed switch says, to check them against a spare page before printing real receipts. */
export async function printAlignmentTest(
  form: PreprintedForm,
  deviceName?: string | null
): Promise<SilentPrintResult> {
  if (!window.api?.printer) return { ok: false, error: 'Printer bridge unavailable' }
  const config = await window.api.printer.getConfig()
  return printFills(form, alignmentTestFills(form), config, deviceName)
}
