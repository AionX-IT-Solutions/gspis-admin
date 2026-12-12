import type { jsPDF } from 'jspdf'
import autoTable, { type RowInput } from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  HeightRule,
  ImageRun,
  LeaderType,
  LineRuleType,
  Paragraph,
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
import { orgHeader } from '@/shared/data/signatories.data'
import { formatDate } from '@/shared/lib/utils'
import type { DistrictCommittee } from '../types/districtCommittee.types'
import { createPdf, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import type {
  CardsIssued,
  RegistrationMember,
  RegistrationRemittance
} from '../types/districtCommitteeRegistration.types'

// ───────────────────────── Shared layout ─────────────────────────
// Every format here prints the same form: N°/Series top-left, "Regional Copy" top-right beside
// the letterhead; District Committee Name/Address, Tel. No., Registration Status; a 17-row
// Position/Name/Birthdate/Group Represented/Beneficiary table (8 fixed officer rows + 9 blank
// Member rows, never more or fewer — see FIXED_DC_POSITIONS/MEMBER_ROW_COUNT); Submitted By
// beside the Council Action Remittance box on the left, Noted/Processed/Approved By stacked on
// the right. Both the PDF (View) and Word exports copy the printed paper form itself, line for
// line (see their own section comments below) — no Excel export for this form (or any other
// Troops & Membership registration form).

// Decoupled from the persisted `DistrictCommitteeRegistration` record (districtCommitteeId
// only) so the same builders work from either a saved record (looked up + joined with its
// DistrictCommittee) or the in-progress form state (which already holds the full committee
// object) — same pattern as features/troopRegistration/lib/troopRegistrationExport.ts.
export interface DistrictCommitteeRegistrationExportData {
  committee: DistrictCommittee
  /** The physical booklet page's own "N°" control number — blank on an unused page. */
  controlNo?: string
  /** The booklet's own print-run year ("Series 2019" on the physical form). */
  series?: string
  schoolYear: string
  dateApplied: string
  registrationStatus: 'new' | 're-registered'
  members: RegistrationMember[]
  submittedByName: string
  submittedByDate?: string
  notedByName?: string
  notedByDate?: string
  remittance: RegistrationRemittance
  dcGroupFee?: number
  rorNo?: string
  rorDate?: string
  dccrNo?: string
  dateOfDeposit?: string
  dccrSumNo?: string
  branchCode?: string
  cardsIssued: CardsIssued
  processedByName?: string
  approvedByName?: string
}

interface SignatoryColumn {
  label: string
  name: string
  role: string
  date?: string
}

function peso(n: number | undefined): string {
  return (n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// Counted live off the roster rather than stored — can never drift from who's actually on the
// filing, same reasoning as useDistrictCommitteeRegistrationForm.ts's own memberCounts.
function memberCounts(members: RegistrationMember[]): { reReg: number; new: number } {
  let reReg = 0
  let newCount = 0
  for (const m of members) {
    if (!m.fullName.trim()) continue
    if (m.regStatus === 're-reg') reReg++
    else newCount++
  }
  return { reReg, new: newCount }
}

// The real paper form pre-prints these exact 8 position rows (Chairman through DFA), then
// exactly 9 blank "Member" rows — a fixed 17-row page, not an open-ended roster. Matches
// useDistrictCommitteeRegistrationForm.ts's FIXED_COMMITTEE_POSITIONS/MEMBER_ROW_COUNT exactly.
const FIXED_DC_POSITIONS = [
  'Chairman',
  'Vice-Chairman',
  'Secretary',
  'Treasurer',
  'Dist. Commissioner',
  'Troop Organizer',
  'Program Officer',
  'DFA'
] as const
const MEMBER_ROW_COUNT = 9

// Matches each fixed position back to its member (case-insensitively, first match only), then
// pads the remaining "Member" rows out to MEMBER_ROW_COUNT — a registration that already has
// more than 9 real Member entries (an older filing saved before this fixed-count rule) keeps
// every one of them; this only ever adds blanks, never truncates real data.
function orderedMemberRows(members: RegistrationMember[]): RegistrationMember[] {
  const used = new Set<number>()
  const fixedRows: RegistrationMember[] = FIXED_DC_POSITIONS.map((position) => {
    const idx = members.findIndex(
      (m, i) => !used.has(i) && m.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) return { position, fullName: '', regStatus: 'new' as const }
    used.add(idx)
    return members[idx]
  })
  const extraRows = members
    .filter((_, i) => !used.has(i))
    .map((m) => ({ ...m, position: m.position.trim() || 'Member' }))
  const blankCount = Math.max(0, MEMBER_ROW_COUNT - extraRows.length)
  const blankRows: RegistrationMember[] = Array.from({ length: blankCount }, () => ({
    position: 'Member',
    fullName: '',
    regStatus: 'new' as const
  }))
  return [...fixedRows, ...extraRows, ...blankRows]
}

/** The paper form's Birthdate column is itself split into MM/DD/YY sub-columns rather than
 *  one free-text date — same split for every export format. */
function splitBirthdate(birthdate?: string): [string, string, string] {
  if (!birthdate) return ['', '', '']
  const [y, m, d] = birthdate.split('-')
  if (!y || !m || !d) return ['', '', '']
  return [m, d, y.slice(-2)]
}

function signatoryColumns(data: DistrictCommitteeRegistrationExportData): {
  submitted: SignatoryColumn
  noted: SignatoryColumn
  processed: SignatoryColumn
  approved: SignatoryColumn
} {
  return {
    submitted: {
      label: 'Submitted by:',
      name: data.submittedByName.toUpperCase(),
      role: 'District Field Adviser',
      date: data.submittedByDate
    },
    noted: {
      label: 'Noted by:',
      name: (data.notedByName ?? '').toUpperCase(),
      role: 'Dist. Com. Chairman/ Dist. Commissioner',
      date: data.notedByDate
    },
    // Processed/Approved By print the same "Date" caption as the other two, but have no bound
    // date value anywhere in the data model — same gap the on-screen replica has (see
    // RegistrationSignatureBlock usage in DistrictCommitteeRegistrationForm.tsx), kept
    // consistent here rather than inventing one export-only.
    processed: {
      label: 'Processed by:',
      name: (data.processedByName ?? '').toUpperCase(),
      role: 'Registration Processor'
    },
    approved: {
      label: 'Approved by:',
      name: (data.approvedByName ?? '').toUpperCase(),
      role: 'Council Executive'
    }
  }
}

function filenameFor(data: DistrictCommitteeRegistrationExportData): string {
  return `DistrictCommitteeRegistration_${data.committee.name}_${data.schoolYear}`.replace(
    /[^0-9a-z_-]/gi,
    '_'
  )
}

// ───────────────────────── PDF (also the View preview) ─────────────────────────
// A copy of the printed District Committee Registration Form booklet page itself, not the
// on-screen replica's app styling: black ink only, the trefoil beside "GIRL SCOUTS OF THE
// PHILIPPINES", Times for the form's own printed wording and Helvetica inside the roster table,
// blank lines with "Region"/"Council" printed after them, fill-in underlines rather than boxes,
// a plain unfilled table header, and "P" (not ₱) before every amount — same as the paper.
// Every position below is measured off a scan of that page and scaled onto A4 portrait (30pt
// side margins). The footer is laid out from the roster table's bottom edge, so it still
// follows the table if an older filing carries more than the form's 9 Member rows.

type Rgb = [number, number, number]
const PDF_INK: Rgb = [0, 0, 0]
const SERIF = 'times'
const SANS = 'helvetica'
const PDF_PAGE_WIDTH = 595.28
const PDF_MARGIN = 30
const PDF_RIGHT = PDF_PAGE_WIDTH - PDF_MARGIN
/** Position, Name, MM, DD, YY, Group Represented, Beneficiary — the scan's own proportions. */
const TABLE_COLUMN_WIDTHS = [98, 206, 21, 21, 21, 87, 81.28]
/** Where the footer's right-hand column (Noted/Processed/Approved by) starts. */
const FOOTER_RIGHT_X = 309
/** Every remittance amount's "P", and the blank after it. */
const AMOUNT_P_X = 206
const AMOUNT_BLANK: [number, number] = [217, 266]
const NBSP = ' '

const sum = (values: number[]): number => values.reduce((s, v) => s + v, 0)

function countText(n: number): string {
  return n ? String(n) : ''
}

function amountText(n: number | undefined): string {
  return n ? peso(n) : ''
}

/** "Northern Luzon Region" → "Northern Luzon" — the form prints the word "Region"/"Council"
 *  itself after its blank, so only the name goes on the line. */
function withoutTrailingWord(value: string, word: string): string {
  return value.toLowerCase().endsWith(` ${word.toLowerCase()}`)
    ? value.slice(0, -(word.length + 1))
    : value
}

/** The trefoil in solid black — the printed form is one-colour, so its mark prints black, not
 *  the app's green. Recoloured on a canvas (green ribbon → black; the white details and the
 *  transparent background stay clear); falls back to the original mark if that's unavailable. */
async function inkLogoDataUrl(): Promise<string | null> {
  const logo = await getReportLogoDataUrl()
  if (!logo) return null
  try {
    const img = document.createElement('img')
    img.src = logo
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return logo
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const d = pixels.data
    for (let i = 0; i < d.length; i += 4) {
      const luminance = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255
      d[i + 3] = Math.round(d[i + 3] * Math.min(1, (1 - luminance) / 0.6))
      d[i] = 0
      d[i + 1] = 0
      d[i + 2] = 0
    }
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return logo
  }
}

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
  doc.setFontSize(opts.size ?? 8.5)
  if (text) doc.text(text, x, y, { align: opts.align ?? 'left' })
  return doc.getTextWidth(text)
}

/** A fill-in blank — an underline from x1 to x2 just under baseline y, `value` typed on it. */
function pdfBlank(
  doc: jsPDF,
  x1: number,
  x2: number,
  y: number,
  value = '',
  align: 'left' | 'center' = 'center'
): void {
  doc.setLineWidth(0.5)
  doc.line(x1, y + 1.5, x2, y + 1.5)
  if (!value) return
  pdfText(doc, value, align === 'center' ? (x1 + x2) / 2 : x1 + 3, y, {
    font: SANS,
    size: 8,
    align
  })
}

/** The form's own "------" leader running from a label out to its "P". */
function pdfDashes(doc: jsPDF, x1: number, x2: number, y: number): void {
  doc.setFont(SERIF, 'normal')
  doc.setFontSize(8.5)
  const count = Math.floor((x2 - x1) / doc.getTextWidth('-'))
  if (count > 0) doc.text('-'.repeat(count), x1, y)
}

function pdfAmount(doc: jsPDF, y: number, value: string): void {
  pdfText(doc, 'P', AMOUNT_P_X, y)
  pdfBlank(doc, AMOUNT_BLANK[0], AMOUNT_BLANK[1], y, value)
}

/** Label/blank pairs along one indented line, each blank running out to its own fixed end. */
function pdfFillLine(
  doc: jsPDF,
  y: number,
  parts: [label: string, value: string, end: number][]
): void {
  let x = 40
  for (const [label, value, end] of parts) {
    x += pdfText(doc, label, x, y) + 2
    pdfBlank(doc, x, Math.max(end, x + 12), y, value)
    x = end + 3
  }
}

/** A signature line plus its Date line, the role and "Date" captioned under each. */
function pdfSignature(
  doc: jsPDF,
  s: SignatoryColumn,
  x1: number,
  x2: number,
  date: [number, number],
  y: number
): void {
  doc.setLineWidth(0.5)
  doc.line(x1, y, x2, y)
  doc.line(date[0], y, date[1], y)
  const nameMid = (x1 + x2) / 2
  const dateMid = (date[0] + date[1]) / 2
  if (s.name)
    pdfText(doc, s.name, nameMid, y - 2.5, { font: SANS, size: 8, bold: true, align: 'center' })
  if (s.date)
    pdfText(doc, formatDate(s.date), dateMid, y - 2.5, { font: SANS, size: 7.5, align: 'center' })
  pdfText(doc, s.role, nameMid, y + 10.5, { align: 'center' })
  pdfText(doc, 'Date', dateMid, y + 10.5, { align: 'center' })
}

function drawPdfHeader(
  doc: jsPDF,
  data: DistrictCommitteeRegistrationExportData,
  logo: string | null
): void {
  const mid = PDF_PAGE_WIDTH / 2
  doc.setTextColor(...PDF_INK)
  doc.setDrawColor(...PDF_INK)

  // Nº / Series top-left, "Regional Copy" top-right.
  const noWidth = pdfText(doc, 'Nº', PDF_MARGIN, 50, { size: 14, bold: true })
  if (data.controlNo) {
    pdfText(doc, data.controlNo, PDF_MARGIN + noWidth + 6, 50, { font: SANS, size: 11 })
  }
  const seriesX = PDF_MARGIN + 3
  const seriesWidth = pdfText(doc, 'Series', seriesX, 63)
  if (data.series) pdfText(doc, data.series, seriesX + seriesWidth + 3, 63)
  else pdfBlank(doc, seriesX + seriesWidth + 3, seriesX + seriesWidth + 33, 63)
  pdfText(doc, 'Regional Copy', PDF_RIGHT, 54, { size: 9, bold: true, align: 'right' })

  // The trefoil and "GIRL SCOUTS OF THE PHILIPPINES" centered as one unit, the HQ lines
  // centered under the title text itself.
  const title = 'GIRL SCOUTS OF THE PHILIPPINES'
  doc.setFont(SERIF, 'bold')
  doc.setFontSize(12.5)
  const titleWidth = doc.getTextWidth(title)
  const logoWidth = 31
  const logoHeight = 32
  const gap = 7
  const unitX = mid - (logoWidth + gap + titleWidth) / 2
  if (logo) doc.addImage(logo, 'PNG', unitX, 42, logoWidth, logoHeight, undefined, 'FAST')
  const titleX = unitX + logoWidth + gap
  const titleMid = titleX + titleWidth / 2
  pdfText(doc, title, titleX, 64, { size: 12.5, bold: true })
  pdfText(doc, 'NATIONAL HEADQUARTERS', titleMid, 76, { size: 9, align: 'center' })
  pdfText(doc, '901 Padre Faura St., Ermita, 1000 Manila', titleMid, 85, {
    size: 7,
    align: 'center'
  })

  pdfText(doc, 'DISTRICT COMMITTEE REGISTRATION FORM', mid, 114, {
    size: 12,
    bold: true,
    align: 'center'
  })

  // "__________ Region" / "__________ Council" — two blanks of one shared width, centered as a
  // unit, the Council's own region/council name typed on each.
  const regionName = withoutTrailingWord(orgHeader.region, 'Region')
  const councilName = withoutTrailingWord(orgHeader.council, 'Council')
  doc.setFont(SANS, 'normal')
  doc.setFontSize(8)
  const blankWidth = Math.max(
    64,
    doc.getTextWidth(regionName) + 12,
    doc.getTextWidth(councilName) + 12
  )
  doc.setFont(SERIF, 'normal')
  doc.setFontSize(8.5)
  const blankX = mid - (blankWidth + 3 + doc.getTextWidth('Council')) / 2
  pdfBlank(doc, blankX, blankX + blankWidth, 125, regionName)
  pdfText(doc, 'Region', blankX + blankWidth + 3, 125)
  pdfBlank(doc, blankX, blankX + blankWidth, 136.5, councilName)
  pdfText(doc, 'Council', blankX + blankWidth + 3, 136.5)
}

function drawPdfCommitteeInfo(doc: jsPDF, data: DistrictCommitteeRegistrationExportData): void {
  const committee = data.committee
  let w = pdfText(doc, 'District Committee Name:', PDF_MARGIN, 159)
  pdfBlank(doc, PDF_MARGIN + w + 3, 306, 159, committee.name, 'left')

  // The form gives the address two lines — the second runs under "Address" itself, beside
  // Tel. No. — so a long one wraps onto it instead of running off the first.
  w = pdfText(doc, 'Address', 315, 159)
  const addressX = 315 + w + 4
  doc.setFont(SANS, 'normal')
  doc.setFontSize(8)
  const [address1 = '', ...addressRest] = committee.address
    ? (doc.splitTextToSize(committee.address, PDF_RIGHT - addressX - 6) as string[])
    : []
  const address2 = addressRest.length
    ? ((doc.splitTextToSize(addressRest.join(' '), PDF_RIGHT - 320 - 6) as string[])[0] ?? '')
    : ''
  pdfBlank(doc, addressX, PDF_RIGHT, 159, address1, 'left')

  w = pdfText(doc, 'District Committee Tel. No. :', PDF_MARGIN, 175)
  pdfBlank(doc, PDF_MARGIN + w + 3, 306, 175, committee.telNo ?? '', 'left')
  pdfBlank(doc, 320, PDF_RIGHT, 175, address2, 'left')

  // "Registration Status : Re-registered ____ New ____" — the chosen status checked on its blank.
  w = pdfText(doc, 'Registration Status : Re-registered', PDF_MARGIN, 192)
  const reRegX = PDF_MARGIN + w + 3
  pdfBlank(doc, reRegX, reRegX + 40, 192)
  w = pdfText(doc, 'New', reRegX + 44, 192)
  const newX = reRegX + 44 + w + 3
  pdfBlank(doc, newX, newX + 48, 192)
  drawCheckmark(doc, data.registrationStatus === 're-registered' ? reRegX + 20 : newX + 24, 189, 6)
}

/** Draws the 17-row roster and returns its bottom edge. */
function drawPdfMembersTable(doc: jsPDF, data: DistrictCommitteeRegistrationExportData): number {
  const head: RowInput[] = [
    [
      { content: 'POSITION', rowSpan: 2 },
      { content: 'NAME', styles: { minCellHeight: 14 } },
      { content: 'Birthdate', colSpan: 3, styles: { minCellHeight: 14 } },
      { content: 'Group\nRepresented', rowSpan: 2 },
      { content: 'Beneficiary', rowSpan: 2 }
    ],
    ['(Last Name, First Name, M.I.)', 'MM', 'DD', 'YY']
  ]
  const body: RowInput[] = orderedMemberRows(data.members).map((m) => {
    const [mm, dd, yy] = splitBirthdate(m.birthdate)
    return [m.position, m.fullName, mm, dd, yy, m.groupRepresented ?? '', m.beneficiary ?? '']
  })
  autoTable(doc, {
    startY: 205,
    margin: { left: PDF_MARGIN, right: PDF_PAGE_WIDTH - PDF_MARGIN - sum(TABLE_COLUMN_WIDTHS) },
    theme: 'grid',
    head,
    body,
    rowPageBreak: 'avoid',
    styles: {
      font: SANS,
      fontSize: 7.5,
      fontStyle: 'normal',
      textColor: PDF_INK,
      lineColor: PDF_INK,
      lineWidth: 0.5,
      fillColor: false,
      cellPadding: { top: 1, bottom: 1, left: 3, right: 3 },
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: {
      fontSize: 7,
      fontStyle: 'normal',
      textColor: PDF_INK,
      fillColor: false,
      halign: 'center',
      minCellHeight: 11.5
    },
    bodyStyles: { minCellHeight: 19.8 },
    columnStyles: Object.fromEntries(
      TABLE_COLUMN_WIDTHS.map((cellWidth, i) => [
        i,
        { cellWidth, halign: i >= 2 && i <= 4 ? ('center' as const) : ('left' as const) }
      ])
    )
  })
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
}

function drawPdfFooter(
  doc: jsPDF,
  data: DistrictCommitteeRegistrationExportData,
  tableBottom: number
): void {
  let t = tableBottom
  if (t + 205 > doc.internal.pageSize.getHeight() - 20) {
    doc.addPage('a4', 'portrait')
    t = 30
  }
  const sig = signatoryColumns(data)
  const counts = memberCounts(data.members)
  const r = data.remittance
  const dateText = (value?: string) => (value ? formatDate(value) : '')

  // Left column — Submitted by, then the Council Action Remittance block.
  pdfText(doc, 'Submitted by:', PDF_MARGIN, t + 16, { size: 9, bold: true })
  pdfSignature(doc, sig.submitted, PDF_MARGIN, 151, [173, 266], t + 31)
  pdfText(doc, 'COUNCIL ACTION REMITTANCE', 155, t + 64, { size: 9.5, bold: true, align: 'center' })

  let y = t + 76.5
  pdfText(doc, 'Members :', PDF_MARGIN, y)
  let x = 71 + pdfText(doc, 'Re-reg.', 71, y) + 1
  pdfBlank(doc, x, x + 22, y, countText(counts.reReg))
  x += 25
  x += pdfText(doc, 'New', x, y) + 1
  pdfBlank(doc, x, x + 22, y, countText(counts.new))
  pdfAmount(doc, y, amountText(r.memberFeeTotal))

  y = t + 89
  pdfDashes(
    doc,
    PDF_MARGIN + pdfText(doc, 'Program Development Fund', PDF_MARGIN, y) + 3,
    AMOUNT_P_X - 3,
    y
  )
  pdfAmount(doc, y, amountText(r.programDevelopmentFund))

  y = t + 102
  pdfText(doc, 'Contribution to the Mutual Assistance Fund', PDF_MARGIN, y)
  pdfAmount(doc, y, amountText(r.mutualAssistanceFundContribution))

  y = t + 115.5
  pdfDashes(doc, 99.5 + pdfText(doc, 'Total Remittance', 99.5, y) + 3, AMOUNT_P_X - 3, y)
  pdfAmount(doc, y, amountText(r.totalRemittance))

  // The D.C. Group Fee is printed on the form itself ("P   22.50"), no blank under it.
  y = t + 141
  const feeLabel = 'D.C. Group Fee (To be retained by Council)'
  pdfDashes(doc, PDF_MARGIN + pdfText(doc, feeLabel, PDF_MARGIN, y) + 1, AMOUNT_P_X - 3, y)
  pdfText(doc, 'P', AMOUNT_P_X, y)
  if (data.dcGroupFee != null) pdfText(doc, peso(data.dcGroupFee), AMOUNT_BLANK[0] + 18, y)

  pdfFillLine(doc, t + 153.5, [
    ['Paid under R.O.R. No.', data.rorNo ?? '', 170],
    ['Date', dateText(data.rorDate), 266]
  ])
  pdfFillLine(doc, t + 167, [
    ['DCCR No.', data.dccrNo ?? '', 133],
    ['Date of Deposit', dateText(data.dateOfDeposit), 266]
  ])
  pdfFillLine(doc, t + 180.5, [
    ['DCCR Sum No.', data.dccrSumNo ?? '', 133],
    ['Branch Code', data.branchCode ?? '', 266]
  ])
  pdfFillLine(doc, t + 194.5, [
    ['Adult Cards Issued : From', data.cardsIssued.adultsFrom ?? '', 182],
    ['To', data.cardsIssued.adultsTo ?? '', 266]
  ])

  // Right column — Noted, Processed, and Approved by. Noted by sits level with Submitted by
  // (label and signature line both), side by side across the two columns.
  const dateLine: [number, number] = [473, PDF_RIGHT]
  pdfText(doc, 'Noted by:', FOOTER_RIGHT_X, t + 16, { size: 9, bold: true })
  pdfSignature(doc, sig.noted, FOOTER_RIGHT_X, 460, dateLine, t + 31)
  pdfText(doc, 'Processed by:', FOOTER_RIGHT_X, t + 78)
  pdfSignature(doc, sig.processed, FOOTER_RIGHT_X, 460, dateLine, t + 112.5)
  pdfText(doc, 'Approved by:', FOOTER_RIGHT_X, t + 151)
  pdfSignature(doc, sig.approved, FOOTER_RIGHT_X, 460, dateLine, t + 182)
}

export async function buildDistrictCommitteeRegistrationPdfDoc(
  data: DistrictCommitteeRegistrationExportData
) {
  const doc = createPdf('portrait')
  drawPdfHeader(doc, data, await inkLogoDataUrl())
  drawPdfCommitteeInfo(doc, data)
  drawPdfFooter(doc, data, drawPdfMembersTable(doc, data))
  return doc
}

export async function exportDistrictCommitteeRegistrationPdf(
  data: DistrictCommitteeRegistrationExportData
) {
  const doc = await buildDistrictCommitteeRegistrationPdfDoc(data)
  savePdf(doc, `${filenameFor(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────
// The same paper-form copy as the PDF above, with the same measurements (twips: 1pt = 20).
// Word has no absolute positioning, so the layout is built from fixed-width borderless tables
// instead — one per line of fill-in blanks (a blank is a cell carrying only a bottom rule), the
// roster as the one ruled table, and the footer as a two-column table holding each side's own
// stack. The "------" leaders are real hyphen-leader tab stops, like a typed form's.

const W_SERIF = 'Times New Roman'
const W_SANS = 'Arial'
/** Same 30pt side margins as the PDF — A4 portrait is 11906 twips wide. */
const W_MARGIN = 600
const twips = (pt: number): number => Math.round(pt * 20)
const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const W_NO_BORDERS = {
  top: W_NONE,
  bottom: W_NONE,
  left: W_NONE,
  right: W_NONE,
  insideHorizontal: W_NONE,
  insideVertical: W_NONE
}

interface WRunOptions {
  size?: number
  bold?: boolean
  font?: string
  underline?: boolean
}

function wRun(text: string, opts: WRunOptions = {}): TextRun {
  return new TextRun({
    text,
    font: opts.font ?? W_SERIF,
    size: Math.round((opts.size ?? 8.5) * 2),
    bold: opts.bold,
    underline: opts.underline ? { type: UnderlineType.SINGLE, color: '000000' } : undefined
  })
}

/** A value typed onto the form, as opposed to its own printed wording. */
const wValue = (text: string): TextRun => wRun(text, { font: W_SANS, size: 8 })
const wTab = (): TextRun => new TextRun({ children: [new Tab()] })

/** An inline underlined blank (`value` centered on it) for blanks too short to be a cell. */
function wInlineBlank(value: string, width: number): TextRun {
  const pad = Math.max(2, Math.round((width - value.length * 2.4) / 2))
  return wRun(NBSP.repeat(pad) + value + NBSP.repeat(pad), {
    font: W_SANS,
    size: 8,
    underline: true
  })
}

interface WParaOptions {
  align?: 'left' | 'center' | 'right'
  /** Space above, in points. */
  before?: number
  /** An exact line height in points — pins empty/spacer paragraphs, which Word would otherwise
   *  size by its own (much larger) default font. */
  line?: number
  indentLeft?: number
  indentRight?: number
  tabStops?: {
    type: (typeof TabStopType)[keyof typeof TabStopType]
    position: number
    leader?: (typeof LeaderType)[keyof typeof LeaderType]
  }[]
}

function wPara(children: (TextRun | ImageRun)[], opts: WParaOptions = {}): Paragraph {
  return new Paragraph({
    alignment:
      opts.align === 'center'
        ? AlignmentType.CENTER
        : opts.align === 'right'
          ? AlignmentType.RIGHT
          : AlignmentType.LEFT,
    spacing: opts.line
      ? {
          before: twips(opts.before ?? 0),
          after: 0,
          line: twips(opts.line),
          lineRule: LineRuleType.EXACT
        }
      : { before: twips(opts.before ?? 0), after: 0, line: 240, lineRule: LineRuleType.AUTO },
    indent:
      opts.indentLeft || opts.indentRight
        ? { left: twips(opts.indentLeft ?? 0), right: twips(opts.indentRight ?? 0) }
        : undefined,
    tabStops: opts.tabStops?.map((stop) => ({ ...stop, position: twips(stop.position) })),
    children
  })
}

/** Exactly `pt` points of vertical space. */
const wSpace = (pt: number): Paragraph => wPara([], { line: pt })

interface WCellSpec {
  /** In points. */
  width: number
  text?: string
  runs?: TextRun[]
  children?: (Paragraph | Table)[]
  /** A fill-in blank — the cell carries just a bottom rule. */
  rule?: boolean
  align?: 'left' | 'center' | 'right'
  run?: WRunOptions
  para?: WParaOptions
  top?: boolean
}

function wCell(spec: WCellSpec): TableCell {
  const runs = spec.runs ?? (spec.text ? [wRun(spec.text, spec.run)] : [])
  return new TableCell({
    width: { size: twips(spec.width), type: WidthType.DXA },
    borders: { top: W_NONE, left: W_NONE, right: W_NONE, bottom: spec.rule ? W_RULE : W_NONE },
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    verticalAlign: spec.top ? VerticalAlign.TOP : VerticalAlign.BOTTOM,
    children: spec.children ?? [
      runs.length
        ? wPara(runs, { align: spec.align ?? (spec.rule ? 'center' : 'left'), ...spec.para })
        : wSpace(10)
    ]
  })
}

/** A borderless fixed-width layout table — every row takes the first row's column widths. */
function wLayout(rows: WCellSpec[][], opts: { center?: boolean } = {}): Table {
  const widths = rows[0].map((c) => twips(c.width))
  return new Table({
    width: { size: sum(widths), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    alignment: opts.center ? AlignmentType.CENTER : undefined,
    borders: W_NO_BORDERS,
    rows: rows.map((cells) => new TableRow({ children: cells.map(wCell) }))
  })
}

/** A signature line + Date line with their captions — `widths` is [name, gap, date, rest]. */
function wSignature(s: SignatoryColumn, widths: [number, number, number, number]): Table {
  const [nameWidth, gap, dateWidth, rest] = widths
  const tail = rest > 0 ? [{ width: rest }] : []
  return wLayout([
    [
      {
        width: nameWidth,
        rule: true,
        runs: s.name ? [wRun(s.name, { font: W_SANS, size: 8, bold: true })] : []
      },
      { width: gap },
      { width: dateWidth, rule: true, runs: s.date ? [wValue(formatDate(s.date))] : [] },
      ...tail
    ],
    [
      { width: nameWidth, text: s.role, align: 'center' },
      { width: gap },
      { width: dateWidth, text: 'Date', align: 'center' },
      ...tail
    ]
  ])
}

function wHeader(data: DistrictCommitteeRegistrationExportData, logo: string | null): Table {
  const corner: (Paragraph | Table)[] = [
    wPara([
      wRun('Nº', { size: 14, bold: true }),
      ...(data.controlNo ? [wRun(`  ${data.controlNo}`, { font: W_SANS, size: 11 })] : [])
    ]),
    wPara([wRun('Series '), data.series ? wRun(data.series) : wInlineBlank('', 14)])
  ]
  // The title's own cell is sized to the title itself (Times New Roman Bold 12.5pt) so the
  // trefoil sits right beside it, like the form's, with the HQ lines centered under the title.
  const letterhead = wLayout(
    [
      [
        {
          width: 36,
          top: true,
          children: [
            wPara(
              logo
                ? [
                    new ImageRun({
                      type: 'png',
                      data: logo,
                      transformation: { width: 41, height: 43 }
                    })
                  ]
                : []
            )
          ]
        },
        {
          width: 226,
          top: true,
          children: [
            wPara([wRun('GIRL SCOUTS OF THE PHILIPPINES', { size: 12.5, bold: true })], {
              align: 'center',
              before: 7
            }),
            wPara([wRun('NATIONAL HEADQUARTERS', { size: 9 })], { align: 'center' }),
            wPara([wRun('901 Padre Faura St., Ermita, 1000 Manila', { size: 7 })], {
              align: 'center'
            })
          ]
        }
      ]
    ],
    { center: true }
  )
  return wLayout([
    [
      { width: 120, top: true, children: corner },
      { width: 295.28, top: true, children: [letterhead, wSpace(1)] },
      {
        width: 120,
        top: true,
        children: [
          wPara([wRun('Regional Copy', { size: 9, bold: true })], { align: 'right', before: 6 })
        ]
      }
    ]
  ])
}

function wRegionCouncil(): Table {
  return wLayout(
    [
      [
        { width: 100, rule: true, runs: [wValue(withoutTrailingWord(orgHeader.region, 'Region'))] },
        { width: 3 },
        { width: 34, text: 'Region' }
      ],
      [
        {
          width: 100,
          rule: true,
          runs: [wValue(withoutTrailingWord(orgHeader.council, 'Council'))]
        },
        { width: 3 },
        { width: 34, text: 'Council' }
      ]
    ],
    { center: true }
  )
}

/** Splits text at the last space that keeps the first part within `maxChars` characters. */
function splitAtChars(text: string, maxChars: number): [string, string] {
  if (text.length <= maxChars) return [text, '']
  const cut = text.lastIndexOf(' ', maxChars)
  const at = cut > 0 ? cut : maxChars
  return [text.slice(0, at), text.slice(at).trim()]
}

function wCommitteeInfo(data: DistrictCommitteeRegistrationExportData): (Paragraph | Table)[] {
  const committee = data.committee
  const [address1, address2] = splitAtChars(committee.address ?? '', 48)
  const check = [wRun('✓', { font: 'Segoe UI Symbol', size: 9 })]
  const reReg = data.registrationStatus === 're-registered'
  // Each label cell is sized to its own Times New Roman 8.5pt text so the blank starts right
  // after it, the way the form's underlines do.
  return [
    wLayout([
      [
        { width: 92, text: 'District Committee Name:' },
        { width: 184, rule: true, align: 'left', runs: [wValue(` ${committee.name}`)] },
        { width: 9 },
        { width: 32, text: 'Address' },
        { width: 218.28, rule: true, align: 'left', runs: [wValue(` ${address1}`)] }
      ]
    ]),
    wSpace(5),
    wLayout([
      [
        { width: 102, text: 'District Committee Tel. No. :' },
        { width: 174, rule: true, align: 'left', runs: [wValue(` ${committee.telNo ?? ''}`)] },
        { width: 14 },
        { width: 245.28, rule: true, align: 'left', runs: [wValue(` ${address2}`)] }
      ]
    ]),
    wSpace(5),
    wLayout([
      [
        { width: 119, text: 'Registration Status : Re-registered' },
        { width: 40, rule: true, runs: reReg ? check : [] },
        { width: 4 },
        { width: 17, text: 'New' },
        { width: 48, rule: true, runs: reReg ? [] : check },
        { width: 307.28 }
      ]
    ])
  ]
}

function wMembersTable(data: DistrictCommitteeRegistrationExportData): Table {
  const widths = TABLE_COLUMN_WIDTHS.map(twips)
  const cell = (
    text: string | string[],
    col: number,
    opts: { span?: number; merge?: 'restart' | 'continue'; center?: boolean; size?: number } = {}
  ) => {
    const lines = (Array.isArray(text) ? text : [text]).filter(Boolean)
    return new TableCell({
      columnSpan: opts.span,
      verticalMerge:
        opts.merge === 'restart'
          ? VerticalMergeType.RESTART
          : opts.merge === 'continue'
            ? VerticalMergeType.CONTINUE
            : undefined,
      width: { size: sum(widths.slice(col, col + (opts.span ?? 1))), type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 0, bottom: 0, left: 60, right: 60 },
      children: lines.length
        ? lines.map((line) =>
            wPara([wRun(line, { font: W_SANS, size: opts.size ?? 7.5 })], {
              align: opts.center ? 'center' : 'left'
            })
          )
        : [wSpace(8)]
    })
  }
  const head = { center: true, size: 7 }
  const rows = [
    new TableRow({
      height: { value: twips(14), rule: HeightRule.ATLEAST },
      children: [
        cell('POSITION', 0, { ...head, merge: 'restart' }),
        cell('NAME', 1, head),
        cell('Birthdate', 2, { ...head, span: 3 }),
        cell(['Group', 'Represented'], 5, { ...head, merge: 'restart' }),
        cell('Beneficiary', 6, { ...head, merge: 'restart' })
      ]
    }),
    new TableRow({
      height: { value: twips(11.5), rule: HeightRule.ATLEAST },
      children: [
        cell('', 0, { merge: 'continue' }),
        cell('(Last Name, First Name, M.I.)', 1, head),
        cell('MM', 2, head),
        cell('DD', 3, head),
        cell('YY', 4, head),
        cell('', 5, { merge: 'continue' }),
        cell('', 6, { merge: 'continue' })
      ]
    }),
    ...orderedMemberRows(data.members).map((m) => {
      const [mm, dd, yy] = splitBirthdate(m.birthdate)
      return new TableRow({
        height: { value: twips(19.8), rule: HeightRule.ATLEAST },
        children: [
          cell(m.position, 0),
          cell(m.fullName, 1),
          cell(mm, 2, { center: true }),
          cell(dd, 3, { center: true }),
          cell(yy, 4, { center: true }),
          cell(m.groupRepresented ?? '', 5),
          cell(m.beneficiary ?? '', 6)
        ]
      })
    })
  ]
  return new Table({
    width: { size: sum(widths), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: {
      top: W_RULE,
      bottom: W_RULE,
      left: W_RULE,
      right: W_RULE,
      insideHorizontal: W_RULE,
      insideVertical: W_RULE
    },
    rows
  })
}

function wFooter(data: DistrictCommitteeRegistrationExportData): Table {
  const sig = signatoryColumns(data)
  const counts = memberCounts(data.members)
  const r = data.remittance
  const dateText = (value?: string) => (value ? formatDate(value) : '')
  const leftWidth = FOOTER_RIGHT_X - PDF_MARGIN
  const rightWidth = PDF_RIGHT - FOOTER_RIGHT_X

  // Remittance lines: label (to the "P"), "P", the amount blank, then the column's remainder.
  const labelWidth = AMOUNT_P_X - PDF_MARGIN
  const leader = [{ type: TabStopType.RIGHT, position: labelWidth - 3, leader: LeaderType.HYPHEN }]
  // The form spaces these lines out a little more than plain single spacing.
  const lineGap = 2.5
  const amount = (value: string): WCellSpec[] => [
    { width: AMOUNT_BLANK[0] - AMOUNT_P_X, text: 'P' },
    { width: AMOUNT_BLANK[1] - AMOUNT_BLANK[0], rule: true, runs: value ? [wValue(value)] : [] },
    { width: FOOTER_RIGHT_X - AMOUNT_BLANK[1] }
  ]
  const remittance = wLayout([
    [
      {
        width: labelWidth,
        runs: [
          wRun('Members :'),
          wTab(),
          wRun('Re-reg.'),
          wInlineBlank(countText(counts.reReg), 9),
          wRun(' New'),
          wInlineBlank(countText(counts.new), 9)
        ],
        para: { before: lineGap, tabStops: [{ type: TabStopType.LEFT, position: 71 - PDF_MARGIN }] }
      },
      ...amount(amountText(r.memberFeeTotal))
    ],
    [
      {
        width: labelWidth,
        runs: [wRun('Program Development Fund'), wTab()],
        para: { before: lineGap, tabStops: leader }
      },
      ...amount(amountText(r.programDevelopmentFund))
    ],
    [
      {
        width: labelWidth,
        text: 'Contribution to the Mutual Assistance Fund',
        para: { before: lineGap }
      },
      ...amount(amountText(r.mutualAssistanceFundContribution))
    ],
    [
      {
        width: labelWidth,
        runs: [wRun('Total Remittance'), wTab()],
        para: { before: lineGap, indentLeft: 99.5 - PDF_MARGIN, tabStops: leader }
      },
      ...amount(amountText(r.totalRemittance))
    ]
  ])
  const groupFee = wLayout([
    [
      {
        width: labelWidth,
        runs: [wRun('D.C. Group Fee (To be retained by Council)'), wTab()],
        para: { tabStops: leader }
      },
      { width: AMOUNT_BLANK[0] - AMOUNT_P_X, text: 'P' },
      {
        width: AMOUNT_BLANK[1] - AMOUNT_BLANK[0],
        runs: data.dcGroupFee != null ? [wRun(peso(data.dcGroupFee))] : [],
        para: { indentLeft: 18 }
      },
      { width: FOOTER_RIGHT_X - AMOUNT_BLANK[1] }
    ]
  ])
  // The indented fill-in lines under it — [label width, value, blank width] per pair.
  const fillLine = (parts: [label: string, labelW: number, value: string, blankW: number][]) => {
    const cells: WCellSpec[] = [{ width: 10 }]
    parts.forEach(([label, labelW, value, blankW], i) => {
      if (i > 0) cells.push({ width: 3 })
      cells.push({ width: labelW, text: label })
      cells.push({ width: blankW, rule: true, runs: value ? [wValue(value)] : [] })
    })
    cells.push({ width: leftWidth - sum(cells.map((c) => c.width)) })
    return wLayout([cells])
  }

  const left: (Paragraph | Table)[] = [
    wSpace(9),
    wPara([wRun('Submitted by:', { size: 9, bold: true })]),
    wSpace(9),
    wSignature(sig.submitted, [121, 22, 93, leftWidth - 236]),
    wPara([wRun('COUNCIL ACTION REMITTANCE', { size: 9.5, bold: true })], {
      align: 'center',
      before: 11,
      indentRight: leftWidth - 2 * (155 - PDF_MARGIN)
    }),
    wSpace(3),
    remittance,
    wSpace(14),
    groupFee,
    wSpace(2),
    fillLine([
      ['Paid under R.O.R. No.', 81, data.rorNo ?? '', 49],
      ['Date', 18, dateText(data.rorDate), 75]
    ]),
    wSpace(2),
    fillLine([
      ['DCCR No.', 40, data.dccrNo ?? '', 55],
      ['Date of Deposit', 56, dateText(data.dateOfDeposit), 72]
    ]),
    wSpace(2),
    fillLine([
      ['DCCR Sum No.', 57, data.dccrSumNo ?? '', 36],
      ['Branch Code', 47, data.branchCode ?? '', 83]
    ]),
    wSpace(2),
    fillLine([
      ['Adult Cards Issued : From', 92, data.cardsIssued.adultsFrom ?? '', 47],
      ['To', 13, data.cardsIssued.adultsTo ?? '', 71]
    ]),
    wSpace(1)
  ]
  const signatureWidths: [number, number, number, number] = [151, 13, rightWidth - 164, 0]
  // Noted by mirrors the left column's Submitted by spacing exactly, so the two labels and
  // their signature lines sit level with each other.
  const right: (Paragraph | Table)[] = [
    wSpace(9),
    wPara([wRun('Noted by:', { size: 9, bold: true })]),
    wSpace(9),
    wSignature(sig.noted, signatureWidths),
    wPara([wRun('Processed by:')], { before: 22 }),
    wSpace(24),
    wSignature(sig.processed, signatureWidths),
    wPara([wRun('Approved by:')], { before: 14 }),
    wSpace(20),
    wSignature(sig.approved, signatureWidths),
    wSpace(1)
  ]
  const column = (width: number, children: (Paragraph | Table)[]) =>
    new TableCell({
      width: { size: twips(width), type: WidthType.DXA },
      borders: { top: W_NONE, bottom: W_NONE, left: W_NONE, right: W_NONE },
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      verticalAlign: VerticalAlign.TOP,
      children
    })
  return new Table({
    width: { size: twips(leftWidth + rightWidth), type: WidthType.DXA },
    columnWidths: [twips(leftWidth), twips(rightWidth)],
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [new TableRow({ children: [column(leftWidth, left), column(rightWidth, right)] })]
  })
}

export async function exportDistrictCommitteeRegistrationDocx(
  data: DistrictCommitteeRegistrationExportData
) {
  const logo = await inkLogoDataUrl()
  const children: (Paragraph | Table)[] = [
    wHeader(data, logo),
    wPara([wRun('DISTRICT COMMITTEE REGISTRATION FORM', { size: 12, bold: true })], {
      align: 'center',
      before: 16
    }),
    wSpace(3),
    wRegionCouncil(),
    wSpace(12),
    ...wCommitteeInfo(data),
    wSpace(9),
    wMembersTable(data),
    wSpace(3),
    wFooter(data)
  ]
  await saveDocx(children, `${filenameFor(data)}.docx`, false, {
    top: 760,
    right: W_MARGIN,
    bottom: 400,
    left: W_MARGIN
  })
}
