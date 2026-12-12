import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useVouchers } from '@/features/vouchers/hooks/useVouchers'
import { useExpenseSummaryStore } from '@/features/expenseSummary/store/expenseSummary.store'
import type { Voucher } from '@/features/vouchers/types/vouchers.types'
import * as summaryExport from '@/features/expenseSummary/lib/expenseSummaryExport'
import * as voucherExport from '@/features/vouchers/lib/voucherExcelExport'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))
vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn()
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/app/hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))
vi.mock('@/shared/hooks/usePrinterDeviceName', () => ({ usePrinterDeviceName: () => null }))
vi.mock('@/features/expenseSummary/lib/expenseSummaryExport', () => ({
  buildExpenseSummaryPdfDoc: vi.fn(async () => ({})),
  exportExpenseSummaryExcel: vi.fn(),
  exportExpenseSummaryPdf: vi.fn(),
  exportExpenseSummaryDocx: vi.fn()
}))
vi.mock('@/features/vouchers/lib/voucherExcelExport', () => ({
  exportDisbursementVoucher: vi.fn(),
  exportDisbursementVoucherPdf: vi.fn(),
  exportDisbursementVoucherDocx: vi.fn(),
  buildDisbursementVoucherPdfDoc: vi.fn(async () => ({})),
  exportJournalVoucher: vi.fn(),
  exportJournalVoucherPdf: vi.fn(),
  exportJournalVoucherDocx: vi.fn(),
  buildJournalVoucherPdfDoc: vi.fn(async () => ({}))
}))
vi.mock('@/shared/hooks/useDocumentPreview', () => ({
  useDocumentPreview: () => ({
    open: false,
    url: null,
    openPreview: vi.fn(),
    closePreview: vi.fn()
  })
}))

const base = {
  voucherNumber: '2026 - 12 - 203861',
  voucherType: 'check_voucher',
  status: 'pending',
  accountLines: [],
  amount: 2,
  payee: 'Custodian',
  particulars: ''
}
const pettyCash = { ...base, id: 'pcv', pettyCash: true } as Voucher
const plainCheck = { ...base, id: 'dv' } as Voucher
const items = [
  {
    id: 'i1',
    date: '2026-12-12',
    pcvNumber: '212797',
    particulars: 'Bondpaper',
    orNumber: '1',
    category: 'Office Supplies',
    amount: 2
  }
]

describe('Petty Cash voucher View/Export', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useExpenseSummaryStore.setState({
      summaries: [{ id: 'pcv', voucherId: 'pcv', budgetCategory: '', items, updatedAt: '' }],
      hydrated: true
    })
  })

  it('prints the Petty Cash Fund Expenses, not the Disbursement Voucher', async () => {
    const { result } = renderHook(() => useVouchers())
    await act(() => result.current.handleView(pettyCash))
    act(() => result.current.handleExportExcel(pettyCash))
    act(() => result.current.handleExportPdf(pettyCash))
    act(() => result.current.handleExportWord(pettyCash))
    expect(summaryExport.buildExpenseSummaryPdfDoc).toHaveBeenCalledWith(pettyCash, items)
    expect(summaryExport.exportExpenseSummaryExcel).toHaveBeenCalledWith(pettyCash, items)
    expect(summaryExport.exportExpenseSummaryPdf).toHaveBeenCalledWith(pettyCash, items)
    expect(summaryExport.exportExpenseSummaryDocx).toHaveBeenCalledWith(pettyCash, items)
    expect(voucherExport.buildDisbursementVoucherPdfDoc).not.toHaveBeenCalled()
    expect(voucherExport.exportDisbursementVoucher).not.toHaveBeenCalled()
  })

  it('still prints a plain Check Voucher as a Disbursement Voucher', async () => {
    const { result } = renderHook(() => useVouchers())
    await act(() => result.current.handleView(plainCheck))
    act(() => result.current.handleExportExcel(plainCheck))
    expect(voucherExport.buildDisbursementVoucherPdfDoc).toHaveBeenCalledWith(plainCheck)
    expect(voucherExport.exportDisbursementVoucher).toHaveBeenCalledWith(plainCheck)
    expect(summaryExport.exportExpenseSummaryExcel).not.toHaveBeenCalled()
  })
})
