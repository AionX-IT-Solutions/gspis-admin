import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  AlignmentType,
  WidthType,
  BorderStyle,
  VerticalAlign,
  PageOrientation,
  LineRuleType,
  PageBreak,
  PageBorderDisplay,
  PageBorderZOrder
} from 'docx'
import { isNegativeAmountText, NEGATIVE_AMOUNT_HEX } from './negativeAmount'
import { getReportLogoDataUrl } from './reportLogo'

export interface DocxHeaderLine {
  text: string
  bold?: boolean
  size?: number
  /** Overrides this one line's own `after` spacing (twips) instead of the shared tight default
   *  — e.g. Troop Registration's own Region/Council lines sit a touch closer under "TROOP
   *  REGISTRATION FORM" than every other letterhead's title-to-subtitle gap, tightened by
   *  shrinking the TITLE line's own `after` rather than the (already 0, can't go lower)
   *  `before` on the line underneath it. Every other caller's uniform spacing stays untouched
   *  since this defaults to the same 40 twips. */
  spacingAfter?: number
}

export interface DocxHeaderParagraphsOptions {
  /** Set false to skip the trefoil logo entirely — some real paper forms (e.g. the Troop
   *  Registration Form) print no logo at all, unlike most of the others. Defaults to true. */
  logo?: boolean
}

export async function headerParagraphs(
  lines: DocxHeaderLine[],
  options: DocxHeaderParagraphsOptions = {}
): Promise<Paragraph[]> {
  const logo = options.logo === false ? null : await getReportLogoDataUrl()
  // Every value here is explicit (before/after/line) rather than left to fall back to a
  // style default — Word substitutes its own built-in "Normal" style defaults (commonly
  // ~8pt space-after plus 1.08-1.15 line spacing) for anything not set on the paragraph
  // itself, which stacked across 5-6 short letterhead lines reads as noticeably loose
  // spacing even though `after` alone was already set tight.
  const tightSpacing = { before: 0, after: 40, line: 240, lineRule: LineRuleType.AUTO } as const
  const logoParagraph = logo
    ? [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { ...tightSpacing, after: 80 },
          children: [
            new ImageRun({ type: 'png', data: logo, transformation: { width: 60, height: 60 } })
          ]
        })
      ]
    : []

  return [
    ...logoParagraph,
    ...lines.map(
      (line) =>
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing:
            line.spacingAfter != null
              ? { ...tightSpacing, after: line.spacingAfter }
              : tightSpacing,
          children: [new TextRun({ text: line.text, bold: line.bold, size: line.size ?? 20 })]
        })
    )
  ]
}

const noBorders = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
}

function cell(
  text: string,
  opts?: {
    bold?: boolean
    color?: string
    align?: (typeof AlignmentType)[keyof typeof AlignmentType]
    doubleRuleBottom?: boolean
    /** Prints at 7pt instead of the table's normal 8pt — e.g. Troop Registration's own
     *  row-number column, matching the on-screen replica's own smaller row-number text. */
    small?: boolean
    /** Same as plainCell's own widthPct — without it, autofit splits columns close to evenly,
     *  leaving a narrow column (e.g. a row-number column) as wide as a blank column. */
    widthPct?: number
  }
): TableCell {
  return new TableCell({
    width: opts?.widthPct != null ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    borders: opts?.doubleRuleBottom
      ? { bottom: { style: BorderStyle.DOUBLE, size: 6, color: '12122A' } }
      : undefined,
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.LEFT,
        children: [
          new TextRun({ text, bold: opts?.bold, color: opts?.color, size: opts?.small ? 14 : 16 })
        ]
      })
    ]
  })
}

export interface DocxGroupHeaderCell {
  label: string
  span: number
}

function headerCell(text: string, columnSpan?: number, widthPct?: number): TableCell {
  // Bold dark-navy text on a plain white cell, matching addTable's now-degreened PDF header
  // style (shared/lib/pdfExport.ts) exactly — no fill color, relying on the table's own grid
  // lines the way every real GSP paper form's own tables are plain black-on-white.
  return new TableCell({
    columnSpan,
    width: widthPct != null ? { size: widthPct, type: WidthType.PERCENTAGE } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text, bold: true, color: '12122A', size: 16 })]
      })
    ]
  })
}

/** A table cell's text colour: red when the cell is a negative amount (see negativeAmount.ts). */
function negativeColor(text: string): string | undefined {
  return isNegativeAmountText(text) ? NEGATIVE_AMOUNT_HEX : undefined
}

export function buildTable(
  head: string[],
  rows: (string | number)[][],
  footRow?: (string | number | null)[],
  groupHeader?: DocxGroupHeaderCell[],
  /** Row indices (0-based, matching `rows`) to render bold — for reports that bold
   *  running subtotal/heading lines mixed into the body instead of a trailing `footRow`
   *  (e.g. SCRD's narrative statement layout). */
  boldRowIndexes?: number[],
  /** Column indices (0-based) whose body cells print smaller than the table's normal 8pt —
   *  see `cell`'s own `small` option. */
  smallColumns?: number[],
  /** Explicit column widths as a percentage of the table, by column index (0-based) — without
   *  this, autofit splits columns close to evenly, leaving a narrow column (e.g. Troop
   *  Registration's row-number column) as wide as a blank column. Columns left out keep their
   *  own autofit width. */
  columnWidthsPct?: Record<number, number>,
  /** Explicit body-cell alignment by column index (0-based) — `cell`'s own default is LEFT, so
   *  a narrow numeric column (e.g. Troop Registration's row-number column) needs this to center
   *  its digit instead of sitting flush against the cell's left edge. */
  columnAlign?: Record<number, (typeof AlignmentType)[keyof typeof AlignmentType]>
): Table {
  const boldRows = boldRowIndexes ? new Set(boldRowIndexes) : null
  const smallCols = smallColumns ? new Set(smallColumns) : null
  const groupHeaderRow = groupHeader
    ? new TableRow({
        tableHeader: true,
        children: groupHeader.map((g) => headerCell(g.label, g.span > 1 ? g.span : undefined))
      })
    : null

  const headerRow =
    head.length > 0
      ? new TableRow({
          tableHeader: true,
          children: head.map((h, colIndex) => headerCell(h, undefined, columnWidthsPct?.[colIndex]))
        })
      : null

  const bodyRows = rows.map(
    (row, i) =>
      new TableRow({
        children: row.map((value, colIndex) =>
          cell(String(value), {
            bold: boldRows?.has(i),
            color: negativeColor(String(value)),
            small: smallCols?.has(colIndex),
            widthPct: columnWidthsPct?.[colIndex],
            align: columnAlign?.[colIndex]
          })
        )
      })
  )

  const rowsAll = [
    ...(groupHeaderRow ? [groupHeaderRow] : []),
    ...(headerRow ? [headerRow] : []),
    ...bodyRows
  ]
  if (footRow) {
    rowsAll.push(
      new TableRow({
        children: footRow.map((value, colIndex) =>
          cell(value === null ? '' : String(value), {
            bold: true,
            color: value === null ? undefined : negativeColor(String(value)),
            doubleRuleBottom: true,
            align: columnAlign?.[colIndex]
          })
        )
      })
    )
  }

  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: rowsAll })
}

export interface DocxSignatoryColumn {
  label: string
  name: string
  role: string
}

export interface SignatoryTableOptions {
  /** Centers the bold NAME row and the role row under each column instead of left-aligning
   *  them — opt-in (default false, every other caller's existing left-aligned look stays
   *  untouched) since only Troop Registration's on-screen paper-form replica centers these
   *  (see .paper-sig-name/.paper-sig-role in globals.css). The label row is never centered
   *  either way — matches .paper-sig-label, which has no such override. */
  center?: boolean
}

export function signatoryTable(
  columns: DocxSignatoryColumn[],
  options: SignatoryTableOptions = {}
): Table {
  const align = options.center ? AlignmentType.CENTER : undefined
  const blankCell = () =>
    new TableCell({ borders: noBorders, children: [new Paragraph({ text: '' })] })
  const textCell = (
    text: string,
    bold = false,
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]
  ) =>
    new TableCell({
      borders: noBorders,
      children: [new Paragraph({ alignment, children: [new TextRun({ text, bold, size: 18 })] })]
    })

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    rows: [
      new TableRow({ children: columns.map((c) => textCell(c.label)) }),
      new TableRow({ children: columns.map(() => blankCell()) }),
      new TableRow({ children: columns.map((c) => textCell(c.name, true, align)) }),
      new TableRow({ children: columns.map((c) => textCell(c.role, false, align)) })
    ]
  })
}

/** A borderless single-row, two-cell line — left text flush left, right text flush right —
 *  for header details that sit at opposite corners of the page rather than centered (e.g. a
 *  form's "No./Series" control-number block on the left and "(Regional Copy)" designation on
 *  the right). */
export function headerLineSplit(leftText: string, rightText: string): Table {
  const lineCell = (text: string, align: (typeof AlignmentType)[keyof typeof AlignmentType]) =>
    new TableCell({
      borders: noBorders,
      children: [new Paragraph({ alignment: align, children: [new TextRun({ text, size: 16 })] })]
    })
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    rows: [
      new TableRow({
        children: [lineCell(leftText, AlignmentType.LEFT), lineCell(rightText, AlignmentType.RIGHT)]
      })
    ]
  })
}

export function spacer(): Paragraph {
  return new Paragraph({ text: '', spacing: { after: 120 } })
}

/** Forces whatever comes next onto a fresh physical page — e.g. a multi-page paper-form
 *  replica (Membership Reports' Daily Cash Collection Report) where each chunk of rows is a
 *  complete standalone sheet (own header, own Totals, own signature block), same as a real
 *  booklet's own page break between sheets, rather than letting Word's normal text flow decide
 *  where the next sheet happens to start. */
export function pageBreak(): Paragraph {
  return new Paragraph({ children: [new PageBreak()] })
}

export interface DocxPlainCellOptions {
  bold?: boolean
  align?: (typeof AlignmentType)[keyof typeof AlignmentType]
  columnSpan?: number
  /** Same grand-total double-rule as `cell`'s own doubleRuleBottom — for a plain (borderless)
   *  section's own final amount, e.g. Troop Registration's Troop Fee, which otherwise has no
   *  cell borders at all. */
  doubleRuleBottom?: boolean
  /** A plain single underline instead of no border — e.g. Troop Registration's Submitted
   *  By/Noted By name and date blanks, matching the on-screen replica's own fill-in-the-blank
   *  underline convention (.paper-sig-name/.paper-sig-date-input). */
  singleRuleBottom?: boolean
  /** Explicit cell width as a percentage of the table — without this, a 2-cell row like
   *  Troop Registration's Troop Fee (long label, short amount) would otherwise split ~50/50
   *  and stretch the amount's own underline/double-rule far past the amount itself. */
  widthPct?: number
}

/** A borderless table cell — for a form section the real paper original prints as free-flowing
 *  label/value fields rather than a ruled grid (e.g. Troop Registration's Council Action
 *  Remittance/Troop No. box), reusing a table only for column alignment, not visible borders. */
export function plainCell(text: string, opts: DocxPlainCellOptions = {}): TableCell {
  return new TableCell({
    columnSpan: opts.columnSpan,
    width: opts.widthPct != null ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    borders: opts.doubleRuleBottom
      ? { bottom: { style: BorderStyle.DOUBLE, size: 6, color: '12122A' } }
      : opts.singleRuleBottom
        ? { bottom: { style: BorderStyle.SINGLE, size: 4, color: '12122A' } }
        : noBorders,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 30, bottom: 30, left: 60, right: 60 },
    children: [
      new Paragraph({
        alignment: opts.align ?? AlignmentType.LEFT,
        children: [new TextRun({ text, bold: opts.bold, size: 16 })]
      })
    ]
  })
}

/** A table built entirely from `plainCell`s — the free-flowing-fields counterpart to
 *  `buildTable`'s ruled grid. */
export function plainTable(rows: TableCell[][]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    rows: rows.map((cells) => new TableRow({ children: cells }))
  })
}

/** Wraps two blocks of content side by side as a borderless two-column table — for forms whose
 *  real paper original has two side-by-side boxes at the same vertical position (e.g. Troop
 *  Registration's Council Action Remittance box on the left and Troop No./Cards Issued box on
 *  the right), matching the equivalent PDF/mobile-HTML two-column layout exactly instead of
 *  stacking the two boxes one after another. */
export function twoColumnLayout(left: (Paragraph | Table)[], right: (Paragraph | Table)[]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            margins: { right: 200 },
            children: left
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: right
          })
        ]
      })
    ]
  })
}

/** Same two-side-by-side-boxes shape as twoColumnLayout, but each column is split into a `top`
 *  part and a `tail` part that sits below it — for the real paper form's own bottom section,
 *  where a right column with more content above (e.g. Troop No./Cards Issued/Troop Fee) can
 *  push its OWN tail (Processed/Approved By) well past where a shorter left column's tail
 *  (ROR/DCCR + Date of Deposit/Branch Code) already ended. Putting both tails in their own
 *  table row lets Word size that row to whichever tail is taller and bottom-align both cells'
 *  content within it — so the two tails end on the same line — without this code having to
 *  estimate either tail's rendered height itself (which Word's own text layout, not this
 *  code, actually controls). Matches the on-screen paper-form replica's own margin-top: auto
 *  behavior (see .paper-footer-grid-remit in globals.css) and the PDF export's own
 *  stackedSignatoryHeight-based padding — same intent, three different rendering engines. */
export function twoColumnFooterLayout(
  topLeft: (Paragraph | Table)[],
  tailLeft: (Paragraph | Table)[],
  topRight: (Paragraph | Table)[],
  tailRight: (Paragraph | Table)[]
): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: noBorders,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            margins: { right: 200 },
            children: topLeft
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            children: topRight
          })
        ]
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            margins: { right: 200 },
            verticalAlign: VerticalAlign.BOTTOM,
            children: tailLeft
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: noBorders,
            verticalAlign: VerticalAlign.BOTTOM,
            children: tailRight
          })
        ]
      })
    ]
  })
}

/** A single "label / Date blank" line followed by a blank signature line, bold name, and role —
 *  the Word equivalent of admin's PDF drawStackedSignatory/mobile's stacked signatory markup,
 *  for the real form's Processed By/Approved By pair, which sit one under the other in the
 *  right-hand column instead of side by side like every other module's approval signatures.
 *  Same opt-in centering as SignatoryTableOptions — see its doc comment. */
export function stackedSignatory(
  column: DocxSignatoryColumn,
  options: SignatoryTableOptions = {}
): (Paragraph | Table)[] {
  const align = options.center ? AlignmentType.CENTER : undefined
  return [
    plainTable([
      [plainCell(column.label, { bold: true }), plainCell('Date', { align: AlignmentType.RIGHT })]
    ]),
    new Paragraph({ text: '', spacing: { before: 200, after: 40 } }),
    new Paragraph({
      alignment: align,
      children: [new TextRun({ text: column.name, bold: true, size: 18 })]
    }),
    new Paragraph({ alignment: align, children: [new TextRun({ text: column.role, size: 16 })] })
  ]
}

export async function saveDocx(
  children: (Paragraph | Table)[],
  filename: string,
  landscape = false,
  /** Page margins in twips — Word's own 1in default when omitted. For a form too wide for that
   *  (e.g. Membership Reports' 25-column Daily Cash Collection Report). */
  margins?: { top: number; right: number; bottom: number; left: number },
  /** A double-rule border framing the whole printed page — most of this app's paper forms have
   *  none (their own physical originals don't), so this defaults off; OAVF/Career Woman's own
   *  form does print one. Word's own DOUBLE border style draws the two rules as a single
   *  fixed-weight pair rather than letting the outer/inner weight be set independently (unlike
   *  the PDF export's own hand-drawn double rect, which can go thicker-outer/thinner-inner). */
  pageBorder = false
): Promise<void> {
  const doc = new Document({
    sections: [
      {
        properties:
          landscape || margins || pageBorder
            ? {
                page: {
                  ...(landscape ? { size: { orientation: PageOrientation.LANDSCAPE } } : {}),
                  ...(margins ? { margin: margins } : {}),
                  ...(pageBorder
                    ? {
                        borders: {
                          pageBorders: {
                            display: PageBorderDisplay.ALL_PAGES,
                            zOrder: PageBorderZOrder.FRONT
                          },
                          pageBorderTop: { style: BorderStyle.DOUBLE, size: 12, color: '12122A' },
                          pageBorderRight: { style: BorderStyle.DOUBLE, size: 12, color: '12122A' },
                          pageBorderBottom: {
                            style: BorderStyle.DOUBLE,
                            size: 12,
                            color: '12122A'
                          },
                          pageBorderLeft: { style: BorderStyle.DOUBLE, size: 12, color: '12122A' }
                        }
                      }
                    : {})
                }
              }
            : undefined,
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
