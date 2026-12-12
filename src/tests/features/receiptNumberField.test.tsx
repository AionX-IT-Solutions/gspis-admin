import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import { ReceiptFieldsSection } from '@/shared/components/receipts/ReceiptFieldsSection'
import { useReceiptFields } from '@/shared/hooks/useReceiptFields'
import { usePrintCouncilShareReceiptModal } from '@/shared/hooks/usePrintCouncilShareReceiptModal'
import { usePrintBookingReceiptModal } from '@/features/rentals/hooks/usePrintBookingReceiptModal'
import type { BookingRow } from '@/features/rentals/hooks/useRentals'
import { useRecordHonoraryMemberPaymentModal } from '@/features/honoraryMember/hooks/useRecordHonoraryMemberPaymentModal'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { useRecordAssociateMemberPaymentModal } from '@/features/associateMember/hooks/useRecordAssociateMemberPaymentModal'
import { useAssociateMemberStore } from '@/features/associateMember/store/associateMember.store'
import { useAssociateMemberRegistrationStore } from '@/features/associateMember/store/associateMemberRegistration.store'
import { useRecordOavfPaymentModal } from '@/features/oavf/hooks/useRecordOavfPaymentModal'
import { useOavfMemberStore } from '@/features/oavf/store/oavfMember.store'
import { useOavfStore } from '@/features/oavf/store/oavf.store'
import { useRecordCouncilBoardPaymentModal } from '@/features/councilBoardRegistration/hooks/useRecordCouncilBoardPaymentModal'
import { useCouncilBoardRegistrationStore } from '@/features/councilBoardRegistration/store/councilBoardRegistration.store'
import type { ReceiptKind, ReceiptRecord } from '@/shared/types/receipt.types'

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
  useToast: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))
vi.mock('@/shared/hooks/usePrinterDeviceName', () => ({ usePrinterDeviceName: () => null }))
vi.mock('@/shared/lib/receiptPrint', () => ({
  printReceipt: vi.fn(() => Promise.resolve({ ok: true }))
}))

const noop = () => undefined

const sectionProps = {
  onReceiptTypeChange: noop,
  tin: '',
  onTinChange: noop,
  address: '',
  onAddressChange: noop,
  businessStyle: '',
  onBusinessStyleChange: noop,
  modeOfPayment: 'cash' as const,
  onModeOfPaymentChange: noop,
  checkNumber: '',
  onCheckNumberChange: noop,
  officialReceiptLines: [],
  officialReceiptTotalLabel: 'Total',
  officialReceiptTotal: 0,
  breakdown: {},
  onBreakdownAmountChange: noop,
  othersLabel: '',
  onOthersLabelChange: noop,
  othersAmount: 0,
  onOthersAmountChange: noop,
  acknowledgmentTotal: 0,
  targetTotal: 0
}

afterEach(() => {
  vi.useRealTimers()
})

describe('receipt form', () => {
  it.each<ReceiptKind>(['service_invoice', 'acknowledgment_receipt'])(
    'does not ask for a number on the %s',
    (kind) => {
      render(<ReceiptFieldsSection {...sectionProps} receiptType={kind} />)
      expect(screen.getByText('receipts.modeOfPayment')).toBeTruthy()
      expect(screen.queryByText('receipts.receiptNumber')).toBeNull()
      expect(screen.queryByPlaceholderText('0001234')).toBeNull()
    }
  )

  it('widens Address when no Check Number is sharing its row', () => {
    render(<ReceiptFieldsSection {...sectionProps} receiptType="service_invoice" />)
    expect(screen.getByText('receipts.address').closest('.col-span-2')).not.toBeNull()
  })

  it('keeps Address beside TIN when a Check Number is showing', () => {
    render(
      <ReceiptFieldsSection {...sectionProps} receiptType="service_invoice" modeOfPayment="check" />
    )
    expect(screen.getByText('receipts.address').closest('.col-span-2')).toBeNull()
  })
})

describe('receipt number', () => {
  it('is issued for an Acknowledgment Receipt with nothing typed', () => {
    const { result } = renderHook(() => useReceiptFields({}, true, 'acknowledgment_receipt'))
    expect(result.current.receiptNumber).toMatch(/^AR-[0-9A-Z]+$/)
  })

  it('is issued for a Service Invoice with nothing typed', () => {
    const { result } = renderHook(() => useReceiptFields({}, true, 'service_invoice'))
    expect(result.current.receiptNumber).toMatch(/^SI-[0-9A-Z]+$/)
  })

  it('stays the same while the form is open, so a combined payment shares one', () => {
    const { result, rerender } = renderHook(() => useReceiptFields({}, true, 'service_invoice'))
    const issued = result.current.receiptNumber
    rerender()
    expect(result.current.receiptNumber).toBe(issued)
  })

  it('is a new one each time the form opens', () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(
      ({ open }) => useReceiptFields({}, open, 'service_invoice'),
      { initialProps: { open: true } }
    )
    const first = result.current.receiptNumber
    vi.advanceTimersByTime(1)
    rerender({ open: false })
    vi.advanceTimersByTime(1)
    rerender({ open: true })
    expect(result.current.receiptNumber).not.toBe(first)
  })
})

describe('recording a payment with no number typed', () => {
  const person = { id: 'p1', firstName: 'Ana', lastName: 'Reyes' }
  const unpaid = {
    id: 'r1',
    schoolYear: '2026-2027',
    arNumber: '',
    membershipFeeTotal: 100,
    membershipFeeCouncilShare: 25
  }

  // `arNumber` is what every screen reads as "paid": the payment pickers offer only filings
  // without one, and the Payments page lists only filings with one.
  function expectPaid(saved: { arNumber: string; receipt?: ReceiptRecord }) {
    expect(saved.arNumber).toMatch(/^AR-/)
    expect(saved.receipt?.receiptNumber).toBe(saved.arNumber)
  }

  it('marks an Honorary Member filing paid', () => {
    const registration = { ...unpaid, honoraryMemberId: person.id } as never
    useHonoraryMemberStore.setState({ members: [person] as never })
    useHonoraryMemberRegistrationStore.setState({ registrations: [registration] })
    const { result } = renderHook(() =>
      useRecordHonoraryMemberPaymentModal(true, noop, registration, 'acknowledgment_receipt')
    )
    act(() => result.current.handleSubmit())
    expectPaid(useHonoraryMemberRegistrationStore.getState().registrations[0])
  })

  it('marks an Associate Member filing paid', () => {
    const registration = { ...unpaid, associateMemberId: person.id } as never
    useAssociateMemberStore.setState({ members: [person] as never })
    useAssociateMemberRegistrationStore.setState({ registrations: [registration] })
    const { result } = renderHook(() =>
      useRecordAssociateMemberPaymentModal(true, noop, registration, 'acknowledgment_receipt')
    )
    act(() => result.current.handleSubmit())
    expectPaid(useAssociateMemberRegistrationStore.getState().registrations[0])
  })

  it('marks an OAVF filing paid', () => {
    const registration = { ...unpaid, oavfMemberId: person.id } as never
    useOavfMemberStore.setState({ members: [person] as never })
    useOavfStore.setState({ registrations: [registration] })
    const { result } = renderHook(() =>
      useRecordOavfPaymentModal(true, noop, registration, 'acknowledgment_receipt')
    )
    act(() => result.current.handleSubmit())
    expectPaid(useOavfStore.getState().registrations[0])
  })

  it('marks a Council Board filing paid', () => {
    const registration = {
      id: 'r1',
      schoolYear: '2026-2027',
      arNumber: '',
      councilName: 'Ilocos Sur',
      board: [],
      allocation: {
        presidentAmount: 0,
        boardMemberAmount: 0,
        standingCommitteeAmount: 0,
        councilStaffAmount: 0,
        girlRepresentativeAmount: 0,
        programDevelopmentFund: 0,
        mutualAssistanceFund: 0,
        councilFee: 500,
        councilQuota: 0
      }
    } as never
    useCouncilBoardRegistrationStore.setState({ registrations: [registration] })
    const { result } = renderHook(() =>
      useRecordCouncilBoardPaymentModal(true, noop, registration, 'acknowledgment_receipt')
    )
    act(() => result.current.handleSubmit())
    expectPaid(useCouncilBoardRegistrationStore.getState().registrations[0])
  })
})

describe('printing a receipt from its own screen', () => {
  const booklet: ReceiptRecord = {
    receiptType: 'service_invoice',
    receiptNumber: '0001234',
    date: '2026-11-01T00:00:00.000Z',
    payorName: 'Ana Reyes',
    modeOfPayment: 'cash',
    lines: [],
    cashierName: 'Cashier'
  }

  const onPrinted = vi.fn()

  beforeEach(() => {
    onPrinted.mockClear()
  })

  async function printCouncilShare(existingReceipt?: ReceiptRecord): Promise<ReceiptRecord> {
    const target = {
      key: 't1',
      label: 'Troop 1',
      lines: [{ label: 'Membership', amount: 60 }],
      payorName: 'Ana Reyes',
      existingReceipt
    }
    const { result } = renderHook(() =>
      usePrintCouncilShareReceiptModal(target, 'Cashier', noop, onPrinted, 'service_invoice')
    )
    await act(() => result.current.handleSubmit())
    return onPrinted.mock.calls[0]?.[0]
  }

  async function printBooking(receipt?: ReceiptRecord): Promise<ReceiptRecord> {
    const booking = {
      id: 'b1',
      spaceName: 'Hall',
      renterName: 'Ana Reyes',
      bookingDate: '2026-11-07',
      totalAmount: 500,
      amountPaid: 500,
      receipt
    } as BookingRow
    const { result } = renderHook(() =>
      usePrintBookingReceiptModal(booking, 'Cashier', noop, onPrinted, 'service_invoice')
    )
    await act(() => result.current.handleSubmit())
    return onPrinted.mock.calls[0]?.[0]
  }

  it('numbers a new council share receipt', async () => {
    expect((await printCouncilShare())?.receiptNumber).toMatch(/^SI-/)
  })

  it('keeps the number when a council share receipt is reprinted', async () => {
    expect((await printCouncilShare(booklet))?.receiptNumber).toBe('0001234')
  })

  it('numbers a new booking receipt', async () => {
    expect((await printBooking())?.receiptNumber).toMatch(/^SI-/)
  })

  it('keeps the number when a booking receipt is reprinted', async () => {
    expect((await printBooking(booklet))?.receiptNumber).toBe('0001234')
  })
})
