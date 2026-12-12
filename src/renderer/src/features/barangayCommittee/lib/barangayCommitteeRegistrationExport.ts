import type { jsPDF } from 'jspdf'
import autoTable, { type RowInput } from 'jspdf-autotable'
import {
  AlignmentType,
  BorderStyle,
  HeightRule,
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
import { orgHeader, signatories } from '@/shared/data/signatories.data'
import { formatDate } from '@/shared/lib/utils'
import type { BarangayCommittee } from '../types/barangayCommittee.types'
import { createPdf, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import type {
  CardsIssued,
  RegistrationMember,
  RegistrationRemittance
} from '../types/barangayCommitteeRegistration.types'

// Decoupled from the persisted `BarangayCommitteeRegistration` record (barangayCommitteeId
// only) so the same builders work from either a saved record (looked up + joined with its
// BarangayCommittee) or the in-progress form state (which already holds the full committee
// object) — same pattern as features/districtCommittee/lib/districtCommitteeRegistrationExport.ts.
export interface BarangayCommitteeRegistrationExportData {
  committee: BarangayCommittee
  /** The parent District Committee's own Address/Tel. No. — printed beside this committee's on
   *  the paper form, looked up off that District Committee's record by the caller. */
  districtCommitteeAddress?: string
  districtCommitteeTelNo?: string
  schoolYear: string
  dateApplied: string
  registrationStatus: 'new' | 're-registered'
  members: RegistrationMember[]
  submittedByName: string
  submittedByDate?: string
  remittance: RegistrationRemittance
  bcGroupFee?: number
  rorNo?: string
  rorDate?: string
  dccrNo?: string
  dateOfDeposit?: string
  branchCode?: string
  cardsIssued: CardsIssued
  idCardSeriesYear?: string
  processedByName?: string
  approvedByName?: string
}

// ───────────────────────── Shared layout ─────────────────────────
// Both formats copy the printed Barangay Committee Registration Form itself, line for line:
// the centered letterhead (no logo, no N°/Series, no copy label — this form has none); the
// committee's own Name/Address/Tel. No. on the left beside its parent District Committee's
// Number/Address/Tel. No. on the right (the paper labels the left side "District Committee …"
// too); Registration Status; a 13-row POSITION/NAME/Birthdate/REG. STATUS/Beneficiary table
// (4 fixed officer rows + 9 Member rows); then Submitted By over the Council Action Remittance
// block on the left, Processed/Approved By on the right. Times for the letterhead, Helvetica/
// Arial for everything else, "P" (not ₱) before every amount — same as the paper. Every
// position is measured off a scan of that page, scaled onto A4 portrait (30pt side margins).

function peso(n: number | undefined): string {
  return (n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function countText(n: number): string {
  return n ? String(n) : ''
}

function amountText(n: number | undefined): string {
  return n ? peso(n) : ''
}

function dateText(value?: string): string {
  return value ? formatDate(value) : ''
}

const sum = (values: number[]): number => values.reduce((s, v) => s + v, 0)

// The printed form's "Members" remittance line reads "Members: ____Re-reg ____New   P____" —
// Re-reg/New there are headcounts (for hand-tallying off the roster above), not two separate
// peso amounts, and only ONE peso field follows. Derived live from the named `members[]` rather
// than stored, so it can never drift from who's actually on the filing.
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

// The real paper form pre-prints these exact position rows (Chairman through Treasurer), then
// exactly 9 "Member" rows — a fixed 13-row page. Matches useBarangayCommitteeRegistrationForm.ts's
// FIXED_COMMITTEE_POSITIONS/MEMBER_ROW_COUNT exactly.
const FIXED_BC_POSITIONS = ['Chairman', 'Vice-Chairman', 'Secretary', 'Treasurer'] as const
const MEMBER_ROW_COUNT = 9

// Matches each fixed position back to its member (case-insensitively, first match only), then
// lists every other named member, padded out to MEMBER_ROW_COUNT blank "Member" rows — a filing
// with more than 9 real Member entries (an older one saved back when this was an open-ended
// list) keeps every one of them; this only ever adds blanks, never truncates real data.
function orderedMemberRows(members: RegistrationMember[]): RegistrationMember[] {
  const named = members.filter((m) => m.fullName.trim())
  const used = new Set<number>()
  const fixedRows: RegistrationMember[] = FIXED_BC_POSITIONS.map((position) => {
    const idx = named.findIndex(
      (m, i) => !used.has(i) && m.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) return { position, fullName: '', regStatus: 'new' as const }
    used.add(idx)
    return named[idx]
  })
  const memberRows = named
    .filter((_, i) => !used.has(i))
    .map((m) => ({ ...m, position: m.position.trim() || 'Member' }))
  const blankRows: RegistrationMember[] = Array.from(
    { length: Math.max(0, MEMBER_ROW_COUNT - memberRows.length) },
    () => ({ position: 'Member', fullName: '', regStatus: 'new' as const })
  )
  return [...fixedRows, ...memberRows, ...blankRows]
}

/** The paper form's Birthdate column is itself split into MM/DD/YY sub-columns rather than
 *  one free-text date — same split for every export format. */
function splitBirthdate(birthdate?: string): [string, string, string] {
  if (!birthdate) return ['', '', '']
  const [y, m, d] = birthdate.split('-')
  if (!y || !m || !d) return ['', '', '']
  return [m, d, y.slice(-2)]
}

interface SignatoryColumn {
  label: string
  name: string
  role: string
  date?: string
}

// Submitted By (BC Chairman) and Processed by (Registration Processor) sit level with each other
// at the top of the footer, Approved by (Council Executive) below Processed by — unlike District
// Committee's form, there's no separate "Noted by" step here. Approved by defaults to the
// Council Executive's own name when none was typed in.
function signatoryColumns(data: BarangayCommitteeRegistrationExportData) {
  return {
    submitted: {
      label: 'Submitted By:',
      name: data.submittedByName.toUpperCase(),
      role: 'BC Chairman',
      date: data.submittedByDate
    } as SignatoryColumn,
    processed: {
      label: 'Processed by:',
      name: (data.processedByName ?? '').toUpperCase(),
      role: 'Registration Processor'
    } as SignatoryColumn,
    approved: {
      label: 'Approved by:',
      name: (data.approvedByName || signatories.councilExecutive).toUpperCase(),
      role: 'Council Executive'
    } as SignatoryColumn
  }
}

function filenameFor(data: BarangayCommitteeRegistrationExportData): string {
  return `BarangayCommitteeRegistration_${data.committee.name}_${data.schoolYear}`.replace(
    /[^0-9a-z_-]/gi,
    '_'
  )
}

// ───────────────────────── PDF (also the View preview) ─────────────────────────

type Rgb = [number, number, number]
const PDF_INK: Rgb = [0, 0, 0]
const SERIF = 'times'
const SANS = 'helvetica'
const PDF_PAGE_WIDTH = 595.28
const PDF_MARGIN = 30
const PDF_RIGHT = PDF_PAGE_WIDTH - PDF_MARGIN
/** Position, Name, MM, DD, YY, Re-reg, New, Beneficiary — the scan's own proportions. */
const TABLE_COLUMN_WIDTHS = [73, 162.4, 35, 37.9, 39.9, 36, 36, 115.08]
/** Where the footer's right-hand column (Processed/Approved by) and the right half of the
 *  committee info rows start. */
const RIGHT_X = 265.4
const INFO_RIGHT_X = 302.4
/** Every remittance amount's "P", and the blank after it. */
const AMOUNT_P_X = 180.8
const AMOUNT_BLANK: [number, number] = [195.4, 239.1]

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
  doc.setFont(opts.font ?? SANS, opts.bold ? 'bold' : 'normal')
  doc.setFontSize(opts.size ?? 7)
  if (text) doc.text(text, x, y, { align: opts.align ?? 'left' })
  return doc.getTextWidth(text)
}

/** A fill-in blank — an underline from x1 to x2 just under baseline y, `value` typed on it. */
function pdfBlank(doc: jsPDF, x1: number, x2: number, y: number, value = ''): void {
  doc.setLineWidth(0.5)
  doc.line(x1, y + 1.5, x2, y + 1.5)
  if (value) pdfText(doc, value, (x1 + x2) / 2, y, { size: 7, align: 'center' })
}

/** The form's own "------" leader running from a label out to its "P". */
function pdfDashes(doc: jsPDF, x1: number, x2: number, y: number): void {
  doc.setFont(SANS, 'normal')
  doc.setFontSize(7)
  const count = Math.floor((x2 - x1) / doc.getTextWidth('-'))
  if (count > 0) doc.text('-'.repeat(count), x1, y)
}

function pdfAmount(doc: jsPDF, y: number, value: string): void {
  pdfText(doc, 'P', AMOUNT_P_X, y)
  pdfBlank(doc, AMOUNT_BLANK[0], AMOUNT_BLANK[1], y, value)
}

/** A label followed by its blank, the blank running out to a fixed end. Returns that end. */
function pdfLabeledBlank(
  doc: jsPDF,
  label: string,
  x: number,
  y: number,
  end: number,
  value: string
): number {
  const blankX = x + pdfText(doc, label, x, y) + 2
  pdfBlank(doc, blankX, Math.max(end, blankX + 12), y, value)
  return end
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
  if (s.name) pdfText(doc, s.name, nameMid, y - 2.5, { size: 7.5, bold: true, align: 'center' })
  if (s.date) pdfText(doc, formatDate(s.date), dateMid, y - 2.5, { size: 7, align: 'center' })
  pdfText(doc, s.role, nameMid, y + 8.5, { size: 6.5, align: 'center' })
  pdfText(doc, 'Date', dateMid, y + 8.5, { size: 6.5, align: 'center' })
}

function drawPdfHeader(doc: jsPDF): void {
  const mid = PDF_PAGE_WIDTH / 2
  doc.setTextColor(...PDF_INK)
  doc.setDrawColor(...PDF_INK)
  pdfText(doc, orgHeader.orgName.toUpperCase(), mid, 68, {
    font: SERIF,
    size: 12.5,
    bold: true,
    align: 'center'
  })
  pdfText(doc, 'NATIONAL HEADQUARTERS', mid, 80, { font: SERIF, size: 9, align: 'center' })
  pdfText(doc, '901 Padre Faura St., Ermita, 1000 Manila', mid, 91, {
    font: SERIF,
    size: 7.5,
    align: 'center'
  })
  pdfText(doc, 'BARANGAY COMMITTEE REGISTRATION FORM', mid, 106, {
    font: SERIF,
    size: 9.5,
    bold: true,
    align: 'center'
  })
  pdfText(doc, orgHeader.region, mid, 116.5, { font: SERIF, size: 7.5, align: 'center' })
  pdfText(doc, orgHeader.council, mid, 126, { font: SERIF, size: 7.5, align: 'center' })
}

function drawPdfCommitteeInfo(doc: jsPDF, data: BarangayCommitteeRegistrationExportData): void {
  const c = data.committee
  // Left: this committee's own info — right: its parent District Committee's.
  pdfLabeledBlank(doc, 'District Committee Name', PDF_MARGIN, 146.5, RIGHT_X, c.name)
  pdfLabeledBlank(
    doc,
    'District Committee Number:',
    INFO_RIGHT_X,
    146.5,
    PDF_RIGHT,
    c.districtCommitteeName ?? ''
  )
  pdfLabeledBlank(doc, 'District Committee Address:', PDF_MARGIN, 162, RIGHT_X, c.address ?? '')
  pdfLabeledBlank(
    doc,
    'District Committee Address:',
    INFO_RIGHT_X,
    162,
    PDF_RIGHT,
    data.districtCommitteeAddress ?? ''
  )
  pdfLabeledBlank(doc, 'Tel. No.:', PDF_MARGIN, 177.5, RIGHT_X, c.telNo ?? '')
  pdfLabeledBlank(
    doc,
    'Tel. No.:',
    INFO_RIGHT_X,
    177.5,
    PDF_RIGHT,
    data.districtCommitteeTelNo ?? ''
  )

  // "Registration Status:  ____ Re-reg  ____ New" — the chosen status checked on its blank.
  const y = 192.5
  pdfText(doc, 'Registration Status:', PDF_MARGIN, y)
  pdfBlank(doc, 115.6, 137, y)
  pdfText(doc, 'Re-reg', 140, y)
  pdfBlank(doc, 176, 200.2, y)
  pdfText(doc, 'New', 204, y)
  drawCheckmark(doc, data.registrationStatus === 're-registered' ? 126.3 : 188.1, 189.5, 6)
}

/** Draws the 13-row roster and returns its bottom edge. */
function drawPdfMembersTable(doc: jsPDF, data: BarangayCommitteeRegistrationExportData): number {
  const rows = orderedMemberRows(data.members)
  const head: RowInput[] = [
    [
      { content: 'POSITION', rowSpan: 2 },
      { content: 'NAME' },
      { content: 'Birthdate', colSpan: 3 },
      { content: 'REG. STATUS', colSpan: 2 },
      { content: 'Beneficiary', rowSpan: 2 }
    ],
    ['(Last Name, First Name, M.I.)', 'MM', 'DD', 'YY', 'Re-reg', 'New']
  ]
  const body: RowInput[] = rows.map((m) => {
    const [mm, dd, yy] = splitBirthdate(m.birthdate)
    return [m.position, m.fullName, mm, dd, yy, '', '', m.beneficiary ?? '']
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
      fontSize: 6.5,
      fontStyle: 'normal',
      textColor: PDF_INK,
      lineColor: PDF_INK,
      lineWidth: 0.5,
      fillColor: false,
      cellPadding: { top: 0.8, bottom: 0.8, left: 2.5, right: 2.5 },
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: {
      fontStyle: 'bold',
      fontSize: 6.5,
      textColor: PDF_INK,
      fillColor: false,
      halign: 'center',
      minCellHeight: 11
    },
    bodyStyles: { minCellHeight: 12.8 },
    columnStyles: Object.fromEntries(
      TABLE_COLUMN_WIDTHS.map((cellWidth, i) => [
        i,
        { cellWidth, halign: i <= 1 ? ('left' as const) : ('center' as const) }
      ])
    ),
    // Reg. Status is a bare checkmark in its Re-reg or New column, like the form's own ticks.
    didDrawCell: ({ section, row, column, cell }) => {
      if (section !== 'body') return
      const member = rows[row.index]
      if (!member?.fullName.trim()) return
      const tickColumn = member.regStatus === 're-reg' ? 5 : 6
      if (column.index === tickColumn) {
        drawCheckmark(doc, cell.x + cell.width / 2, cell.y + cell.height / 2, 5.5)
      }
    }
  })
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
}

function drawPdfFooter(
  doc: jsPDF,
  data: BarangayCommitteeRegistrationExportData,
  tableBottom: number
): void {
  let t = tableBottom
  if (t + 220 > doc.internal.pageSize.getHeight() - 20) {
    doc.addPage('a4', 'portrait')
    t = 30
  }
  const sig = signatoryColumns(data)
  const counts = memberCounts(data.members)
  const r = data.remittance

  // Left column — Submitted By, then the Council Action Remittance block.
  pdfText(doc, 'Submitted By:', PDF_MARGIN, t + 10, { size: 6.5 })
  pdfSignature(doc, sig.submitted, PDF_MARGIN, 132.1, [146.7, 214.8], t + 31)
  pdfText(doc, 'COUNCIL ACTION REMITTANCE', 127.3, t + 69, { size: 7, bold: true, align: 'center' })

  let y = t + 81.7
  pdfText(doc, 'Members:', PDF_MARGIN, y)
  pdfBlank(doc, 78, 100, y, countText(counts.reReg))
  pdfText(doc, 'Re-reg', 102, y)
  pdfBlank(doc, 128, 150, y, countText(counts.new))
  pdfText(doc, 'New', 152, y)
  pdfAmount(doc, y, amountText(r.memberFeeTotal))

  y = t + 93.4
  pdfDashes(
    doc,
    PDF_MARGIN + pdfText(doc, 'Program Development Fund', PDF_MARGIN, y) + 2,
    AMOUNT_P_X - 3,
    y
  )
  pdfAmount(doc, y, amountText(r.programDevelopmentFund))

  y = t + 105.6
  pdfText(doc, 'Contribution to the Mutual Assistance Fund', PDF_MARGIN, y)
  pdfAmount(doc, y, amountText(r.mutualAssistanceFundContribution))

  y = t + 117.7
  pdfDashes(doc, 73.8 + pdfText(doc, 'Total Remittance', 73.8, y) + 2, AMOUNT_P_X - 3, y)
  pdfAmount(doc, y, amountText(r.totalRemittance))

  // "B.C. Group Fee" with its "(To be retained by Council)" note in smaller type, as printed.
  y = t + 142
  let x = PDF_MARGIN + pdfText(doc, 'B.C. Group Fee', PDF_MARGIN, y) + 2
  x += pdfText(doc, '(To be retained by Council)', x, y, { size: 5 }) + 2
  pdfDashes(doc, x, AMOUNT_P_X - 3, y)
  pdfAmount(doc, y, data.bcGroupFee != null ? peso(data.bcGroupFee) : '')

  y = t + 153.6
  pdfLabeledBlank(doc, 'Paid under R.O.R No.', 39.7, y, 146.7, data.rorNo ?? '')
  pdfLabeledBlank(doc, 'Date', 156, y, AMOUNT_BLANK[1], dateText(data.rorDate))
  y = t + 165.4
  pdfLabeledBlank(doc, 'DCCR No.', 39.7, y, 122.4, data.dccrNo ?? '')
  pdfLabeledBlank(doc, 'Date of Deposit', 127.3, y, AMOUNT_BLANK[1], dateText(data.dateOfDeposit))
  y = t + 177
  pdfLabeledBlank(doc, 'Branch', 39.7, y, 107.8, data.branchCode ?? '')

  y = t + 201.3
  pdfText(doc, 'No. of Cards Issued:', PDF_MARGIN, y)
  pdfLabeledBlank(doc, 'From', 107.8, y, 180.8, data.cardsIssued.adultsFrom ?? '')
  pdfLabeledBlank(doc, 'to', 185.6, y, AMOUNT_BLANK[1], data.cardsIssued.adultsTo ?? '')
  pdfLabeledBlank(
    doc,
    'ID Card Series Year:',
    PDF_MARGIN,
    t + 213,
    180.8,
    data.idCardSeriesYear ?? ''
  )

  // Right column — Processed by (level with Submitted By), then Approved by.
  const nameLine: [number, number] = [RIGHT_X, 484.2]
  const dateLine: [number, number] = [496.9, PDF_RIGHT]
  pdfText(doc, 'Processed by:', RIGHT_X, t + 10, { size: 6.5 })
  pdfSignature(doc, sig.processed, nameLine[0], nameLine[1], dateLine, t + 31)
  pdfText(doc, 'Approved by:', RIGHT_X, t + 79.8, { size: 6.5 })
  pdfSignature(doc, sig.approved, nameLine[0], nameLine[1], dateLine, t + 116.7)
}

export async function buildBarangayCommitteeRegistrationPdfDoc(
  data: BarangayCommitteeRegistrationExportData
) {
  const doc = createPdf('portrait')
  drawPdfHeader(doc)
  drawPdfCommitteeInfo(doc, data)
  drawPdfFooter(doc, data, drawPdfMembersTable(doc, data))
  return doc
}

export async function exportBarangayCommitteeRegistrationPdf(
  data: BarangayCommitteeRegistrationExportData
) {
  const doc = await buildBarangayCommitteeRegistrationPdfDoc(data)
  savePdf(doc, `${filenameFor(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────
// The same paper-form copy as the PDF above, with the same measurements (twips: 1pt = 20) —
// built from fixed-width borderless tables since Word has no absolute positioning: one per line
// of fill-in blanks (a blank is a cell carrying only a bottom rule), the roster as the one ruled
// table, and the footer as a two-column table holding each side's own stack. Same approach as
// District Committee's own Word export (districtCommitteeRegistrationExport.ts).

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
const NBSP = ' '

interface WRunOptions {
  size?: number
  bold?: boolean
  font?: string
  underline?: boolean
}

function wRun(text: string, opts: WRunOptions = {}): TextRun {
  return new TextRun({
    text,
    font: opts.font ?? W_SANS,
    size: Math.round((opts.size ?? 7) * 2),
    bold: opts.bold,
    underline: opts.underline ? { type: UnderlineType.SINGLE, color: '000000' } : undefined
  })
}

const wTab = (): TextRun => new TextRun({ children: [new Tab()] })
const wCheck = (): TextRun => wRun('✓', { font: 'Segoe UI Symbol', size: 8 })

/** An inline underlined blank (`value` centered on it) for blanks too short to be a cell. */
function wInlineBlank(value: string, width: number): TextRun {
  const pad = Math.max(2, Math.round((width - value.length * 2.4) / 2))
  return wRun(NBSP.repeat(pad) + value + NBSP.repeat(pad), { underline: true })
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

function wPara(children: TextRun[], opts: WParaOptions = {}): Paragraph {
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
  /** A fill-in blank — the cell carries just a bottom rule. */
  rule?: boolean
  align?: 'left' | 'center' | 'right'
  run?: WRunOptions
  para?: WParaOptions
}

function wCell(spec: WCellSpec): TableCell {
  const runs = spec.runs ?? (spec.text ? [wRun(spec.text, spec.run)] : [])
  return new TableCell({
    width: { size: twips(spec.width), type: WidthType.DXA },
    borders: { top: W_NONE, left: W_NONE, right: W_NONE, bottom: spec.rule ? W_RULE : W_NONE },
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    verticalAlign: VerticalAlign.BOTTOM,
    children: [
      runs.length
        ? wPara(runs, { align: spec.align ?? (spec.rule ? 'center' : 'left'), ...spec.para })
        : wSpace(9)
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

const wValue = (text: string): TextRun[] => (text ? [wRun(text)] : [])

/** A signature line + Date line with their captions — `widths` is [name, gap, date, rest]. */
function wSignature(s: SignatoryColumn, widths: [number, number, number, number]): Table {
  const [nameWidth, gap, dateWidth, rest] = widths
  const tail = rest > 0 ? [{ width: rest }] : []
  return wLayout([
    [
      {
        width: nameWidth,
        rule: true,
        runs: s.name ? [wRun(s.name, { size: 7.5, bold: true })] : []
      },
      { width: gap },
      { width: dateWidth, rule: true, runs: s.date ? wValue(formatDate(s.date)) : [] },
      ...tail
    ],
    [
      { width: nameWidth, text: s.role, align: 'center', run: { size: 6.5 } },
      { width: gap },
      { width: dateWidth, text: 'Date', align: 'center', run: { size: 6.5 } },
      ...tail
    ]
  ])
}

function wHeader(): Paragraph[] {
  const line = (text: string, size: number, bold = false, before = 0) =>
    wPara([wRun(text, { font: W_SERIF, size, bold })], { align: 'center', before })
  return [
    line(orgHeader.orgName.toUpperCase(), 12.5, true),
    line('NATIONAL HEADQUARTERS', 9),
    line('901 Padre Faura St., Ermita, 1000 Manila', 7.5),
    line('BARANGAY COMMITTEE REGISTRATION FORM', 9.5, true, 5),
    line(orgHeader.region, 7.5),
    line(orgHeader.council, 7.5)
  ]
}

function wCommitteeInfo(data: BarangayCommitteeRegistrationExportData): (Paragraph | Table)[] {
  const c = data.committee
  const reReg = data.registrationStatus === 're-registered'
  // [left label, left blank, gap, right label, right blank] — label cells sized to their own
  // Arial 7pt text so each blank starts right after it, the halves meeting the scan's columns.
  return [
    wLayout([
      [
        { width: 86, text: 'District Committee Name' },
        { width: 149.4, rule: true, runs: wValue(c.name) },
        { width: 37 },
        { width: 95, text: 'District Committee Number:' },
        { width: 167.88, rule: true, runs: wValue(c.districtCommitteeName ?? '') }
      ]
    ]),
    wSpace(4),
    wLayout([
      [
        { width: 96, text: 'District Committee Address:' },
        { width: 139.4, rule: true, runs: wValue(c.address ?? '') },
        { width: 37 },
        { width: 96, text: 'District Committee Address:' },
        { width: 166.88, rule: true, runs: wValue(data.districtCommitteeAddress ?? '') }
      ]
    ]),
    wSpace(4),
    wLayout([
      [
        { width: 31, text: 'Tel. No.:' },
        { width: 204.4, rule: true, runs: wValue(c.telNo ?? '') },
        { width: 37 },
        { width: 31, text: 'Tel. No.:' },
        { width: 231.88, rule: true, runs: wValue(data.districtCommitteeTelNo ?? '') }
      ]
    ]),
    wSpace(4),
    wLayout([
      [
        { width: 85.6, text: 'Registration Status:' },
        { width: 21.4, rule: true, runs: reReg ? [wCheck()] : [] },
        { width: 3 },
        { width: 36, text: 'Re-reg' },
        { width: 24, rule: true, runs: reReg ? [] : [wCheck()] },
        { width: 4 },
        { width: 20, text: 'New' },
        { width: 341.28 }
      ]
    ])
  ]
}

function wMembersTable(data: BarangayCommitteeRegistrationExportData): Table {
  const widths = TABLE_COLUMN_WIDTHS.map(twips)
  const cell = (
    content: string | TextRun[],
    col: number,
    opts: { span?: number; merge?: 'restart' | 'continue'; center?: boolean; bold?: boolean } = {}
  ) => {
    const runs =
      typeof content === 'string'
        ? content
          ? [wRun(content, { size: 6.5, bold: opts.bold })]
          : []
        : content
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
      margins: { top: 0, bottom: 0, left: 50, right: 50 },
      children: [runs.length ? wPara(runs, { align: opts.center ? 'center' : 'left' }) : wSpace(7)]
    })
  }
  const head = { center: true, bold: true }
  const rows = [
    new TableRow({
      height: { value: twips(11), rule: HeightRule.ATLEAST },
      children: [
        cell('POSITION', 0, { ...head, merge: 'restart' }),
        cell('NAME', 1, head),
        cell('Birthdate', 2, { ...head, span: 3 }),
        cell('REG. STATUS', 5, { ...head, span: 2 }),
        cell('Beneficiary', 7, { ...head, merge: 'restart' })
      ]
    }),
    new TableRow({
      height: { value: twips(11), rule: HeightRule.ATLEAST },
      children: [
        cell('', 0, { merge: 'continue' }),
        cell('(Last Name, First Name, M.I.)', 1, head),
        cell('MM', 2, head),
        cell('DD', 3, head),
        cell('YY', 4, head),
        cell('Re-reg', 5, head),
        cell('New', 6, head),
        cell('', 7, { merge: 'continue' })
      ]
    }),
    ...orderedMemberRows(data.members).map((m) => {
      const [mm, dd, yy] = splitBirthdate(m.birthdate)
      const named = !!m.fullName.trim()
      return new TableRow({
        height: { value: twips(12.8), rule: HeightRule.ATLEAST },
        children: [
          cell(m.position, 0),
          cell(m.fullName, 1),
          cell(mm, 2, { center: true }),
          cell(dd, 3, { center: true }),
          cell(yy, 4, { center: true }),
          cell(named && m.regStatus === 're-reg' ? [wCheck()] : '', 5, { center: true }),
          cell(named && m.regStatus === 'new' ? [wCheck()] : '', 6, { center: true }),
          cell(m.beneficiary ?? '', 7, { center: true })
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

function wFooter(data: BarangayCommitteeRegistrationExportData): Table {
  const sig = signatoryColumns(data)
  const counts = memberCounts(data.members)
  const r = data.remittance
  const leftWidth = RIGHT_X - PDF_MARGIN
  const rightWidth = PDF_RIGHT - RIGHT_X

  // Remittance lines: label (to the "P"), "P", the amount blank, then the column's remainder.
  const labelWidth = AMOUNT_P_X - PDF_MARGIN
  const leader = [{ type: TabStopType.RIGHT, position: labelWidth - 3, leader: LeaderType.HYPHEN }]
  const lineGap = 2.5
  const amount = (value: string): WCellSpec[] => [
    { width: AMOUNT_BLANK[0] - AMOUNT_P_X, text: 'P' },
    { width: AMOUNT_BLANK[1] - AMOUNT_BLANK[0], rule: true, runs: wValue(value) },
    { width: RIGHT_X - AMOUNT_BLANK[1] }
  ]
  const remittance = wLayout([
    [
      {
        width: labelWidth,
        runs: [
          wRun('Members:'),
          wTab(),
          wInlineBlank(countText(counts.reReg), 9),
          wRun(' Re-reg '),
          wInlineBlank(countText(counts.new), 9),
          wRun(' New')
        ],
        para: { before: lineGap, tabStops: [{ type: TabStopType.LEFT, position: 78 - PDF_MARGIN }] }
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
        para: { before: lineGap, indentLeft: 73.8 - PDF_MARGIN, tabStops: leader }
      },
      ...amount(amountText(r.totalRemittance))
    ]
  ])
  const groupFee = wLayout([
    [
      {
        width: labelWidth,
        runs: [wRun('B.C. Group Fee '), wRun('(To be retained by Council)', { size: 5 }), wTab()],
        para: { tabStops: leader }
      },
      ...amount(data.bcGroupFee != null ? peso(data.bcGroupFee) : '')
    ]
  ])
  // One indented fill-in line — `cells` are [width, label] or [width, value, 'blank'] in order,
  // the column's remainder appended last.
  const fillLine = (cells: WCellSpec[]) =>
    wLayout([[...cells, { width: leftWidth - sum(cells.map((c) => c.width)) }]])
  const blank = (width: number, value: string): WCellSpec => ({
    width,
    rule: true,
    runs: wValue(value)
  })

  const left: (Paragraph | Table)[] = [
    wPara([wRun('Submitted By:', { size: 6.5 })]),
    wSpace(12),
    wSignature(sig.submitted, [102.1, 14.6, 68.1, leftWidth - 184.8]),
    wPara([wRun('COUNCIL ACTION REMITTANCE', { bold: true })], {
      align: 'center',
      before: 20,
      indentRight: leftWidth - 2 * (127.3 - PDF_MARGIN)
    }),
    wSpace(2),
    remittance,
    wSpace(14),
    groupFee,
    wSpace(2),
    fillLine([
      { width: 9.7 },
      { width: 77, text: 'Paid under R.O.R No.' },
      blank(30, data.rorNo ?? ''),
      { width: 9.3 },
      { width: 19.9, text: 'Date' },
      blank(63.2, dateText(data.rorDate))
    ]),
    wSpace(2),
    fillLine([
      { width: 9.7 },
      { width: 38, text: 'DCCR No.' },
      blank(44.7, data.dccrNo ?? ''),
      { width: 4.9 },
      { width: 58, text: 'Date of Deposit' },
      blank(53.8, dateText(data.dateOfDeposit))
    ]),
    wSpace(2),
    fillLine([{ width: 9.7 }, { width: 26, text: 'Branch' }, blank(42.1, data.branchCode ?? '')]),
    wSpace(14),
    fillLine([
      { width: 70, text: 'No. of Cards Issued:' },
      { width: 7.8 },
      { width: 22, text: 'From' },
      blank(51, data.cardsIssued.adultsFrom ?? ''),
      { width: 4.8 },
      { width: 9, text: 'to' },
      blank(44.5, data.cardsIssued.adultsTo ?? '')
    ]),
    wSpace(2),
    fillLine([
      { width: 67, text: 'ID Card Series Year:' },
      { width: 2.5 },
      blank(81.3, data.idCardSeriesYear ?? '')
    ]),
    wSpace(1)
  ]
  const signatureWidths: [number, number, number, number] = [218.8, 12.7, rightWidth - 231.5, 0]
  const right: (Paragraph | Table)[] = [
    wPara([wRun('Processed by:', { size: 6.5 })]),
    wSpace(12),
    wSignature(sig.processed, signatureWidths),
    wPara([wRun('Approved by:', { size: 6.5 })], { before: 30 }),
    wSpace(26),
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

export async function exportBarangayCommitteeRegistrationDocx(
  data: BarangayCommitteeRegistrationExportData
) {
  const children: (Paragraph | Table)[] = [
    ...wHeader(),
    wSpace(10),
    ...wCommitteeInfo(data),
    wSpace(9),
    wMembersTable(data),
    wSpace(6),
    wFooter(data)
  ]
  await saveDocx(children, `${filenameFor(data)}.docx`, false, {
    top: 900,
    right: W_MARGIN,
    bottom: 400,
    left: W_MARGIN
  })
}
