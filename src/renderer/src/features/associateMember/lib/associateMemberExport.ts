import type { jsPDF } from 'jspdf'
import {
  AlignmentType,
  BorderStyle,
  ImageRun,
  LineRuleType,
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
import { formatDate } from '@/shared/lib/utils'
import { createPdf, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import type { AssociateMember } from '../types/associateMember.types'
import type { AssociateMemberRegistration } from '../types/associateMemberRegistration.types'

// Decoupled into a live AssociateMember (bio profile, can be corrected anytime) joined with
// the frozen-at-save-time AssociateMemberRegistration for one filing (its own AMF booklet
// control number, school year, Girl Scout history, fee/payment) — mirrors
// features/oavf/lib/oavfExport.ts's OavfRegistrationExportData exactly.
export interface AssociateMemberRegistrationExportData {
  member: AssociateMember
  registration: AssociateMemberRegistration
}

// ───────────────────────── Shared layout ─────────────────────────
// Both formats copy the printed Associate Member Registration Form (AMF) itself, line for line —
// the same half-sheet card as Honorary Member's own HMF export (honoraryMemberExport.ts), with
// the AMF's own differences: "AMF Nº" and its stamped control number on one line top-left, the
// bare trefoil centered (no org name beside it), "Series" top-right; a sans-serif title; COUNCIL/
// REGION (no NHQ) ABOVE the Last Name/First Name/M.I./Civil Status/Sex blanks; the seven
// full-width lines (Home Address through Beneficiary); then the Girl Scout block and the closing
// note. Field labels are set in sans-serif as printed; typed-in values in Helvetica/Arial so they
// read as filled in. Every position is measured off a photo of the form, scaled so the card spans
// the width of an A4 page. The app-only District never prints, and neither does payment — the
// AMF has no box for either.

function fileBase(data: AssociateMemberRegistrationExportData): string {
  return `Associate_Member_Registration_${data.member.lastName}_${data.member.firstName}_${data.registration.schoolYear}`.replace(
    /[^0-9a-zA-Z_]/g,
    '_'
  )
}

function dateText(value?: string): string {
  return value ? formatDate(value) : ''
}

/** The form's single "PHONE / E-MAIL" line holds both of the applicant's own fields. */
function phoneEmail(member: AssociateMember): string {
  return [member.phone, member.email].filter((v) => v?.trim()).join(' / ')
}

const sum = (values: number[]): number => values.reduce((s, v) => s + v, 0)

/** The seven full-width "LABEL ______" lines, in the form's own order. */
function fillLines(member: AssociateMember): [label: string, value: string][] {
  return [
    ['HOME ADDRESS', member.homeAddress],
    ['PHONE / E-MAIL', phoneEmail(member)],
    ['BUSINESS ADDRESS', member.businessAddress],
    ['PHONE', member.businessPhone],
    ['PROFESSION', member.profession],
    ['OCCUPATION', member.occupation],
    ['BENEFICIARY', member.beneficiary]
  ]
}

const TITLE = 'ASSOCIATE MEMBER REGISTRATION FORM'
const GIRL_SCOUT_PROMPT = 'Please indicate if you had been a GIRL SCOUT'
const SUBMIT_NOTE = '“To be submitted to the Council with corresponding fee”'

// Horizontal positions, in points on the A4 page — the card's frame spans 18pt to 577.28pt.
const FRAME_X: [number, number] = [18, 577.28]
const CONTENT_X: [number, number] = [38.9, 559]
/** Last Name, First Name, M.I., Civil Status, Sex — each blank's own [start, end]. */
const NAME_BLANKS: [number, number][] = [
  [38.9, 188],
  [198.7, 365.4],
  [373.5, 410],
  [430, 525.8],
  [532, 559]
]
/** COUNCIL's blank ends here; REGION's label starts at REGION_X. */
const COUNCIL_END = 297
const REGION_X = 319.7

// Baselines, in points from the top of the page.
const Y = {
  amf: 58.5,
  series: 62.2,
  title: 95.2,
  council: 131.5,
  /** The name blanks' own rule. */
  nameRule: 170.9,
  nameCaption: 185.8,
  lines: [219.4, 239.1, 258.3, 277.9, 297.7, 316.9, 336],
  prompt: 368.5,
  yesNo: 382.9,
  dateLastRegistered: 401.5,
  position: 417.5,
  note: 438.8,
  frameBottom: 457.5
}

// Girl Scout block, set in from the left margin as printed.
const GS = {
  promptX: 177.2,
  yesX: 218.1,
  yesBlank: [239.6, 278.3] as [number, number],
  noX: 329.3,
  noBlank: [347.1, 385.9] as [number, number],
  labelX: 184.6,
  blankEnd: 413.9
}

const LABEL_SIZE = 11.5
const CAPTION_SIZE = 9.5
const GS_SIZE = 12.7

// ───────────────────────── PDF (also the View preview) ─────────────────────────

type Rgb = [number, number, number]
const PDF_INK: Rgb = [0, 0, 0]
const SERIF = 'times'
const SANS = 'helvetica'
const PDF_MID = (FRAME_X[0] + FRAME_X[1]) / 2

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
  doc.setFontSize(opts.size ?? LABEL_SIZE)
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
  align: 'left' | 'center' = 'left'
): void {
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(0.6)
  doc.line(x1, y + 1.5, x2, y + 1.5)
  if (!value) return
  doc.setFont(SANS, 'normal')
  doc.setFontSize(9.5)
  // A value too long for its blank is shrunk to fit rather than run past the frame.
  const room = x2 - x1 - 6
  const width = doc.getTextWidth(value)
  if (width > room) doc.setFontSize((9.5 * room) / width)
  doc.text(value, align === 'center' ? (x1 + x2) / 2 : x1 + 4, y - 0.5, { align })
}

/** A label followed by its blank, the blank running out to a fixed `end`. */
function pdfLabeledBlank(
  doc: jsPDF,
  label: string,
  x: number,
  y: number,
  end: number,
  value: string,
  opts: PdfTextOptions
): void {
  const blankX = x + pdfText(doc, label, x, y, opts) + 2
  pdfBlank(doc, blankX, end, y, value)
}

/** The thick outer / thin inner rule the printed card is framed in. */
function drawPdfFrame(doc: jsPDF, bottom: number): void {
  doc.setDrawColor(...PDF_INK)
  doc.setLineWidth(1.6)
  doc.rect(FRAME_X[0], 18, FRAME_X[1] - FRAME_X[0], bottom - 18)
  doc.setLineWidth(0.6)
  doc.rect(FRAME_X[0] + 4, 22, FRAME_X[1] - FRAME_X[0] - 8, bottom - 26)
}

async function drawPdfHeader(doc: jsPDF, data: AssociateMemberRegistrationExportData) {
  doc.setTextColor(...PDF_INK)
  pdfText(doc, 'AMF', 42, Y.amf, { size: 14 })
  pdfText(doc, 'Nº', 80.9, Y.amf, { font: SERIF, size: 20, bold: true })
  if (data.registration.amfNumber) {
    pdfText(doc, data.registration.amfNumber, 156.5, Y.amf + 1.5, { font: 'courier', size: 22 })
  }

  const logo = await getReportLogoDataUrl()
  if (logo) doc.addImage(logo, 'PNG', PDF_MID - 21.5, 28.5, 43, 44, undefined, 'FAST')

  const seriesWidth = pdfText(doc, 'Series', 449.5, Y.series, { size: 15 })
  const seriesX = 449.5 + seriesWidth + 5
  if (data.registration.series) {
    pdfText(doc, data.registration.series, seriesX, Y.series, { size: 15 })
  } else {
    pdfBlank(doc, seriesX, CONTENT_X[1], Y.series)
  }

  pdfText(doc, TITLE, PDF_MID, Y.title, { size: 19, bold: true, align: 'center' })
}

function drawPdfBody(doc: jsPDF, data: AssociateMemberRegistrationExportData): void {
  const { member, registration } = data
  const label = { size: LABEL_SIZE }

  // COUNCIL ______ REGION ______ — above the name line on the AMF, and no NHQ.
  pdfLabeledBlank(doc, 'COUNCIL', CONTENT_X[0], Y.council, COUNCIL_END, member.council, label)
  pdfLabeledBlank(doc, 'REGION', REGION_X, Y.council, CONTENT_X[1], member.region, label)

  // LAST NAME / FIRST NAME / M.I. / CIVIL STATUS / SEX — blanks with their captions below.
  const nameFields: [caption: string, value: string][] = [
    ['LAST NAME', member.lastName],
    ['FIRST NAME', member.firstName],
    ['M.I.', member.middleInitial],
    ['CIVIL STATUS', member.civilStatus],
    ['SEX', member.sex]
  ]
  nameFields.forEach(([caption, value], i) => {
    const [x1, x2] = NAME_BLANKS[i]
    pdfBlank(doc, x1, x2, Y.nameRule - 1.5, value, 'center')
    pdfText(doc, caption, (x1 + x2) / 2, Y.nameCaption, { size: CAPTION_SIZE, align: 'center' })
  })

  fillLines(member).forEach(([text, value], i) => {
    pdfLabeledBlank(doc, text, CONTENT_X[0], Y.lines[i], CONTENT_X[1], value, label)
  })

  // The Girl Scout block, in from the margin, as printed.
  const gs = { size: GS_SIZE }
  pdfText(doc, GIRL_SCOUT_PROMPT, GS.promptX, Y.prompt, { size: 11.2, bold: true })
  pdfText(doc, 'Yes', GS.yesX, Y.yesNo, gs)
  pdfBlank(doc, GS.yesBlank[0], GS.yesBlank[1], Y.yesNo)
  pdfText(doc, 'No', GS.noX, Y.yesNo, gs)
  pdfBlank(doc, GS.noBlank[0], GS.noBlank[1], Y.yesNo)
  const [tickX1, tickX2] = registration.wasGirlScout ? GS.yesBlank : GS.noBlank
  drawCheckmark(doc, (tickX1 + tickX2) / 2, Y.yesNo - 3.2, 7)
  pdfLabeledBlank(
    doc,
    'Date Last Registered',
    GS.labelX,
    Y.dateLastRegistered,
    GS.blankEnd,
    dateText(registration.dateLastRegistered),
    gs
  )
  pdfLabeledBlank(doc, 'Position', GS.labelX, Y.position, GS.blankEnd, registration.position, gs)

  pdfText(doc, SUBMIT_NOTE, PDF_MID, Y.note, { size: 13.2, align: 'center' })
}

export async function buildAssociateMemberRegistrationPdfDoc(
  data: AssociateMemberRegistrationExportData
) {
  const doc = createPdf('portrait')
  await drawPdfHeader(doc, data)
  drawPdfBody(doc, data)
  drawPdfFrame(doc, Y.frameBottom)
  return doc
}

export async function exportAssociateMemberRegistrationPdf(
  data: AssociateMemberRegistrationExportData
) {
  const doc = await buildAssociateMemberRegistrationPdfDoc(data)
  savePdf(doc, `${fileBase(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────
// The same card as the PDF above, with the same measurements (twips: 1pt = 20) — Word has no
// absolute positioning, so the card is one framed single-cell table (its double rule hugging the
// card, like the printed form's, rather than a page border around the whole sheet) holding
// fixed-width borderless layout tables: one per line of fill-in blanks, a blank being a cell
// carrying only a bottom rule. Every line's height is pinned with exact line spacing so its
// baseline lands where the PDF's does — same construction as honoraryMemberExport.ts.

const W_SERIF = 'Times New Roman'
const W_SANS = 'Arial'
const twips = (pt: number): number => Math.round(pt * 20)
const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 5, color: '000000' }
const W_FRAME = { style: BorderStyle.THICK_THIN_SMALL_GAP, size: 18, color: '000000' }
const W_NO_BORDERS = {
  top: W_NONE,
  bottom: W_NONE,
  left: W_NONE,
  right: W_NONE,
  insideHorizontal: W_NONE,
  insideVertical: W_NONE
}
/** x as an offset from the card's own content edge. */
const rel = (x: number): number => x - CONTENT_X[0]

/** Arial/Helvetica advance widths (em) of the form's own printed labels — sizes each label's
 *  cell so its blank starts right where the PDF's does. */
const LABEL_EM: Record<string, number> = {
  COUNCIL: 4.5,
  REGION: 3.945,
  'HOME ADDRESS': 8.112,
  'PHONE / E-MAIL': 7.724,
  'BUSINESS ADDRESS': 10.169,
  PHONE: 3.556,
  PROFESSION: 6.557,
  OCCUPATION: 6.667,
  BENEFICIARY: 6.668,
  'Date Last Registered': 9.393,
  Position: 3.557,
  Yes: 1.723,
  No: 1.278
}
const labelWidth = (label: string, size: number): number => LABEL_EM[label] * size + 2

interface WRunOptions {
  size?: number
  bold?: boolean
  font?: string
}

function wRun(text: string, opts: WRunOptions = {}): TextRun {
  return new TextRun({
    text,
    font: opts.font ?? W_SANS,
    size: Math.round((opts.size ?? LABEL_SIZE) * 2),
    bold: opts.bold
  })
}

/** Arial's rough advance per character class (em) — close enough to tell when a typed value
 *  won't fit its blank. */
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

/** A value typed onto the form, as opposed to its own printed wording — shrunk to fit its
 *  blank's `width` (points) the way the PDF's own pdfBlank does, instead of wrapping inside a
 *  narrow blank like SEX's. */
function wValue(text: string, width: number): TextRun[] {
  if (!text) return []
  const room = width - 4
  const natural = approxArialWidth(text, 9.5)
  const size = natural > room ? Math.floor(((9.5 * room) / natural) * 2) / 2 : 9.5
  return [wRun(text, { size: Math.max(5, size) })]
}

interface WParaOptions {
  align?: 'left' | 'center' | 'right'
  /** An exact line height in points — pins each line's own baseline. */
  line?: number
  before?: number
  indentLeft?: number
  tabStops?: { type: (typeof TabStopType)[keyof typeof TabStopType]; position: number }[]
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
      : { before: twips(opts.before ?? 0), after: 0 },
    indent: opts.indentLeft ? { left: twips(opts.indentLeft) } : undefined,
    tabStops: opts.tabStops?.map((stop) => ({ ...stop, position: twips(stop.position) })),
    children
  })
}

interface WCellSpec {
  /** In points. */
  width: number
  runs?: TextRun[]
  /** A fill-in blank — the cell carries just a bottom rule. */
  rule?: boolean
  align?: 'left' | 'center' | 'right'
}

/** One borderless fixed-width row — every cell's line pinned to `line` points. */
function wRow(cells: WCellSpec[], line: number): Table {
  const widths = cells.map((c) => twips(c.width))
  return new Table({
    width: { size: sum(widths), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [
      new TableRow({
        children: cells.map(
          (c) =>
            new TableCell({
              width: { size: twips(c.width), type: WidthType.DXA },
              borders: {
                top: W_NONE,
                left: W_NONE,
                right: W_NONE,
                bottom: c.rule ? W_RULE : W_NONE
              },
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
              verticalAlign: VerticalAlign.BOTTOM,
              children: [
                wPara(c.runs ?? [], {
                  line,
                  align: c.align ?? 'left',
                  indentLeft: c.rule && c.align !== 'center' && c.runs?.length ? 4 : undefined
                })
              ]
            })
        )
      })
    ]
  })
}

/** "LABEL ______" — label from `x`, its blank running out to `end`, the row's remainder after. */
function wLabeledRow(
  label: string,
  x: number,
  end: number,
  value: string,
  line: number,
  size: number
): Table {
  const width = labelWidth(label, size)
  const blank = end - x - width
  const cells: WCellSpec[] = []
  if (rel(x) > 0.5) cells.push({ width: rel(x) })
  cells.push({ width, runs: [wRun(label, { size })] })
  cells.push({ width: blank, rule: true, runs: wValue(value, blank) })
  if (CONTENT_X[1] - end > 0.5) cells.push({ width: CONTENT_X[1] - end })
  return wRow(cells, line)
}

function wHeader(data: AssociateMemberRegistrationExportData, logo: string | null): Table {
  // AMF Nº ___ | the trefoil, centered on the card | Series ___
  const widths = [240 - CONTENT_X[0], 115, CONTENT_X[1] - 355]
  const cell = (width: number, children: Paragraph[]) =>
    new TableCell({
      width: { size: twips(width), type: WidthType.DXA },
      borders: { top: W_NONE, bottom: W_NONE, left: W_NONE, right: W_NONE },
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      verticalAlign: VerticalAlign.TOP,
      children
    })
  const amfNumber = data.registration.amfNumber
  const series = data.registration.series
  return new Table({
    width: { size: twips(sum(widths)), type: WidthType.DXA },
    columnWidths: widths.map(twips),
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          cell(widths[0], [
            wPara(
              [
                wRun('AMF', { size: 14 }),
                new TextRun({ children: [new Tab()] }),
                wRun('Nº', { font: W_SERIF, size: 20, bold: true }),
                ...(amfNumber
                  ? [
                      new TextRun({ children: [new Tab()] }),
                      wRun(amfNumber, { font: 'Courier New', size: 22 })
                    ]
                  : [])
              ],
              {
                line: 45.4,
                indentLeft: 42 - CONTENT_X[0],
                tabStops: [
                  { type: TabStopType.LEFT, position: rel(80.9) },
                  { type: TabStopType.LEFT, position: rel(156.5) }
                ]
              }
            )
          ]),
          cell(widths[1], [
            wPara(
              logo
                ? [
                    new ImageRun({
                      type: 'png',
                      data: logo,
                      transformation: { width: 57, height: 59 }
                    })
                  ]
                : [],
              { align: 'center', before: 10.5 }
            )
          ]),
          cell(widths[2], [
            wPara(
              [
                wRun('Series ', { size: 15 }),
                series
                  ? wRun(series, { size: 15 })
                  : new TextRun({ text: ' '.repeat(14), size: 30, underline: {} })
              ],
              { line: 47.2, indentLeft: 449.5 - 355 }
            )
          ])
        ]
      })
    ]
  })
}

function wCard(
  data: AssociateMemberRegistrationExportData,
  logo: string | null
): (Paragraph | Table)[] {
  const { member, registration } = data
  const nameWidths = NAME_BLANKS.map(([x1, x2]) => x2 - x1)
  const nameGaps = NAME_BLANKS.slice(1).map(([x1], i) => x1 - NAME_BLANKS[i][1])
  const interleave = (cells: WCellSpec[]): WCellSpec[] =>
    cells.flatMap((c, i) => (i < nameGaps.length ? [c, { width: nameGaps[i] }] : [c]))
  const nameValues = [
    member.lastName,
    member.firstName,
    member.middleInitial,
    member.civilStatus,
    member.sex
  ]
  const nameCaptions = ['LAST NAME', 'FIRST NAME', 'M.I.', 'CIVIL STATUS', 'SEX']
  // Each fill line's own height — the gap between consecutive printed baselines.
  const lineHeights = [33.2, 19.7, 19.2, 19.6, 19.8, 19.2, 19.1]
  const councilWidth = labelWidth('COUNCIL', LABEL_SIZE)
  const regionWidth = labelWidth('REGION', LABEL_SIZE)
  const councilBlank = COUNCIL_END - CONTENT_X[0] - councilWidth
  const regionBlank = CONTENT_X[1] - REGION_X - regionWidth
  // "Yes"/"No" end right where their blanks start — sized off the words' own widths so neither
  // wraps inside its cell.
  const yesWidth = labelWidth('Yes', GS_SIZE)
  const noWidth = labelWidth('No', GS_SIZE)
  const gs = { size: GS_SIZE }
  const tick = [wRun('✓', { font: 'Segoe UI Symbol', size: 10 })]

  return [
    wHeader(data, logo),
    wPara([wRun(TITLE, { size: 19, bold: true })], { align: 'center', line: 26 }),
    wRow(
      [
        { width: councilWidth, runs: [wRun('COUNCIL')] },
        { width: councilBlank, rule: true, runs: wValue(member.council, councilBlank) },
        { width: REGION_X - COUNCIL_END },
        { width: regionWidth, runs: [wRun('REGION')] },
        { width: regionBlank, rule: true, runs: wValue(member.region, regionBlank) }
      ],
      34.8
    ),
    wRow(
      interleave(
        nameValues.map((v, i) => ({
          width: nameWidths[i],
          rule: true,
          align: 'center',
          runs: wValue(v, nameWidths[i])
        }))
      ),
      37.1
    ),
    wRow(
      interleave(
        nameCaptions.map((c, i) => ({
          width: nameWidths[i],
          align: 'center',
          runs: [wRun(c, { size: CAPTION_SIZE })]
        }))
      ),
      16.8
    ),
    ...fillLines(member).map(([label, value], i) =>
      wLabeledRow(label, CONTENT_X[0], CONTENT_X[1], value, lineHeights[i], LABEL_SIZE)
    ),
    wPara([wRun(GIRL_SCOUT_PROMPT, { size: 11.2, bold: true })], {
      line: 33.2,
      indentLeft: rel(GS.promptX)
    }),
    wRow(
      [
        { width: rel(GS.yesBlank[0] - yesWidth) },
        { width: yesWidth, runs: [wRun('Yes', gs)] },
        {
          width: GS.yesBlank[1] - GS.yesBlank[0],
          rule: true,
          align: 'center',
          runs: registration.wasGirlScout ? tick : []
        },
        { width: GS.noBlank[0] - noWidth - GS.yesBlank[1] },
        { width: noWidth, runs: [wRun('No', gs)] },
        {
          width: GS.noBlank[1] - GS.noBlank[0],
          rule: true,
          align: 'center',
          runs: registration.wasGirlScout ? [] : tick
        },
        { width: CONTENT_X[1] - GS.noBlank[1] }
      ],
      13.7
    ),
    wLabeledRow(
      'Date Last Registered',
      GS.labelX,
      GS.blankEnd,
      dateText(registration.dateLastRegistered),
      18.6,
      GS_SIZE
    ),
    wLabeledRow('Position', GS.labelX, GS.blankEnd, registration.position, 16, GS_SIZE),
    wPara([wRun(SUBMIT_NOTE, { size: 13.2 })], { align: 'center', line: 22.4 })
  ]
}

export async function exportAssociateMemberRegistrationDocx(
  data: AssociateMemberRegistrationExportData
) {
  const logo = await getReportLogoDataUrl()
  const frameWidth = FRAME_X[1] - FRAME_X[0]
  // The whole card is one framed cell, so its double rule hugs the card itself (the printed form
  // is a half-sheet) instead of framing the entire A4 page.
  const card = new Table({
    width: { size: twips(frameWidth), type: WidthType.DXA },
    columnWidths: [twips(frameWidth)],
    layout: TableLayoutType.FIXED,
    borders: {
      top: W_FRAME,
      bottom: W_FRAME,
      left: W_FRAME,
      right: W_FRAME,
      insideHorizontal: W_NONE,
      insideVertical: W_NONE
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: twips(frameWidth), type: WidthType.DXA },
            margins: {
              top: 0,
              bottom: twips(14),
              left: twips(CONTENT_X[0] - FRAME_X[0]),
              right: twips(FRAME_X[1] - CONTENT_X[1])
            },
            children: [...wCard(data, logo), wPara([], { line: 1 })]
          })
        ]
      })
    ]
  })
  await saveDocx([card], `${fileBase(data)}.docx`, false, {
    top: 360,
    right: 360,
    bottom: 360,
    left: 360
  })
}
