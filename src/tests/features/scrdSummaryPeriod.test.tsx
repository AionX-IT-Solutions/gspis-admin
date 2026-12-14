import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, renderHook, screen } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } })
}))
vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(async () => []),
  reportHydrateFailure: vi.fn(),
  stripUndefined: <T,>(d: T) => d
}))
vi.mock('@/shared/lib/storageSync', () => ({
  uploadFile: vi.fn(),
  deleteFile: vi.fn(),
  downloadFile: vi.fn()
}))
vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))
vi.mock('@/shared/lib/firebase', () => ({ auth: {}, db: {} }))
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))
vi.mock('@/shared/hooks/useSkeletonLoading', () => ({ useSkeletonLoading: () => false }))

import { useDailyCollectionsStore } from '@/features/accounting/store/dailyCollections.store'
import type { DailyCollectionReport } from '@/features/accounting/types/dailyCollection.types'
import { usePOSStore } from '@/features/pos/store/pos.store'
import type { Sale } from '@/features/pos/types/pos.types'
import { useBankBalances } from '@/features/scrd/hooks/useBankBalances'
import { useScrdComputations } from '@/features/scrd/hooks/useScrdComputations'
import { summaryPeriodLine } from '@/features/scrd/lib/scrdExcelExport'
import { SCRD } from '@/features/scrd/pages/SCRD'
import { useBanksStore } from '@/features/scrd/store/banks.store'
import type { Bank } from '@/features/scrd/types/bank.types'
import { useVouchersStore } from '@/features/vouchers/store/vouchers.store'
import type { Voucher } from '@/features/vouchers/types/vouchers.types'

// The SCRD Summary follows the page's From/To, so a past month can be reviewed: its Beginning
// Balance is the banks' opening balances carried forward through everything before From, and its
// receipts, disbursements and categories are only what falls inside the period. The Dashboard's
// bank total (useBankBalances) stays all-time.

const bank = (id: string, name: string, openingBalance: number): Bank => ({
  id,
  name,
  openingBalance,
  currentBalance: 0,
  isActive: true,
  createdAt: '',
  updatedAt: ''
})

const sale = (id: string, createdAt: string, totalAmount: number): Sale => ({
  id,
  saleNumber: id,
  cashierName: 'Cashier',
  items: [],
  discountAmount: 0,
  subtotal: totalAmount,
  totalAmount,
  paymentMethod: 'cash',
  createdAt
})

const checkVoucher = (
  id: string,
  date: string,
  amount: number,
  account: string,
  bankAccountRef: string
): Voucher =>
  ({
    id,
    voucherNumber: id,
    voucherType: 'check_voucher',
    status: 'approved',
    date,
    payee: 'Payee',
    particulars: account,
    amount,
    bankAccountRef,
    accountLines: [{ account, debit: amount, credit: 0 }]
  }) as unknown as Voucher

const depositReport: DailyCollectionReport = {
  id: 'dc-nov',
  date: '2026-11-12',
  beginningBalance: 0,
  manualReceipts: [],
  deposits: [{ id: 'd1', bankId: 'pnb', bankName: 'PNB', saNo: '', purpose: '', amount: 100 }],
  preparedBy: '',
  attachments: [],
  createdAt: '',
  updatedAt: ''
}

const NOVEMBER = { dateFrom: '2026-11-01', dateTo: '2026-11-30' }

beforeEach(() => {
  // Openings: Cash on Hand 1,000 + PNB 5,000. October: sale 100 in, voucher 30 out of PNB.
  // November: sale 200 in, voucher 70 + restock 40 out of Cash on Hand, 100 deposited into PNB.
  // December: sale 50 in.
  useBanksStore.setState({ banks: [bank('coh', 'Cash on Hand', 1000), bank('pnb', 'PNB', 5000)] })
  usePOSStore.setState({
    sales: [
      sale('s-oct', '2026-10-20T02:00:00.000Z', 100),
      sale('s-nov', '2026-11-10T02:00:00.000Z', 200),
      sale('s-dec', '2026-12-01T02:00:00.000Z', 50)
    ],
    purchases: [
      { id: 'p-nov', productId: 'x', quantity: 1, unitCost: 40, amount: 40, date: '2026-11-05' }
    ],
    receivedPurchaseOrders: []
  })
  useVouchersStore.setState({
    vouchers: [
      checkVoucher('v-oct', '2026-10-25', 30, 'Office Supplies', 'PNB'),
      checkVoucher('v-nov', '2026-11-15', 70, 'Utilities', 'Cash on Hand')
    ]
  })
  useDailyCollectionsStore.setState({ reports: [depositReport] })
})

describe('SCRD Summary for a period', () => {
  it('carries the opening balances forward to the start of the period', () => {
    const { result } = renderHook(() => useScrdComputations(NOVEMBER))
    expect(result.current.beginningBalance).toBeCloseTo(6070)
    expect(result.current.receiptTotal).toBeCloseTo(200)
    expect(result.current.nesSalesTotal).toBeCloseTo(200)
    expect(result.current.disbursementTotal).toBeCloseTo(110)
    expect(result.current.nesPurchasesTotal).toBeCloseTo(40)
    expect(result.current.endingBalance).toBeCloseTo(6160)
  })

  it('lists only the period’s disbursement categories', () => {
    const { result } = renderHook(() => useScrdComputations(NOVEMBER))
    expect(result.current.generalDisbursementCategories).toEqual([
      { category: 'Utilities', amount: 70 }
    ])
  })

  it('splits each account into its balance at From, the period’s movements, and its balance at To', () => {
    const { result } = renderHook(() => useScrdComputations(NOVEMBER))
    expect(
      result.current.bankAccountBalances.map(
        ({ account, opening, receipts, disbursements, closing }) => ({
          account,
          opening,
          receipts,
          disbursements,
          closing
        })
      )
    ).toEqual([
      { account: 'Cash on Hand', opening: 1100, receipts: 200, disbursements: 210, closing: 1090 },
      { account: 'PNB', opening: 4970, receipts: 100, disbursements: 0, closing: 5070 }
    ])
  })

  it('names a whole month by its month and any other range by its dates', () => {
    const month = renderHook(() => useScrdComputations(NOVEMBER)).result.current
    expect(month.monthLabel).toBe('November 2026')
    expect(month.periodLabel).toBeUndefined()

    const partial = renderHook(() =>
      useScrdComputations({ dateFrom: '2026-12-01', dateTo: '2026-12-12' })
    ).result.current
    expect(partial.monthLabel).toBe('Dec 1, 2026 – Dec 12, 2026')
    expect(partial.periodLabel).toBe('Dec 1, 2026 – Dec 12, 2026')
    expect(partial.beginningBalance).toBeCloseTo(6160)
    expect(partial.receiptTotal).toBeCloseTo(50)
    expect(partial.endingBalance).toBeCloseTo(6210)
  })

  it('titles the exported statement by month or by period', () => {
    expect(summaryPeriodLine({ monthLabel: 'November 2026' })).toBe(
      'For the Month Ended, November 2026'
    )
    expect(
      summaryPeriodLine({
        monthLabel: 'Dec 1, 2026 – Dec 12, 2026',
        periodLabel: 'Dec 1, 2026 – Dec 12, 2026'
      })
    ).toBe('For the Period Dec 1, 2026 – Dec 12, 2026')
  })

  it('leaves the Dashboard’s bank balances all-time', () => {
    const { result } = renderHook(() => useBankBalances())
    expect(result.current.totalBalance).toBeCloseTo(6210)
    expect(result.current.bankAccountBalances.map((b) => [b.account, b.closing])).toEqual([
      ['Cash on Hand', 1140],
      ['PNB', 5070]
    ])
  })
})

describe('SCRD page', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 12, 9, 0))
  })
  afterEach(() => vi.useRealTimers())

  it('has From/To on the Summary tab, shared with the journals, and names the period in the header', () => {
    render(<SCRD />)
    fireEvent.click(screen.getByText('scrd.tabs.summary'))
    const from = screen.getByLabelText('From date') as HTMLInputElement
    const to = screen.getByLabelText('To date') as HTMLInputElement
    expect(from.value).toBe('2026-12-01')
    expect(to.value).toBe('2026-12-12')

    fireEvent.change(from, { target: { value: '2026-11-01' } })
    fireEvent.change(to, { target: { value: '2026-11-30' } })

    expect(screen.getByText('November 2026')).toBeInTheDocument()
    expect(screen.getByText('₱6,070.00')).toBeInTheDocument()
    expect(screen.getByText('₱6,160.00')).toBeInTheDocument()

    fireEvent.click(screen.getByText('scrd.tabs.receipts'))
    expect((screen.getByLabelText('From date') as HTMLInputElement).value).toBe('2026-11-01')
  })
})
