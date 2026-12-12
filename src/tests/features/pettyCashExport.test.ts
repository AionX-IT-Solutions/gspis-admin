import { describe, expect, it, vi } from 'vitest'
import ExcelJS from 'exceljs'
import { exportPettyCashExcel } from '@/features/expenseSummary/lib/pettyCashExport'
import type { Voucher } from '@/features/vouchers/types/vouchers.types'
import type { ExpenseSummaryItem } from '@/features/expenseSummary/types/expenseSummary.types'

const voucher = {
  id: 'v1',
  voucherNumber: '2026 - 12 - 203860',
  voucherType: 'check_voucher',
  pettyCash: true
} as Voucher

const row = (
  date: string,
  pcvNumber: string,
  particulars: string,
  category: string,
  amount: number
): ExpenseSummaryItem => ({
  id: `${pcvNumber}-${particulars}`,
  date,
  pcvNumber,
  particulars,
  orNumber: '',
  category,
  amount
})

async function exportSheet(items: ExpenseSummaryItem[]) {
  let captured: Blob | null = null
  URL.createObjectURL = vi.fn((b: Blob) => {
    captured = b
    return 'blob:x'
  }) as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  await exportPettyCashExcel(voucher, items)
  await vi.waitFor(() => expect(captured).not.toBeNull())
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await (captured as unknown as Blob).arrayBuffer())
  return wb.worksheets[0]
}

// The Council's Petty Cash Fund Expenses sheet, as sent: letterhead, boxed title, the four
// fixed columns then the Council's four category columns in their order (always, even an
// empty one), ₱ only on each column's first figure, Subtotal and TOTAL rows, and no
// signature block.
describe('Petty Cash Fund Expenses Excel', () => {
  it('follows the Council sheet layout', async () => {
    const ws = await exportSheet([
      row('2026-11-17', '212789', 'Notarial Fee', 'Miscellaneous', 100),
      row('2026-11-18', '212790', 'Bondpaper', 'Office Supplies', 475),
      row('2026-11-18', '212790', 'Folders', 'Office Supplies', 25),
      row('2026-12-01', '212793', 'Tricycle Fare', 'Transportation', 50)
    ])
    expect(ws.name).toBe('203860')
    expect([2, 3, 4, 5].map((r) => ws.getCell(r, 1).value)).toEqual([
      'GIRL SCOUTS OF THE PHILIPPINES',
      'ILOCOS SUR COUNCIL',
      'Vigan City',
      'PETTY CASH FUND EXPENSES'
    ])
    expect((ws.getRow(6).values as unknown[]).slice(1)).toEqual([
      'DATE',
      'PCV NO.',
      'PARTICULARS',
      'OR NO.',
      'Maintenance - Linens',
      'Transportation',
      'Office Supplies',
      'Miscellaneous'
    ])
    // Same day / same PCV written once.
    expect([7, 8, 9].map((r) => ws.getCell(r, 2).value)).toEqual(['212789', '212790', ''])
    expect(ws.getCell(9, 1).value).toBeNull()
    // ₱ on the first figure of a column only.
    expect(ws.getCell(8, 7).numFmt).toContain('"₱"')
    expect(ws.getCell(9, 7).numFmt).not.toContain('₱')
    expect(ws.getCell(11, 4).value).toBe('Subtotal')
    expect(ws.getCell(11, 7).value).toMatchObject({ result: 500 })
    // Maintenance - Linens has nothing this time but is printed anyway.
    expect(ws.getCell(11, 5).value).toMatchObject({ formula: 'SUM(E7:E10)' })
    expect(ws.getCell(12, 4).value).toBe('TOTAL')
    expect(ws.getCell(12, 5).value).toMatchObject({ result: 650 })
    expect(ws.getCell(12, 5).border?.bottom?.style).toBe('double')
    // Nothing after the TOTAL row — the Council's sheet has no signatories.
    expect(ws.rowCount).toBe(12)
  })
})
