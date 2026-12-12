import { jsPDF } from 'jspdf'
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  LineRuleType,
  Packer,
  PageBreak,
  Paragraph,
  Table,
  TableBorders,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlignTable,
  WidthType
} from 'docx'
import { formatAmount, formatDate } from '@/shared/lib/utils'
import { drawCheckbox, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import {
  BOARD_ROW_COUNT,
  COUNCIL_BOARD_RATE_PER_YEAR,
  STAFF_ROW_COUNT,
  allocationGrandTotal,
  type CouncilBoardAllocation,
  type CouncilBoardRegistration,
  type CouncilBoardRegistrationPerson
} from '../types/councilBoardRegistration.types'

export interface CouncilBoardRegistrationExportData {
  registration: CouncilBoardRegistration
}

// ───────────────────────── Shared layout ─────────────────────────
// Both formats copy the printed Council Board Registration Form (National Copy) — a long-bond
// (Folio, 8.5×13in) sheet: Nº/Series top-left, "National Copy" top-right in red, the trefoil
// beside National HQ's letterhead, the title and "_____ Region"; the council's own two-column
// block; the COUNCIL BOARD grid (37 rows) and the Council Staff grid (10 rows); then REMARKS
// FROM NATIONAL HEADQUARTERS beside the ALLOCATION box. Typed-in values print in a sans face so
// they read as filled in. Payment never prints except the ALLOCATION's own Date/AR no. blanks.

const PAGE_W = 612
const PAGE_H = 936
const LEFT = 36
const RIGHT = PAGE_W - 36
const MID = PAGE_W / 2
const RED: [number, number, number] = [190, 30, 45]

/** #, NAME, POSITION, MM, DD, YY, Re-reg, New, E-mail Address, Group Represented, Beneficiary. */
const COLUMNS = [14, 170, 60, 20, 20, 20, 28, 24, 76, 54, 54]
const BOARD_TOP = 146
const CAPTION_H = 10
const HEAD_H = 9
const ROW_H = 11.4
const STAFF_GAP = 6

const ALLOCATION_LINES: [label: string, key: keyof CouncilBoardAllocation][] = [
  ['Program Development Fund', 'programDevelopmentFund'],
  ['Contribution to Membership Mutual Assistance Fund.', 'mutualAssistanceFund'],
  ['Council Fee', 'councilFee'],
  ['Council Quota', 'councilQuota']
]

function fileBase(data: CouncilBoardRegistrationExportData): string {
  return `Council_Board_Registration_${data.registration.schoolYear}`.replace(/[^0-9a-zA-Z_]/g, '_')
}

function dateText(value?: string): string {
  return value ? formatDate(value) : ''
}

function amountText(n: number): string {
  return n ? formatAmount(n) : ''
}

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

/** Saved rows, padded with blanks to the printed page's own row count (never truncated). */
function pageRows(rows: CouncilBoardRegistrationPerson[], count: number) {
  return [
    ...rows,
    ...Array.from({ length: Math.max(0, count - rows.length) }, () => null)
  ] as (CouncilBoardRegistrationPerson | null)[]
}

/** The grids' row height — the printed 11.4pt while the rows fit the sheet's own 37 + 10; a
 *  longer list shares that same total height instead, so the ALLOCATION box below still lands
 *  on the one page (both formats). */
function rowHeight(boardRows: number, staffRows: number): number {
  return Math.min(ROW_H, (ROW_H * (BOARD_ROW_COUNT + STAFF_ROW_COUNT)) / (boardRows + staffRows))
}

function columnX(i: number): number {
  return LEFT + COLUMNS.slice(0, i).reduce((s, w) => s + w, 0)
}

// ───────────────────────── PDF (also the View preview) ─────────────────────────

const SERIF = 'times'
const SANS = 'helvetica'

interface PdfTextOptions {
  size?: number
  bold?: boolean
  font?: string
  align?: 'left' | 'center' | 'right'
  color?: [number, number, number]
}

function pdfText(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  opts: PdfTextOptions = {}
): number {
  doc.setFont(opts.font ?? SERIF, opts.bold ? 'bold' : 'normal')
  doc.setFontSize(opts.size ?? 9)
  doc.setTextColor(...(opts.color ?? [0, 0, 0]))
  if (text) doc.text(text, x, y, { align: opts.align ?? 'left' })
  doc.setTextColor(0, 0, 0)
  return doc.getTextWidth(text)
}

/** A typed value, shrunk to fit `room` instead of running past its cell/blank. */
function pdfValue(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  room: number,
  align: 'left' | 'center' = 'left',
  size = 7.5
): void {
  if (!text) return
  doc.setFont(SANS, 'normal')
  doc.setFontSize(size)
  const width = doc.getTextWidth(text)
  if (width > room) doc.setFontSize((size * room) / width)
  doc.text(text, x, y, { align })
}

/** A fill-in blank — a rule from x1 to x2 under baseline y, `value` typed on it. */
function pdfBlank(doc: jsPDF, x1: number, x2: number, y: number, value = '', center = false): void {
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.5)
  doc.line(x1, y + 1.5, x2, y + 1.5)
  pdfValue(
    doc,
    value,
    center ? (x1 + x2) / 2 : x1 + 2,
    y - 0.5,
    x2 - x1 - 4,
    center ? 'center' : 'left'
  )
}

function pdfLabeledBlank(
  doc: jsPDF,
  label: string,
  x: number,
  y: number,
  end: number,
  value: string,
  center = false
): void {
  const blankX = x + pdfText(doc, label, x, y) + 3
  pdfBlank(doc, blankX, end, y, value, center)
}

async function drawPdfHeader(doc: jsPDF, r: CouncilBoardRegistration): Promise<void> {
  pdfText(doc, 'Nº', 40, 40, { size: 13, bold: true, color: RED })
  if (r.controlNo) pdfText(doc, r.controlNo, 64, 40, { font: 'courier', size: 12, color: RED })
  const seriesWidth = pdfText(doc, 'Series', 40, 54)
  if (r.series) pdfText(doc, r.series, 40 + seriesWidth + 3, 54)
  pdfText(doc, 'National Copy', RIGHT, 52, { color: RED, bold: true, align: 'right' })

  const logo = await getReportLogoDataUrl()
  if (logo) doc.addImage(logo, 'PNG', 190, 26, 34, 34, undefined, 'FAST')
  const titleWidth = pdfText(doc, 'GIRL SCOUTS OF THE PHILIPPINES', 232, 42, {
    size: 11,
    bold: true
  })
  const blockMid = 232 + titleWidth / 2
  pdfText(doc, 'NATIONAL HEADQUARTERS', blockMid, 51, { size: 7.5, align: 'center' })
  pdfText(doc, '901 Padre Faura St. Ermita, 1000 Manila', blockMid, 60, {
    size: 7.5,
    align: 'center'
  })

  pdfText(doc, 'COUNCIL BOARD REGISTRATION FORM', MID, 82, {
    size: 13,
    bold: true,
    align: 'center'
  })
  pdfBlank(doc, 236, 336, 94, r.region, true)
  pdfText(doc, 'Region', 339, 94)
}

function drawPdfCouncilInfo(doc: jsPDF, r: CouncilBoardRegistration): void {
  pdfLabeledBlank(doc, 'Name of Council', 60, 113, 330, r.councilName)
  pdfLabeledBlank(doc, 'Council Address', 60, 124, 330, r.councilAddress ?? '')
  pdfLabeledBlank(doc, 'E-mail Address', 60, 135, 330, r.email ?? '')
  pdfLabeledBlank(doc, 'Council Birthdate', 345, 115, 568, dateText(r.councilBirthdate))
  pdfLabeledBlank(doc, 'Contact number', 345, 126, 568, r.contactNumber ?? '')
  const statusX = 345 + pdfText(doc, 'Registration Status', 345, 137) + 10
  const reX =
    statusX + drawCheckbox(doc, statusX, 137, r.registrationStatus === 're-registered', 7) + 3
  const newX = reX + pdfText(doc, 'Re-register', reX, 137) + 12
  pdfText(
    doc,
    'New',
    newX + drawCheckbox(doc, newX, 137, r.registrationStatus === 'new', 7) + 3,
    137
  )
}

/** One grid (COUNCIL BOARD or Council Staff) — returns its bottom edge. */
function drawPdfGrid(
  doc: jsPDF,
  top: number,
  kind: 'board' | 'staff',
  rows: (CouncilBoardRegistrationPerson | null)[],
  rowH: number
): number {
  const width = RIGHT - LEFT
  const headH = kind === 'board' ? CAPTION_H + HEAD_H * 2 : CAPTION_H
  const bottom = top + headH + rows.length * rowH
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(kind === 'board' ? 0.9 : 0.9)
  doc.rect(LEFT, top, width, bottom - top)
  doc.setLineWidth(0.4)

  const small = { font: SANS, size: 6, align: 'center' as const }
  if (kind === 'board') {
    // COUNCIL BOARD caption, then the two head rows with their spans.
    pdfText(doc, 'COUNCIL BOARD', MID, top + 7.5, { ...small, size: 6.5, bold: true })
    const h1 = top + CAPTION_H
    const h2 = h1 + HEAD_H
    doc.line(LEFT, h1, RIGHT, h1)
    doc.line(columnX(3), h2, columnX(8), h2)
    doc.line(LEFT, h2 + HEAD_H, RIGHT, h2 + HEAD_H)
    const span = (from: number, to: number) => (columnX(from) + columnX(to)) / 2
    pdfText(doc, 'NAME', span(1, 2), h1 + 7, small)
    pdfText(doc, '(Last Name, First Name, M.I.)', span(1, 2), h1 + 14, { ...small, size: 5.5 })
    pdfText(doc, 'POSITION', span(2, 3), h1 + 11, small)
    pdfText(doc, 'Birthdate', span(3, 6), h1 + 6.5, small)
    pdfText(doc, 'REG. STATUS', span(6, 8), h1 + 6.5, small)
    pdfText(doc, 'E-mail Address', span(8, 9), h1 + 11, small)
    pdfText(doc, 'Group', span(9, 10), h1 + 7, small)
    pdfText(doc, 'Represented', span(9, 10), h1 + 14, small)
    pdfText(doc, 'Beneficiary', span(10, 11), h1 + 11, small)
    ;['MM', 'DD', 'YY', 'Re-reg', 'New'].forEach((label, i) => {
      const col = i < 3 ? 3 + i : 3 + i
      pdfText(doc, label, span(col, col + 1), h2 + 6.5, { ...small, size: 5.5 })
    })
    // Vertical rules — the spanned head cells only get theirs below the first head row.
    COLUMNS.slice(1).forEach((_, i) => {
      const col = i + 1
      const spanned = col === 4 || col === 5 || col === 7
      doc.line(columnX(col), spanned ? h2 : h1, columnX(col), bottom)
    })
  } else {
    pdfText(doc, 'Council Staff', columnX(1) + 3, top + 7.5, { font: SANS, size: 6.5 })
    COLUMNS.slice(1).forEach((_, i) => doc.line(columnX(i + 1), top, columnX(i + 1), bottom))
  }

  // A squeezed row (see rowHeight) keeps its text inside it — unchanged at the printed height.
  const baselineOffset = rowH - 3 * Math.min(1, rowH / ROW_H)
  const numberSize = Math.min(5.5, rowH * 0.6)
  const valueSize = Math.min(6.5, rowH * 0.7)
  rows.forEach((p, i) => {
    const y = top + headH + i * rowH
    doc.line(LEFT, y, RIGHT, y)
    const baseline = y + baselineOffset
    pdfText(doc, String(i + 1), columnX(1) - 2, baseline, {
      font: SANS,
      size: numberSize,
      align: 'right'
    })
    if (!p) return
    const cell = (col: number, text: string, center = false) =>
      pdfValue(
        doc,
        text,
        center ? (columnX(col) + columnX(col + 1)) / 2 : columnX(col) + 2,
        baseline,
        COLUMNS[col] - 4,
        center ? 'center' : 'left',
        valueSize
      )
    const [mm, dd, yy] = splitBirthdate(p.birthdate)
    cell(1, p.name)
    cell(2, p.position)
    cell(3, mm, true)
    cell(4, dd, true)
    cell(5, yy, true)
    // A row with neither box picked prints both blank.
    if (p.regStatus) {
      const tickCol = p.regStatus === 're-reg' ? 6 : 7
      drawCheckmark(
        doc,
        (columnX(tickCol) + columnX(tickCol + 1)) / 2,
        y + rowH / 2,
        Math.min(5, rowH * 0.44)
      )
    }
    cell(8, p.email ?? '')
    cell(9, p.groupRepresented ?? '')
    cell(10, p.beneficiary ?? '')
  })
  return bottom
}

function wrapRemarks(doc: jsPDF, text: string, width: number): string[] {
  if (!text) return []
  doc.setFont(SANS, 'normal')
  doc.setFontSize(7.5)
  return doc.splitTextToSize(text, width) as string[]
}

function drawPdfFooter(doc: jsPDF, r: CouncilBoardRegistration, top: number): void {
  // REMARKS FROM NATIONAL HEADQUARTERS — ruled lines with the remarks typed on them.
  pdfText(doc, 'REMARKS FROM NATIONAL HEADQUARTERS', LEFT + 4, top + 10, { size: 9.5 })
  const remarks = wrapRemarks(doc, r.remarks ?? '', 300 - LEFT - 8)
  for (let i = 0; i < 8; i++) {
    const y = top + 26 + i * 18
    pdfBlank(doc, LEFT + 4, 300, y)
    if (remarks[i]) pdfValue(doc, remarks[i], LEFT + 6, y - 1, 300 - LEFT - 8)
  }

  // ALLOCATION — Date/AR no., the three headcount lines, the typed amounts, Grand Total.
  const x = 318
  const pX = 496
  const amountBlank = (y: number, value: number) => {
    pdfText(doc, 'P', pX - 8, y)
    pdfBlank(doc, pX, 568, y, amountText(value), true)
  }
  const dashes = (from: number, y: number) => {
    doc.setLineDashPattern([1.5, 1.5], 0)
    doc.line(from, y - 2.5, pX - 12, y - 2.5)
    doc.setLineDashPattern([], 0)
  }
  pdfText(doc, 'ALLOCATION', 443, top + 8, { size: 9.5, align: 'center' })
  let y = top + 21
  pdfLabeledBlank(doc, 'Date', x, y, 422, dateText(r.arDate), true)
  pdfLabeledBlank(doc, 'AR no.', 428, y, 568, r.arNumber, true)

  // "Standing Committee" is wider than President/Board Member/Council Staff ever are — shrunk
  // to fit its own label column instead of running into "Re-reg" with no gap, same
  // shrink-to-fit idea pdfValue already uses for typed values.
  const LABEL_ROOM = 392 - x - 4
  // Re-reg/New print whatever's saved on the filing's own allocation (independently editable
  // on screen, not re-derived from the roster here) — same source the on-screen box reads.
  const headcountLine = (label: string, reReg: number, new_: number, value: number) => {
    y += 13
    doc.setFont(SERIF, 'normal')
    doc.setFontSize(9)
    const labelWidth = doc.getTextWidth(label)
    const labelSize = labelWidth > LABEL_ROOM ? (9 * LABEL_ROOM) / labelWidth : 9
    pdfText(doc, label, x, y, { size: labelSize })
    pdfText(doc, 'Re-reg', 392, y)
    pdfBlank(doc, 418, 432, y, reReg ? String(reReg) : '', true)
    pdfText(doc, 'New', 436, y)
    pdfBlank(doc, 454, 470, y, new_ ? String(new_) : '', true)
    amountBlank(y, value)
  }
  headcountLine(
    'President',
    r.allocation.presidentReReg,
    r.allocation.presidentNew,
    r.allocation.presidentAmount
  )
  headcountLine(
    'Board Member',
    r.allocation.boardMemberReReg,
    r.allocation.boardMemberNew,
    r.allocation.boardMemberAmount
  )
  headcountLine(
    'Standing Committee',
    r.allocation.standingCommitteeReReg,
    r.allocation.standingCommitteeNew,
    r.allocation.standingCommitteeAmount
  )
  headcountLine(
    'Girl Representative',
    r.allocation.girlRepresentativeReReg,
    r.allocation.girlRepresentativeNew,
    r.allocation.girlRepresentativeAmount
  )
  headcountLine(
    'Council Staff',
    r.allocation.councilStaffReReg,
    r.allocation.councilStaffNew,
    r.allocation.councilStaffAmount
  )

  for (const [label, key] of ALLOCATION_LINES) {
    y += 13
    if (key === 'mutualAssistanceFund') {
      pdfText(doc, 'Contribution to Membership Mutual', x, y)
      y += 12
      pdfText(doc, 'Assistance Fund.', x + 40, y)
    } else {
      dashes(x + pdfText(doc, label, x, y) + 4, y)
    }
    amountBlank(y, r.allocation[key])
  }
  y += 13
  dashes(x + pdfText(doc, 'Grand Total', x, y) + 4, y)
  amountBlank(y, allocationGrandTotal(r.allocation))

  y += 13
  pdfLabeledBlank(doc, 'DCCR No.', x, y, 430, r.dccrNo ?? '', true)
  pdfLabeledBlank(doc, 'Date Deposited', 436, y, 568, dateText(r.dateDeposited), true)
  y += 13
  pdfLabeledBlank(doc, 'Bank Branch Code', x, y, 470, r.bankBranchCode ?? '', true)
  y += 13
  pdfLabeledBlank(doc, 'Membership ID Issued : from', x, y, 512, r.membershipIdFrom ?? '', true)
  pdfLabeledBlank(doc, 'to', 516, y, 568, r.membershipIdTo ?? '', true)
}

/** Wraps `text` to `width` points and draws it, returning the Y position after the last line. */
function pdfParagraph(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  width: number,
  opts: PdfTextOptions & { lineHeight?: number } = {}
): number {
  doc.setFont(opts.font ?? SERIF, opts.bold ? 'bold' : 'normal')
  doc.setFontSize(opts.size ?? 8)
  doc.setTextColor(...(opts.color ?? [0, 0, 0]))
  const lines = doc.splitTextToSize(text, width) as string[]
  const lh = opts.lineHeight ?? (opts.size ?? 8) + 3
  lines.forEach((line, i) => doc.text(line, x, y + i * lh, { align: opts.align ?? 'left' }))
  doc.setTextColor(0, 0, 0)
  return y + lines.length * lh
}

const y3 = (perYear: number): string => formatAmount(perYear * 3)

/** The printed form's own back page — ENDORSEMENT OF (Council/Regional Office, each a blank
 *  signature block for pen-signing after this leaves the Council, not data this app captures),
 *  then the GUIDELINES/INSTRUCTIONS/B. MEMBERSHIP FEE reference text verbatim. Entirely static
 *  (same on every filing) except the B.2 rate figures, which read COUNCIL_BOARD_RATE_PER_YEAR
 *  so this page can never drift out of sync with the ALLOCATION box's own computation. */
function drawPdfBackPage(doc: jsPDF): void {
  pdfText(doc, 'ENDORSEMENT OF', MID, 46, { size: 10.5, bold: true, align: 'center' })
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.5)
  doc.line(LEFT, 54, RIGHT, 54)
  doc.line(MID, 54, MID, 182)

  const colW = MID - LEFT - 16
  const endorsement = (label: string, x1: number, sanctionBody: string, role: string): void => {
    pdfText(doc, label, x1 + colW / 2, 68, { size: 9.5, bold: true, align: 'center' })
    let ey = pdfParagraph(doc, sanctionBody, x1 + colW / 2, 82, colW, { size: 8, align: 'center' })
    ey += 18
    doc.line(x1, ey, x1 + colW, ey)
    pdfText(doc, role, x1 + colW / 2, ey + 9, { size: 7.5, align: 'center' })
    ey += 24
    pdfLabeledBlank(doc, 'Date', x1, ey, x1 + colW, '')
    ey += 15
    pdfLabeledBlank(doc, 'Remarks:', x1, ey, x1 + colW, '')
  }
  endorsement(
    'COUNCIL',
    LEFT,
    'This registration has been approved by the Girl Scout Council subject to the sanction of the Regional Office, Girl Scouts of the Philippines.',
    'Council President or Membership Committee Chairperson'
  )
  endorsement(
    'REGIONAL OFFICE',
    MID + 16,
    'This registration has been approved by the Regional Office subject to the sanction of the National Office, Girl Scouts of the Philippines.',
    'Regional Executive Director'
  )

  let y = 200
  doc.line(LEFT, y, RIGHT, y)
  y += 16
  pdfText(doc, 'GUIDELINES FOR FILLING UP THE COUNCIL REGISTRATION FORM:', LEFT, y, {
    size: 9,
    bold: true
  })
  y += 13
  const roman = (numeral: string, text: string, startY: number): number => {
    pdfText(doc, numeral, LEFT, startY, { size: 8, bold: true })
    return pdfParagraph(doc, text, LEFT + 20, startY, RIGHT - LEFT - 20, { size: 8 })
  }
  y = roman('I.', 'Accomplish the form in triplicate and return to the Council Office.', y) + 6
  y =
    roman(
      'II.',
      'The Registration Form will be processed by the Registration Processor as soon as all necessary information are filed up by the Council Secretary / Executive.',
      y
    ) + 6
  y = roman(
    'III.',
    'THIS IS AN ACCOUNTABLE FORM, LOSS OF THIS FORM WILL REQUIRE PAYMENT OF P200.00',
    y
  )

  y += 16
  pdfText(doc, 'INSTRUCTIONS', MID, y, { size: 9.5, bold: true, align: 'center' })
  y += 14

  pdfText(doc, 'A. FILLING UP THE REGISTRATION FORM:', LEFT, y, { size: 8.5, bold: true })
  y += 11
  const numbered = (n: string, text: string, startY: number): number => {
    pdfText(doc, `${n}.`, LEFT + 6, startY, { size: 8 })
    return pdfParagraph(doc, text, LEFT + 20, startY, RIGHT - LEFT - 20, { size: 8 })
  }
  const lettered = (letter: string, text: string, startY: number): number => {
    pdfText(doc, `${letter}.`, LEFT + 26, startY, { size: 8 })
    return pdfParagraph(doc, text, LEFT + 40, startY, RIGHT - LEFT - 40, { size: 8 })
  }
  y =
    numbered(
      '1',
      'The Council Secretary/Executive must fill up all the information required. She should refer to the following terms/guidelines when accomplishing the form:',
      y
    ) + 4
  y = lettered('a', 'Region — the region where the Council is registered', y) + 3
  y = lettered('b', 'Name of Council — the province / city where the Council is registered', y) + 3
  y = lettered('c', 'Council Birthday — the date when the Council was first registered', y) + 6
  y =
    numbered(
      '2',
      'Type or print clearly the complete names: Last Name, First Name, Middle Initial of the members. Nicknames should not be listed.',
      y
    ) + 6
  y =
    numbered(
      '3',
      'Write the Birthdate in this format: Example: July 3, 1995 as written as 07-03-95.',
      y
    ) + 6
  y = numbered('4', 'Indicate R if the member is re-registered and N if new.', y) + 6
  y =
    numbered(
      '5',
      'Registered 35-37 members of the Council Board is considered a unit only after it has complied with the following requirements:',
      y
    ) + 4
  y = lettered('a', 'Individual members paid their registration fees.', y) + 3
  y = lettered('b', 'The Council has paid for the Council Fee and Council Quota.', y) + 3
  y = lettered('c', 'The ALLOCATION space should be filled up by the Council Office.', y) + 10

  pdfText(doc, 'B. MEMBERSHIP FEE', LEFT, y, { size: 8.5, bold: true })
  y += 11
  y =
    numbered(
      '1',
      'Membership is valid for 3 years (triennial) and Membership fee should be paid in the first year of the Triennium.',
      y
    ) + 6
  y = numbered('2', 'Membership Fee is individual and non-transferable:', y) + 4
  y =
    lettered(
      'a',
      `Council President — P${COUNCIL_BOARD_RATE_PER_YEAR.president}/annum x 3 years = P${y3(COUNCIL_BOARD_RATE_PER_YEAR.president)}`,
      y
    ) + 3
  y =
    lettered(
      'b',
      `Other Council Officers/Board members — P${COUNCIL_BOARD_RATE_PER_YEAR.boardMember}/annum x 3 years = P${y3(COUNCIL_BOARD_RATE_PER_YEAR.boardMember)}`,
      y
    ) + 3
  y =
    lettered(
      'c',
      `Standing Committee members — P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.standingCommittee)} per annum`,
      y
    ) + 3
  y =
    lettered(
      'd',
      `Council Staff — P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.councilStaff)} per annum`,
      y
    ) + 3
  y =
    lettered(
      'e',
      `Girl Representative — P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.girlRepresentative)} per annum`,
      y
    ) + 6
  y = numbered('3', 'Council Fee and Council Quota to be remitted to NHQ.', y) + 6
  y =
    numbered(
      '4',
      `A member serving in one Adult/Girl scout position (Troop / Co-Leader or Barangay Committee Member, a District Committee and or Council Board member) pays the fee for the highest position she holds except for the girl representative who pays the membership fee of P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.girlRepresentative)}.`,
      y
    ) + 14

  pdfText(doc, 'On filling the group represented, please indicate the ff:', LEFT, y, {
    size: 8
  })
  y += 11
  const groupCode = (code: string, meaning: string): void => {
    pdfText(doc, code, LEFT + 20, y, { size: 8, bold: true })
    pdfText(doc, `if ${meaning}`, LEFT + 60, y, { size: 8 })
    y += 11
  }
  groupCode('IPP', 'Immediate Past President')
  groupCode('BSPC', 'BSP Chairman')
  groupCode('TL', 'Troop Leader')
  groupCode('SPB', 'Senior Planning Board')
  groupCode('ML', 'elected member-at-Large')
  groupCode('SCC', 'Standing Committee Members')
  y += 4

  y = pdfParagraph(
    doc,
    'ALL CHECKS FOR REGISTRATION FEES SHOULD BE MADE PAYABLE TO THE GIRL SCOUTS OF THE PHILIPPINES.',
    MID,
    y + 6,
    RIGHT - LEFT,
    { size: 8.5, bold: true, align: 'center' }
  )
}

export async function buildCouncilBoardRegistrationPdfDoc(
  data: CouncilBoardRegistrationExportData
): Promise<jsPDF> {
  const r = data.registration
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: [PAGE_W, PAGE_H] })
  await drawPdfHeader(doc, r)
  drawPdfCouncilInfo(doc, r)
  const board = pageRows(r.board, BOARD_ROW_COUNT)
  const staff = pageRows(r.staff, STAFF_ROW_COUNT)
  const rowH = rowHeight(board.length, staff.length)
  const boardBottom = drawPdfGrid(doc, BOARD_TOP, 'board', board, rowH)
  const staffBottom = drawPdfGrid(doc, boardBottom + STAFF_GAP, 'staff', staff, rowH)
  drawPdfFooter(doc, r, staffBottom + 4)

  // The printed form's own back page — same booklet, printed back-to-back.
  doc.addPage([PAGE_W, PAGE_H], 'portrait')
  drawPdfBackPage(doc)

  return doc
}

export async function exportCouncilBoardRegistrationPdf(data: CouncilBoardRegistrationExportData) {
  const doc = await buildCouncilBoardRegistrationPdfDoc(data)
  savePdf(doc, `${fileBase(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────
// The same sheet as fixed-width tables (Word has no absolute positioning): a header band, the
// council block, the two grids, and the REMARKS/ALLOCATION footer — every row an exact height so
// the whole form stays on one Folio page like the PDF.

const twips = (pt: number): number => Math.round(pt * 20)
const W_SERIF = 'Times New Roman'
const W_SANS = 'Arial'
const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const W_GRID = {
  top: W_RULE,
  bottom: W_RULE,
  left: W_RULE,
  right: W_RULE,
  insideHorizontal: W_RULE,
  insideVertical: W_RULE
}
const W_MARGIN = 36

interface WRunOptions {
  size?: number
  bold?: boolean
  font?: string
  color?: string
  underline?: boolean
}

function wRun(text: string, opts: WRunOptions = {}): TextRun {
  return new TextRun({
    text,
    font: opts.font ?? W_SERIF,
    size: Math.round((opts.size ?? 9) * 2),
    bold: opts.bold,
    color: opts.color,
    underline: opts.underline ? {} : undefined
  })
}

/** Arial's rough advance per character class (em) — close enough to tell when a typed value
 *  won't fit its cell or blank. */
function approxArialWidth(text: string, size: number): number {
  let em = 0
  for (const ch of text) {
    if (ch === ' ') em += 0.278
    else if (/[A-Z]/.test(ch)) em += 0.68
    else if (/[a-z]/.test(ch)) em += 0.52
    else if (/[0-9]/.test(ch)) em += 0.556
    else em += 0.3
  }
  return em * size
}

/** A typed value — Arial, shrunk to fit `width` points the way the PDF's pdfValue does,
 *  instead of wrapping inside an exact-height row where the second line would be cut off. */
function wValue(text: string, width: number, size = 7.5): TextRun[] {
  if (!text) return []
  const room = width - 4
  const natural = approxArialWidth(text, size)
  const fitted = natural > room ? Math.floor(((size * room) / natural) * 2) / 2 : size
  return [wRun(text, { font: W_SANS, size: Math.max(4.5, fitted) })]
}

function wPara(
  children: (TextRun | ImageRun)[],
  opts: { align?: 'left' | 'center' | 'right'; line?: number } = {}
): Paragraph {
  return new Paragraph({
    alignment:
      opts.align === 'center'
        ? AlignmentType.CENTER
        : opts.align === 'right'
          ? AlignmentType.RIGHT
          : AlignmentType.LEFT,
    spacing: {
      before: 0,
      after: 0,
      line: opts.line ? twips(opts.line) : 240,
      lineRule: opts.line ? LineRuleType.EXACT : LineRuleType.AUTO
    },
    children
  })
}

interface WCell {
  width: number
  runs?: TextRun[]
  children?: (Paragraph | Table)[]
  align?: 'left' | 'center' | 'right'
  /** Defaults: centered in the grids, on the baseline (bottom) in the borderless lines. */
  valign?: 'top' | 'center' | 'bottom'
  rule?: boolean
  span?: number
  rowSpan?: number
  bold?: boolean
}

const W_VALIGN = {
  top: VerticalAlignTable.TOP,
  center: VerticalAlignTable.CENTER,
  bottom: VerticalAlignTable.BOTTOM
}

function wCell(c: WCell, line: number, gridded: boolean): TableCell {
  return new TableCell({
    width: { size: twips(c.width), type: WidthType.DXA },
    columnSpan: c.span,
    rowSpan: c.rowSpan,
    margins: { top: 0, bottom: 0, left: 30, right: 30 },
    verticalAlign: W_VALIGN[c.valign ?? (gridded ? 'center' : 'bottom')],
    borders: gridded ? undefined : { bottom: c.rule ? W_RULE : W_NONE },
    children: c.children ?? [wPara(c.runs ?? [], { align: c.align, line })]
  })
}

/** A borderless fixed-width row of cells (blanks carry just a bottom rule). */
function wLine(cells: WCell[], line: number): Table {
  return new Table({
    width: { size: twips(cells.reduce((s, c) => s + c.width, 0)), type: WidthType.DXA },
    columnWidths: cells.map((c) => twips(c.width)),
    layout: TableLayoutType.FIXED,
    borders: TableBorders.NONE,
    rows: [
      new TableRow({
        height: { value: twips(line), rule: HeightRule.EXACT },
        children: cells.map((c) => wCell(c, line, false))
      })
    ]
  })
}

function wGap(pt: number): Paragraph {
  return new Paragraph({
    spacing: { before: 0, after: 0, line: twips(pt), lineRule: LineRuleType.EXACT }
  })
}

function wHeader(r: CouncilBoardRegistration, logo: string | null): (Paragraph | Table)[] {
  // Nº/Series | trefoil | National HQ's letterhead | National Copy — the trefoil beside the
  // three letterhead lines, as on the sheet, rather than inline above the first of them.
  const left = 154
  const logoWidth = 42
  const middle = 206
  const right = RIGHT - LEFT - left - logoWidth - middle
  const band = new Table({
    width: { size: twips(RIGHT - LEFT), type: WidthType.DXA },
    columnWidths: [twips(left), twips(logoWidth), twips(middle), twips(right)],
    layout: TableLayoutType.FIXED,
    borders: TableBorders.NONE,
    rows: [
      new TableRow({
        children: [
          wCell(
            {
              width: left,
              valign: 'center',
              children: [
                wPara([
                  wRun('Nº ', { size: 13, bold: true, color: 'BE1E2D' }),
                  wRun(r.controlNo ?? '', { font: 'Courier New', size: 12, color: 'BE1E2D' })
                ]),
                wPara([wRun(`Series ${r.series ?? ''}`)])
              ]
            },
            0,
            false
          ),
          wCell(
            {
              width: logoWidth,
              valign: 'center',
              children: [
                wPara(
                  logo
                    ? [
                        new ImageRun({
                          type: 'png',
                          data: logo,
                          transformation: { width: 36, height: 36 }
                        })
                      ]
                    : [],
                  { align: 'center' }
                )
              ]
            },
            0,
            false
          ),
          wCell(
            {
              width: middle,
              valign: 'center',
              children: [
                wPara([wRun('GIRL SCOUTS OF THE PHILIPPINES', { size: 11, bold: true })], {
                  align: 'center'
                }),
                wPara([wRun('NATIONAL HEADQUARTERS', { size: 7.5 })], { align: 'center' }),
                wPara([wRun('901 Padre Faura St. Ermita, 1000 Manila', { size: 7.5 })], {
                  align: 'center'
                })
              ]
            },
            0,
            false
          ),
          wCell(
            {
              width: right,
              valign: 'center',
              children: [
                wPara([wRun('National Copy', { bold: true, color: 'BE1E2D' })], { align: 'right' })
              ]
            },
            0,
            false
          )
        ]
      })
    ]
  })
  return [
    band,
    wPara([wRun('COUNCIL BOARD REGISTRATION FORM', { size: 13, bold: true })], {
      align: 'center',
      line: 20
    }),
    wLine(
      [
        { width: 200 },
        { width: 100, rule: true, align: 'center', runs: wValue(r.region, 100) },
        { width: 240, runs: [wRun(' Region')] }
      ],
      13
    )
  ]
}

function wCouncilInfo(r: CouncilBoardRegistration): Table[] {
  const left = (label: string, labelWidth: number, value: string): WCell[] => [
    { width: 24 },
    { width: labelWidth, runs: [wRun(label)] },
    { width: 294 - 24 - labelWidth, rule: true, runs: wValue(value, 294 - 24 - labelWidth) },
    { width: 15 }
  ]
  const right = (label: string, labelWidth: number, value: string): WCell[] => [
    { width: labelWidth, runs: [wRun(label)] },
    { width: 231 - labelWidth, rule: true, runs: wValue(value, 231 - labelWidth) }
  ]
  const box = (checked: boolean) => wRun(checked ? '☑' : '☐', { font: 'Segoe UI Symbol', size: 8 })
  return [
    wLine(
      [
        ...left('Name of Council', 66, r.councilName),
        ...right('Council Birthdate', 72, dateText(r.councilBirthdate))
      ],
      11
    ),
    wLine(
      [
        ...left('Council Address', 66, r.councilAddress ?? ''),
        ...right('Contact number', 66, r.contactNumber ?? '')
      ],
      11
    ),
    wLine(
      [
        ...left('E-mail Address', 66, r.email ?? ''),
        {
          width: 231,
          runs: [
            wRun('Registration Status   '),
            box(r.registrationStatus === 're-registered'),
            wRun(' Re-register   '),
            box(r.registrationStatus === 'new'),
            wRun(' New')
          ]
        }
      ],
      11
    )
  ]
}

function wGrid(
  kind: 'board' | 'staff',
  rows: (CouncilBoardRegistrationPerson | null)[],
  rowH: number
): Table {
  const head = (text: string, opts: Partial<WCell> = {}): WCell => ({
    width: 0,
    align: 'center',
    runs: [wRun(text, { font: W_SANS, size: 6, bold: opts.bold })],
    ...opts
  })
  const w = (from: number, to = from + 1) => COLUMNS.slice(from, to).reduce((s, x) => s + x, 0)
  const headRows: { cells: WCell[]; line: number }[] =
    kind === 'board'
      ? [
          {
            cells: [head('COUNCIL BOARD', { width: w(0, 11), span: 11, bold: true })],
            line: CAPTION_H
          },
          {
            cells: [
              head('', { width: w(0), rowSpan: 2 }),
              {
                width: w(1),
                rowSpan: 2,
                align: 'center',
                children: [
                  wPara([wRun('NAME', { font: W_SANS, size: 6 })], { align: 'center', line: 7 }),
                  wPara([wRun('(Last Name, First Name, M.I.)', { font: W_SANS, size: 5.5 })], {
                    align: 'center',
                    line: 7
                  })
                ]
              },
              head('POSITION', { width: w(2), rowSpan: 2 }),
              head('Birthdate', { width: w(3, 6), span: 3 }),
              head('REG. STATUS', { width: w(6, 8), span: 2 }),
              head('E-mail Address', { width: w(8), rowSpan: 2 }),
              head('Group Represented', { width: w(9), rowSpan: 2 }),
              head('Beneficiary', { width: w(10), rowSpan: 2 })
            ],
            line: HEAD_H
          },
          {
            cells: [
              head('MM', { width: w(3) }),
              head('DD', { width: w(4) }),
              head('YY', { width: w(5) }),
              head('Re-reg', { width: w(6) }),
              head('New', { width: w(7) })
            ],
            line: HEAD_H
          }
        ]
      : [
          {
            cells: [
              { width: w(0) },
              { width: w(1), runs: [wRun('Council Staff', { font: W_SANS, size: 6.5 })] },
              ...COLUMNS.slice(2).map((width) => ({ width }))
            ],
            line: CAPTION_H
          }
        ]
  // Same text sizes as the PDF's own grid — unchanged at the printed row height.
  const valueSize = Math.min(6.5, rowH * 0.7)
  const tick = [wRun('✓', { font: 'Segoe UI Symbol', size: valueSize })]
  const bodyRows = rows.map((p, i) => {
    const [mm, dd, yy] = splitBirthdate(p?.birthdate)
    const number = wRun(String(i + 1), { font: W_SANS, size: Math.min(5.5, rowH * 0.6) })
    const cells: WCell[] = [
      { width: w(0), align: 'center', runs: [number] },
      { width: w(1), runs: wValue(p?.name ?? '', w(1), valueSize) },
      { width: w(2), runs: wValue(p?.position ?? '', w(2), valueSize) },
      { width: w(3), align: 'center', runs: wValue(mm, w(3), valueSize) },
      { width: w(4), align: 'center', runs: wValue(dd, w(4), valueSize) },
      { width: w(5), align: 'center', runs: wValue(yy, w(5), valueSize) },
      { width: w(6), align: 'center', runs: p?.regStatus === 're-reg' ? tick : [] },
      { width: w(7), align: 'center', runs: p && p.regStatus === 'new' ? tick : [] },
      { width: w(8), runs: wValue(p?.email ?? '', w(8), valueSize) },
      { width: w(9), runs: wValue(p?.groupRepresented ?? '', w(9), valueSize) },
      { width: w(10), runs: wValue(p?.beneficiary ?? '', w(10), valueSize) }
    ]
    return { cells, line: rowH }
  })
  return new Table({
    width: { size: twips(RIGHT - LEFT), type: WidthType.DXA },
    columnWidths: COLUMNS.map(twips),
    layout: TableLayoutType.FIXED,
    borders: W_GRID,
    rows: [...headRows, ...bodyRows].map(
      (row, i) =>
        new TableRow({
          tableHeader: kind === 'board' && i < 3,
          height: { value: twips(row.line), rule: HeightRule.EXACT },
          children: row.cells.map((c) => wCell(c, Math.min(row.line, 8), true))
        })
    )
  })
}

function wFooter(r: CouncilBoardRegistration): Table {
  const remarksWidth = 268
  const gap = 14
  const allocWidth = RIGHT - LEFT - remarksWidth - gap
  // Remarks: the title then 8 ruled lines, the typed remarks wrapped across them.
  const words = (r.remarks ?? '').split(/\s+/).filter(Boolean)
  const remarkLines: string[] = []
  let current = ''
  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (approxArialWidth(next, 7.5) > remarksWidth - 6 && current) {
      remarkLines.push(current)
      current = word
    } else current = next
  }
  if (current) remarkLines.push(current)
  const remarks = [
    wLine(
      [{ width: remarksWidth, runs: [wRun('REMARKS FROM NATIONAL HEADQUARTERS', { size: 9.5 })] }],
      14
    ),
    ...Array.from({ length: 8 }, (_, i) =>
      wLine(
        [{ width: remarksWidth, rule: true, runs: wValue(remarkLines[i] ?? '', remarksWidth) }],
        18
      )
    )
  ]
  const P = 12
  const amount = 72
  const line = (label: string, value: string, labelWidth = allocWidth - P - amount): Table =>
    wLine(
      [
        { width: labelWidth, runs: [wRun(label)] },
        { width: P, runs: [wRun('P')] },
        { width: amount, rule: true, align: 'center', runs: wValue(value, amount) }
      ],
      13
    )
  // Label cells sized for their Times 9pt wording plus the cell margins, so none wraps inside
  // its exact-height line (the second line would be cut off) — "Standing Committee" alone is
  // wider than the 72pt column, so it's shrunk to fit first (approxArialWidth is Arial-shaped,
  // a touch wider than Times at the same size, so it shrinks a little more than strictly
  // needed rather than risk a clipped second line).
  // Re-reg/New print whatever's saved on the filing's own allocation (independently editable
  // on screen, not re-derived from the roster here) — same source the on-screen box reads.
  const headcount = (label: string, reReg: number, new_: number, value: number): Table => {
    const labelRoom = 72 - 4
    const labelWidth = approxArialWidth(label, 9)
    const labelSize = labelWidth > labelRoom ? (9 * labelRoom) / labelWidth : 9
    return wLine(
      [
        { width: 72, runs: [wRun(label, { size: labelSize })] },
        { width: 30, runs: [wRun('Re-reg')] },
        {
          width: 16,
          rule: true,
          align: 'center',
          runs: wValue(reReg ? String(reReg) : '', 16)
        },
        { width: 26, align: 'center', runs: [wRun('New')] },
        { width: 16, rule: true, align: 'center', runs: wValue(new_ ? String(new_) : '', 16) },
        { width: allocWidth - 160 - P - amount },
        { width: P, runs: [wRun('P')] },
        { width: amount, rule: true, align: 'center', runs: wValue(amountText(value), amount) }
      ],
      13
    )
  }
  /** Two label + blank pairs on one line; the second blank takes the rest of the box. */
  const pair = (a: [string, number, string, number], b: [string, number, string]) => {
    const rest = allocWidth - a[1] - a[3] - b[1]
    return wLine(
      [
        { width: a[1], runs: [wRun(a[0])] },
        { width: a[3], rule: true, align: 'center', runs: wValue(a[2], a[3]) },
        { width: b[1], runs: [wRun(` ${b[0]}`)] },
        { width: rest, rule: true, align: 'center', runs: wValue(b[2], rest) }
      ],
      13
    )
  }
  const allocation = [
    wLine([{ width: allocWidth, align: 'center', runs: [wRun('ALLOCATION', { size: 9.5 })] }], 13),
    pair(['Date', 22, dateText(r.arDate), 80], ['AR no.', 34, r.arNumber]),
    headcount(
      'President',
      r.allocation.presidentReReg,
      r.allocation.presidentNew,
      r.allocation.presidentAmount
    ),
    headcount(
      'Board Member',
      r.allocation.boardMemberReReg,
      r.allocation.boardMemberNew,
      r.allocation.boardMemberAmount
    ),
    headcount(
      'Standing Committee',
      r.allocation.standingCommitteeReReg,
      r.allocation.standingCommitteeNew,
      r.allocation.standingCommitteeAmount
    ),
    headcount(
      'Girl Representative',
      r.allocation.girlRepresentativeReReg,
      r.allocation.girlRepresentativeNew,
      r.allocation.girlRepresentativeAmount
    ),
    headcount(
      'Council Staff',
      r.allocation.councilStaffReReg,
      r.allocation.councilStaffNew,
      r.allocation.councilStaffAmount
    ),
    line(
      'Program Development Fund  ---------------',
      amountText(r.allocation.programDevelopmentFund)
    ),
    wLine([{ width: allocWidth, runs: [wRun('Contribution to Membership Mutual')] }], 12),
    line('            Assistance Fund.', amountText(r.allocation.mutualAssistanceFund)),
    line('Council Fee  ------------------------------', amountText(r.allocation.councilFee)),
    line('Council Quota  ----------------------------', amountText(r.allocation.councilQuota)),
    line(
      'Grand Total  ------------------------------',
      amountText(allocationGrandTotal(r.allocation))
    ),
    pair(['DCCR No.', 46, r.dccrNo ?? '', 56], ['Date Deposited', 66, dateText(r.dateDeposited)]),
    wLine(
      [
        { width: 78, runs: [wRun('Bank Branch Code')] },
        { width: 80, rule: true, align: 'center', runs: wValue(r.bankBranchCode ?? '', 80) },
        { width: allocWidth - 158 }
      ],
      13
    ),
    pair(
      ['Membership ID Issued : from', 120, r.membershipIdFrom ?? '', 60],
      ['to', 14, r.membershipIdTo ?? '']
    )
  ]
  return new Table({
    width: { size: twips(RIGHT - LEFT), type: WidthType.DXA },
    columnWidths: [twips(remarksWidth), twips(gap), twips(allocWidth)],
    layout: TableLayoutType.FIXED,
    borders: TableBorders.NONE,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          wCell({ width: remarksWidth, valign: 'top', children: [...remarks, wGap(1)] }, 0, false),
          wCell({ width: gap }, 0, false),
          wCell({ width: allocWidth, valign: 'top', children: [...allocation, wGap(1)] }, 0, false)
        ]
      })
    ]
  })
}

const W_CONTENT = PAGE_W - 2 * W_MARGIN

/** The printed form's own back page — ENDORSEMENT OF (Council/Regional Office, each a blank
 *  signature block for pen-signing after this leaves the Council, not data this app captures),
 *  then the GUIDELINES/INSTRUCTIONS/B. MEMBERSHIP FEE reference text verbatim — mirrors
 *  drawPdfBackPage's exact wording. Entirely static except the B.2 rate figures, which read
 *  COUNCIL_BOARD_RATE_PER_YEAR so this page can never drift out of sync with the ALLOCATION
 *  box's own computation. */
function wBackPage(): (Paragraph | Table)[] {
  const body = (
    text: string,
    opts: { bold?: boolean; align?: 'left' | 'center'; indent?: number; before?: number } = {}
  ): Paragraph =>
    new Paragraph({
      alignment: opts.align === 'center' ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { before: opts.before ?? 40, after: 0 },
      indent: opts.indent ? { left: twips(opts.indent) } : undefined,
      children: [wRun(text, { size: 8, bold: opts.bold })]
    })
  const roman = (n: string, text: string): Paragraph => body(`${n}. ${text}`, { before: 60 })
  const num = (n: string, text: string): Paragraph => body(`${n}. ${text}`, { before: 60 })
  const letter = (l: string, text: string): Paragraph =>
    body(`${l}. ${text}`, { before: 30, indent: 24 })

  const endorsementColumn = (
    label: string,
    sanction: string,
    role: string
  ): (Paragraph | Table)[] => [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40 },
      children: [wRun(label, { bold: true, size: 10 })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [wRun(sanction, { size: 8 })]
    }),
    wLine([{ width: 254, rule: true, runs: [] }], 10),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 100 },
      children: [wRun(role, { size: 7.5 })]
    }),
    wLine(
      [
        { width: 60, runs: [wRun('Date', { bold: true, size: 8 })] },
        { width: 194, rule: true, runs: [] }
      ],
      14
    ),
    wLine(
      [
        { width: 60, runs: [wRun('Remarks:', { bold: true, size: 8 })] },
        { width: 194, rule: true, runs: [] }
      ],
      14
    )
  ]
  const endorsementTable = new Table({
    width: { size: twips(W_CONTENT), type: WidthType.DXA },
    columnWidths: [twips(262), twips(16), twips(262)],
    layout: TableLayoutType.FIXED,
    borders: TableBorders.NONE,
    rows: [
      new TableRow({
        children: [
          wCell(
            {
              width: 262,
              valign: 'top',
              children: endorsementColumn(
                'COUNCIL',
                'This registration has been approved by the Girl Scout Council subject to the sanction of the Regional Office, Girl Scouts of the Philippines.',
                'Council President or Membership Committee Chairperson'
              )
            },
            0,
            false
          ),
          wCell({ width: 16 }, 0, false),
          wCell(
            {
              width: 262,
              valign: 'top',
              children: endorsementColumn(
                'REGIONAL OFFICE',
                'This registration has been approved by the Regional Office subject to the sanction of the National Office, Girl Scouts of the Philippines.',
                'Regional Executive Director'
              )
            },
            0,
            false
          )
        ]
      })
    ]
  })

  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 120 },
      children: [wRun('ENDORSEMENT OF', { bold: true, size: 11 })]
    }),
    endorsementTable,
    wGap(16),
    body('GUIDELINES FOR FILLING UP THE COUNCIL REGISTRATION FORM:', { bold: true, before: 100 }),
    roman('I', 'Accomplish the form in triplicate and return to the Council Office.'),
    roman(
      'II',
      'The Registration Form will be processed by the Registration Processor as soon as all necessary information are filed up by the Council Secretary / Executive.'
    ),
    roman('III', 'THIS IS AN ACCOUNTABLE FORM, LOSS OF THIS FORM WILL REQUIRE PAYMENT OF P200.00'),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 80 },
      children: [wRun('INSTRUCTIONS', { bold: true, size: 10 })]
    }),
    body('A. FILLING UP THE REGISTRATION FORM:', { bold: true }),
    num(
      '1',
      'The Council Secretary/Executive must fill up all the information required. She should refer to the following terms/guidelines when accomplishing the form:'
    ),
    letter('a', 'Region — the region where the Council is registered'),
    letter('b', 'Name of Council — the province / city where the Council is registered'),
    letter('c', 'Council Birthday — the date when the Council was first registered'),
    num(
      '2',
      'Type or print clearly the complete names: Last Name, First Name, Middle Initial of the members. Nicknames should not be listed.'
    ),
    num('3', 'Write the Birthdate in this format: Example: July 3, 1995 as written as 07-03-95.'),
    num('4', 'Indicate R if the member is re-registered and N if new.'),
    num(
      '5',
      'Registered 35-37 members of the Council Board is considered a unit only after it has complied with the following requirements:'
    ),
    letter('a', 'Individual members paid their registration fees.'),
    letter('b', 'The Council has paid for the Council Fee and Council Quota.'),
    letter('c', 'The ALLOCATION space should be filled up by the Council Office.'),
    body('B. MEMBERSHIP FEE', { bold: true, before: 100 }),
    num(
      '1',
      'Membership is valid for 3 years (triennial) and Membership fee should be paid in the first year of the Triennium.'
    ),
    num('2', 'Membership Fee is individual and non-transferable:'),
    letter(
      'a',
      `Council President — P${COUNCIL_BOARD_RATE_PER_YEAR.president}/annum x 3 years = P${y3(COUNCIL_BOARD_RATE_PER_YEAR.president)}`
    ),
    letter(
      'b',
      `Other Council Officers/Board members — P${COUNCIL_BOARD_RATE_PER_YEAR.boardMember}/annum x 3 years = P${y3(COUNCIL_BOARD_RATE_PER_YEAR.boardMember)}`
    ),
    letter(
      'c',
      `Standing Committee members — P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.standingCommittee)} per annum`
    ),
    letter(
      'd',
      `Council Staff — P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.councilStaff)} per annum`
    ),
    letter(
      'e',
      `Girl Representative — P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.girlRepresentative)} per annum`
    ),
    num('3', 'Council Fee and Council Quota to be remitted to NHQ.'),
    num(
      '4',
      `A member serving in one Adult/Girl scout position (Troop / Co-Leader or Barangay Committee Member, a District Committee and or Council Board member) pays the fee for the highest position she holds except for the girl representative who pays the membership fee of P${formatAmount(COUNCIL_BOARD_RATE_PER_YEAR.girlRepresentative)}.`
    ),
    body('On filling the group represented, please indicate the ff:', { before: 100 }),
    body('IPP — if Immediate Past President', { before: 30, indent: 24 }),
    body('BSPC — if BSP Chairman', { before: 20, indent: 24 }),
    body('TL — if Troop Leader', { before: 20, indent: 24 }),
    body('SPB — if Senior Planning Board', { before: 20, indent: 24 }),
    body('ML — if elected member-at-Large', { before: 20, indent: 24 }),
    body('SCC — if Standing Committee Members', { before: 20, indent: 24 }),
    body(
      'ALL CHECKS FOR REGISTRATION FEES SHOULD BE MADE PAYABLE TO THE GIRL SCOUTS OF THE PHILIPPINES.',
      { bold: true, align: 'center', before: 140 }
    )
  ]
}

/** saveDocx's own download, on a Folio (8.5×13in) page — the shared helper only knows A4. */
async function saveFolioDocx(children: (Paragraph | Table)[], filename: string): Promise<void> {
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: twips(PAGE_W), height: twips(PAGE_H) },
            margin: {
              top: twips(20),
              bottom: twips(16),
              left: twips(W_MARGIN),
              right: twips(W_MARGIN)
            }
          }
        },
        children
      }
    ]
  })
  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function exportCouncilBoardRegistrationDocx(data: CouncilBoardRegistrationExportData) {
  const r = data.registration
  const logo = await getReportLogoDataUrl()
  const board = pageRows(r.board, BOARD_ROW_COUNT)
  const staff = pageRows(r.staff, STAFF_ROW_COUNT)
  const rowH = rowHeight(board.length, staff.length)
  await saveFolioDocx(
    [
      ...wHeader(r, logo),
      wGap(5),
      ...wCouncilInfo(r),
      wGap(6),
      wGrid('board', board, rowH),
      wGap(STAFF_GAP),
      wGrid('staff', staff, rowH),
      wGap(4),
      wFooter(r),
      new Paragraph({ children: [new PageBreak()] }),
      ...wBackPage()
    ],
    `${fileBase(data)}.docx`
  )
}
