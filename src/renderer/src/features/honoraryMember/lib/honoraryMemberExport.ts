import type { jsPDF } from 'jspdf'
import {
  AlignmentType,
  BorderStyle,
  HorizontalPositionRelativeFrom,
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
  TextWrappingType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType
} from 'docx'
import { orgHeader } from '@/shared/data/signatories.data'
import { formatDate } from '@/shared/lib/utils'
import { createPdf, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import type { HonoraryMember } from '../types/honoraryMember.types'
import type { HonoraryMemberRegistration } from '../types/honoraryMemberRegistration.types'

// Decoupled into a live HonoraryMember (bio profile, can be corrected anytime) joined with the
// frozen-at-save-time HonoraryMemberRegistration for one filing — mirrors
// features/oavf/lib/oavfExport.ts's OavfRegistrationExportData exactly.
export interface HonoraryMemberRegistrationExportData {
  member: HonoraryMember
  registration: HonoraryMemberRegistration
}

// ───────────────────────── Shared layout ─────────────────────────
// Both formats copy the printed Honorary Member Registration Form (HMF) itself, line for line:
// a half-sheet card framed in a thick-and-thin double rule; "HMF / Nº" with its stamped control
// number top-left, the trefoil beside "Girl Scouts of the Philippines", "Series" top-right; the
// form title; Last Name/First Name/M.I./Civil Status/Sex blanks captioned underneath; COUNCIL/
// REGION/NHQ; the seven full-width lines (Home Address through Beneficiary); then the Girl Scout
// block and the closing note, both set in sans-serif type as printed. Typed-in values are set
// in Helvetica/Arial so they read as filled in. Every position is measured off a photo of the
// form, scaled so the card spans the width of an A4 page. The app-only District never prints,
// and neither does payment — the HMF has no box for either.

function fileBase(data: HonoraryMemberRegistrationExportData): string {
  return `Honorary_Member_Registration_${data.member.lastName}_${data.member.firstName}_${data.registration.schoolYear}`.replace(
    /[^0-9a-zA-Z_]/g,
    '_'
  )
}

function dateText(value?: string): string {
  return value ? formatDate(value) : ''
}

/** The form's single "PHONE / E-MAIL" line holds both of the honoree's own fields. */
function phoneEmail(member: HonoraryMember): string {
  return [member.phone, member.email].filter((v) => v?.trim()).join(' / ')
}

const sum = (values: number[]): number => values.reduce((s, v) => s + v, 0)

/** The seven full-width "LABEL ______" lines, in the form's own order. */
function fillLines(member: HonoraryMember): [label: string, value: string][] {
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

const GIRL_SCOUT_PROMPT = 'Please indicate if you had been a GIRL SCOUT'
const SUBMIT_NOTE = '“To be submitted to the Council with corresponding fee”'

// Horizontal positions, in points on the A4 page — the card's frame spans 18pt to 577.28pt.
const FRAME_X: [number, number] = [18, 577.28]
const CONTENT_X: [number, number] = [38.9, 559]
/** Last Name, First Name, M.I., Civil Status, Sex — each blank's own [start, end]. */
const NAME_BLANKS: [number, number][] = [
  [38.9, 184.8],
  [194.7, 359.9],
  [367.4, 415.1],
  [423.8, 523.2],
  [529, 559]
]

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
  doc.setFont(opts.font ?? SERIF, opts.bold ? 'bold' : 'normal')
  doc.setFontSize(opts.size ?? 11.7)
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

async function drawPdfHeader(doc: jsPDF, data: HonoraryMemberRegistrationExportData) {
  doc.setTextColor(...PDF_INK)
  pdfText(doc, 'HMF', 54.6, 50.6, { size: 13.5 })
  pdfText(doc, 'Nº', 37.2, 80.2, { size: 22.5, bold: true })

  const logo = await getReportLogoDataUrl()
  if (logo) doc.addImage(logo, 'PNG', 177.3, 37.5, 32, 33, undefined, 'FAST')
  pdfText(doc, orgHeader.orgName, 219.2, 52.9, { size: 17 })
  // The booklet's own stamped number runs in under the trefoil on the printed form — drawn after
  // it so the digits stay on top.
  if (data.registration.controlNo) {
    pdfText(doc, data.registration.controlNo, 157, 76, { font: 'courier', size: 20 })
  }

  const seriesWidth = pdfText(doc, 'Series', 451.7, 44, { size: 15 })
  const seriesX = 451.7 + seriesWidth + 4
  if (data.registration.series) pdfText(doc, data.registration.series, seriesX, 44, { size: 15 })
  else pdfBlank(doc, seriesX, CONTENT_X[1], 44)

  pdfText(doc, 'HONORARY MEMBER REGISTRATION FORM', PDF_MID, 107.5, {
    size: 17.5,
    bold: true,
    align: 'center'
  })
}

function drawPdfBody(doc: jsPDF, data: HonoraryMemberRegistrationExportData): void {
  const { member, registration } = data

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
    pdfBlank(doc, x1, x2, 141.8 - 1.5, value, 'center')
    pdfText(doc, caption, (x1 + x2) / 2, 156.4, { size: 10, align: 'center' })
  })

  // COUNCIL ______ REGION ______ NHQ ______
  const big = { size: 14 }
  pdfLabeledBlank(doc, 'COUNCIL', CONTENT_X[0], 200, 254, member.council, big)
  pdfLabeledBlank(doc, 'REGION', 260.4, 200, 463.9, member.region, big)
  pdfLabeledBlank(doc, 'NHQ', 466.3, 200, CONTENT_X[1], member.nhq, big)

  const lineYs = [232, 252.9, 272.1, 293.3, 313.4, 332.3, 352.9]
  fillLines(member).forEach(([label, value], i) => {
    pdfLabeledBlank(doc, label, CONTENT_X[0], lineYs[i], CONTENT_X[1], value, { size: 11.7 })
  })

  // The Girl Scout block, set in sans-serif type and in from the margin, as printed.
  const sans = { font: SANS, size: 12.7 }
  pdfText(doc, GIRL_SCOUT_PROMPT, 169.7, 383.7, { font: SANS, size: 11.2, bold: true })
  pdfText(doc, 'Yes', 210.4, 397.7, sans)
  pdfBlank(doc, 231.4, 270.3, 397.7)
  pdfText(doc, 'No', 320.9, 397.7, sans)
  pdfBlank(doc, 337.8, 375.6, 397.7)
  const [tickX1, tickX2] = registration.wasGirlScout ? [231.4, 270.3] : [337.8, 375.6]
  drawCheckmark(doc, (tickX1 + tickX2) / 2, 394.5, 7)
  pdfLabeledBlank(
    doc,
    'Date Last Registered',
    177.3,
    416.3,
    404,
    dateText(registration.dateLastRegistered),
    sans
  )
  pdfLabeledBlank(doc, 'Position', 177.3, 434.3, 404, registration.position, sans)

  pdfText(doc, SUBMIT_NOTE, PDF_MID, 460.5, { font: SANS, size: 13.2, align: 'center' })
}

export async function buildHonoraryMemberRegistrationPdfDoc(
  data: HonoraryMemberRegistrationExportData
) {
  const doc = createPdf('portrait')
  await drawPdfHeader(doc, data)
  drawPdfBody(doc, data)
  drawPdfFrame(doc, 470)
  return doc
}

export async function exportHonoraryMemberRegistrationPdf(
  data: HonoraryMemberRegistrationExportData
) {
  const doc = await buildHonoraryMemberRegistrationPdfDoc(data)
  savePdf(doc, `${fileBase(data)}.pdf`)
}

// ───────────────────────── Word ─────────────────────────
// The same card as the PDF above, with the same measurements (twips: 1pt = 20) — Word has no
// absolute positioning for text, so the card is a framed table (two nested single-cell tables,
// their own borders the thick outer and thin inner rule, hugging the card like the printed
// form's rather than a page border around the whole sheet) holding fixed-width borderless
// layout tables: one per line of fill-in blanks, a blank being a cell carrying only a bottom
// rule. Every line's height is pinned with exact line spacing so its baseline lands where the
// PDF's does; the trefoil floats at its own position, since the stamped control number runs in
// under it.

const W_SERIF = 'Times New Roman'
const W_SANS = 'Arial'
const twips = (pt: number): number => Math.round(pt * 20)
const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 5, color: '000000' }
const W_FRAME_OUTER = { style: BorderStyle.SINGLE, size: 13, color: '000000' }
const W_FRAME_INNER = { style: BorderStyle.SINGLE, size: 5, color: '000000' }
const emu = (pt: number): number => Math.round(pt * 12700)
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

interface WRunOptions {
  size?: number
  bold?: boolean
  font?: string
}

function wRun(text: string, opts: WRunOptions = {}): TextRun {
  return new TextRun({
    text,
    font: opts.font ?? W_SERIF,
    size: Math.round((opts.size ?? 11.7) * 2),
    bold: opts.bold
  })
}

/** A value typed onto the form, as opposed to its own printed wording — shrunk to fit a blank
 *  too short for it at full size (Arial averages under 0.56em a character). */
function wValue(text: string, maxWidth?: number): TextRun[] {
  if (!text) return []
  const size = maxWidth ? Math.min(9.5, (maxWidth - 2) / (text.length * 0.56)) : 9.5
  return [wRun(text, { font: W_SANS, size })]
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
  labelWidth: number,
  x: number,
  end: number,
  value: string,
  line: number,
  run: WRunOptions
): Table {
  const cells: WCellSpec[] = []
  if (rel(x) > 0.5) cells.push({ width: rel(x) })
  cells.push({ width: labelWidth, runs: [wRun(label, run)] })
  cells.push({ width: end - x - labelWidth, rule: true, runs: wValue(value) })
  if (CONTENT_X[1] - end > 0.5) cells.push({ width: CONTENT_X[1] - end })
  return wRow(cells, line)
}

function wHeader(data: HonoraryMemberRegistrationExportData): Table {
  const widths = [rel(219.2), 451.7 - 219.2, CONTENT_X[1] - 451.7]
  const cell = (width: number, children: Paragraph[]) =>
    new TableCell({
      width: { size: twips(width), type: WidthType.DXA },
      borders: { top: W_NONE, bottom: W_NONE, left: W_NONE, right: W_NONE },
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      verticalAlign: VerticalAlign.TOP,
      children
    })
  const controlNo = data.registration.controlNo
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
            wPara([wRun('HMF', { size: 13.5 })], { line: 29.3, indentLeft: 54.6 - CONTENT_X[0] }),
            wPara(
              [
                wRun('Nº', { size: 22.5, bold: true }),
                ...(controlNo
                  ? [
                      new TextRun({ children: [new Tab()] }),
                      wRun(controlNo, { font: 'Courier New', size: 20 })
                    ]
                  : [])
              ],
              { line: 31.6, tabStops: [{ type: TabStopType.LEFT, position: rel(157) }] }
            )
          ]),
          cell(widths[1], [wPara([wRun(orgHeader.orgName, { size: 17 })], { line: 32.4 })]),
          cell(widths[2], [
            wPara(
              [
                wRun('Series ', { size: 15 }),
                series
                  ? wRun(series, { size: 15 })
                  : new TextRun({ text: ' '.repeat(14), size: 30, underline: {} })
              ],
              { line: 23 }
            )
          ])
        ]
      })
    ]
  })
}

function wCard(data: HonoraryMemberRegistrationExportData): (Paragraph | Table)[] {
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

  // Each ruled row comes out ~0.65pt taller in Word than its set line (its own rule), so these
  // are that much under the PDF's own baseline-to-baseline spacing.
  const lineHeights = [30.85, 20.25, 18.55, 20.55, 19.45, 18.25, 19.95]
  const labelWidth = (label: string) => {
    // Times New Roman 11.7pt widths, plus a little room before the blank starts.
    const em: Record<string, number> = {
      'HOME ADDRESS': 7.75,
      'PHONE / E-MAIL': 7.61,
      'BUSINESS ADDRESS': 9.529,
      PHONE: 3.333,
      PROFESSION: 6.001,
      OCCUPATION: 6.444,
      BENEFICIARY: 6.611
    }
    return em[label] * 11.7 + 3
  }
  const sans = { font: W_SANS, size: 12.7 }
  const tick = [wRun('✓', { font: 'Segoe UI Symbol', size: 10 })]

  return [
    wHeader(data),
    wPara([wRun('HONORARY MEMBER REGISTRATION FORM', { size: 17.5, bold: true })], {
      align: 'center',
      line: 26.2
    }),
    wRow(
      interleave(
        nameValues.map((v, i) => ({
          width: nameWidths[i],
          rule: true,
          align: 'center',
          runs: wValue(v, nameWidths[i])
        }))
      ),
      30
    ),
    wRow(
      interleave(
        nameCaptions.map((c, i) => ({
          width: nameWidths[i],
          align: 'center',
          runs: [wRun(c, { size: 10 })]
        }))
      ),
      16.8
    ),
    wRow(
      [
        { width: 62.6, runs: [wRun('COUNCIL', { size: 14 })] },
        { width: 254 - CONTENT_X[0] - 62.6, rule: true, runs: wValue(member.council) },
        { width: 260.4 - 254 },
        { width: 54.7, runs: [wRun('REGION', { size: 14 })] },
        { width: 463.9 - 260.4 - 54.7, rule: true, runs: wValue(member.region) },
        { width: 466.3 - 463.9 },
        { width: 36, runs: [wRun('NHQ', { size: 14 })] },
        {
          width: CONTENT_X[1] - 466.3 - 36,
          rule: true,
          runs: wValue(member.nhq, CONTENT_X[1] - 466.3 - 36)
        }
      ],
      43.8
    ),
    ...fillLines(member).map(([label, value], i) =>
      wLabeledRow(label, labelWidth(label), CONTENT_X[0], CONTENT_X[1], value, lineHeights[i], {
        size: 11.7
      })
    ),
    wPara([wRun(GIRL_SCOUT_PROMPT, { font: W_SANS, size: 11.2, bold: true })], {
      line: 30.7,
      indentLeft: rel(169.7)
    }),
    wRow(
      [
        { width: rel(210.4) },
        { width: 233.9 - 210.4, runs: [wRun('Yes', sans)] },
        {
          width: 270.3 - 233.9,
          rule: true,
          align: 'center',
          runs: registration.wasGirlScout ? tick : []
        },
        { width: 320.9 - 270.3 },
        { width: 337.8 - 320.9, runs: [wRun('No', sans)] },
        {
          width: 375.6 - 337.8,
          rule: true,
          align: 'center',
          runs: registration.wasGirlScout ? [] : tick
        },
        { width: CONTENT_X[1] - 375.6 }
      ],
      13.6
    ),
    wLabeledRow(
      'Date Last Registered',
      295.3 - 177.3,
      177.3,
      404,
      dateText(registration.dateLastRegistered),
      17.9,
      sans
    ),
    wLabeledRow('Position', 223.8 - 177.3, 177.3, 404, registration.position, 17.3, sans),
    wPara([wRun(SUBMIT_NOTE, { font: W_SANS, size: 13.2 })], { align: 'center', line: 26.3 })
  ]
}

export async function exportHonoraryMemberRegistrationDocx(
  data: HonoraryMemberRegistrationExportData
) {
  const logo = await getReportLogoDataUrl()
  // One framed single-cell table inside another, 4pt apart — the thick outer and thin inner rule
  // the printed card is framed in, hugging the card itself (the HMF is a half-sheet) instead of
  // framing the entire A4 page. Each cell ends on its own 1pt paragraph, so Word doesn't pad it
  // with a full-height empty line after its last table.
  const frame = (
    width: number,
    rule: typeof W_FRAME_OUTER,
    margins: { top: number; bottom: number; left: number; right: number },
    children: (Paragraph | Table)[]
  ) =>
    new Table({
      width: { size: twips(width), type: WidthType.DXA },
      columnWidths: [twips(width)],
      layout: TableLayoutType.FIXED,
      borders: {
        top: rule,
        bottom: rule,
        left: rule,
        right: rule,
        insideHorizontal: W_NONE,
        insideVertical: W_NONE
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: twips(width), type: WidthType.DXA },
              margins: {
                top: twips(margins.top),
                bottom: twips(margins.bottom),
                left: twips(margins.left),
                right: twips(margins.right)
              },
              children: [...children, wPara([], { line: 1 })]
            })
          ]
        })
      ]
    })
  const outerWidth = FRAME_X[1] - FRAME_X[0]
  const inner = frame(
    outerWidth - 8,
    W_FRAME_INNER,
    {
      top: 0,
      bottom: 1,
      left: CONTENT_X[0] - FRAME_X[0] - 4,
      right: FRAME_X[1] - 4 - CONTENT_X[1]
    },
    wCard(data)
  )
  const card = frame(outerWidth, W_FRAME_OUTER, { top: 4, bottom: 3, left: 4, right: 4 }, [inner])
  // The trefoil floats at its own spot on the page, behind the text (the stamped control
  // number prints over it, as on the form), anchored in a 1pt paragraph ahead of the card — a
  // float anchored inside a table cell is laid out relative to that cell instead of the page.
  const logoAnchor = wPara(
    logo
      ? [
          new ImageRun({
            type: 'png',
            data: logo,
            transformation: { width: 43, height: 44 },
            floating: {
              horizontalPosition: {
                relative: HorizontalPositionRelativeFrom.PAGE,
                offset: emu(177.3)
              },
              verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: emu(37.5) },
              wrap: { type: TextWrappingType.NONE },
              allowOverlap: true,
              behindDocument: true
            }
          })
        ]
      : [],
    { line: 1 }
  )
  // Top margin 1pt short of the PDF's 18pt, for the anchor paragraph's own 1pt line.
  await saveDocx([logoAnchor, card], `${fileBase(data)}.docx`, false, {
    top: 340,
    right: 360,
    bottom: 360,
    left: 360
  })
}
