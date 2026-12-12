import type { jsPDF } from 'jspdf'
import {
  AlignmentType,
  BorderStyle,
  ImageRun,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType
} from 'docx'
import { formatDate } from '@/shared/lib/utils'
import { createPdf, drawCheckmark, savePdf } from '@/shared/lib/pdfExport'
import { saveDocx } from '@/shared/lib/docxExport'
import { getReportLogoDataUrl } from '@/shared/lib/reportLogo'
import type { OavfMember } from '../types/oavfMember.types'
import { OAVF_POSITIONS, type OavfRegistration } from '../types/oavf.types'

// ───────────────────────── Shared layout ─────────────────────────
// Every format here prints the same form: OAVF No./Series Year in the top corners, the GSP
// letterhead with the trefoil beside "GIRL SCOUTS OF THE PHILIPPINES" (not above it), the
// National Headquarters/Manila lines, the form title, then the same field rows/groupings the
// on-screen paper-form replica shows (OavfRegistrationForm.tsx) — same flex-ratio field widths,
// same "blank with caption below" vs "label before blank" distinction per row, framed by a
// double-rule border the physical form itself prints around the whole page. No Excel export for
// this form.

// Decoupled into a live OavfMember (bio profile, can be corrected anytime) joined with the
// frozen-at-save-time OavfRegistration for one filing (school year, Girl Scout history as
// re-asked that year, fee/payment) — same split DC/BC/TG's own export data interfaces use
// (e.g. TrefoilGuildRegistrationExportData's `guild` + registration fields).
export interface OavfRegistrationExportData {
  member: OavfMember
  registration: OavfRegistration
}

function fileBase(data: OavfRegistrationExportData): string {
  return `OAVF_Registration_${data.member.lastName}_${data.member.firstName}_${data.registration.schoolYear}`.replace(
    /[^0-9a-zA-Z_]/g,
    '_'
  )
}

function peso(n: number | undefined): string {
  return (n ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// Today's age as of `birthdate` — same derived-display-only helper as the on-screen page's own
// ageFromBirthdate (OavfRegistrationForm.tsx); never independently stored, so duplicated here
// rather than imported from a page component.
function ageFromBirthdate(birthdate: string): string {
  if (!birthdate) return ''
  const dob = new Date(birthdate)
  if (Number.isNaN(dob.getTime())) return ''
  const today = new Date()
  let age = today.getFullYear() - dob.getFullYear()
  const beforeBirthdayThisYear =
    today.getMonth() < dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())
  if (beforeBirthdayThisYear) age -= 1
  return age >= 0 ? String(age) : ''
}

const FEE_NOTE =
  'Please note that this accomplished form must be submitted to the Council Headquarters with the Php100.00 membership registration fee.'

// Shared flex ratios for the three "blank with caption below" rows — the exact same numbers
// OavfRegistrationForm.tsx uses on its own .paper-caption-field `flex` styles, so both the PDF
// (via flexBounds) and Word (via flexPercents) size each field identically to the on-screen page
// instead of an evenly-split or table-auto-sized guess.
const ROW1_FLEX = [2, 2, 1] // Council, Region, Date
const ROW2_FLEX = [2.2, 2.2, 0.8, 1.3, 1] // Last Name, First Name, M.I., Civil Status, Sex
const ROW3_FLEX = [1.3, 0.6, 1.3, 1.8] // Birthdate, Age, Mobile No., E-mail

// ─── PDF ───

const PDF_PAGE_WIDTH = 595.28
const PDF_PAGE_HEIGHT = 841.89
const PDF_BORDER_INSET = 18
const PDF_MARGIN = 34
const PDF_RIGHT = PDF_PAGE_WIDTH - PDF_MARGIN
const PDF_MID = (PDF_MARGIN + PDF_RIGHT) / 2
const SERIF = 'times'
const SANS = 'helvetica'

/** The double-rule frame the physical OAVF form prints around its whole page (thicker outer
 *  line, thinner inner line 4pt in on EVERY side, including the bottom) — most of this app's
 *  other paper-form exports have none (their own originals don't print one either). Sized to
 *  `bottomY`, just under the last line actually drawn, not the full page height — the form's
 *  own border hugs its content, it doesn't run on into blank space below it. */
function drawPdfBorder(doc: jsPDF, bottomY: number): void {
  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(1.4)
  doc.rect(
    PDF_BORDER_INSET,
    PDF_BORDER_INSET,
    PDF_PAGE_WIDTH - PDF_BORDER_INSET * 2,
    bottomY - PDF_BORDER_INSET
  )
  // The inner rect's bottom edge must land 4pt ABOVE the outer rect's own bottom edge, same gap
  // as the other 3 sides — sizing its height off the same `bottomY` the outer rect uses (instead
  // of subtracting the inset first) made both rects' bottom edges coincide, reading as a single
  // line even though the top/left/right correctly showed two.
  const inset2 = PDF_BORDER_INSET + 4
  doc.setLineWidth(0.6)
  doc.rect(inset2, inset2, PDF_PAGE_WIDTH - inset2 * 2, bottomY - inset2 - 4)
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
  doc.setFontSize(opts.size ?? 9)
  if (text) doc.text(text, x, y, { align: opts.align ?? 'left' })
  return doc.getTextWidth(text)
}

/** A fill-in blank — an underline from x1 to x2 just under baseline y, `value` typed on it. */
function pdfBlank(doc: jsPDF, x1: number, x2: number, y: number, value = ''): void {
  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(0.5)
  doc.line(x1, y + 1.5, x2, y + 1.5)
  if (!value) return
  pdfText(doc, value, (x1 + x2) / 2, y, { font: SANS, size: 8, align: 'center' })
}

/** Converts CSS-flex-style ratios into [x1,x2] point bounds across [x1,x2] — mirrors
 *  .paper-caption-field-row's own flexbox sizing (gap between fields, each field's width
 *  proportional to its flex number) so a field here lands at the same relative position/width
 *  as its on-screen counterpart. */
function flexBounds(x1: number, x2: number, flexes: number[], gap: number): [number, number][] {
  const totalGap = gap * (flexes.length - 1)
  const totalFlex = flexes.reduce((a, b) => a + b, 0)
  const unit = (x2 - x1 - totalGap) / totalFlex
  const bounds: [number, number][] = []
  let x = x1
  for (const f of flexes) {
    const w = f * unit
    bounds.push([x, x + w])
    x += w + gap
  }
  return bounds
}

/** A row of fields whose caption sits BELOW its own blank — mirrors .paper-caption-field-row/
 *  .paper-caption-field-label's on-screen convention (Council/Region/Date, Last Name/First Name/
 *  M.I./Civil Status/Sex, Birthdate/Age/Mobile No./E-mail, and the Girl Scout history's own
 *  Region/Council and Date Last Registered rows). Returns the y the next row can start from. */
function pdfCaptionRow(
  doc: jsPDF,
  y: number,
  bounds: [number, number][],
  fields: [caption: string, value: string][]
): number {
  fields.forEach(([, value], i) => pdfBlank(doc, bounds[i][0], bounds[i][1], y, value))
  fields.forEach(([caption], i) => {
    const [x1, x2] = bounds[i]
    pdfText(doc, caption, (x1 + x2) / 2, y + 10, { size: 7.3, align: 'center' })
  })
  return y + 20
}

/** One or more label-then-blank pairs on the same baseline, each blank ending at its own
 *  explicit x — mirrors .paper-info-grid's inline label/blank convention (adapted from
 *  districtCommitteeRegistrationExport.ts's own pdfFillLine). A field meant to span the full
 *  row (Home Address, Interest/s, Other Organization Affiliated) is just a single-part call
 *  ending at PDF_RIGHT, instead of the old 4-column table's empty trailing label/blank cells. */
function pdfFillLine(
  doc: jsPDF,
  y: number,
  parts: [label: string, value: string, end: number][]
): void {
  let x = PDF_MARGIN
  for (const [label, value, end] of parts) {
    x += pdfText(doc, label, x, y, { size: 8.5, bold: true }) + 4
    pdfBlank(doc, x, Math.max(end, x + 12), y, value)
    x = end + 10
  }
}

/** A small square checkbox (vector-drawn, not a bracket-text "[X]") with its label right after
 *  it, matching the physical form's own boxed Yes/No and Position checklist. Returns the x the
 *  next checkbox in the same group can start from, so a whole row of these composes in a loop. */
function pdfCheckboxLabel(
  doc: jsPDF,
  x: number,
  y: number,
  checked: boolean,
  label: string
): number {
  const size = 7
  doc.setDrawColor(18, 18, 42)
  doc.setLineWidth(0.6)
  doc.rect(x, y - size + 1, size, size)
  if (checked) drawCheckmark(doc, x + size / 2, y - size / 2 + 1, size * 0.8)
  const textX = x + size + 3
  const w = pdfText(doc, label, textX, y, { size: 8.5 })
  return textX + w + 13
}

/** A right-column "Label: value" line (Amount/AR number/Date/Processed by) — label then a short
 *  fixed-width blank right after it, mirroring .paper-remit-row's own label-hugs-its-own-input
 *  sizing instead of stretching every blank out to the column's right edge. Returns the y the
 *  next row can start from. */
function pdfRemitRow(
  doc: jsPDF,
  x: number,
  y: number,
  label: string,
  value: string,
  blankWidth: number
): number {
  const w = pdfText(doc, label, x, y, { size: 8.5, bold: true })
  const bx = x + w + 4
  pdfBlank(doc, bx, bx + blankWidth, y, value)
  return y + 15
}

/** OAVF No./Series Year corner boxes, the trefoil beside "GIRL SCOUTS OF THE PHILIPPINES" as
 *  one centered unit (not stacked above the title — see OavfPaperHeader.tsx's own on-screen
 *  equivalent), National Headquarters/Manila beneath, then the two-line form title. Returns
 *  the Y position the body content can safely start from. */
async function drawPdfHeader(doc: jsPDF, data: OavfRegistrationExportData): Promise<number> {
  const mid = PDF_PAGE_WIDTH / 2
  doc.setTextColor(18, 18, 42)

  const noWidth = pdfText(doc, 'OAVF No.', PDF_MARGIN, 46, { size: 10, bold: true })
  pdfBlank(
    doc,
    PDF_MARGIN + noWidth + 4,
    PDF_MARGIN + noWidth + 64,
    46,
    data.registration.controlNo
  )

  const seriesLabel = 'Series Year'
  doc.setFont(SERIF, 'bold')
  doc.setFontSize(10)
  const seriesWidth = doc.getTextWidth(seriesLabel)
  const seriesX = PDF_RIGHT - seriesWidth - 54
  pdfText(doc, seriesLabel, seriesX, 46, { size: 10, bold: true })
  pdfBlank(doc, seriesX + seriesWidth + 4, PDF_RIGHT, 46, data.registration.series)

  const logo = await getReportLogoDataUrl()
  const title = 'GIRL SCOUTS OF THE PHILIPPINES'
  doc.setFont(SERIF, 'bold')
  doc.setFontSize(13)
  const titleWidth = doc.getTextWidth(title)
  const logoWidth = 30
  const logoHeight = 31
  const gap = 7
  const unitX = mid - (logoWidth + gap + titleWidth) / 2
  if (logo) doc.addImage(logo, 'PNG', unitX, 60, logoWidth, logoHeight, undefined, 'FAST')
  const titleX = unitX + logoWidth + gap
  const titleMid = titleX + titleWidth / 2
  pdfText(doc, title, titleX, 80, { size: 13, bold: true })
  pdfText(doc, 'National Headquarters', titleMid, 92, { size: 8.5, align: 'center' })
  pdfText(doc, 'Manila', titleMid, 102, { size: 8.5, align: 'center' })

  pdfText(doc, 'OTHER ADULT VOLUNTEER', mid, 122, { size: 11, bold: true, align: 'center' })
  pdfText(doc, 'CAREER/PROFESSIONAL WOMAN MEMBER REGISTRATION FORM', mid, 135, {
    size: 11,
    bold: true,
    align: 'center'
  })

  return 150
}

export async function buildOavfRegistrationPdfDoc(data: OavfRegistrationExportData) {
  const { member, registration } = data
  const doc = createPdf('portrait')
  let y = await drawPdfHeader(doc, data)
  y += 12

  y = pdfCaptionRow(doc, y, flexBounds(PDF_MARGIN, PDF_RIGHT, ROW1_FLEX, 14), [
    ['Council', member.council],
    ['Region', member.region],
    ['Date', registration.dateApplied ? formatDate(registration.dateApplied) : '']
  ])
  y = pdfCaptionRow(doc, y, flexBounds(PDF_MARGIN, PDF_RIGHT, ROW2_FLEX, 10), [
    ['Last Name', member.lastName],
    ['First Name', member.firstName],
    ['M.I.', member.middleInitial],
    ['Civil Status', member.civilStatus],
    ['Sex', member.sex]
  ])
  y = pdfCaptionRow(doc, y, flexBounds(PDF_MARGIN, PDF_RIGHT, ROW3_FLEX, 10), [
    ['Birthdate', member.birthdate ? formatDate(member.birthdate) : ''],
    ['Age', ageFromBirthdate(member.birthdate)],
    ['Mobile No.', member.mobileNo],
    ['E-mail', member.email]
  ])

  y += 4
  pdfFillLine(doc, y, [['Home Address', member.homeAddress, PDF_RIGHT]])
  y += 15
  pdfFillLine(doc, y, [
    ['Religion', member.religion, PDF_MID - 8],
    ['Educational Attainment', member.educationalAttainment, PDF_RIGHT]
  ])
  y += 15
  pdfFillLine(doc, y, [
    ['Profession', member.profession, PDF_MID - 8],
    ['Occupation', member.occupation, PDF_RIGHT]
  ])
  y += 15
  pdfFillLine(doc, y, [['Interest/s', member.interests, PDF_RIGHT]])
  y += 15
  pdfFillLine(doc, y, [['Other Organization Affiliated', member.otherOrgAffiliated, PDF_RIGHT]])
  y += 15
  pdfFillLine(doc, y, [
    ['Beneficiary', member.beneficiary, PDF_MID - 8],
    ['Contact Number/s', member.beneficiaryContactNo, PDF_RIGHT]
  ])
  y += 20

  // Two-column footer — left: Girl Scout history, right: Council Processing/payment — same
  // .paper-footer-grid split as the on-screen page, not a single full-width table.
  const footLeftRight = PDF_MID - 10
  const footRightX = PDF_MID + 10
  let leftY = y
  let rightY = y

  pdfText(doc, 'HAVE YOU BEEN A GIRL SCOUT?', PDF_MARGIN, leftY, { size: 9, bold: true })
  leftY += 15
  let cbX = PDF_MARGIN
  cbX = pdfCheckboxLabel(doc, cbX, leftY, registration.wasGirlScout, 'Yes')
  pdfCheckboxLabel(doc, cbX, leftY, !registration.wasGirlScout, 'No')
  leftY += 15
  leftY = pdfCaptionRow(doc, leftY, flexBounds(PDF_MARGIN, footLeftRight, [1, 1], 10), [
    ['Region', registration.gsRegion],
    ['Council', registration.gsCouncil]
  ])
  leftY = pdfCaptionRow(doc, leftY, flexBounds(PDF_MARGIN, footLeftRight, [1], 0), [
    [
      'Date Last Registered',
      registration.dateLastRegistered ? formatDate(registration.dateLastRegistered) : ''
    ]
  ])

  rightY += 9
  // "P" not the peso sign — jsPDF's standard fonts have no glyph for ₱ (renders as a stray
  // "±"), same documented workaround districtCommitteeRegistrationExport.ts already uses.
  rightY = pdfRemitRow(
    doc,
    footRightX,
    rightY,
    'Amount:',
    `P ${peso(registration.membershipFeeTotal)}`,
    90
  )
  rightY = pdfRemitRow(doc, footRightX, rightY, 'AR number:', registration.arNumber, 110)
  rightY = pdfRemitRow(
    doc,
    footRightX,
    rightY,
    'Date:',
    registration.arDate ? formatDate(registration.arDate) : '',
    90
  )
  rightY = pdfRemitRow(doc, footRightX, rightY, 'Processed by:', registration.processedByName, 130)

  y = Math.max(leftY, rightY) + 6

  // Full page width, not squeezed into the left footer column — same reasoning as the on-screen
  // page's own comment on this (OavfRegistrationForm.tsx): 7 options at a readable size don't
  // fit a half-width column on one line.
  let px = PDF_MARGIN
  px += pdfText(doc, 'Position:', px, y, { size: 9, bold: true }) + 8
  for (const p of OAVF_POSITIONS) {
    px = pdfCheckboxLabel(doc, px, y, registration.gsPosition === p, p)
  }
  y += 16

  doc.setFont(SERIF, 'italic')
  doc.setFontSize(8)
  const noteLines: string[] = doc.splitTextToSize(FEE_NOTE, PDF_RIGHT - PDF_MARGIN)
  doc.text(noteLines, PDF_MARGIN, y + 10)
  const noteBottom = y + 10 + noteLines.length * 8 * 1.15

  // Drawn last, now that the content's actual final Y is known — the border hugs the content
  // (plus a little breathing room), it doesn't run on down to the bottom of the page.
  drawPdfBorder(doc, Math.min(noteBottom + 14, PDF_PAGE_HEIGHT - PDF_BORDER_INSET))

  return doc
}

export async function exportOavfRegistrationPdf(data: OavfRegistrationExportData) {
  const doc = await buildOavfRegistrationPdfDoc(data)
  savePdf(doc, `${fileBase(data)}.pdf`)
}

// ─── Word ───

function wLogoAndTitle(logo: string | null, data: OavfRegistrationExportData): Table {
  const corner = (label: string, value: string | undefined, align: 'left' | 'right'): Paragraph =>
    new Paragraph({
      alignment: align === 'left' ? AlignmentType.LEFT : AlignmentType.RIGHT,
      children: [
        new TextRun({ text: `${label} `, bold: true, size: 18 }),
        new TextRun({ text: value ?? '', size: 16, underline: value ? undefined : {} })
      ]
    })

  // A borderless 2-column table — left cell holds the trefoil, right cell the title stack —
  // so the logo sits BESIDE "GIRL SCOUTS OF THE PHILIPPINES" like the real form, not centered
  // above it (headerParagraphs' own shared default does the latter).
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { ...W_NO_BORDERS, insideHorizontal: W_NONE, insideVertical: W_NONE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [corner('OAVF No.', data.registration.controlNo, 'left')]
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [corner('Series Year', data.registration.series, 'right')]
          })
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 20, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: logo
                  ? [
                      new ImageRun({
                        type: 'png',
                        data: logo,
                        transformation: { width: 46, height: 48 }
                      })
                    ]
                  : []
              })
            ]
          }),
          new TableCell({
            width: { size: 80, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: 60, after: 0 },
                children: [
                  new TextRun({ text: 'GIRL SCOUTS OF THE PHILIPPINES', bold: true, size: 26 })
                ]
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [new TextRun({ text: 'National Headquarters', size: 18 })]
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [new TextRun({ text: 'Manila', size: 18 })]
              })
            ]
          })
        ]
      })
    ]
  })
}

const W_NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const W_RULE = { style: BorderStyle.SINGLE, size: 4, color: '12122A' }
/** Every side unset (no grid) — paired per-cell/per-paragraph with `W_RULE` only where the real
 *  form prints a blank, matching its own fill-in-the-blank look instead of a ruled spreadsheet
 *  table. */
const W_NO_BORDERS = { top: W_NONE, bottom: W_NONE, left: W_NONE, right: W_NONE }
const W_VALUE_BORDERS = { top: W_NONE, bottom: W_RULE, left: W_NONE, right: W_NONE }

const twips = (pt: number): number => Math.round(pt * 20)
// A4 (docx's own default page size, confirmed against this exact export: 595.3pt wide) minus
// the 31pt left/right margins exportOavfRegistrationDocx's own saveDocx call sets below.
const W_CONTENT_WIDTH = 533

function wLabelCell(text: string, width: number): TableCell {
  return new TableCell({
    width: { size: twips(width), type: WidthType.DXA },
    borders: W_NO_BORDERS,
    children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 16 })] })]
  })
}

function wValueCell(text: string, width: number): TableCell {
  return new TableCell({
    width: { size: twips(width), type: WidthType.DXA },
    borders: W_VALUE_BORDERS,
    children: [new Paragraph({ children: [new TextRun({ text, size: 16 })] })]
  })
}

const INFO_SPLIT_WIDTHS = [85, 155, 130, 163] // label/value/label/value, sums to W_CONTENT_WIDTH
const INFO_FULL_WIDTHS = [165, 368] // label/value, sums to W_CONTENT_WIDTH

/** .paper-info-grid's inline "label, then fill-in blank" row — either one label/value pair
 *  spanning the full row (Home Address, Interest/s, Other Organization Affiliated) or two side
 *  by side (Religion/Educational Attainment, Profession/Occupation, Beneficiary/Contact
 *  Number/s), never a 4-cell row with an empty trailing label/blank. Each row is its own
 *  single-row table with an explicit DXA columnWidths/FIXED layout (districtCommitteeRegistration
 *  Export.ts's own established Word-table pattern) — Word's PERCENTAGE-width autofit doesn't
 *  reliably honor declared cell widths without a matching tblGrid, and was wrapping several
 *  fields that had plenty of room under their own declared share. */
function wInfoRow(left: [string, string], right?: [string, string]): Table {
  const widths = right ? INFO_SPLIT_WIDTHS : INFO_FULL_WIDTHS
  const row = right
    ? new TableRow({
        children: [
          wLabelCell(left[0], widths[0]),
          wValueCell(left[1], widths[1]),
          wLabelCell(right[0], widths[2]),
          wValueCell(right[1], widths[3])
        ]
      })
    : new TableRow({ children: [wLabelCell(left[0], widths[0]), wValueCell(left[1], widths[1])] })
  return new Table({
    width: { size: twips(W_CONTENT_WIDTH), type: WidthType.DXA },
    columnWidths: widths.map(twips),
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [row]
  })
}

function wInfoFieldsTable(data: OavfRegistrationExportData): Table[] {
  const { member } = data
  return [
    wInfoRow(['Home Address', member.homeAddress]),
    wInfoRow(
      ['Religion', member.religion],
      ['Educational Attainment', member.educationalAttainment]
    ),
    wInfoRow(['Profession', member.profession], ['Occupation', member.occupation]),
    wInfoRow(['Interest/s', member.interests]),
    wInfoRow(['Other Organization Affiliated', member.otherOrgAffiliated]),
    wInfoRow(['Beneficiary', member.beneficiary], ['Contact Number/s', member.beneficiaryContactNo])
  ]
}

/** Converts the same CSS-flex-style ratios flexBounds uses into percentages summing to exactly
 *  100 (any rounding drift is absorbed into the last field), for a caption-field table's column
 *  widths. */
function flexPoints(flexes: number[], totalWidth: number): number[] {
  const total = flexes.reduce((a, b) => a + b, 0)
  const pts = flexes.map((f) => Math.round((f / total) * totalWidth))
  pts[pts.length - 1] += totalWidth - pts.reduce((a, b) => a + b, 0)
  return pts
}

/** A single cell of a "blank with caption below" row — the value on its own bottom-ruled line
 *  (the blank), the caption centered beneath it, unruled — mirrors .paper-caption-field/
 *  .paper-caption-field-label's on-screen stacking, unlike wLabelCell/wValueCell's side-by-side
 *  label-then-blank convention used for the info-grid fields instead. */
function wCaptionCell(value: string, caption: string, width: number): TableCell {
  return new TableCell({
    width: { size: twips(width), type: WidthType.DXA },
    borders: W_NO_BORDERS,
    margins: { left: 40, right: 40 },
    children: [
      new Paragraph({
        border: { bottom: W_RULE },
        spacing: { after: 20 },
        children: [new TextRun({ text: value, size: 16 })]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: caption, size: 13 })]
      })
    ]
  })
}

/** `totalWidth` defaults to the full page content width (the top-of-form rows); the footer's
 *  own nested Region/Council and Date Last Registered rows pass FOOT_LEFT_WIDTH instead, since
 *  they live inside the footer table's left column, not the full page. */
function wCaptionFieldTable(
  fields: [caption: string, value: string][],
  flexes: number[],
  totalWidth: number = W_CONTENT_WIDTH
): Table {
  const widths = flexPoints(flexes, totalWidth)
  return new Table({
    width: { size: twips(totalWidth), type: WidthType.DXA },
    columnWidths: widths.map(twips),
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [
      new TableRow({
        children: fields.map(([caption, value], i) => wCaptionCell(value, caption, widths[i]))
      })
    ]
  })
}

/** A checked/unchecked box glyph plus its label, spliced into a Paragraph's own children —
 *  Word has no vector-drawing primitive like jsPDF's rect+line, so a Unicode ballot-box
 *  character stands in for the PDF's hand-drawn checkbox square. */
function wCheckboxRuns(checked: boolean, label: string): TextRun[] {
  return [
    new TextRun({ text: checked ? '☒ ' : '☐ ', size: 16 }),
    new TextRun({ text: `${label}    `, size: 15 })
  ]
}

function wRemitParagraph(label: string, value: string, prefix = ''): Paragraph {
  return new Paragraph({
    spacing: { after: 70 },
    children: [
      new TextRun({ text: `${label} `, bold: true, size: 15 }),
      new TextRun({
        text: `${prefix}${value || '            '}`,
        size: 15,
        underline: {}
      })
    ]
  })
}

const FOOT_LEFT_WIDTH = 256
const FOOT_SPACER_WIDTH = 21
const FOOT_RIGHT_WIDTH = 256 // sums to W_CONTENT_WIDTH (533)

/** The two-column footer — left: Girl Scout history, right: Council Processing/payment — same
 *  .paper-footer-grid split the on-screen page uses, as one borderless table with a thin spacer
 *  cell between the two halves (not a single full-width stack of fields). */
function wFooterSection(data: OavfRegistrationExportData): Table {
  const { registration } = data
  const leftChildren = [
    new Paragraph({
      children: [new TextRun({ text: 'HAVE YOU BEEN A GIRL SCOUT?', bold: true, size: 15 })]
    }),
    new Paragraph({
      spacing: { before: 40, after: 60 },
      children: [
        ...wCheckboxRuns(registration.wasGirlScout, 'Yes'),
        ...wCheckboxRuns(!registration.wasGirlScout, 'No')
      ]
    }),
    wCaptionFieldTable(
      [
        ['Region', registration.gsRegion],
        ['Council', registration.gsCouncil]
      ],
      [1, 1],
      FOOT_LEFT_WIDTH
    ),
    wCaptionFieldTable(
      [
        [
          'Date Last Registered',
          registration.dateLastRegistered ? formatDate(registration.dateLastRegistered) : ''
        ]
      ],
      [1],
      FOOT_LEFT_WIDTH
    )
  ]
  const rightChildren = [
    wRemitParagraph('Amount:', peso(registration.membershipFeeTotal), '₱ '),
    wRemitParagraph('AR number:', registration.arNumber),
    wRemitParagraph('Date:', registration.arDate ? formatDate(registration.arDate) : ''),
    wRemitParagraph('Processed by:', registration.processedByName)
  ]

  return new Table({
    width: { size: twips(W_CONTENT_WIDTH), type: WidthType.DXA },
    columnWidths: [twips(FOOT_LEFT_WIDTH), twips(FOOT_SPACER_WIDTH), twips(FOOT_RIGHT_WIDTH)],
    layout: TableLayoutType.FIXED,
    borders: W_NO_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: twips(FOOT_LEFT_WIDTH), type: WidthType.DXA },
            borders: W_NO_BORDERS,
            children: leftChildren
          }),
          new TableCell({
            width: { size: twips(FOOT_SPACER_WIDTH), type: WidthType.DXA },
            borders: W_NO_BORDERS,
            children: [new Paragraph({})]
          }),
          new TableCell({
            width: { size: twips(FOOT_RIGHT_WIDTH), type: WidthType.DXA },
            borders: W_NO_BORDERS,
            children: rightChildren
          })
        ]
      })
    ]
  })
}

export async function exportOavfRegistrationDocx(data: OavfRegistrationExportData) {
  const { member, registration } = data
  const logo = await getReportLogoDataUrl()
  const children = [
    wLogoAndTitle(logo, data),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 40 },
      children: [new TextRun({ text: 'OTHER ADULT VOLUNTEER', bold: true, size: 22 })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: 'CAREER/PROFESSIONAL WOMAN MEMBER REGISTRATION FORM',
          bold: true,
          size: 22
        })
      ]
    }),
    wCaptionFieldTable(
      [
        ['Council', member.council],
        ['Region', member.region],
        ['Date', registration.dateApplied ? formatDate(registration.dateApplied) : '']
      ],
      ROW1_FLEX
    ),
    wCaptionFieldTable(
      [
        ['Last Name', member.lastName],
        ['First Name', member.firstName],
        ['M.I.', member.middleInitial],
        ['Civil Status', member.civilStatus],
        ['Sex', member.sex]
      ],
      ROW2_FLEX
    ),
    wCaptionFieldTable(
      [
        ['Birthdate', member.birthdate ? formatDate(member.birthdate) : ''],
        ['Age', ageFromBirthdate(member.birthdate)],
        ['Mobile No.', member.mobileNo],
        ['E-mail', member.email]
      ],
      ROW3_FLEX
    ),
    new Paragraph({ spacing: { before: 120 }, children: [] }),
    ...wInfoFieldsTable(data),
    new Paragraph({ spacing: { before: 160 }, children: [] }),
    wFooterSection(data),
    new Paragraph({
      spacing: { before: 160, after: 40 },
      children: [
        new TextRun({ text: 'Position:  ', bold: true, size: 15 }),
        ...OAVF_POSITIONS.flatMap((p) => wCheckboxRuns(registration.gsPosition === p, p))
      ]
    }),
    new Paragraph({
      spacing: { before: 140 },
      children: [new TextRun({ text: FEE_NOTE, italics: true, size: 15 })]
    })
  ]

  // Narrower than Word's own 1in default — this form's rows pack in as many as 5 fields side
  // by side (Last Name/First Name/M.I./Civil Status/Sex), and 1in margins left too little room
  // per field, wrapping several of them. pageBorder: true — the physical OAVF form prints a
  // double-rule frame around the whole page, unlike most of this app's other paper-form exports
  // (see saveDocx's own comment).
  await saveDocx(
    children,
    `${fileBase(data)}.docx`,
    false,
    { top: 620, right: 620, bottom: 620, left: 620 },
    true
  )
}
