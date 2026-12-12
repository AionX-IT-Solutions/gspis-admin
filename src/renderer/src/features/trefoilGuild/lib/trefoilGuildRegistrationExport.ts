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
import type { TrefoilGuild } from '../types/trefoilGuild.types'
import { createPdf, drawCheckbox, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import type {
  CardsIssued,
  RegistrationMember,
  RegistrationRemittance
} from '../types/trefoilGuildRegistration.types'

// Decoupled from the persisted `TrefoilGuildRegistration` record (trefoilGuildId only) so the
// same builders work from either a saved record (looked up + joined with its TrefoilGuild) or
// the in-progress form state (which already holds the full guild object) — same pattern as
// features/barangayCommittee/lib/barangayCommitteeRegistrationExport.ts.
export interface TrefoilGuildRegistrationExportData {
  guild: TrefoilGuild
  /** The physical booklet page's own "Nº" control number — blank on an unused page. */
  controlNo?: string
  /** The booklet's own print-run year ("Series 2014" on the physical form). */
  series?: string
  schoolYear: string
  dateApplied: string
  registrationStatus: 'new' | 're-registered'
  members: RegistrationMember[]
  submittedByName: string
  submittedByDate?: string
  remittance: RegistrationRemittance
  tgGroupFee?: number
  orNo?: string
  orDate?: string
  dccrNo?: string
  dateOfDeposit?: string
  branchCode?: string
  cardsIssued: CardsIssued
  idCardSeriesYear?: string
  processedByName?: string
  approvedByName?: string
}

// ───────────────────────── Shared layout ─────────────────────────
// Both formats copy the printed Trefoil Guild Registration Form itself, line for line: "Nº" and
// "Series" top-left, "National Copy" top-right; the centered all-caps letterhead (no trefoil);
// "______ Region" / "______ Council"; Trefoil Guild Name/Number, Address, Tel. No./email address,
// and Registration Status with its two boxes; a 12-row Position/Name/BIRTHDATE/REG. STATUS/
// Beneficiary table (Chairman, Secretary, Treasurer, then 9 Member rows headed "Members"); then
// Submitted by over the Council Action Remittance block on the left, Processed/Approved by on the
// right. Times throughout — the form's own type — with dotted leaders, and "P" (not ₱) before
// every amount, same as the paper. Typed-in values are set in Helvetica so they read as filled
// in. Every position is measured off a scan of that page, scaled onto A4 portrait (30pt side
// margins).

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

/** "Northern Luzon Region" → "Northern Luzon" — the form prints the word "Region"/"Council"
 *  itself after its blank, so only the name goes on the line. */
function withoutTrailingWord(value: string, word: string): string {
  return value.toLowerCase().endsWith(` ${word.toLowerCase()}`)
    ? value.slice(0, -(word.length + 1))
    : value
}

// The printed form's "Members" remittance line reads "Members : ____ Re-reg. ____ New ... P____"
// — Re-reg/New there are headcounts (for hand-tallying off the roster above), not two separate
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

// The real paper form pre-prints these exact position rows (Chairman, Secretary, Treasurer),
// then exactly 9 "Member" rows — a fixed 12-row page. Matches useTrefoilGuildRegistrationForm.ts's
// FIXED_GUILD_POSITIONS/MEMBER_ROW_COUNT exactly. Trefoil Guild's own form has no Vice-Chairman
// row, unlike Barangay/District Committee's.
const FIXED_TG_POSITIONS = ['Chairman', 'Secretary', 'Treasurer'] as const
const MEMBER_ROW_COUNT = 9

interface TableRowData {
  /** What the Position column prints — the fixed rows' own titles, "Members" over the first
   *  Member row only (the rest stay blank, like the paper), or a legacy row's own position. */
  label: string
  member: RegistrationMember
}

// Matches each fixed position back to its member (case-insensitively, first match only), then
// lists every other named member, padded out to MEMBER_ROW_COUNT blank "Member" rows — a filing
// with more than 9 real Member entries (an older one saved back when this was an open-ended
// list) keeps every one of them; this only ever adds blanks, never truncates real data.
function orderedMemberRows(members: RegistrationMember[]): TableRowData[] {
  const named = members.filter((m) => m.fullName.trim())
  const used = new Set<number>()
  const fixedRows: TableRowData[] = FIXED_TG_POSITIONS.map((position) => {
    const idx = named.findIndex(
      (m, i) => !used.has(i) && m.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) return { label: position, member: { position, fullName: '', regStatus: 'new' } }
    used.add(idx)
    return { label: position, member: named[idx] }
  })
  const otherMembers = named.filter((_, i) => !used.has(i))
  const blankMembers: RegistrationMember[] = Array.from(
    { length: Math.max(0, MEMBER_ROW_COUNT - otherMembers.length) },
    () => ({ position: 'Member', fullName: '', regStatus: 'new' })
  )
  let membersLabelled = false
  const memberRows = [...otherMembers, ...blankMembers].map((member) => {
    const position = member.position.trim()
    if (position && position.toLowerCase() !== 'member') return { label: position, member }
    const label = membersLabelled ? '' : 'Members'
    membersLabelled = true
    return { label, member }
  })
  return [...fixedRows, ...memberRows]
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

// Submitted by (TG Chairman) and Processed by (Registration Processor) sit level with each other
// at the top of the footer, Approved by (Council Executive) below Processed by — no "Noted by"
// step on this form. Approved by defaults to the Council Executive's own name when none was
// typed in.
function signatoryColumns(data: TrefoilGuildRegistrationExportData) {
  return {
    submitted: {
      label: 'Submitted by :',
      name: data.submittedByName.toUpperCase(),
      role: 'TG Chairman',
      date: data.submittedByDate
    } as SignatoryColumn,
    processed: {
      label: 'Processed by :',
      name: (data.processedByName ?? '').toUpperCase(),
      role: 'Registration Processor'
    } as SignatoryColumn,
    approved: {
      label: 'Approved by :',
      name: (data.approvedByName || signatories.councilExecutive).toUpperCase(),
      role: 'Council Executive'
    } as SignatoryColumn
  }
}

function filenameFor(data: TrefoilGuildRegistrationExportData): string {
  return `TrefoilGuildRegistration_${data.guild.name}_${data.schoolYear}`.replace(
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
/** Position, Name, MM, DD, YY, Re-reg., New, Beneficiary — the scan's own proportions. */
const TABLE_COLUMN_WIDTHS = [87.5, 183.4, 20, 21.9, 23.3, 34.4, 27.5, 137.28]
const TABLE_TOP = 290
/** The two-row column header's own heights — REG. STATUS over Re-reg./New. */
const HEAD_HEIGHTS: [number, number] = [16.5, 11.4]
const BODY_ROW_HEIGHT = 13.2
/** Where the right half of the guild info rows starts, and where each info blank ends. */
const INFO_RIGHT_X = 333
const INFO_LEFT_END = 262.3
const INFO_RIGHT_END = 535.5
/** Where the footer's right-hand column (Processed/Approved by) starts. */
const FOOTER_RIGHT_X = 328
/** Where the remittance lines' dotted leaders stop, every amount's "P", and the blank after it. */
const LEADER_END = 225
const AMOUNT_P_X = 230.6
const AMOUNT_BLANK: [number, number] = [237.5, 310.6]
/** The indented "Paid under O.R. No."/"DCCR No."/"Branch Code" lines. */
const INDENT_X = 68.4
/** How far below its baseline a fill-in blank's rule sits — the guild info rows' own blanks sit
 *  a little lower under their labels than the footer's do, as printed. */
const BLANK_DROP = 2.3
const INFO_BLANK_DROP = 4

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
  doc.setFontSize(opts.size ?? 10)
  if (text) doc.text(text, x, y, { align: opts.align ?? 'left' })
  return doc.getTextWidth(text)
}

/** A fill-in blank — a rule from x1 to x2 just under baseline y, `value` typed on it. */
function pdfBlank(
  doc: jsPDF,
  x1: number,
  x2: number,
  y: number,
  value = '',
  align: 'left' | 'center' = 'center',
  drop = BLANK_DROP
): void {
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.5)
  doc.line(x1, y + drop, x2, y + drop)
  if (!value) return
  pdfText(doc, value, align === 'center' ? (x1 + x2) / 2 : x1 + 3, y, {
    font: SANS,
    size: 8.5,
    align
  })
}

/** A label followed by its blank, the blank running out to a fixed `end`. */
function pdfLabeledBlank(
  doc: jsPDF,
  label: string,
  x: number,
  y: number,
  end: number,
  value: string,
  drop = BLANK_DROP
): void {
  const blankX = x + pdfText(doc, label, x, y) + 2.5
  pdfBlank(doc, blankX, Math.max(end, blankX + 12), y, value, 'center', drop)
}

/** The form's own dotted leader, its last dot ending exactly at `x2` so every line's leader
 *  lines up under the others. */
function pdfDots(doc: jsPDF, x1: number, x2: number, y: number): void {
  doc.setFont(SERIF, 'normal')
  doc.setFontSize(10)
  const dot = doc.getTextWidth('.')
  const count = Math.floor((x2 - x1) / dot)
  if (count > 0) doc.text('.'.repeat(count), x2 - count * dot, y)
}

/** A remittance line's label, its dotted leader out to the amount, the "P", and the amount. */
function pdfRemitLine(doc: jsPDF, label: string, x: number, y: number, value: string): void {
  pdfDots(doc, x + pdfText(doc, label, x, y) + 2, LEADER_END, y)
  pdfText(doc, 'P', AMOUNT_P_X, y)
  pdfBlank(doc, AMOUNT_BLANK[0], AMOUNT_BLANK[1], y, value)
}

/** A signature line plus its Date line, the role and "Date" captioned under each. */
function pdfSignature(
  doc: jsPDF,
  s: SignatoryColumn,
  name: [number, number],
  date: [number, number],
  y: number
): void {
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.5)
  doc.line(name[0], y, name[1], y)
  doc.line(date[0], y, date[1], y)
  const nameMid = (name[0] + name[1]) / 2
  const dateMid = (date[0] + date[1]) / 2
  if (s.name)
    pdfText(doc, s.name, nameMid, y - 2.5, { font: SANS, size: 8.5, bold: true, align: 'center' })
  if (s.date)
    pdfText(doc, formatDate(s.date), dateMid, y - 2.5, { font: SANS, size: 8, align: 'center' })
  pdfText(doc, s.role, nameMid, y + 10.3, { align: 'center' })
  pdfText(doc, 'Date', dateMid, y + 10.3, { align: 'center' })
}

function drawPdfHeader(doc: jsPDF, data: TrefoilGuildRegistrationExportData): void {
  const mid = PDF_PAGE_WIDTH / 2
  doc.setTextColor(...PDF_INK)
  doc.setDrawColor(...PDF_INK)

  // Nº / Series top-left, "National Copy" top-right.
  pdfText(doc, 'Nº', PDF_MARGIN, 50, { size: 15, bold: true })
  if (data.controlNo) pdfText(doc, data.controlNo, 84, 50, { font: SANS, size: 11, bold: true })
  const seriesWidth = pdfText(doc, 'Series', PDF_MARGIN, 65, { size: 9.5 })
  if (data.series) pdfText(doc, data.series, PDF_MARGIN + seriesWidth + 3, 65, { size: 9.5 })
  else pdfBlank(doc, PDF_MARGIN + seriesWidth + 3, PDF_MARGIN + seriesWidth + 33, 65)
  pdfText(doc, 'National Copy', PDF_RIGHT, 69.5, { bold: true, align: 'right' })

  pdfText(doc, orgHeader.orgName.toUpperCase(), mid, 86.8, {
    size: 12.5,
    bold: true,
    align: 'center'
  })
  pdfText(doc, 'NATIONAL HEADQUARTERS', mid, 97.5, { align: 'center' })
  pdfText(doc, '901 Padre Faura St., Ermita, Manila', mid, 109.1, { align: 'center' })
  pdfText(doc, 'TREFOIL GUILD REGISTRATION FORM', mid, 143.1, {
    size: 12.5,
    bold: true,
    align: 'center'
  })

  // "__________ Region" / "__________ Council" — the Council's own region/council name typed on
  // each blank (set close to its rule — the two lines sit only ~10pt apart), the word printed
  // after it.
  const lineX: [number, number] = [223.6, 341.1]
  const region = withoutTrailingWord(orgHeader.region, 'Region')
  const council = withoutTrailingWord(orgHeader.council, 'Council')
  pdfBlank(doc, lineX[0], lineX[1], 156.2, region, 'center', 1.5)
  pdfText(doc, 'Region', lineX[1] + 3.6, 155, { size: 10.5 })
  pdfBlank(doc, lineX[0], lineX[1], 166, council, 'center', 1.5)
  pdfText(doc, 'Council', lineX[1] + 3.6, 165.7, { size: 10.5 })
}

function drawPdfGuildInfo(doc: jsPDF, data: TrefoilGuildRegistrationExportData): void {
  const g = data.guild
  const info = (label: string, x: number, y: number, end: number, value: string) =>
    pdfLabeledBlank(doc, label, x, y, end, value, INFO_BLANK_DROP)
  info('Trefoil Guild Name:', PDF_MARGIN, 207.8, INFO_LEFT_END, g.name)
  info('Trefoil Guild Number:', INFO_RIGHT_X, 207.8, INFO_RIGHT_END, g.guildNumber ?? '')
  info('Trefoil Guild Address :', PDF_MARGIN, 230.6, INFO_LEFT_END, g.address ?? '')
  info('Tel. No.:', PDF_MARGIN, 253.2, INFO_LEFT_END, g.telNo ?? '')
  const emailX = INFO_RIGHT_X + pdfText(doc, 'email address', INFO_RIGHT_X, 253.2) + 14.6
  pdfBlank(doc, emailX, INFO_RIGHT_END, 253.2, g.email ?? '', 'center', INFO_BLANK_DROP)

  // "Registration Status :   ☐ Re-reg   ☐ New" — the chosen status ticked in its box.
  pdfText(doc, 'Registration Status :', PDF_MARGIN, 275.8)
  const y = 279.7
  drawCheckbox(doc, 169.2, y, data.registrationStatus === 're-registered', 9.3)
  pdfText(doc, 'Re-reg', 181.8, y)
  drawCheckbox(doc, 237.6, y, data.registrationStatus === 'new', 9.3)
  pdfText(doc, 'New', 252, y)
  doc.setDrawColor(...PDF_INK)
}

/** The two-row column header, drawn by hand — each heading's own two lines are set in two
 *  different sizes, which a table cell can't do. Returns its bottom edge. */
function drawPdfTableHead(doc: jsPDF): number {
  const top = TABLE_TOP
  const split = top + HEAD_HEIGHTS[0]
  const bottom = split + HEAD_HEIGHTS[1]
  const x = [PDF_MARGIN]
  for (const w of TABLE_COLUMN_WIDTHS) x.push(x[x.length - 1] + w)
  const [, nameX, birthX, , , regX, newX, beneX, rightX] = x
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.6)
  doc.line(PDF_MARGIN, top, rightX, top)
  doc.line(PDF_MARGIN, bottom, rightX, bottom)
  for (const vx of [PDF_MARGIN, nameX, birthX, regX, beneX, rightX]) doc.line(vx, top, vx, bottom)
  doc.line(regX, split, beneX, split)
  doc.line(newX, split, newX, bottom)

  const center = (x1: number, x2: number) => (x1 + x2) / 2
  pdfText(doc, 'Position', center(PDF_MARGIN, nameX), top + 17.9, { size: 11, align: 'center' })
  pdfText(doc, 'Name', center(nameX, birthX), top + 12.8, { size: 11, align: 'center' })
  pdfText(doc, '(Last Name, First Name, MI)', center(nameX, birthX), top + 24.4, {
    size: 8.5,
    align: 'center'
  })
  pdfText(doc, 'BIRTHDATE', center(birthX, regX), top + 12.3, { align: 'center' })
  pdfText(doc, '(MM/DD/YY)', center(birthX, regX), top + 24.6, { size: 7.5, align: 'center' })
  pdfText(doc, 'REG. STATUS', center(regX, beneX), top + 12.3, { size: 9.2, align: 'center' })
  pdfText(doc, 'Re-reg.', center(regX, newX), top + 24.6, { size: 8, align: 'center' })
  pdfText(doc, 'New', center(newX, beneX), top + 24.6, { size: 8, align: 'center' })
  pdfText(doc, 'Beneficiary', center(beneX, rightX), top + 17.7, { size: 11, align: 'center' })
  return bottom
}

/** Draws the 12-row roster and returns its bottom edge. */
function drawPdfMembersTable(doc: jsPDF, data: TrefoilGuildRegistrationExportData): number {
  const rows = orderedMemberRows(data.members)
  const body: RowInput[] = rows.map(({ label, member }) => {
    const [mm, dd, yy] = splitBirthdate(member.birthdate)
    return [label, member.fullName, mm, dd, yy, '', '', member.beneficiary ?? '']
  })
  autoTable(doc, {
    startY: drawPdfTableHead(doc),
    margin: { left: PDF_MARGIN, right: PDF_PAGE_WIDTH - PDF_MARGIN - sum(TABLE_COLUMN_WIDTHS) },
    theme: 'grid',
    body,
    rowPageBreak: 'avoid',
    styles: {
      font: SANS,
      fontSize: 8,
      fontStyle: 'normal',
      textColor: PDF_INK,
      lineColor: PDF_INK,
      lineWidth: 0.6,
      fillColor: false,
      cellPadding: { top: 0.8, bottom: 0.8, left: 3, right: 3 },
      valign: 'middle',
      overflow: 'linebreak',
      minCellHeight: BODY_ROW_HEIGHT
    },
    columnStyles: Object.fromEntries(
      TABLE_COLUMN_WIDTHS.map((cellWidth, i) => [
        i,
        i === 0
          ? { cellWidth, halign: 'center' as const, font: SERIF, fontSize: 10.5 }
          : { cellWidth, halign: i === 1 ? ('left' as const) : ('center' as const) }
      ])
    ),
    // Reg. Status is a bare checkmark in its Re-reg. or New column.
    didDrawCell: ({ section, row, column, cell }) => {
      if (section !== 'body') return
      const member = rows[row.index]?.member
      if (!member?.fullName.trim()) return
      const tickColumn = member.regStatus === 're-reg' ? 5 : 6
      if (column.index === tickColumn) {
        drawCheckmark(doc, cell.x + cell.width / 2, cell.y + cell.height / 2, 6)
      }
    }
  })
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
}

function drawPdfFooter(
  doc: jsPDF,
  data: TrefoilGuildRegistrationExportData,
  tableBottom: number
): void {
  let t = tableBottom
  if (t + 252 > doc.internal.pageSize.getHeight() - 20) {
    doc.addPage('a4', 'portrait')
    t = 0
  }
  const sig = signatoryColumns(data)
  const counts = memberCounts(data.members)
  const r = data.remittance

  // Left column — Submitted by, then the Council Action Remittance block.
  pdfText(doc, sig.submitted.label, PDF_MARGIN, t + 44, { size: 10.5 })
  pdfSignature(doc, sig.submitted, [PDF_MARGIN, 164], [178.8, 269.5], t + 67)
  pdfText(doc, 'COUNCIL ACTION REMITTANCE', 148.2, t + 101.2, {
    size: 10.5,
    bold: true,
    align: 'center'
  })

  let y = t + 122.5
  pdfText(doc, 'Members :', PDF_MARGIN, y)
  pdfBlank(doc, 77.4, 97.4, y, countText(counts.reReg))
  pdfText(doc, 'Re-reg.', 100.2, y)
  pdfBlank(doc, 132.3, 153.3, y, countText(counts.new))
  pdfRemitLine(doc, 'New', 155.6, y, amountText(r.memberFeeTotal))
  pdfRemitLine(
    doc,
    "Program Dev't. Fund",
    PDF_MARGIN,
    t + 133.6,
    amountText(r.programDevelopmentFund)
  )
  pdfRemitLine(
    doc,
    'Contribution to the Mutual Assistance Fund',
    PDF_MARGIN,
    t + 145.8,
    amountText(r.mutualAssistanceFundContribution)
  )
  pdfRemitLine(doc, 'Total Remittance', 68.9, t + 156, amountText(r.totalRemittance))

  // The T.G. Group Fee is printed on the form itself — "... P 200.00", underlined.
  y = t + 177.8
  pdfText(doc, 'T.G. Group Fee (To be retained by Council)', PDF_MARGIN, y)
  pdfText(doc, '...', LEADER_END + 0.6, y, { align: 'right' })
  pdfText(doc, 'P', 234, y)
  doc.setLineWidth(0.5)
  doc.line(240, y + 1.6, 277, y + 1.6)
  if (data.tgGroupFee != null) pdfText(doc, peso(data.tgGroupFee), 258.5, y, { align: 'center' })

  y = t + 188.6
  pdfLabeledBlank(doc, 'Paid under O.R. No.', INDENT_X, y, 210.8, data.orNo ?? '')
  pdfLabeledBlank(doc, 'Date', 213.5, y, 299.1, dateText(data.orDate))
  y = t + 199.5
  pdfLabeledBlank(doc, 'DCCR No.', INDENT_X, y, 182.4, data.dccrNo ?? '')
  pdfLabeledBlank(doc, 'Date of Deposit', 185.7, y, 311.3, dateText(data.dateOfDeposit))
  pdfLabeledBlank(doc, 'Branch Code', INDENT_X, t + 211.5, 185.8, data.branchCode ?? '')

  y = t + 235.1
  pdfLabeledBlank(
    doc,
    'No. of Cards Issued : From',
    PDF_MARGIN,
    y,
    223.4,
    data.cardsIssued.adultsFrom ?? ''
  )
  pdfLabeledBlank(doc, 'to', 225.9, y, 314.6, data.cardsIssued.adultsTo ?? '')
  pdfLabeledBlank(
    doc,
    'ID Card Series Year :',
    PDF_MARGIN,
    t + 245.5,
    193.7,
    data.idCardSeriesYear ?? ''
  )

  // Right column — Processed by (level with Submitted by), then Approved by.
  const nameLine: [number, number] = [FOOTER_RIGHT_X, 448.8]
  const dateLine: [number, number] = [479, 553.5]
  pdfText(doc, sig.processed.label, FOOTER_RIGHT_X + 3, t + 44, { size: 10.5 })
  pdfSignature(doc, sig.processed, nameLine, dateLine, t + 67)
  pdfText(doc, sig.approved.label, FOOTER_RIGHT_X + 3, t + 112, { size: 10.5 })
  pdfSignature(doc, sig.approved, nameLine, dateLine, t + 148.6)
}

export async function buildTrefoilGuildRegistrationPdfDoc(
  data: TrefoilGuildRegistrationExportData
) {
  const doc = createPdf('portrait')
  drawPdfHeader(doc, data)
  drawPdfGuildInfo(doc, data)
  drawPdfFooter(doc, data, drawPdfMembersTable(doc, data))
  return doc
}

export async function exportTrefoilGuildRegistrationPdf(data: TrefoilGuildRegistrationExportData) {
  const doc = await buildTrefoilGuildRegistrationPdfDoc(data)
  savePdf(doc, `${filenameFor(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────
// The same paper-form copy as the PDF above, with the same measurements (twips: 1pt = 20) —
// built from fixed-width borderless tables since Word has no absolute positioning: one per line
// of fill-in blanks (a blank is a cell carrying only a bottom rule), the roster as the one ruled
// table, and the footer as a two-column table holding each side's own stack. The dotted leaders
// are real dot-leader tab stops, like a typeset form's. Same approach as Barangay Committee's own
// Word export (barangayCommitteeRegistrationExport.ts).

const W_SERIF = 'Times New Roman'
const W_SANS = 'Arial'
const W_SYMBOL = 'Segoe UI Symbol'
/** Same 30pt side margins as the PDF — A4 portrait is 11906 twips wide. */
const W_MARGIN = 600
const W_CONTENT_WIDTH = PDF_RIGHT - PDF_MARGIN
const twips = (pt: number): number => Math.round(pt * 20)
const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const W_TABLE_RULE = { style: BorderStyle.SINGLE, size: 5, color: '000000' }
/** What Word adds to every ruled table row's own set height (its rules' width, roughly) —
 *  taken back off so the rows come out at the PDF's heights. */
const W_ROW_RULE = 0.8
const W_NO_BORDERS = {
  top: W_NONE,
  bottom: W_NONE,
  left: W_NONE,
  right: W_NONE,
  insideHorizontal: W_NONE,
  insideVertical: W_NONE
}
const NBSP = ' '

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
    size: Math.round((opts.size ?? 10) * 2),
    bold: opts.bold,
    underline: opts.underline ? { type: UnderlineType.SINGLE, color: '000000' } : undefined
  })
}

/** A value typed onto the form, as opposed to its own printed wording. */
const wValue = (text: string): TextRun[] => (text ? [wRun(text, { font: W_SANS, size: 8.5 })] : [])
const wTab = (): TextRun => new TextRun({ children: [new Tab()] })

/** An inline underlined blank (`value` centered on it) for blanks too short to be a cell —
 *  padded with Arial 8.5pt no-break spaces (2.36pt each) out to roughly `width` points. */
function wInlineBlank(value: string, width: number): TextRun {
  const pad = Math.max(1, Math.round((width - value.length * 4.7) / (2 * 2.36)))
  return wRun(NBSP.repeat(pad) + value + NBSP.repeat(pad), {
    font: W_SANS,
    size: 8.5,
    underline: true
  })
}

interface WParaOptions {
  align?: 'left' | 'center' | 'right'
  /** Space above, in points. */
  before?: number
  /** An exact line height in points — pins every line's own baseline spacing, and keeps
   *  empty/spacer paragraphs from being sized by Word's own (much larger) default font. */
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
  /** Top-align the cell's content instead of sitting it on the row's bottom edge. */
  top?: boolean
}

function wCell(spec: WCellSpec): TableCell {
  const runs = spec.runs ?? (spec.text ? [wRun(spec.text, spec.run)] : [])
  return new TableCell({
    width: { size: twips(spec.width), type: WidthType.DXA },
    borders: { top: W_NONE, left: W_NONE, right: W_NONE, bottom: spec.rule ? W_RULE : W_NONE },
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    verticalAlign: spec.top ? VerticalAlign.TOP : VerticalAlign.BOTTOM,
    children: [
      runs.length
        ? wPara(runs, { align: spec.align ?? (spec.rule ? 'center' : 'left'), ...spec.para })
        : wSpace(spec.para?.line ?? 11)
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

/** One row of label/blank cells, the full content width — `cells` in order, the remainder
 *  appended last. */
function wLine(cells: WCellSpec[], total = W_CONTENT_WIDTH): Table {
  const used = sum(cells.map((c) => c.width))
  return wLayout([total - used > 0.5 ? [...cells, { width: total - used }] : cells])
}

const wBlank = (width: number, value: string): WCellSpec => ({
  width,
  rule: true,
  runs: wValue(value)
})

/** A signature line + Date line with their captions — `widths` is [name, gap, date, rest]. */
function wSignature(s: SignatoryColumn, widths: [number, number, number, number]): Table {
  const [nameWidth, gap, dateWidth, rest] = widths
  const tail = rest > 0.5 ? [{ width: rest }] : []
  return wLayout([
    [
      {
        width: nameWidth,
        rule: true,
        runs: s.name ? [wRun(s.name, { font: W_SANS, size: 8.5, bold: true })] : []
      },
      { width: gap },
      { width: dateWidth, rule: true, runs: s.date ? wValue(formatDate(s.date)) : [] },
      ...tail
    ],
    [
      { width: nameWidth, text: s.role, align: 'center', para: { line: 12.4 } },
      { width: gap, para: { line: 12.4 } },
      { width: dateWidth, text: 'Date', align: 'center', para: { line: 12.4 } },
      ...tail
    ]
  ])
}

function wHeader(data: TrefoilGuildRegistrationExportData): (Paragraph | Table)[] {
  const line = (text: string, size: number, lineHeight: number, bold = false) =>
    wPara([wRun(text, { size, bold })], { align: 'center', line: lineHeight })
  return [
    wPara(
      [
        wRun('Nº', { size: 15, bold: true }),
        ...(data.controlNo
          ? [wTab(), wRun(data.controlNo, { font: W_SANS, size: 11, bold: true })]
          : [])
      ],
      { line: 17, tabStops: [{ type: TabStopType.LEFT, position: 84 - PDF_MARGIN }] }
    ),
    wLayout([
      [
        {
          width: 120,
          runs: [
            wRun('Series ', { size: 9.5 }),
            ...(data.series ? [wRun(data.series, { size: 9.5 })] : [wInlineBlank('', 30)])
          ],
          para: { line: 15 },
          top: true
        },
        { width: W_CONTENT_WIDTH - 240, top: true },
        {
          width: 120,
          align: 'right',
          runs: [wRun('National Copy', { bold: true })],
          para: { line: 13, before: 6.5 },
          top: true
        }
      ]
    ]),
    line(orgHeader.orgName.toUpperCase(), 12.5, 17.3, true),
    line('NATIONAL HEADQUARTERS', 10, 10.7),
    line('901 Padre Faura St., Ermita, Manila', 10, 11.6),
    line('TREFOIL GUILD REGISTRATION FORM', 12.5, 34, true),
    wLayout(
      [
        [
          {
            width: 117.5,
            rule: true,
            runs: wValue(withoutTrailingWord(orgHeader.region, 'Region')),
            para: { line: 11 }
          },
          { width: 3.6, para: { line: 11 } },
          { width: 34, text: 'Region', run: { size: 10.5 }, para: { line: 11 } }
        ],
        [
          {
            width: 117.5,
            rule: true,
            runs: wValue(withoutTrailingWord(orgHeader.council, 'Council')),
            para: { line: 10 }
          },
          { width: 3.6, para: { line: 10 } },
          { width: 34, text: 'Council', run: { size: 10.5 }, para: { line: 10 } }
        ]
      ],
      { center: true }
    )
  ]
}

function wGuildInfo(data: TrefoilGuildRegistrationExportData): (Paragraph | Table)[] {
  const g = data.guild
  const reReg = data.registrationStatus === 're-registered'
  const box = (checked: boolean) => wRun(checked ? '☑' : '☐', { font: W_SYMBOL, size: 12 })
  // Label cells sized to their own Times New Roman 10pt text so each blank starts right after
  // it, the left/right halves meeting the scan's own columns.
  const leftEnd = INFO_LEFT_END - PDF_MARGIN
  const rightStart = INFO_RIGHT_X - PDF_MARGIN
  const rightEnd = INFO_RIGHT_END - PDF_MARGIN
  const row = (cells: WCellSpec[]) => wLine(cells.map((c) => ({ ...c, para: { line: 12 } })))
  return [
    row([
      { width: 88, text: 'Trefoil Guild Name:' },
      wBlank(leftEnd - 88, g.name),
      { width: rightStart - leftEnd },
      { width: 96.9, text: 'Trefoil Guild Number:' },
      wBlank(rightEnd - rightStart - 96.9, g.guildNumber ?? '')
    ]),
    wSpace(9.6),
    row([
      { width: 99.6, text: 'Trefoil Guild Address :' },
      wBlank(leftEnd - 99.6, g.address ?? '')
    ]),
    wSpace(10.7),
    row([
      { width: 42.8, text: 'Tel. No.:' },
      wBlank(leftEnd - 42.8, g.telNo ?? ''),
      { width: rightStart - leftEnd },
      { width: 68.9, text: 'email address' },
      wBlank(rightEnd - rightStart - 68.9, g.email ?? '')
    ]),
    wSpace(11.4),
    wPara(
      [
        wRun('Registration Status :'),
        wTab(),
        box(reReg),
        wRun(' Re-reg'),
        wTab(),
        box(!reReg),
        wRun(' New')
      ],
      {
        line: 12,
        tabStops: [
          { type: TabStopType.LEFT, position: 169.2 - PDF_MARGIN },
          { type: TabStopType.LEFT, position: 237.6 - PDF_MARGIN }
        ]
      }
    )
  ]
}

function wMembersTable(data: TrefoilGuildRegistrationExportData): Table {
  const widths = TABLE_COLUMN_WIDTHS.map(twips)
  const cell = (
    paragraphs: Paragraph[],
    col: number,
    opts: { span?: number; merge?: 'restart' | 'continue'; head?: boolean } = {}
  ) =>
    new TableCell({
      columnSpan: opts.span,
      verticalMerge:
        opts.merge === 'restart'
          ? VerticalMergeType.RESTART
          : opts.merge === 'continue'
            ? VerticalMergeType.CONTINUE
            : undefined,
      width: { size: sum(widths.slice(col, col + (opts.span ?? 1))), type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      // The column headings use the cell's full width — "REG. STATUS" only just fits its own.
      margins: opts.head
        ? { top: 0, bottom: 0, left: 0, right: 0 }
        : { top: 0, bottom: 0, left: 60, right: 60 },
      children: paragraphs.length ? paragraphs : [wSpace(9)]
    })
  const head = (text: string, size: number, lineHeight = size + 1.5) =>
    wPara([wRun(text, { size })], { align: 'center', line: lineHeight })
  const value = (text: string, align: 'left' | 'center' = 'center') =>
    text ? [wPara([wRun(text, { font: W_SANS, size: 8 })], { align, line: 10 })] : []
  const tick = [wPara([wRun('✓', { font: W_SYMBOL, size: 9 })], { align: 'center', line: 10 })]

  const rows = [
    new TableRow({
      height: { value: twips(HEAD_HEIGHTS[0] - W_ROW_RULE), rule: HeightRule.ATLEAST },
      children: [
        cell([head('Position', 11)], 0, { merge: 'restart', head: true }),
        cell([head('Name', 11), head('(Last Name, First Name, MI)', 8.5)], 1, {
          merge: 'restart',
          head: true
        }),
        cell([head('BIRTHDATE', 10), head('(MM/DD/YY)', 7.5, 11)], 2, {
          span: 3,
          merge: 'restart',
          head: true
        }),
        cell([head('REG. STATUS', 9.2)], 5, { span: 2, head: true }),
        cell([head('Beneficiary', 11)], 7, { merge: 'restart', head: true })
      ]
    }),
    new TableRow({
      height: { value: twips(HEAD_HEIGHTS[1] - W_ROW_RULE), rule: HeightRule.ATLEAST },
      children: [
        cell([], 0, { merge: 'continue' }),
        cell([], 1, { merge: 'continue' }),
        cell([], 2, { span: 3, merge: 'continue' }),
        cell([head('Re-reg.', 8, 9.5)], 5, { head: true }),
        cell([head('New', 8, 9.5)], 6, { head: true }),
        cell([], 7, { merge: 'continue' })
      ]
    }),
    ...orderedMemberRows(data.members).map(({ label, member }) => {
      const [mm, dd, yy] = splitBirthdate(member.birthdate)
      const named = !!member.fullName.trim()
      return new TableRow({
        height: { value: twips(BODY_ROW_HEIGHT - W_ROW_RULE), rule: HeightRule.ATLEAST },
        children: [
          cell(
            label ? [wPara([wRun(label, { size: 10.5 })], { align: 'center', line: 12 })] : [],
            0
          ),
          cell(value(member.fullName, 'left'), 1),
          cell(value(mm), 2),
          cell(value(dd), 3),
          cell(value(yy), 4),
          cell(named && member.regStatus === 're-reg' ? tick : [], 5),
          cell(named && member.regStatus === 'new' ? tick : [], 6),
          cell(value(member.beneficiary ?? ''), 7)
        ]
      })
    })
  ]
  return new Table({
    width: { size: sum(widths), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: {
      top: W_TABLE_RULE,
      bottom: W_TABLE_RULE,
      left: W_TABLE_RULE,
      right: W_TABLE_RULE,
      insideHorizontal: W_TABLE_RULE,
      insideVertical: W_TABLE_RULE
    },
    rows
  })
}

function wFooter(data: TrefoilGuildRegistrationExportData): Table {
  const sig = signatoryColumns(data)
  const counts = memberCounts(data.members)
  const r = data.remittance
  const leftWidth = FOOTER_RIGHT_X - PDF_MARGIN
  const rightWidth = PDF_RIGHT - FOOTER_RIGHT_X
  const rel = (x: number): number => x - PDF_MARGIN

  // Remittance lines: label (to the "P", its dotted leader a real dot-leader tab), "P", the
  // amount blank, then the column's remainder.
  const leader = { type: TabStopType.RIGHT, position: rel(LEADER_END), leader: LeaderType.DOT }
  const remitRow = (
    runs: TextRun[],
    value: string,
    lineHeight: number,
    para: WParaOptions = {}
  ): WCellSpec[] => {
    const line = { line: lineHeight }
    return [
      { width: rel(AMOUNT_P_X), runs, para: { ...line, tabStops: [leader], ...para } },
      { width: AMOUNT_BLANK[0] - AMOUNT_P_X, text: 'P', para: line },
      { ...wBlank(AMOUNT_BLANK[1] - AMOUNT_BLANK[0], value), para: line },
      { width: FOOTER_RIGHT_X - AMOUNT_BLANK[1], para: line }
    ]
  }
  const remittance = wLayout([
    remitRow(
      [
        wRun('Members :'),
        wTab(),
        wInlineBlank(countText(counts.reReg), 20),
        wRun(' Re-reg. '),
        wInlineBlank(countText(counts.new), 21),
        wRun(' New'),
        wTab()
      ],
      amountText(r.memberFeeTotal),
      12,
      { tabStops: [{ type: TabStopType.LEFT, position: rel(77.4) }, leader] }
    ),
    remitRow([wRun("Program Dev't. Fund"), wTab()], amountText(r.programDevelopmentFund), 10.1),
    remitRow(
      [wRun('Contribution to the Mutual Assistance Fund'), wTab()],
      amountText(r.mutualAssistanceFundContribution),
      12
    ),
    remitRow([wRun('Total Remittance'), wTab()], amountText(r.totalRemittance), 9.3, {
      indentLeft: rel(68.9)
    })
  ])

  const groupFee = wLayout([
    [
      {
        width: rel(234),
        runs: [wRun('T.G. Group Fee (To be retained by Council)'), wTab(), wRun('...')],
        para: { line: 12, tabStops: [{ type: TabStopType.RIGHT, position: rel(LEADER_END) }] }
      },
      { width: 6, text: 'P', para: { line: 12 } },
      {
        width: 37,
        rule: true,
        runs: data.tgGroupFee != null ? [wRun(peso(data.tgGroupFee))] : [],
        para: { line: 12 }
      },
      { width: FOOTER_RIGHT_X - 277 }
    ]
  ])
  // One indented fill-in line — label widths are the Times 10pt text's own plus a little room,
  // each blank running out to the scan's own end for it.
  const fillLine = (
    parts: [label: string, labelX: number, labelW: number, value: string, end: number][],
    lineHeight: number
  ) => {
    const line = { line: lineHeight }
    const cells: WCellSpec[] = []
    let x = PDF_MARGIN
    for (const [label, labelX, labelW, value, end] of parts) {
      if (labelX > x) cells.push({ width: labelX - x, para: line })
      cells.push({ width: labelW, text: label, para: line })
      cells.push({ ...wBlank(end - labelX - labelW, value), para: line })
      x = end
    }
    cells.push({ width: leftWidth - (x - PDF_MARGIN), para: line })
    return wLayout([cells])
  }

  const left: (Paragraph | Table)[] = [
    wPara([wRun(sig.submitted.label, { size: 10.5 })], { line: 14 }),
    wSpace(8.4),
    wSignature(sig.submitted, [134, 14.8, 90.7, leftWidth - 239.5]),
    wPara([wRun('COUNCIL ACTION REMITTANCE', { size: 10.5, bold: true })], {
      align: 'center',
      line: 25,
      indentRight: leftWidth - 2 * rel(148.2)
    }),
    wSpace(9.1),
    remittance,
    wSpace(10.4),
    groupFee,
    fillLine(
      [
        ['Paid under O.R. No.', INDENT_X, 88.7, data.orNo ?? '', 210.8],
        ['Date', 213.5, 21.4, dateText(data.orDate), 299.1]
      ],
      9.7
    ),
    fillLine(
      [
        ['DCCR No.', INDENT_X, 47, data.dccrNo ?? '', 182.4],
        ['Date of Deposit', 185.7, 65.8, dateText(data.dateOfDeposit), 311.3]
      ],
      10.4
    ),
    fillLine([['Branch Code', INDENT_X, 55, data.branchCode ?? '', 185.8]], 11.7),
    wSpace(11.2),
    fillLine(
      [
        ['No. of Cards Issued : From', PDF_MARGIN, 111.4, data.cardsIssued.adultsFrom ?? '', 223.4],
        ['to', 225.9, 10.3, data.cardsIssued.adultsTo ?? '', 314.6]
      ],
      12
    ),
    fillLine(
      [['ID Card Series Year :', PDF_MARGIN, 95.1, data.idCardSeriesYear ?? '', 193.7]],
      9.3
    ),
    wSpace(1)
  ]
  const signatureWidths: [number, number, number, number] = [
    448.8 - FOOTER_RIGHT_X,
    479 - 448.8,
    553.5 - 479,
    PDF_RIGHT - 553.5
  ]
  const right: (Paragraph | Table)[] = [
    wPara([wRun(sig.processed.label, { size: 10.5 })], { line: 14, indentLeft: 3 }),
    wSpace(8.4),
    wSignature(sig.processed, signatureWidths),
    wPara([wRun(sig.approved.label, { size: 10.5 })], { line: 36, indentLeft: 3 }),
    wSpace(22.1),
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

export async function exportTrefoilGuildRegistrationDocx(data: TrefoilGuildRegistrationExportData) {
  const children: (Paragraph | Table)[] = [
    ...wHeader(data),
    wSpace(29.2),
    ...wGuildInfo(data),
    wSpace(10.2),
    wMembersTable(data),
    wSpace(35.4),
    wFooter(data)
  ]
  await saveDocx(children, `${filenameFor(data)}.docx`, false, {
    top: 720,
    right: W_MARGIN,
    bottom: 400,
    left: W_MARGIN
  })
}
