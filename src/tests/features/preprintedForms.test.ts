import { describe, expect, it, vi } from 'vitest'
import {
  ACKNOWLEDGMENT_RECEIPT,
  SALES_INVOICE,
  SERVICE_INVOICE,
  acknowledgmentReceiptFills,
  amountWordsForBlank,
  fitText,
  renderPreprintedHtml,
  salesInvoiceFills,
  serviceInvoiceFills,
  type FormFill
} from '@/shared/lib/preprintedForms'
import { printReceipt } from '@/shared/lib/receiptPrint'
import type { ReceiptRecord } from '@/shared/types/receipt.types'
import {
  DEFAULT_FORM_CALIBRATION,
  type FormCalibration,
  type PrinterConfig,
  type SilentPrintRequest
} from '../../shared/printing-types'

vi.mock('@/shared/lib/reportLogo', () => ({ getReportLogoDataUrl: async () => '' }))

function receipt(overrides: Partial<ReceiptRecord> = {}): ReceiptRecord {
  return {
    receiptType: 'acknowledgment_receipt',
    receiptNumber: '1882651',
    date: '2026-11-06T00:00:00.000Z',
    payorName: 'Juan Dela Cruz',
    modeOfPayment: 'cash',
    lines: [],
    cashierName: 'Cashier',
    ...overrides
  }
}

function textsAtY(fills: FormFill[], y: number): string[] {
  return fills.filter((f) => f.slot.y === y && f.text).map((f) => f.text)
}

function printedSpans(html: string): HTMLElement[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(doc.querySelectorAll<HTMLElement>('.fill'))
}

function firstFill(text: string): FormFill {
  return { slot: { x: 50, y: 40, w: 100 }, text }
}

describe('amount in words', () => {
  it('stops short of "PESOS ONLY" since the form prints "Pesos" right after the blank', () => {
    expect(amountWordsForBlank(1500)).toBe('ONE THOUSAND FIVE HUNDRED')
  })

  it('spells real centavos as a fraction', () => {
    expect(amountWordsForBlank(1500.5)).toBe('ONE THOUSAND FIVE HUNDRED & 50/100')
  })

  it('runs a long amount onto the second blank at a word boundary', () => {
    const fills = serviceInvoiceFills(
      receipt({
        receiptType: 'service_invoice',
        lines: [{ label: 'Fee', amount: 864197.46 }]
      })
    )
    const words = amountWordsForBlank(864197.46)
    const first = fills.find((f) => f.slot === SERVICE_INVOICE.wordsFirstLine)?.text ?? ''
    const second = fills.find((f) => f.slot === SERVICE_INVOICE.wordsSecondLine)?.text ?? ''
    expect(second).not.toBe('')
    expect(`${first} ${second}`).toBe(words)
  })
})

describe('fitting a value to its blank', () => {
  it('leaves a short value at the base size', () => {
    expect(fitText('JUAN', 40)).toEqual({ pt: 9, squeeze: 1 })
  })

  it('shrinks the type first', () => {
    const { pt, squeeze } = fitText('JUAN DELA CRUZ JR', 30)
    expect(pt).toBeLessThan(9)
    expect(pt).toBeGreaterThanOrEqual(6.5)
    expect(squeeze).toBe(1)
  })

  it('squeezes sideways instead of ever cutting a long name off', () => {
    const { pt, squeeze } = fitText('BOY SCOUTS AND GIRL SCOUTS OF THE CITY OF VIGAN COUNCIL', 40)
    expect(pt).toBe(6.5)
    expect(squeeze).toBeLessThan(1)
  })
})

describe('Acknowledgment Receipt', () => {
  const { feeRowY, othersRowY, othersLabel, totalRowY, cashMark, checkMark } =
    ACKNOWLEDGMENT_RECEIPT

  it('spaces the amount rows evenly, as the rules on the form are', () => {
    const rows = [...feeRowY, othersRowY]
    const gaps = rows.slice(1).map((y, i) => y - rows[i])
    for (const gap of gaps) expect(Math.abs(gap - 4.98)).toBeLessThan(0.1)
  })

  it('puts each fee on its own pre-printed row and leaves the others empty', () => {
    const fills = acknowledgmentReceiptFills(
      receipt({
        lines: [
          { label: 'Leader', amount: 250.5 },
          { label: 'Girl', amount: 100 }
        ]
      })
    )
    expect(textsAtY(fills, feeRowY[0])).toEqual(['100', '00'])
    expect(textsAtY(fills, feeRowY[1])).toEqual(['250', '50'])
    expect(textsAtY(fills, feeRowY[2])).toEqual([])
    expect(textsAtY(fills, totalRowY)).toEqual(['350', '50'])
  })

  it('keeps an amount outside the fixed rows on the Others row', () => {
    const fills = acknowledgmentReceiptFills(
      receipt({ lines: [{ label: 'Rally Fee', amount: 75 }] })
    )
    expect(textsAtY(fills, othersLabel.y)).toEqual(['Rally Fee'])
    expect(textsAtY(fills, othersRowY)).toEqual(['75', '00'])
  })

  it('adds up several unlisted lines on the Others row so the total still ties', () => {
    const fills = acknowledgmentReceiptFills(
      receipt({
        lines: [
          { label: 'Rally Fee', amount: 75 },
          { label: 'Badge', amount: 25 }
        ]
      })
    )
    expect(textsAtY(fills, othersLabel.y)).toEqual(['Rally Fee, Badge'])
    expect(textsAtY(fills, othersRowY)).toEqual(['100', '00'])
  })

  it('marks only the box for how it was paid', () => {
    const cash = acknowledgmentReceiptFills(receipt({ modeOfPayment: 'cash' }))
    const check = acknowledgmentReceiptFills(receipt({ modeOfPayment: 'check' }))
    expect(textsAtY(cash, cashMark.y)).toEqual(['X'])
    expect(textsAtY(cash, checkMark.y)).toEqual([])
    expect(textsAtY(check, cashMark.y)).toEqual([])
    expect(textsAtY(check, checkMark.y)).toEqual(['X'])
  })
})

describe('Service Invoice', () => {
  const { lineRowY, totalDueY, cashY, checkY } = SERVICE_INVOICE
  const lines = Array.from({ length: 10 }, (_, i) => ({ label: `Line ${i + 1}`, amount: 10 }))

  it('folds lines past the last row into it, so the rows still add up to the total', () => {
    const fills = serviceInvoiceFills(receipt({ receiptType: 'service_invoice', lines }))
    expect(textsAtY(fills, lineRowY[5])).toEqual(['Line 6', '10', '00'])
    expect(textsAtY(fills, lineRowY[6])).toEqual(['+4 MORE', '40', '00'])
    expect(textsAtY(fills, totalDueY)).toEqual(['100', '00'])
  })

  it('shows the amount on the row for how it was paid', () => {
    const fills = serviceInvoiceFills(
      receipt({
        receiptType: 'service_invoice',
        modeOfPayment: 'check',
        lines: [{ label: 'Fee', amount: 50 }]
      })
    )
    expect(textsAtY(fills, cashY)).toEqual([])
    expect(textsAtY(fills, checkY)).toEqual(['50', '00'])
  })

  it('spaces the item rows evenly, as the rules on the form are', () => {
    const gaps = lineRowY.slice(1).map((y, i) => y - lineRowY[i])
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(0.11)
  })

  it('continues that spacing into Total Sales, which sits right below the last row', () => {
    const gap = (lineRowY[6] - lineRowY[0]) / 6
    expect(SERVICE_INVOICE.totalSalesY - lineRowY[6]).toBeCloseTo(gap, 0)
  })
})

describe('Sales Invoice', () => {
  it('folds items past the last row into it and keeps the totals', () => {
    const { itemRowY, discountY, totalDueY } = SALES_INVOICE
    const items = Array.from({ length: 13 }, (_, i) => ({
      name: `Item ${i + 1}`,
      unit: 'pc',
      quantity: 1,
      subtotal: 5
    }))
    const fills = salesInvoiceFills({
      memberName: 'Juan Dela Cruz',
      createdAt: '2026-11-06T00:00:00.000Z',
      items,
      discountAmount: 0,
      totalAmount: 65
    })
    expect(textsAtY(fills, itemRowY[8])).toContain('Item 9')
    expect(textsAtY(fills, itemRowY[9])).toEqual(['+4 MORE ITEMS', '20.00'])
    expect(textsAtY(fills, discountY)).toEqual([])
    expect(textsAtY(fills, totalDueY)).toEqual(['65.00'])
  })

  const sale = {
    memberName: 'Jelyn Arcamo',
    customerAddress: 'Pantay Daya, Vigan City',
    createdAt: '2026-11-06T00:00:00.000Z',
    items: [{ name: 'Rope', unit: 'pc', quantity: 2, unitPrice: 7.77, subtotal: 15.54 }],
    subtotal: 15.54,
    discountAmount: 0,
    totalAmount: 15.54
  }

  it('fills exactly what the cashier writes by hand', () => {
    const printed = salesInvoiceFills(sale)
      .filter((f) => f.text)
      .map((f) => f.text)
    expect(printed).toEqual([
      'Jelyn Arcamo',
      'Nov 6, 2026',
      'Pantay Daya, Vigan City',
      '2',
      'pc',
      'Rope',
      '15.54',
      '15.54'
    ])
  })

  it('never prints the unit price', () => {
    const printed = salesInvoiceFills(sale).map((f) => f.text)
    expect(printed).not.toContain('7.77')
  })

  it('shows a discount when there is one, or the rows would not explain the total', () => {
    const fills = salesInvoiceFills({ ...sale, discountAmount: 5, totalAmount: 10.54 })
    expect(textsAtY(fills, SALES_INVOICE.discountY)).toEqual(['5.00'])
    expect(textsAtY(fills, SALES_INVOICE.totalDueY)).toEqual(['10.54'])
  })
})

describe('placing values on the page', () => {
  const asPhotographed: FormCalibration = DEFAULT_FORM_CALIBRATION.service_invoice

  function leftTop(calibration: FormCalibration): { left: number; top: number } {
    const [span] = printedSpans(
      renderPreprintedHtml('service_invoice', [firstFill('JUAN')], calibration)
    )
    return { left: parseFloat(span.style.left), top: parseFloat(span.style.top) }
  }

  it('moves everything by the calibrated offset', () => {
    const base = leftTop(asPhotographed)
    const nudged = leftTop({ ...asPhotographed, xMm: 2, yMm: -1.5 })
    expect(nudged.left - base.left).toBeCloseTo(2)
    expect(nudged.top - base.top).toBeCloseTo(-1.5)
  })

  it('scales positions with the real page size', () => {
    const base = leftTop(asPhotographed)
    const wider = leftTop({ ...asPhotographed, widthMm: asPhotographed.widthMm * 1.1 })
    expect(wider.left).toBeCloseTo(base.left * 1.1)
    expect(wider.top).toBeCloseTo(base.top)
  })

  it('falls back to the photographed size while a page size field is empty', () => {
    expect(leftTop({ ...asPhotographed, widthMm: 0, heightMm: 0 })).toEqual(leftTop(asPhotographed))
  })

  describe('near the end of what the print head can reach', () => {
    const offset = { ...asPhotographed, xMm: 18 }

    function printedEnd(fill: FormFill): { end: number; text: string | null } {
      const [span] = printedSpans(renderPreprintedHtml('service_invoice', [fill], offset))
      const squeeze = parseFloat(/scaleX\(([\d.]+)\)/.exec(span.style.transform)?.[1] ?? '1')
      return {
        end: parseFloat(span.style.left) + parseFloat(span.style.width) * squeeze,
        text: span.textContent
      }
    }

    it('fits a long value inside it instead of losing the end', () => {
      const address =
        'BARANGAY SAN JOSE, MUNICIPALITY OF SANTA CATALINA, ILOCOS SUR PHILIPPINES 2701'
      const { end, text } = printedEnd({ slot: SERVICE_INVOICE.address, text: address })
      expect(end).toBeLessThanOrEqual(206.05)
      expect(text).toBe(address)
    })

    it('fits a full TIN at the far right of the sheet', () => {
      const { end } = printedEnd({ slot: SERVICE_INVOICE.tin, text: '000-768-350-00041' })
      expect(end).toBeLessThanOrEqual(206.05)
    })

    it('leaves a value alone when it already fits', () => {
      const [span] = printedSpans(
        renderPreprintedHtml(
          'service_invoice',
          [{ slot: SERVICE_INVOICE.figure, text: '30.00' }],
          offset
        )
      )
      expect(span.style.fontSize).toBe('9pt')
      expect(span.style.transform).toBe('')
    })
  })

  it('prints no element at all for a blank with no value', () => {
    const html = renderPreprintedHtml('service_invoice', [firstFill('')], asPhotographed)
    expect(printedSpans(html)).toHaveLength(0)
  })

  it('escapes markup in a free-text value', () => {
    const html = renderPreprintedHtml('service_invoice', [firstFill('A & B <Co>')], asPhotographed)
    expect(printedSpans(html)[0].textContent).toBe('A & B <Co>')
  })

  it('leaves the paper size to the driver, which only knows Letter and A4', () => {
    const html = renderPreprintedHtml('sales_invoice', [], DEFAULT_FORM_CALIBRATION.sales_invoice)
    expect(html).toContain('@page { margin: 0; }')
    expect(html).not.toMatch(/@page[^}]*size/)
  })
})

describe('sending a receipt to the printer', () => {
  const silentPrint = vi.fn()
  const config = (preprintedReceipts: boolean): PrinterConfig => ({
    deviceName: 'EPSON LX-310',
    autoPrintReceipt: false,
    preprintedReceipts,
    formCalibration: DEFAULT_FORM_CALIBRATION
  })

  async function printedWith(
    preprintedReceipts: boolean,
    label = 'Girl'
  ): Promise<SilentPrintRequest> {
    Object.assign(window.api, {
      printer: { getConfig: async () => config(preprintedReceipts), silentPrint }
    })
    silentPrint.mockReset()
    silentPrint.mockResolvedValue({ ok: true })
    await printReceipt(receipt({ lines: [{ label, amount: 60 }] }), 'EPSON LX-310')
    return silentPrint.mock.calls[0][0]
  }

  it.each([true, false])(
    'reprints a receipt saved under the old ICCG name as CGS (pre-printed: %s)',
    async (preprintedReceipts) => {
      const { html } = await printedWith(preprintedReceipts, 'ICCG Adults: 12')
      expect(html).toContain('CGS Adults: 12')
      expect(html).not.toContain('ICCG')
    }
  )

  it('prints only the details on a real receipt, none of its design', async () => {
    const { html } = await printedWith(true)
    expect(html).toContain('Juan Dela Cruz')
    expect(html).toContain('SIXTY')
    expect(html).not.toContain('GIRL SCOUTS')
    expect(html).not.toContain('Registration Fee')
    expect(html).not.toContain('Cashier / Authorized')
  })

  it('never takes a second page, which is what split the design across the receipt', async () => {
    const { html } = await printedWith(true)
    expect(html).not.toMatch(/@page[^}]*size/)
    expect(html).not.toMatch(/<table/)
  })

  it('asks the driver for its finest quality, not its 120x72 default', async () => {
    const { dpi } = await printedWith(true)
    expect(dpi).toEqual({ horizontal: 240, vertical: 144 })
  })

  it('prints the full design only when the switch is turned off for plain paper', async () => {
    const { html, dpi } = await printedWith(false)
    expect(html).toContain('GIRL SCOUTS')
    expect(html).toContain('Registration Fee')
    expect(dpi).toBeUndefined()
  })

  it('uses regular weight, since bold letters fill in under a 9-pin head', async () => {
    const { html } = await printedWith(true)
    expect(html).not.toMatch(/font-weight:\s*(bold|[6-9]00)/)
  })
})
