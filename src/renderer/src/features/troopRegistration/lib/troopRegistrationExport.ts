import { AlignmentType, Paragraph, ShadingType, type Table, TextRun } from 'docx'
import type { jsPDF } from 'jspdf'
import type { RowInput } from 'jspdf-autotable'
import { signatories, orgHeader } from '@/shared/data/signatories.data'
import { formatDate } from '@/shared/lib/utils'
import type { Troop } from '@/features/troops/types/troop.types'
import {
  createPdf,
  addHeaderLines,
  addTable,
  drawCheckbox,
  drawCheckmark,
  ensurePesoFont,
  PESO,
  savePdf
} from '@/shared/lib/pdfExport'
import {
  headerParagraphs,
  headerLineSplit,
  buildTable,
  plainTable,
  plainCell,
  twoColumnFooterLayout,
  spacer,
  saveDocx
} from '@/shared/lib/docxExport'
import {
  REGISTRATION_AGE_LEVELS,
  GSP_MEMBERSHIP_FEE_PER_MEMBER,
  membershipFeeBreakdownTotal,
  type CardsIssued,
  type RegistrationAgeLevel,
  type RegistrationLeader,
  type RegistrationMember,
  type RegistrationRemittance
} from '../types/troopRegistration.types'

// Decoupled from the persisted `TroopRegistration` record (troopId only) so the same
// builders work from either a saved record (looked up + joined with its Troop) or the
// in-progress form state (which already holds the full Troop object).
export interface TroopRegistrationExportData {
  troop: Troop
  formNo?: string
  schoolYear: string
  dateApplied: string
  troopStatus: 'new' | 're-registered'
  ageLevel: RegistrationAgeLevel
  leaders: RegistrationLeader[]
  members: RegistrationMember[]
  submittedByName: string
  submittedByDate?: string
  notedByName?: string
  notedByDate?: string
  remittance: RegistrationRemittance
  troopNo?: string
  cardsIssued: CardsIssued
  girlsIdCardSeriesYear?: string
  adultsIdCardSeriesYear?: string
  troopFee?: number
  rorNo?: string
  rorDate?: string
  dccrNo?: string
  dateOfDeposit?: string
  branchCode?: string
  processedByName?: string
  processedByDate?: string
  approvedByName?: string
  approvedByDate?: string
}

function peso(n: number | undefined): string {
  return (n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** The paper form's Birthdate column is itself split into MM/DD/YY sub-columns rather than
 *  one free-text date — used for both the Leaders and Troop Members tables, every export
 *  format. */
function splitBirthdate(birthdate?: string): [string, string, string] {
  if (!birthdate) return ['', '', '']
  const d = new Date(birthdate)
  if (Number.isNaN(d.getTime())) return ['', '', '']
  return [
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
    String(d.getFullYear()).slice(-2)
  ]
}

// The real paper form only has room for 8 member rows per printed "Name of Patrol/Cluster"
// block — same PATROL_SIZE chunking as the live UI's RegistrationMembersTable, by position,
// not the member's own `patrol` field (which this form never actually collects per member).
const PATROL_SIZE = 8

function groupByPatrol(members: RegistrationMember[]): RegistrationMember[][] {
  const groups: RegistrationMember[][] = []
  for (let i = 0; i < members.length; i += PATROL_SIZE) {
    groups.push(members.slice(i, i + PATROL_SIZE))
  }
  return groups
}

// The real paper form pre-prints these exact two leader rows (Troop Leader, Co-Leader) —
// same reasoning as District/Barangay/Trefoil Guild's own FIXED_*_POSITIONS: the booklet's
// row labels are fixed by the form itself, not derived from whatever was actually filed. A
// troop with no assistant leader still shows a blank Co-Leader row, matching the unfilled
// booklet, rather than silently having only one leader row print. Any leader rows beyond
// these two (rare, but the form lets staff add extras) are appended after.
const FIXED_LEADER_POSITIONS = ['Troop Leader', 'Co-Leader'] as const

function orderedLeaderRows(leaders: RegistrationLeader[]): RegistrationLeader[] {
  const used = new Set<number>()
  const fixedRows: RegistrationLeader[] = FIXED_LEADER_POSITIONS.map((position) => {
    const idx = leaders.findIndex(
      (l, i) => !used.has(i) && l.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) return { position, name: '', trained: false, rboStatus: 'old' }
    used.add(idx)
    return leaders[idx]
  })
  const extraRows = leaders.filter((_, i) => !used.has(i))
  return [...fixedRows, ...extraRows]
}

// The printed form's "Total Remittance" is A+B+C+D only — the Thinking Day Fee is not one
// of its lettered lines (it's a flat per-troop fee like Troop Fee, printed in the Council's
// own retained-fees box instead — see the handwritten margin notes on the reference form).
// "A" here is the real Girls/Leader/Co-Leader breakdown sum (membershipFeeBreakdownTotal) —
// the "A. GSP Membership Fee" line itself is left blank on the form, not a stored figure.
// Computed here rather than trusting `remittance.totalRemittance` so a record saved before
// this distinction existed still exports the correct figure.
function computeTotalRemittance(r: RegistrationRemittance): number {
  return (
    membershipFeeBreakdownTotal(r) +
    r.programDevelopmentFund +
    r.mutualAssistanceFundContribution +
    r.magazineSubscriptionFee
  )
}

// One Girls/Leader/Co-Leader row's own ₱ total on the Word export — (Re-Reg + New headcount)
// × the ₱27.75 per-member rate, this row's own slice of membershipFeeBreakdownTotal. Blank
// (not "₱0.00") when the row has no headcount at all, matching every other dormant-until-
// filled blank on this form.
function docxRowTotal(reReg: number, newCount: number): string {
  const total = (reReg + newCount) * GSP_MEMBERSHIP_FEE_PER_MEMBER
  return total ? `${PESO}${peso(total)}` : ''
}

// Exact wording from the reference paper form's top-right age-level checkboxes.
const AGE_LEVEL_DESCRIPTIONS: Record<RegistrationAgeLevel, string> = {
  Twinkler: 'Twinkler - 4-5 years old/ Pre-school',
  Star: 'Star - 6-9 years old/Grades I-III',
  Junior: 'Junior - 9-12 years old/Grades IV-V',
  Senior: 'Senior - 12-16 years old/High School',
  Cadet: 'Cadet -16-21 years old/College'
}

function rboStatusLine(rboStatus: 'old' | 'new'): string {
  return `[${rboStatus === 'old' ? 'X' : ' '}] Old   [${rboStatus === 'new' ? 'X' : ' '}] New`
}

function regStatusLine(regStatus: 'new' | 're-reg'): string {
  return `[${regStatus === 're-reg' ? 'X' : ' '}] Re-Reg   [${regStatus === 'new' ? 'X' : ' '}] New`
}

function ageLevelChecklistInline(ageLevel: RegistrationAgeLevel): string {
  return REGISTRATION_AGE_LEVELS.map(
    (level) => `[${level === ageLevel ? 'X' : ' '}] ${AGE_LEVEL_DESCRIPTIONS[level]}`
  ).join('   ')
}

function troopTypeLine(troop: Troop): string {
  const isCommunity = troop.troopType === 'community'
  return `[${isCommunity ? ' ' : 'X'}] School Based    [${isCommunity ? 'X' : ' '}] Community Based`
}

function troopStatusLine(status: 'new' | 're-registered'): string {
  return `[${status === 're-registered' ? 'X' : ' '}] Re-registered    [${status === 'new' ? 'X' : ' '}] New`
}

interface SubmittedNotedColumn {
  label: string
  name: string
  date?: string
  role: string
}

// Submitted By/Noted By, unlike Processed By/Approved By below, have their own real Date
// field in the data model and print as underline fill-in blanks (name + date side by side, a
// bare pen-signature gap above them) — matching RegistrationSignatureBlock.tsx's own layout
// exactly, not the generic bold-printed-name style every other module's addSignatories draws.
function submittedNotedColumns(data: TroopRegistrationExportData): SubmittedNotedColumn[] {
  return [
    {
      label: 'SUBMITTED BY:',
      name: data.submittedByName,
      date: data.submittedByDate,
      role: 'Troop Leader'
    },
    {
      label: 'NOTED BY:',
      name: data.notedByName ?? '',
      date: data.notedByDate,
      role: 'Principal / School Head / BC Chairman'
    }
  ]
}

// Processed By/Approved By — same real Date field as Submitted By/Noted By now
// (RegistrationSignatureBlock.tsx's own date/setDate props), just editable from the Payment/
// approval step instead of submission time.
function approvalColumns(data: TroopRegistrationExportData): SubmittedNotedColumn[] {
  return [
    {
      label: 'PROCESSED BY:',
      name: data.processedByName ?? '',
      date: data.processedByDate,
      role: 'Registration Processor'
    },
    {
      label: 'APPROVED BY:',
      name: data.approvedByName || signatories.councilExecutive,
      date: data.approvedByDate,
      role: 'Council Executive'
    }
  ]
}

// Draws one label+name-blank+date-blank+role/"Date"-caption block at an explicit x/width —
// the shared primitive behind both Submitted By/Noted By (called once per side-by-side column,
// full page width split in two) and Processed By/Approved By (called twice, stacked, at the
// same x/width within the right-hand Troop No. box). Matches
// RegistrationSignatureBlock.tsx's on-screen grid exactly: a bold label line, a blank
// pen-signature gap, then a NAME underline (most of the width) paired with a narrower DATE
// underline to its right, then Role/"Date" captions centered under each blank. Returns the Y
// position after the drawn block.
function drawSignatureColumn(
  doc: jsPDF,
  x: number,
  width: number,
  startY: number,
  col: SubmittedNotedColumn
): number {
  const dateBlankWidth = 60
  const blankGap = 6
  let y = startY + 9

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(6.5)
  doc.text(col.label, x, y)

  // Blank space for a pen signature — matches .paper-sig-space's own 16px gap.
  y += 16

  const colRight = x + width
  const dateX = colRight - dateBlankWidth
  const nameEnd = dateX - blankGap

  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(0.4)
  doc.line(x, y, nameEnd, y)
  doc.line(dateX, y, colRight, y)

  if (col.name) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7)
    doc.text(col.name.toUpperCase(), x + (nameEnd - x) / 2, y - 1.5, { align: 'center' })
  }
  if (col.date) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6)
    doc.text(formatDate(col.date), dateX + dateBlankWidth / 2, y - 1.5, { align: 'center' })
  }

  y += 10
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.5)
  doc.text(col.role, x + (nameEnd - x) / 2, y, { align: 'center' })
  doc.text('Date', dateX + dateBlankWidth / 2, y, { align: 'center' })

  return y
}

// The fixed height drawSignatureColumn's block occupies (it never wraps — every label/role
// here is short and fixed), so a caller can work out where the NEXT block starts before
// drawing it (see the Council Action Remittance/Troop No. footer's own bottom-alignment below).
const SIGNATURE_COLUMN_HEIGHT = 9 + 16 + 10

// Submitted By/Noted By's own side-by-side columns — two drawSignatureColumn calls across the
// full page width. Returns the Y position after the drawn block.
function drawSubmittedNotedSignatory(
  doc: jsPDF,
  startY: number,
  columns: SubmittedNotedColumn[],
  pageWidth: number,
  margin: number
): number {
  const usableWidth = pageWidth - margin * 2
  const colWidth = usableWidth / columns.length
  const colGap = 10
  let endY = startY
  columns.forEach((col, i) => {
    endY = drawSignatureColumn(doc, margin + colWidth * i, colWidth - colGap, startY, col)
  })
  return endY
}

interface FillField {
  label: string
  value?: string
  /** Width of the underline blank after the label — 0 means a bare label with no blank
   *  (e.g. "No. of cards issued:", a section caption rather than a fillable field). */
  blankWidth: number
  bold?: boolean
  /** Font family to draw `value` in instead of helvetica — only ever the embedded peso font
   *  (see `ensurePesoFont`), for the handful of fields here whose value carries a ₱ sign that
   *  jsPDF's built-in fonts can't render. */
  valueFont?: string | null
}

// Draws one row of "label ____blank____" fields chained left to right — the real paper form's
// actual fill-in-the-blank convention for its Troop No./Cards Issued/ID Series Year/Troop Fee
// box and its ROR/DCCR/Branch Code line, where fields group irregularly onto shared rows
// (e.g. three fields on one line, two on the next) and blanks are only as wide as each field
// needs — not a fixed-column table, which forces every row into the same rigid label/value
// column boundaries the real form doesn't have.
function drawFillLine(
  doc: jsPDF,
  x: number,
  y: number,
  fields: FillField[],
  fontSize = 6,
  /** Stretches the LAST field's blank out to this X instead of its own fixed blankWidth —
   *  matches the on-screen replica's own `flex: 1` trailing field (e.g. Adults' "to" in
   *  RegistrationProcessingBox.tsx's cards-issued/ID-series-year rows), which fills the rest
   *  of the row instead of stopping at a short fixed width like every other blank here. */
  stretchTo?: number
): void {
  let cx = x
  doc.setFontSize(fontSize)
  fields.forEach((field, i) => {
    doc.setFont('helvetica', 'normal')
    doc.text(field.label, cx, y)
    const labelWidth = doc.getTextWidth(field.label) + 3
    const blankX = cx + labelWidth
    const isLast = i === fields.length - 1
    const blankWidth = isLast && stretchTo != null ? stretchTo - blankX : field.blankWidth
    if (blankWidth > 0) {
      doc.setDrawColor(18, 18, 42)
      doc.setLineWidth(0.4)
      doc.line(blankX, y + 1.5, blankX + blankWidth, y + 1.5)
      if (field.value) {
        doc.setFont(field.valueFont ?? 'helvetica', field.bold ? 'bold' : 'normal')
        doc.text(field.value, blankX + blankWidth / 2, y, { align: 'center' })
        doc.setFont('helvetica', 'normal')
      }
      cx = blankX + blankWidth + 8
    } else {
      cx = blankX
    }
  })
}

function filenameFor(data: TroopRegistrationExportData): string {
  return `TroopRegistration_${data.troop.troopNumber}_${data.schoolYear}`.replace(
    /[^0-9a-z_-]/gi,
    '_'
  )
}

// Shared left/right troop-header field pairs — row order and pairing follows the reference
// paper form (and the live UI's RegistrationTroopInfoGrid) exactly: Troop Name/Age Level,
// Troop Address/Sponsoring Group, Troop Tel. No./Complete Mailing Address, District Committee
// Name/Municipality/Troop Birthday, Barangay Committee Name/Date Applied, Troop Type, Troop
// Status. No standalone "Troop #"/"District" row — Troop # lives in the Troop No. box further
// down the form instead (data.troopNo). School Year has no slot on the paper form at all (it's
// implied by Date Applied), so unlike every other field here it's simply never printed —
// `data.schoolYear` stays real, stored data, just not one of this form's own rows.
function troopInfoRows(data: TroopRegistrationExportData): [string, string, string, string][] {
  return [
    ['Troop Name', data.troop.troopName ?? '', 'Age Level', data.ageLevel],
    [
      'Troop Address',
      data.troop.troopAddress ?? '',
      'Sponsoring Group',
      data.troop.sponsoringGroup ?? ''
    ],
    [
      'Troop Tel. No.',
      data.troop.troopTelNo ?? '',
      'Complete Mailing Address',
      data.troop.completeMailingAddress ?? ''
    ],
    [
      'District Committee Name/Municipality',
      data.troop.districtCommitteeName ?? '',
      'Troop Birthday',
      data.troop.troopBirthday ? formatDate(data.troop.troopBirthday) : ''
    ],
    [
      'Barangay Committee Name',
      data.troop.barangayCommitteeName ?? '',
      'Date Applied',
      data.dateApplied ? formatDate(data.dateApplied) : ''
    ],
    ['Troop Type', troopTypeLine(data.troop), '', ''],
    ['Troop Status', troopStatusLine(data.troopStatus), '', '']
  ]
}

// ─── PDF ───

// The whole form must fit on one physical page, exactly like the real multi-part carbon
// original (a 40-member roster across 5 patrols, 2 leaders, the full remittance box, and both
// signature blocks all fit on its single sheet) — jsPDF/autotable never auto-shrinks or
// auto-paginates around that constraint, so every table/signature block on this form
// deliberately uses a much smaller footprint (fontSize/cellPadding, addSignatories' `compact`
// option) than this app's other reports.
const DENSE_FONT_SIZE = 5.8
const DENSE_CELL_PADDING = 0.7

export async function buildTroopRegistrationPdfDoc(data: TroopRegistrationExportData) {
  const doc = createPdf('portrait')
  const pageWidth = doc.internal.pageSize.getWidth()
  const margin = 30

  // Every peso amount on this form routes through this font once it's loaded — jsPDF's
  // built-in fonts can't render a real ₱ (see ensurePesoFont) — falling back to a literal "P"
  // in the (practically unreachable) case the bundled font fails to load.
  const pesoFont = await ensurePesoFont(doc)

  // Top-left blank control number and top-right Age Level checklist — the real paper form
  // prints both in its top corners, beside the centered letterhead, not below it (and has no
  // logo and no "(...Copy)" label on the right, unlike Trefoil Guild's own corner line — see
  // addHeaderLines' `logo: false` below). Checkboxes are vector-drawn squares (see
  // drawCheckbox) — the real form prints actual checkbox glyphs, not "[X]"/"[ ]" text, and no
  // font shipped with jsPDF carries a checkbox character either.
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.text(`NO. ${data.formNo ?? ''}`, margin, 20)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6)
  // Left-aligned from a shared X (not `align: 'right'` per line) so the checkbox column lines
  // up vertically across all 5 rows — the real form's checklist reads as one flush-left block
  // sitting in the page's top-right corner, not five independently right-flushed lines.
  const checklistTextWidth = Math.max(
    ...REGISTRATION_AGE_LEVELS.map((level) => doc.getTextWidth(AGE_LEVEL_DESCRIPTIONS[level]))
  )
  const checklistBoxSize = 5
  const checklistTextX = pageWidth - margin - checklistTextWidth
  const checklistBoxX = checklistTextX - checklistBoxSize - 3
  let checklistY = 18
  for (const level of REGISTRATION_AGE_LEVELS) {
    drawCheckbox(doc, checklistBoxX, checklistY, level === data.ageLevel, checklistBoxSize)
    doc.text(AGE_LEVEL_DESCRIPTIONS[level], checklistTextX, checklistY)
    checklistY += 6.5
  }

  let y = await addHeaderLines(
    doc,
    [
      { text: orgHeader.orgName, bold: true, size: 9, spacingAfter: 11 },
      { text: 'National Headquarters', size: 6.5, spacingAfter: 9 },
      { text: '901 Padre Faura St., Ermita, Manila', size: 6, spacingAfter: 9 },
      { text: 'TROOP REGISTRATION FORM', bold: true, size: 9.5, spacingAfter: 11 }
    ],
    26,
    { logo: false }
  )

  // Region/Council print on their own underlined fill-in-blank line, matching the rest of
  // this form's convention — unlike the 4 fixed National HQ letterhead lines above, these two
  // are council-specific data (a blank template form has them empty, to be typed/handwritten
  // in per-council), not preprinted text.
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6.5)
  y -= 8
  let councilLineRightEdge = 0
  for (const text of [orgHeader.region, orgHeader.council]) {
    doc.text(text, pageWidth / 2, y, { align: 'center' })
    const textWidth = doc.getTextWidth(text)
    doc.setDrawColor(18, 18, 42)
    doc.setLineWidth(0.4)
    doc.line(pageWidth / 2 - textWidth / 2 - 2, y + 1.5, pageWidth / 2 + textWidth / 2 + 2, y + 1.5)
    if (text === orgHeader.council) councilLineRightEdge = pageWidth / 2 + textWidth / 2 + 2
    y += 6.5 + 3
  }
  y += 2

  // Header-info block — plain typed fields with an underline to write on (unlike the
  // Leaders/Members rosters below, which are genuinely gridded on the paper original), drawn
  // by hand instead of through addTable so two things a generic 4-column grid can't represent
  // fall out naturally: District Committee/Barangay Committee's blanks run the FULL row width
  // (they have no right-column pair on the real form, unlike every other row here), and Troop
  // Type/Troop Status take checkboxes instead of an underlined blank.
  // How far a checkboxRow's own left-side content (label + every checkbox + its own option
  // label) actually reaches — mirrors checkboxRow's own cx accumulation exactly, so it can be
  // measured up front before rightColX (which checkboxRow's real draw call needs) exists yet.
  function checkboxRowWidth(leftLabel: string, options: string[]): number {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.5)
    let cx = margin + doc.getTextWidth(leftLabel) + 6
    const boxSize = 5
    for (const label of options) {
      cx += boxSize + 2
      doc.setFont('helvetica', 'normal')
      cx += doc.getTextWidth(label) + 8
    }
    return cx
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(6.5)
  // The right column starts at the same X as the right edge of the "Ilocos Sur Girl Scout
  // Council" line above — every right-column label lines up at that fixed X, and every
  // left-column blank (Troop Name, Troop Address, …) runs out to just short of it, the same
  // fixed-gap-after-the-label convention as drawFillLine, just shared across every row here
  // instead of recomputed per row. Floored against the widest LEFT label ("District Committee
  // Name/Municipality") and the Troop Type/Troop Status checkbox rows' own full width, so a
  // long council name or a translated checkbox label can never push either past this column
  // boundary and collide with the right side's labels.
  const rightColX = Math.max(
    councilLineRightEdge + 6,
    margin + doc.getTextWidth('District Committee Name/Municipality') + 6,
    checkboxRowWidth('Troop Type', ['School Based', 'Community Based']) + 6,
    checkboxRowWidth('Troop Status', ['Re-registered', 'New']) + 6
  )
  const rightEdge = pageWidth - margin
  const infoRowHeight = 7.6

  function infoRow(
    leftLabel: string,
    leftValue: string,
    right: { label: string; value: string } | null
  ): void {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.5)
    doc.text(leftLabel, margin, y)
    const leftBlankX = margin + doc.getTextWidth(leftLabel) + 3
    // Stops well short of the right column (not flush up against it like a value-less blank
    // gets) — Troop Name through Barangay Committee Name never hold enough text to need the
    // blank running the whole way over, and the real form's own blanks read noticeably shorter
    // here too.
    const leftBlankEnd = right ? rightColX - 40 : rightEdge
    doc.setDrawColor(18, 18, 42)
    doc.setLineWidth(0.4)
    doc.line(leftBlankX, y + 1.5, leftBlankEnd, y + 1.5)
    if (leftValue) {
      doc.setFont('helvetica', 'normal')
      doc.text(leftValue, (leftBlankX + leftBlankEnd) / 2, y, { align: 'center' })
    }
    if (right) {
      doc.setFont('helvetica', 'bold')
      doc.text(right.label, rightColX, y)
      const rightBlankX = rightColX + doc.getTextWidth(right.label) + 3
      doc.line(rightBlankX, y + 1.5, rightEdge, y + 1.5)
      if (right.value) {
        doc.setFont('helvetica', 'normal')
        doc.text(right.value, (rightBlankX + rightEdge) / 2, y, { align: 'center' })
      }
    }
    y += infoRowHeight
  }

  function checkboxRow(
    leftLabel: string,
    options: { label: string; checked: boolean }[],
    right: { label: string; value: string } | null
  ): void {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(6.5)
    doc.text(leftLabel, margin, y)
    let cx = margin + doc.getTextWidth(leftLabel) + 6
    const boxSize = 5
    for (const option of options) {
      cx += drawCheckbox(doc, cx, y, option.checked, boxSize) + 2
      doc.setFont('helvetica', 'normal')
      doc.text(option.label, cx, y)
      cx += doc.getTextWidth(option.label) + 8
    }
    if (right) {
      doc.setFont('helvetica', 'bold')
      doc.text(right.label, rightColX, y)
      const rightBlankX = rightColX + doc.getTextWidth(right.label) + 3
      doc.setDrawColor(18, 18, 42)
      doc.setLineWidth(0.4)
      doc.line(rightBlankX, y + 1.5, rightEdge, y + 1.5)
      if (right.value) {
        doc.setFont('helvetica', 'normal')
        doc.text(right.value, rightBlankX + 2, y)
      }
    }
    y += infoRowHeight
  }

  const troop = data.troop
  infoRow('Troop Name', troop.troopName ?? '', { label: 'Age Level', value: data.ageLevel })
  infoRow('Troop Address', troop.troopAddress ?? '', {
    label: 'Sponsoring Group',
    value: troop.sponsoringGroup ?? ''
  })
  infoRow('Troop Tel. No.', troop.troopTelNo ?? '', {
    label: 'Complete Mailing Address',
    value: troop.completeMailingAddress ?? ''
  })
  infoRow('District Committee Name/Municipality', troop.districtCommitteeName ?? '', {
    label: 'Troop Birthday',
    value: troop.troopBirthday ? formatDate(troop.troopBirthday) : ''
  })
  infoRow('Barangay Committee Name', troop.barangayCommitteeName ?? '', {
    label: 'Date Applied',
    value: data.dateApplied ? formatDate(data.dateApplied) : ''
  })
  checkboxRow(
    'Troop Type',
    [
      { label: 'School Based', checked: troop.troopType !== 'community' },
      { label: 'Community Based', checked: troop.troopType === 'community' }
    ],
    null
  )
  checkboxRow(
    'Troop Status',
    [
      { label: 'Re-registered', checked: data.troopStatus === 're-registered' },
      { label: 'New', checked: data.troopStatus === 'new' }
    ],
    null
  )
  y += 3

  // RBO Status/Reg. Status below are bare checkmarks in their own OLD/NEW or Re-Reg/New
  // sub-columns (see drawCheckmark) — matching the real form's actual table layout — rather
  // than this form's own former "[X] Old   [ ] New" inline text, which doesn't exist as a
  // column split on the paper original at all.
  const leaderRows = orderedLeaderRows(data.leaders)
  const leaderChecks = new Set<string>()
  leaderRows.forEach((l, i) => leaderChecks.add(`${i}:${l.rboStatus === 'old' ? 2 : 3}`))

  y = addTable(doc, {
    startY: y,
    head: [
      [{ content: 'REGISTRATION OF LEADERS', colSpan: 9, styles: { halign: 'center' } }],
      [
        { content: 'POSITION', rowSpan: 2 },
        { content: 'T/NT', rowSpan: 2 },
        { content: 'RBO STATUS', colSpan: 2 },
        { content: 'NAME (LAST, FIRST, M.I.)', rowSpan: 2 },
        { content: 'BIRTHDATE', colSpan: 3 },
        { content: 'BENEFICIARY', rowSpan: 2 }
      ],
      ['OLD', 'NEW', 'MM', 'DD', 'YY']
    ],
    body: leaderRows.map((l) => {
      const [mm, dd, yy] = splitBirthdate(l.birthdate)
      return [l.position, l.trained ? 'T' : 'NT', '', '', l.name, mm, dd, yy, l.beneficiary ?? '']
    }),
    columnStyles: {
      2: { halign: 'center' },
      3: { halign: 'center' },
      5: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' }
    },
    fontSize: DENSE_FONT_SIZE,
    cellPadding: DENSE_CELL_PADDING,
    onDrawBodyCell: (doc, cell) => {
      if (leaderChecks.has(`${cell.row}:${cell.column}`)) {
        drawCheckmark(doc, cell.x + cell.width / 2, cell.y + cell.height / 2)
      }
    }
  })

  // One continuous roster table for every patrol — the column head prints ONCE at the top
  // (matching the real form), and each patrol gets a single colSpan "Name of Patrol/Cluster"
  // label row ahead of its members instead of repeating the full head per group (which is what
  // this used to do — five separate tables, each with its own head row — costing five extra
  // header rows' worth of vertical space this single-page form can't spare).
  const patrolGroups = groupByPatrol(data.members)
  let memberRowIndex = 0
  const memberChecks = new Set<string>()
  const memberBody: RowInput[] = patrolGroups.flatMap((members) => {
    // The real paper form's group-separator row reads exactly "Name of Patrol/Cluster" — a
    // bare label with nothing typed after it (an underline to hand-write on), not a
    // colon-plus-value. Matches the on-screen replica's own light-gray fill (not italic).
    const separatorRow = [
      {
        content: 'Name of Patrol/Cluster',
        colSpan: 9,
        // fontSize pinned back to the table's own size — otherwise this colSpan cell (which
        // starts at column 0) would inherit that column's smaller row-number fontSize override.
        styles: {
          halign: 'left' as const,
          fillColor: [226, 226, 232] as [number, number, number],
          fontSize: DENSE_FONT_SIZE
        }
      }
    ]
    memberRowIndex += 1
    const memberRows = members.map((m, i) => {
      const [mm, dd, yy] = splitBirthdate(m.birthdate)
      memberChecks.add(`${memberRowIndex}:${m.regStatus === 're-reg' ? 6 : 7}`)
      memberRowIndex += 1
      return [String(i + 1), m.fullName, mm, dd, yy, m.gradeYear ?? '', '', '', m.beneficiary ?? '']
    })
    return [separatorRow, ...memberRows]
  })
  y = addTable(doc, {
    startY: y + 1,
    head: [
      [{ content: 'REGISTRATION OF TROOP MEMBERS', colSpan: 9, styles: { halign: 'center' } }],
      [
        // Blank, not "#" — matches the on-screen replica's own headerless row-number column
        // (RegistrationMembersTable.tsx), which prints just the numbers with no column caption.
        { content: '', rowSpan: 2 },
        { content: 'NAME (LAST, FIRST, M.I.)', rowSpan: 2 },
        { content: 'BIRTHDATE', colSpan: 3 },
        { content: 'GR/YR', rowSpan: 2 },
        { content: 'REG. STATUS', colSpan: 2 },
        { content: 'BENEFICIARY', rowSpan: 2 }
      ],
      ['MM', 'DD', 'YY', 'RE-REG', 'NEW']
    ],
    body: memberBody,
    columnStyles: {
      // Smaller than the rest of the table — matches the on-screen replica's own row-number
      // sizing, which reads noticeably smaller than the roster's name/date text. cellWidth
      // pinned narrow too, just enough for one digit, instead of autoTable's default
      // content-driven width leaving it as wide as a blank column.
      0: { fontSize: 4.5, cellWidth: 10, halign: 'center' },
      2: { halign: 'center' },
      3: { halign: 'center' },
      4: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' }
    },
    fontSize: DENSE_FONT_SIZE,
    cellPadding: DENSE_CELL_PADDING,
    onDrawBodyCell: (doc, cell) => {
      if (memberChecks.has(`${cell.row}:${cell.column}`)) {
        drawCheckmark(doc, cell.x + cell.width / 2, cell.y + cell.height / 2)
      }
    }
  })

  y = drawSubmittedNotedSignatory(doc, y, submittedNotedColumns(data), pageWidth, margin)

  y += 8
  // The real form's bottom section is two side-by-side boxes at the same vertical position —
  // Council Action Remittance (+ ROR/DCCR/Branch Code below it) on the left, Troop No./Cards
  // Issued/Troop Fee (+ Processed/Approved By below it) on the right — not two full-width
  // blocks stacked one after another. Both plain (no grid), matching the rest of this form's
  // fill-in-blank convention.
  const colGap = 10
  const halfWidth = (pageWidth - margin * 2 - colGap) / 2
  const leftMargin = { left: margin, right: pageWidth - margin - halfWidth }
  const rightMargin = { left: pageWidth - margin - halfWidth + colGap, right: margin }
  const startY = y

  // A/B/C/D and Total each show ONE value spanning the full remaining width via colSpan: 4
  // across columns 1-4. Plain number only — no peso sign — since drawAmountUnderline below
  // draws that separately, as a static prefix outside the underline.
  const singleValueRow = (label: string, bold = false) => [
    { content: label, styles: bold ? { fontStyle: 'bold' as const } : {} },
    { content: '', colSpan: 4, styles: { halign: 'center' as const } }
  ]
  // Girls/Leader/Co-Leader are their own short, independent row — NOT sharing the table's
  // columns 1-4 (those are sized for the much longer "C. Contribution to the Mutual
  // Assistance Fund"-style A/B/C/D labels, which stretched "Re-Reg"/its value out to wherever
  // column 1 happened to start, and underlined the label text along with the blank whenever
  // Girls/Leader/Co-Leader tried sharing that same space). Matches the on-screen replica's
  // own .paper-remit-subrow, which is a completely separate, short flex row, not a grid
  // column. Content is left empty (one colSpan: 5 cell) so autoTable draws nothing here and
  // drawSubRow below hand-draws the whole row instead, the same drawFillLine-style label/
  // blank chaining used everywhere else on this form.
  const subRowValues = [
    {
      label: 'Girls',
      reReg: data.remittance.membershipFeeGirlsReReg,
      newVal: data.remittance.membershipFeeGirlsNew
    },
    {
      label: 'Leader',
      reReg: data.remittance.membershipFeeLeaderReReg,
      newVal: data.remittance.membershipFeeLeaderNew
    },
    {
      label: 'Co-Leader',
      reReg: data.remittance.membershipFeeCoLeaderReReg,
      newVal: data.remittance.membershipFeeCoLeaderNew
    }
  ]
  // Shared by every amount blank on this form (A/B/C/D, Total, New ×3) — they all line up at
  // the same width/peso-sign X since they share the same right edge, instead of each one
  // hugging its own text's width and drifting out of alignment depending on how many digits
  // that particular amount has.
  const AMOUNT_BLANK_WIDTH = 45

  function drawSubRow(
    x: number,
    cellY: number,
    width: number,
    height: number,
    row: (typeof subRowValues)[number]
  ): void {
    const textY = cellY + height - 2
    const underlineY = textY + 1.5
    // Same bare cell-edge formula as drawAmountUnderline's own lineEnd (x + width, no inset) —
    // so New's ₱ blank lands at the exact same X as A/B/C/D/Total's.
    const rightEdge = x + width
    doc.setDrawColor(18, 18, 42)
    doc.setLineWidth(0.4)

    // Label only — no blank/underline after "Girls"/"Leader"/"Co-Leader", matching the real
    // form (these are plain row labels, not fill-in fields).
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(DENSE_FONT_SIZE)
    doc.text(row.label, x + 4, textY)

    // Fixed-width label column (wide enough for "Co-Leader", the longest label) — keeps
    // Re-Reg starting at the same X on every row, matching the on-screen replica's own fixed
    // 130px .paper-remit-subrow-label column.
    const labelColumnWidth = doc.getTextWidth('Co-Leader') + 8
    const ROW_GAP = 14

    // Re-Reg — blank first, "Re-Reg" trailing as its caption (sa left ang underline), flowing
    // left right after the label column — NOT centered in the row — matching the on-screen
    // replica's own normal flex flow (RegistrationRemittanceBox.tsx's subRow). No peso sign —
    // same "bare number" convention as the on-screen replica's own Re-Reg field.
    doc.setFont('helvetica', 'normal')
    const reRegLabelWidth = doc.getTextWidth('Re-Reg')
    doc.setFont(pesoFont ?? 'helvetica', 'normal')
    const reRegText = row.reReg ? peso(row.reReg) : ''
    const reRegBlankWidth = Math.max(doc.getTextWidth(reRegText) + 8, AMOUNT_BLANK_WIDTH)
    const reRegBlankStart = x + 4 + labelColumnWidth
    const reRegLabelX = reRegBlankStart + reRegBlankWidth + 3
    doc.text(reRegText, reRegBlankStart + reRegBlankWidth / 2, textY, { align: 'center' })
    doc.line(reRegBlankStart, underlineY, reRegBlankStart + reRegBlankWidth, underlineY)
    doc.setFont('helvetica', 'normal')
    doc.text('Re-Reg', reRegLabelX, textY)

    // New — bare headcount in its own blank (matching Re-Reg's own blank width/"bare number"
    // convention — "gayahin ang laki ng underline ng re-reg"), "New" trailing as its caption,
    // flowing immediately after the Re-Reg unit with the same row gap, NOT pushed flush to
    // the row's own right edge.
    const reRegUnitEnd = reRegLabelX + reRegLabelWidth
    const newCountBlankStart = reRegUnitEnd + ROW_GAP
    doc.setFont(pesoFont ?? 'helvetica', 'normal')
    const newCountText = row.newVal ? String(row.newVal) : ''
    doc.text(newCountText, newCountBlankStart + AMOUNT_BLANK_WIDTH / 2, textY, {
      align: 'center'
    })
    doc.line(newCountBlankStart, underlineY, newCountBlankStart + AMOUNT_BLANK_WIDTH, underlineY)
    const newLabelX = newCountBlankStart + AMOUNT_BLANK_WIDTH + 3
    doc.setFont('helvetica', 'normal')
    doc.text('New', newLabelX, textY)

    // ...this row's own ₱ total — (Re-Reg + New headcount) × the ₱27.75 per-member rate, this
    // row's own slice of membershipFeeBreakdownTotal, not the combined "A." total (which
    // stays dormant/blank above) — anchored flush to the row's own right edge, "pantay sa
    // right" with A/B/C/D/Total's own right-aligned amounts.
    const newBlankEnd = rightEdge
    const newBlankStart = newBlankEnd - AMOUNT_BLANK_WIDTH
    doc.setFont(pesoFont ?? 'helvetica', 'normal')
    const pesoPrefix = pesoFont ? PESO : 'P'
    const pesoX = newBlankStart - doc.getTextWidth(pesoPrefix) - 3
    doc.text(pesoPrefix, pesoX, textY)
    const rowTotal = (row.reReg + row.newVal) * GSP_MEMBERSHIP_FEE_PER_MEMBER
    const rowTotalText = rowTotal ? peso(rowTotal) : ''
    doc.text(rowTotalText, newBlankStart + AMOUNT_BLANK_WIDTH / 2, textY, { align: 'center' })
    doc.line(newBlankStart, underlineY, newBlankEnd, underlineY)
  }
  // A generic per-column underline (see addTable's own underlineColumns) draws across the
  // CELL's full width — fine for a genuinely blank fill-in field, but A/B/C/D's and Total's
  // amount cells are wide colSpan:4 cells with the value right-aligned inside them, so a
  // full-width line there stretched out under a lot of blank space the on-screen replica's
  // own auto-width .paper-remit-amount never shows. This hugs the actual printed text
  // instead — same short "blank line right after the number" look on every amount here,
  // single or double.
  function drawAmountUnderline(
    x: number,
    y: number,
    width: number,
    height: number,
    value: string,
    double: boolean
  ): void {
    doc.setFont(pesoFont ?? 'helvetica', 'normal')
    doc.setFontSize(DENSE_FONT_SIZE)
    // Not clamped to this cell's own (often much narrower, autoTable-content-sized) width —
    // A/B/C/D's amount cell only has to fit its own short number, which left it far
    // narrower than AMOUNT_BLANK_WIDTH, capping this blank down and making it visibly
    // shorter than New's. Always the full fixed width instead, so every amount blank on
    // this form — A/B/C/D, Total, New ×3 — matches exactly.
    const lineEnd = x + width
    const lineStart = lineEnd - AMOUNT_BLANK_WIDTH
    if (value) {
      doc.text(value, lineStart + AMOUNT_BLANK_WIDTH / 2, y + height - 2, { align: 'center' })
    }
    // Peso sign as a static prefix outside the underline, not drawn on top of it — same
    // convention as Re-Reg/New/Troop Fee above.
    const pesoPrefix = pesoFont ? PESO : 'P'
    doc.text(pesoPrefix, lineStart - doc.getTextWidth(pesoPrefix) - 3, y + height - 2)
    doc.setDrawColor(18, 18, 42)
    if (double) {
      doc.setLineWidth(0.75)
      doc.line(lineStart, y + height + 1.5, lineEnd, y + height + 1.5)
      doc.line(lineStart, y + height + 3.5, lineEnd, y + height + 3.5)
    } else {
      doc.setLineWidth(0.4)
      doc.line(lineStart, y + height - 1, lineEnd, y + height - 1)
    }
  }
  // "A. GSP Membership Fee"'s own label cell has nothing drawn after its text otherwise — a
  // bare gap before the amount's drawAmountUnderline blank, unlike every other fill-in blank
  // on this form. Same AMOUNT_BLANK_WIDTH as Re-Reg/New's own blanks, so it reads consistently
  // sized with them rather than some arbitrary shorter/longer line.
  // Same centered-unit math as Re-Reg's own "Re-Reg" + blank in drawSubRow above (label width +
  // gap + AMOUNT_BLANK_WIDTH, centered in the row) — reused here so this underline spans the
  // exact same X range as Re-Reg's whole unit (word + blank) below it, instead of starting
  // wherever this row's own (much longer) "A. GSP Membership Fee" text happens to end.
  function reRegUnitBounds(rowWidth: number): { start: number; end: number } {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(DENSE_FONT_SIZE)
    const reRegLabelWidth = doc.getTextWidth('Re-Reg')
    const reRegUnitWidth = reRegLabelWidth + 3 + AMOUNT_BLANK_WIDTH
    const reRegUnitStart = rowWidth / 2 - reRegUnitWidth / 2
    return { start: reRegUnitStart, end: reRegUnitStart + reRegUnitWidth }
  }
  function drawLabelUnderline(x: number, y: number, rowWidth: number, height: number): void {
    const textY = y + height - 2
    const underlineY = textY + 1.5
    const { start, end } = reRegUnitBounds(rowWidth)
    doc.setDrawColor(18, 18, 42)
    doc.setLineWidth(0.4)
    doc.line(x + start, underlineY, x + end, underlineY)
  }
  const leftY = addTable(doc, {
    startY,
    head: [[{ content: 'COUNCIL ACTION REMITTANCE', colSpan: 5, styles: { halign: 'center' } }]],
    body: [
      // Dormant — always blank, no stored value (same as the Girls/Leader/Co-Leader rows'
      // own unused ₱ blanks below it), unlike every other singleValueRow here.
      [
        { content: 'A. GSP Membership Fee', styles: { fontStyle: 'bold' as const } },
        { content: '', colSpan: 4, styles: { halign: 'right' as const } }
      ],
      [{ content: '', colSpan: 5 }],
      [{ content: '', colSpan: 5 }],
      [{ content: '', colSpan: 5 }],
      singleValueRow('B. Program Development Fund'),
      singleValueRow('C. Contribution to the Mutual Assistance Fund'),
      singleValueRow('D. GS Magazine Troop Subscription Fee'),
      // Kept as a bold BODY row (not `foot`) so its double-rule can be drawn narrow, hugging
      // just the total amount — addTable's own foot handling always draws its double-rule
      // across every foot cell's full width, label included, which is the same "too wide"
      // problem as the generic underlineColumns above, just doubled and under the label too.
      singleValueRow('Total Remittance', true)
    ],
    boldBodyRowIndexes: [7],
    fontSize: DENSE_FONT_SIZE,
    cellPadding: DENSE_CELL_PADDING,
    plain: true,
    margin: leftMargin,
    moneyFont: pesoFont,
    onDrawBodyCell: (_doc, cell) => {
      if ([1, 2, 3].includes(cell.row) && cell.column === 0) {
        drawSubRow(cell.x, cell.y, cell.width, cell.height, subRowValues[cell.row - 1])
      } else if (cell.row === 0 && cell.column === 0) {
        drawLabelUnderline(cell.x, cell.y, halfWidth, cell.height)
      } else if (cell.row === 0 && cell.column === 1) {
        drawAmountUnderline(cell.x, cell.y, cell.width, cell.height, '', false)
      } else if (cell.row === 4 && cell.column === 1) {
        drawAmountUnderline(
          cell.x,
          cell.y,
          cell.width,
          cell.height,
          peso(data.remittance.programDevelopmentFund),
          false
        )
      } else if (cell.row === 5 && cell.column === 1) {
        drawAmountUnderline(
          cell.x,
          cell.y,
          cell.width,
          cell.height,
          peso(data.remittance.mutualAssistanceFundContribution),
          false
        )
      } else if (cell.row === 6 && cell.column === 1) {
        drawAmountUnderline(
          cell.x,
          cell.y,
          cell.width,
          cell.height,
          peso(data.remittance.magazineSubscriptionFee),
          false
        )
      } else if (cell.row === 7 && cell.column === 1) {
        drawAmountUnderline(
          cell.x,
          cell.y,
          cell.width,
          cell.height,
          peso(computeTotalRemittance(data.remittance)),
          true
        )
      }
    }
  })

  // Both columns' trailing blocks below this point (ROR/DCCR + Date of Deposit/Branch Code on
  // the left, Processed/Approved By on the right) are pinned to end on the same line,
  // regardless of which column's content above ran longer — matches the on-screen replica's
  // own margin-top: auto behavior (see .paper-footer-grid-remit in globals.css). Everything up
  // to each tail is fixed/deterministic spacing, including the signatories themselves now
  // (drawSignatureColumn never wraps), so both tails are plain arithmetic.
  const [processedByColumn, approvedByColumn] = approvalColumns(data)
  const leftTailNaturalEnd = leftY + 7 + 9 + 9
  const rightTailStart = startY + 7 + 9 * 5 + 6
  const rightTailNaturalEnd = rightTailStart + SIGNATURE_COLUMN_HEIGHT + 4 + SIGNATURE_COLUMN_HEIGHT
  const tailEnd = Math.max(leftTailNaturalEnd, rightTailNaturalEnd)
  const leftPad = tailEnd - leftTailNaturalEnd
  const rightPad = tailEnd - rightTailNaturalEnd

  // ROR No./DATE/DCCR No. group onto one line and Date of Deposit/Branch Code onto the next on
  // the real form — not the "ROR No./ROR Date" then "DCCR No./Date of Deposit" then "Branch
  // Code" grouping a rigid 2-pair-per-row table would force. Freeform fill lines instead of a
  // table, matching the rest of this box. Each row's trailing blank (DCCR NO., BRANCH CODE)
  // stretches flush to the box's own right margin — the same edge the Girls/Leader/Co-Leader
  // New/A-B-C-D/Total amount blanks above all end at (AMOUNT_BLANK_WIDTH) — instead of
  // stopping at its own short fixed width.
  const leftBoxEdge = leftMargin.left + halfWidth
  let ldY = leftY + 7 + leftPad
  drawFillLine(
    doc,
    leftMargin.left,
    ldY,
    [
      { label: 'ROR NO.', value: data.rorNo ?? '', blankWidth: 40 },
      { label: 'DATE', value: data.rorDate ? formatDate(data.rorDate) : '', blankWidth: 45 },
      { label: 'DCCR NO.', value: data.dccrNo ?? '', blankWidth: 40 }
    ],
    6,
    leftBoxEdge
  )
  ldY += 9
  drawFillLine(
    doc,
    leftMargin.left,
    ldY,
    [
      {
        label: 'DATE OF DEPOSIT',
        value: data.dateOfDeposit ? formatDate(data.dateOfDeposit) : '',
        blankWidth: 55
      },
      { label: 'BRANCH CODE', value: data.branchCode ?? '', blankWidth: 50 }
    ],
    6,
    leftBoxEdge
  )

  // Troop No./Cards Issued/ID Series Year/Troop Fee box — free-flowing fill-in lines matching
  // the real form's own layout exactly (a section caption, then Girls/Adults card ranges and ID
  // series years paired on shared lines), not a rigid label/value table.
  const rightBoxEdge = rightMargin.left + halfWidth
  let rightY = startY + 7
  // A smaller fixed width than the box's own full line — Troop No. is a short code, not a
  // name/address, so it doesn't need to run anywhere near the right margin.
  drawFillLine(doc, rightMargin.left, rightY, [
    { label: 'Troop No.', value: data.troopNo ?? '', blankWidth: 90 }
  ])
  rightY += 9
  drawFillLine(doc, rightMargin.left, rightY, [{ label: 'No. of cards issued:', blankWidth: 0 }])
  rightY += 9
  // All four blanks the same fixed width, sized so the row's own last blank lands flush at
  // the box's right margin (same edge "Date" sits at in the signature blocks below) — not
  // stretching just the trailing field past its siblings (that read as wildly oversized), and
  // not the old short 22pt either (that fell well short of the margin).
  drawFillLine(doc, rightMargin.left, rightY, [
    { label: 'Girls: From', value: data.cardsIssued.girlsFrom ?? '', blankWidth: 38 },
    { label: 'to', value: data.cardsIssued.girlsTo ?? '', blankWidth: 38 },
    { label: 'Adults: From', value: data.cardsIssued.adultsFrom ?? '', blankWidth: 38 },
    { label: 'to', value: data.cardsIssued.adultsTo ?? '', blankWidth: 38 }
  ])
  rightY += 9
  // Girls'/Adults' ID Card Series Year sit side by side on ONE line — matching the on-screen
  // replica's own flex row for this field (features/troopRegistration/components/
  // RegistrationProcessingBox.tsx). Same bare "ID Card Series Year" label the on-screen
  // replica uses for both (see en.ts) — order alone (Girls first, Adults second) matches the
  // "Girls: From __ to __ Adults: From __ to __" row right above it. Both blanks the same
  // fixed width, sized (same reasoning as the row above) so the row ends flush at the box's
  // right margin.
  drawFillLine(doc, rightMargin.left, rightY, [
    { label: 'ID Card Series Year', value: data.girlsIdCardSeriesYear ?? '', blankWidth: 72 },
    { label: 'ID Card Series Year', value: data.adultsIdCardSeriesYear ?? '', blankWidth: 72 }
  ])
  rightY += 9
  // No separate Thinking Day Fee line here — the real form's right-hand box only has 5 lines
  // (Troop No., No. of cards issued, Girls/Adults ranges, ID Card Series Year, Troop Fee); this
  // fee isn't one of its printed fields at all, unlike Troop Fee just below. Peso sign outside
  // the double-underline, the whole peso+blank unit pushed flush to the box's right margin
  // (matching the on-screen replica's own .paper-remit-amount margin-left: auto), not sitting
  // right after the label.
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6)
  const troopFeeLabel = 'TROOP FEE (To be Retained by Council)'
  doc.text(troopFeeLabel, rightMargin.left, rightY)
  const troopFeeBlankWidth = 45
  const troopFeeBlankEnd = rightBoxEdge
  const troopFeeBlankStart = troopFeeBlankEnd - troopFeeBlankWidth
  doc.setFont(pesoFont ?? 'helvetica', 'normal')
  const troopFeePrefix = pesoFont ? PESO : 'P'
  const troopFeePesoX = troopFeeBlankStart - doc.getTextWidth(troopFeePrefix) - 3
  doc.text(troopFeePrefix, troopFeePesoX, rightY)
  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(0.75)
  doc.line(troopFeeBlankStart, rightY + 1.5, troopFeeBlankEnd, rightY + 1.5)
  doc.line(troopFeeBlankStart, rightY + 3.5, troopFeeBlankEnd, rightY + 3.5)
  if (data.troopFee != null) {
    doc.text(peso(data.troopFee), troopFeeBlankStart + troopFeeBlankWidth / 2, rightY, {
      align: 'center'
    })
  }
  rightY += 9

  // Processed By / Approved By stack in the right column (not side by side like every other
  // module's approval signatures) — matches the real form's own layout exactly.
  rightY = drawSignatureColumn(
    doc,
    rightMargin.left,
    halfWidth,
    rightY + 6 + rightPad,
    processedByColumn
  )
  drawSignatureColumn(doc, rightMargin.left, halfWidth, rightY + 4, approvedByColumn)

  return doc
}

export async function exportTroopRegistrationPdf(data: TroopRegistrationExportData) {
  const doc = await buildTroopRegistrationPdfDoc(data)
  savePdf(doc, `${filenameFor(data)}.pdf`)
}

// ─── Word ───

// Submitted By/Noted By as a 4-column (name/date × 2) table — matches
// RegistrationSignatureBlock.tsx's own layout: a bold label spanning its pair, a blank
// pen-signature row, then NAME/DATE underline blanks side by side, then Role/"Date" captions
// centered under each. Built from the same per-column row shape as stackedSignatureTable below,
// just two columns' worth side by side instead of one.
function submittedNotedSignatureTable(data: TroopRegistrationExportData): Table {
  const columns = submittedNotedColumns(data)
  return plainTable([
    columns.flatMap((col) => [plainCell(col.label, { bold: true, columnSpan: 2 })]),
    columns.flatMap(() => [plainCell('', { columnSpan: 2 })]),
    columns.flatMap((col) => [
      plainCell(col.name.toUpperCase(), {
        bold: true,
        align: AlignmentType.CENTER,
        singleRuleBottom: true
      }),
      plainCell(col.date ? formatDate(col.date) : '', {
        align: AlignmentType.CENTER,
        singleRuleBottom: true
      })
    ]),
    columns.flatMap((col) => [
      plainCell(col.role, { align: AlignmentType.CENTER }),
      plainCell('Date', { align: AlignmentType.CENTER })
    ])
  ])
}

// Processed By/Approved By — the same name/date-underline-blank layout as
// submittedNotedSignatureTable, just one column's worth (they stack vertically in the
// right-hand Troop No. box instead of sitting side by side).
function stackedSignatureTable(col: SubmittedNotedColumn): Table {
  return plainTable([
    [plainCell(col.label, { bold: true, columnSpan: 2 })],
    [plainCell('', { columnSpan: 2 })],
    [
      plainCell(col.name.toUpperCase(), {
        bold: true,
        align: AlignmentType.CENTER,
        singleRuleBottom: true
      }),
      plainCell(col.date ? formatDate(col.date) : '', {
        align: AlignmentType.CENTER,
        singleRuleBottom: true
      })
    ],
    [
      plainCell(col.role, { align: AlignmentType.CENTER }),
      plainCell('Date', { align: AlignmentType.CENTER })
    ]
  ])
}

export async function exportTroopRegistrationDocx(data: TroopRegistrationExportData) {
  const children = [
    headerLineSplit(`NO. ${data.formNo ?? ''}`, ''),
    ...(await headerParagraphs(
      [
        // Tighter than the shared 40-twip default — matches the PDF export's own tightened
        // letterhead line spacing.
        { text: orgHeader.orgName, bold: true, spacingAfter: 24 },
        { text: 'National Headquarters', spacingAfter: 20 },
        { text: '901 Padre Faura St., Ermita, Manila', spacingAfter: 20 },
        // Tighter gap before Region/Council than the title's own 40-twip default — matches
        // the PDF export's own upward nudge for these same two lines.
        { text: 'TROOP REGISTRATION FORM', bold: true, size: 26, spacingAfter: 10 },
        { text: orgHeader.region },
        { text: orgHeader.council }
      ],
      { logo: false }
    )),
    new Paragraph({
      alignment: 'center',
      children: [
        new TextRun({ text: `AGE LEVEL:   ${ageLevelChecklistInline(data.ageLevel)}`, size: 16 })
      ]
    }),
    spacer(),
    buildTable(
      [],
      troopInfoRows(data).map(([labelA, valueA, labelB, valueB]) => [
        labelA,
        valueA,
        labelB,
        valueB
      ]),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { 1: AlignmentType.CENTER, 3: AlignmentType.CENTER }
    ),
    spacer(),
    new Paragraph({ children: [new TextRun({ text: 'REGISTRATION OF LEADERS', bold: true })] }),
    buildTable(
      [
        'POSITION',
        'T/NT',
        'RBO STATUS',
        'NAME (LAST, FIRST, M.I.)',
        'MM',
        'DD',
        'YY',
        'BENEFICIARY'
      ],
      orderedLeaderRows(data.leaders).map((l) => {
        const [mm, dd, yy] = splitBirthdate(l.birthdate)
        return [
          l.position,
          l.trained ? 'T' : 'NT',
          rboStatusLine(l.rboStatus),
          l.name,
          mm,
          dd,
          yy,
          l.beneficiary ?? ''
        ]
      })
    ),
    spacer(),
    new Paragraph({
      children: [new TextRun({ text: 'REGISTRATION OF TROOP MEMBERS', bold: true })]
    }),
    ...groupByPatrol(data.members).flatMap((members) => [
      new Paragraph({
        spacing: { before: 120 },
        shading: { fill: 'E2E2E8', type: ShadingType.SOLID },
        children: [new TextRun({ text: 'Name of Patrol/Cluster:', bold: true })]
      }),
      buildTable(
        // Blank, not "#" — matches the on-screen replica's own headerless row-number column.
        ['', 'NAME (LAST, FIRST, M.I.)', 'MM', 'DD', 'YY', 'GR/YR', 'REG. STATUS', 'BENEFICIARY'],
        members.map((m, i) => {
          const [mm, dd, yy] = splitBirthdate(m.birthdate)
          return [
            String(i + 1),
            m.fullName,
            mm,
            dd,
            yy,
            m.gradeYear ?? '',
            regStatusLine(m.regStatus),
            m.beneficiary ?? ''
          ]
        }),
        undefined,
        undefined,
        undefined,
        [0],
        { 0: 4 },
        { 0: AlignmentType.CENTER }
      )
    ]),
    spacer(),
    submittedNotedSignatureTable(data),
    spacer(),
    // The real form's bottom section is two side-by-side boxes at the same vertical position —
    // Council Action Remittance (+ ROR/DCCR/Branch Code below it) on the left, Troop No./Cards
    // Issued/Troop Fee (+ stacked Processed/Approved By) on the right — matching the PDF/mobile
    // exports' own two-column layout exactly, not two full-width blocks stacked one after
    // another.
    twoColumnFooterLayout(
      [
        buildTable(
          [],
          [
            // Dormant — always blank, no stored value (same as the combined "A." total above
            // it — the real per-row totals print on the Girls/Leader/Co-Leader rows below
            // instead), unlike every other row in this table.
            ['A. GSP Membership Fee', '', ''],
            // Re-Reg/New print the HEADCOUNT (see membershipFeeBreakdownTotal), not a peso
            // amount each — bare number before "Re-Reg", bare number before "New" — and this
            // row's own ₱ total = (Re-Reg + New headcount) × the ₱27.75 per-member rate,
            // matching the PDF export's drawSubRow and the on-screen replica's own subRow.
            [
              '    Girls',
              `${data.remittance.membershipFeeGirlsReReg || ''}  Re-Reg`,
              `${data.remittance.membershipFeeGirlsNew || ''}  New  ${docxRowTotal(data.remittance.membershipFeeGirlsReReg, data.remittance.membershipFeeGirlsNew)}`
            ],
            [
              '    Leader',
              `${data.remittance.membershipFeeLeaderReReg || ''}  Re-Reg`,
              `${data.remittance.membershipFeeLeaderNew || ''}  New  ${docxRowTotal(data.remittance.membershipFeeLeaderReReg, data.remittance.membershipFeeLeaderNew)}`
            ],
            [
              '    Co-Leader',
              `${data.remittance.membershipFeeCoLeaderReReg || ''}  Re-Reg`,
              `${data.remittance.membershipFeeCoLeaderNew || ''}  New  ${docxRowTotal(data.remittance.membershipFeeCoLeaderReReg, data.remittance.membershipFeeCoLeaderNew)}`
            ],
            [
              'B. Program Development Fund',
              '',
              `${PESO}${peso(data.remittance.programDevelopmentFund)}`
            ],
            [
              'C. Contribution to the Mutual Assistance Fund',
              '',
              `${PESO}${peso(data.remittance.mutualAssistanceFundContribution)}`
            ],
            [
              'D. GS Magazine Troop Subscription Fee',
              '',
              `${PESO}${peso(data.remittance.magazineSubscriptionFee)}`
            ]
          ],
          ['Total Remittance', '', `${PESO}${peso(computeTotalRemittance(data.remittance))}`],
          [{ label: 'COUNCIL ACTION REMITTANCE', span: 3 }],
          [0],
          undefined,
          undefined,
          { 1: AlignmentType.CENTER, 2: AlignmentType.CENTER }
        )
      ],
      [
        new Paragraph({ text: '', spacing: { after: 60 } }),
        plainTable([
          [
            plainCell('ROR NO.', { bold: true }),
            plainCell(data.rorNo ?? '', { align: AlignmentType.CENTER }),
            plainCell('DATE', { bold: true }),
            plainCell(data.rorDate ? formatDate(data.rorDate) : '', {
              align: AlignmentType.CENTER
            }),
            plainCell('DCCR NO.', { bold: true }),
            plainCell(data.dccrNo ?? '', { align: AlignmentType.CENTER })
          ],
          [
            plainCell('DATE OF DEPOSIT', { bold: true }),
            plainCell(data.dateOfDeposit ? formatDate(data.dateOfDeposit) : '', {
              align: AlignmentType.CENTER
            }),
            plainCell('BRANCH CODE', { bold: true }),
            plainCell(data.branchCode ?? '', { align: AlignmentType.CENTER }),
            plainCell(''),
            plainCell('')
          ]
        ])
      ],
      [
        plainTable([
          [
            plainCell('Troop No.', { bold: true }),
            plainCell(data.troopNo ?? '', { align: AlignmentType.CENTER })
          ]
        ]),
        new Paragraph({
          spacing: { before: 60 },
          children: [new TextRun({ text: 'No. of cards issued:', bold: true, size: 16 })]
        }),
        plainTable([
          [
            plainCell('Girls: From', { bold: true }),
            plainCell(`${data.cardsIssued.girlsFrom ?? ''} to ${data.cardsIssued.girlsTo ?? ''}`, {
              align: AlignmentType.CENTER
            }),
            plainCell('Adults: From', { bold: true }),
            plainCell(
              `${data.cardsIssued.adultsFrom ?? ''} to ${data.cardsIssued.adultsTo ?? ''}`,
              { align: AlignmentType.CENTER }
            )
          ]
        ]),
        plainTable([
          [
            plainCell('ID Card Series Year:', { bold: true }),
            plainCell(data.girlsIdCardSeriesYear ?? '', { align: AlignmentType.CENTER }),
            plainCell('ID Card Series Year:', { bold: true }),
            plainCell(data.adultsIdCardSeriesYear ?? '', { align: AlignmentType.CENTER })
          ]
        ]),
        // Peso sign as its own cell outside the double-underline (not combined into the amount
        // text) — a short blank right after the label, amount centered within it, matching the
        // PDF export's own treatment.
        plainTable([
          [
            plainCell('TROOP FEE (To be Retained by Council)', { bold: true, widthPct: 65 }),
            plainCell(PESO, { widthPct: 5 }),
            plainCell(data.troopFee != null ? peso(data.troopFee) : '', {
              align: AlignmentType.CENTER,
              doubleRuleBottom: true,
              widthPct: 30
            })
          ]
        ])
      ],
      [
        new Paragraph({ text: '', spacing: { after: 120 } }),
        stackedSignatureTable(approvalColumns(data)[0]),
        new Paragraph({ text: '', spacing: { after: 100 } }),
        stackedSignatureTable(approvalColumns(data)[1])
      ]
    )
  ]

  await saveDocx(children, `${filenameFor(data)}.docx`)
}
