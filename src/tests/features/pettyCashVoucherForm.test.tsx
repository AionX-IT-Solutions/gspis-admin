import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useNewVoucherModal } from '@/features/vouchers/hooks/useNewVoucherModal'
import { useVouchersStore } from '@/features/vouchers/store/vouchers.store'
import { useExpenseSummaryStore } from '@/features/expenseSummary/store/expenseSummary.store'

const toastError = vi.fn()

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
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: toastError })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))

type Hook = ReturnType<typeof useNewVoucherModal>

// Fills the rows the way a user would: Add Particulars for a new PCV, the per-row button for
// another particulars under the same PCV.
function fillPettyCash(result: { current: Hook }) {
  act(() => result.current.setVoucherType('petty_cash'))
  act(() => result.current.setForm((f) => ({ ...f, payee: 'Petty Cash Custodian' })))
  const first = result.current.pettyCashItems[0].id
  act(() =>
    result.current.updatePettyCashItem(first, {
      date: '2026-12-01',
      pcvNumber: '212792',
      particulars: 'Domes',
      orNumber: '368736',
      category: 'Office Supplies',
      amount: 230.35
    })
  )
  act(() => result.current.addPettyCashItemBelow(first))
  const second = result.current.pettyCashItems[1]
  expect(second).toMatchObject({ date: '2026-12-01', pcvNumber: '212792', particulars: '' })
  act(() =>
    result.current.updatePettyCashItem(second.id, {
      particulars: 'Zonrox',
      category: 'Office Supplies',
      amount: 200
    })
  )
  act(() => result.current.addPettyCashItem())
  const third = result.current.pettyCashItems[2]
  // A plain Add starts fully blank — nothing carried over from the row above.
  expect(third).toMatchObject({ date: '', particulars: '' })
  expect(third.pcvNumber ?? '').toBe('')
  act(() =>
    result.current.updatePettyCashItem(third.id, {
      date: '2026-12-01',
      pcvNumber: '212793',
      particulars: 'Tricycle Fare',
      category: 'Transportation',
      amount: 50
    })
  )
}

describe('Petty Cash voucher form — many particulars', () => {
  beforeEach(() => {
    toastError.mockClear()
    useVouchersStore.setState({ vouchers: [], hydrated: true })
    useExpenseSummaryStore.setState({ summaries: [], hydrated: true })
  })

  it('saves every particulars row and derives the voucher from them', () => {
    const onOpenChange = vi.fn()
    const { result } = renderHook(() => useNewVoucherModal(true, onOpenChange, null))
    fillPettyCash(result)
    act(() => result.current.handleSubmit())

    expect(toastError).not.toHaveBeenCalled()
    const [voucher] = useVouchersStore.getState().vouchers
    expect(voucher).toMatchObject({ voucherType: 'check_voucher', pettyCash: true })
    expect(voucher.amount).toBeCloseTo(480.35)
    expect(voucher.accountLines).toEqual([
      { account: 'Office Supplies', debit: expect.closeTo(430.35), credit: 0 },
      { account: 'Transportation', debit: 50, credit: 0 }
    ])
    const summary = useExpenseSummaryStore.getState().summaries.find((s) => s.id === voucher.id)
    expect(summary?.items.map((i) => [i.pcvNumber, i.particulars])).toEqual([
      ['212792', 'Domes'],
      ['212792', 'Zonrox'],
      ['212793', 'Tricycle Fare']
    ])
  })

  it('reopens an existing Petty Cash voucher with its rows', () => {
    const { result } = renderHook(() => useNewVoucherModal(true, vi.fn(), null))
    fillPettyCash(result)
    act(() => result.current.handleSubmit())
    const [voucher] = useVouchersStore.getState().vouchers

    const edit = renderHook(() => useNewVoucherModal(true, vi.fn(), voucher))
    expect(edit.result.current.voucherTypeChoice).toBe('petty_cash')
    expect(edit.result.current.pettyCashItems.map((i) => i.particulars)).toEqual([
      'Domes',
      'Zonrox',
      'Tricycle Fare'
    ])
  })

  it('refuses a particulars row with no column picked', () => {
    const { result } = renderHook(() => useNewVoucherModal(true, vi.fn(), null))
    act(() => result.current.setVoucherType('petty_cash'))
    act(() => result.current.setForm((f) => ({ ...f, payee: 'Petty Cash Custodian' })))
    const first = result.current.pettyCashItems[0].id
    act(() => result.current.updatePettyCashItem(first, { particulars: 'Mass Card', amount: 350 }))
    act(() => result.current.handleSubmit())
    expect(toastError).toHaveBeenCalledWith('expenseSummary.toast.pettyCashMissingColumn')
    expect(useVouchersStore.getState().vouchers).toEqual([])
  })

  it('refuses to save a Petty Cash voucher with no particulars', () => {
    const { result } = renderHook(() => useNewVoucherModal(true, vi.fn(), null))
    act(() => result.current.setVoucherType('petty_cash'))
    act(() => result.current.setForm((f) => ({ ...f, payee: 'Petty Cash Custodian' })))
    act(() => result.current.handleSubmit())
    expect(toastError).toHaveBeenCalledWith('vouchers.toast.pettyCashMissingItems')
    expect(useVouchersStore.getState().vouchers).toEqual([])
  })
})
