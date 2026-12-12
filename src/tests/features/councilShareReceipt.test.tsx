import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import {
  addCouncilShare,
  councilShareLines,
  councilShareReceiptContents
} from '@/features/payments/lib/councilShareLines'
import { Payments } from '@/features/payments/pages/Payments'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { printReceipt } from '@/shared/lib/receiptPrint'
import type { ReceiptRecord } from '@/shared/types/receipt.types'

const { t } = vi.hoisted(() => ({ t: (key: string) => key }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'en' } })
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
vi.mock('@/shared/hooks/useSkeletonLoading', () => ({ useSkeletonLoading: () => false }))
vi.mock('@/shared/hooks/usePrinterDeviceName', () => ({ usePrinterDeviceName: () => null }))
vi.mock('@/shared/lib/receiptPrint', () => ({
  printReceipt: vi.fn(() => Promise.resolve({ ok: true }))
}))
// The ratio comes from a filed registration's remittance box, which isn't what's under test.
vi.mock('@/features/troopRegistration/lib/registrationPaymentStatus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  membershipPaymentCouncilShare: (payment: { amount: number }) => payment.amount * 0.4
}))

const receipt: ReceiptRecord = {
  receiptType: 'service_invoice',
  receiptNumber: 'SI-ONE',
  date: '2026-11-06T00:00:00.000Z',
  payorName: 'Ana Reyes',
  modeOfPayment: 'cash',
  lines: [{ label: 'Fees', amount: 225 }],
  cashierName: 'Cashier'
}

describe('what a council share receipt lists', () => {
  const row = (fields: object) => ({
    categoryLabel: 'Membership',
    councilShareAmount: 30,
    ...fields
  })

  it('names the fee the share came from', () => {
    expect(councilShareLines([row({})])).toEqual([{ label: 'Membership', amount: 30 }])
  })

  it('lists each fee on its own line when a row merges several', () => {
    const merged = row({ councilShareByFee: { Membership: 30, 'Leader Fee': 20 } })
    expect(councilShareLines([merged])).toEqual([
      { label: 'Membership', amount: 30 },
      { label: 'Leader Fee', amount: 20 }
    ])
  })

  it('leaves out a fee the Council keeps no share of', () => {
    const merged = row({ councilShareByFee: { Membership: 30, 'Troop Fee': 0 } })
    expect(councilShareLines([merged])).toEqual([{ label: 'Membership', amount: 30 }])
  })

  it('adds the same fee together across a combined payment', () => {
    expect(councilShareLines([row({}), row({ councilShareAmount: 12 })])).toEqual([
      { label: 'Membership', amount: 42 }
    ])
  })

  it('keeps a running share per fee as payments merge into a row', () => {
    const merged: { councilShareByFee?: Record<string, number> } = {}
    addCouncilShare(merged, 'Membership', 10)
    addCouncilShare(merged, 'Membership', 20)
    addCouncilShare(merged, 'Leader Fee', 5)
    expect(merged.councilShareByFee).toEqual({ Membership: 30, 'Leader Fee': 5 })
  })
})

describe('fees the same troop paid that day on their own receipt', () => {
  const membership = {
    type: 'troops' as const,
    entityId: 't1',
    date: '2026-11-06',
    categoryLabel: 'Membership',
    councilShareAmount: 30
  }
  const flatFees = {
    ...membership,
    categoryLabel: 'Troop Fee, Thinking Day',
    councilShareAmount: 0,
    councilShareByFee: { 'Troop Fee': 100, 'Thinking Day': 40 }
  }
  const lines = [
    { label: 'Membership', amount: 30 },
    { label: 'Troop Fee', amount: 100 },
    { label: 'Thinking Day', amount: 40 }
  ]

  it('joins them to the receipt, and says it did', () => {
    expect(councilShareReceiptContents([membership, flatFees], [membership])).toEqual({
      lines,
      addsSeparateFees: true
    })
  })

  it('leaves out what was paid on another day', () => {
    const other = { ...flatFees, date: '2026-11-07' }
    expect(councilShareReceiptContents([membership, other], [membership])).toEqual({
      lines: [{ label: 'Membership', amount: 30 }],
      addsSeparateFees: false
    })
  })

  it("leaves out another troop's fees, even paid by the same person that day", () => {
    const other = { ...flatFees, entityId: 't2' }
    expect(councilShareReceiptContents([membership, other], [membership]).lines).toEqual([
      { label: 'Membership', amount: 30 }
    ])
  })

  it('does not call fees on the same receipt separate', () => {
    const together = {
      ...membership,
      councilShareByFee: { Membership: 30, 'Troop Fee': 100 }
    }
    expect(councilShareReceiptContents([together], [together]).addsSeparateFees).toBe(false)
  })
})

describe('printing it from the Payments page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useHonoraryMemberStore.setState({ members: [] })
    useHonoraryMemberRegistrationStore.setState({ registrations: [] })
    useTroopsStore.setState({ troops: [], scoutMembers: [] })
  })

  async function printFirstCouncilShare(): Promise<ReceiptRecord> {
    render(
      <MemoryRouter>
        <Payments />
      </MemoryRouter>
    )
    fireEvent.click(screen.getAllByTitle('payments.table.printAndRecordCouncilShare')[0])
    fireEvent.click(await screen.findByText('receipts.councilShareReceipt.recordAndPrint'))
    await waitFor(() => expect(printReceipt).toHaveBeenCalled())
    return vi.mocked(printReceipt).mock.calls[0][0]
  }

  it('prints the fee by name, in the rows and on "In payment for"', async () => {
    useHonoraryMemberStore.setState({
      members: [{ id: 'm1', firstName: 'Ana', lastName: 'Reyes' }] as never
    })
    useHonoraryMemberRegistrationStore.setState({
      registrations: [
        {
          id: 'r1',
          honoraryMemberId: 'm1',
          schoolYear: '2026-2027',
          dateApplied: '2026-11-01',
          arNumber: 'AR-ONE',
          arDate: '2026-11-06',
          membershipFeeTotal: 150,
          membershipFeeCouncilShare: 60,
          receipt
        }
      ] as never
    })

    const printed = await printFirstCouncilShare()

    expect(printed.lines).toEqual([{ label: 'honoraryMember.payment.feeLabel', amount: 60 }])
    expect(printed.referenceNote).toBe('honoraryMember.payment.feeLabel')
    expect(screen.queryByText('receipts.councilShareReceipt.separateFeesNote')).toBeNull()
  })

  // How a troop really pays: Membership on an Acknowledgment Receipt, then its flat fees on a
  // Service Invoice of their own, so they're two rows on the Payments page.
  function seedTroopPaidBothWays() {
    const on = (date: string, bulkPaymentId: string, receiptNumber: string) => ({
      bulkPaymentId,
      date,
      paidByName: 'Ana Reyes',
      receipt: { ...receipt, receiptNumber }
    })
    const ar = on('2026-11-06', 'b1', 'AR-ONE')
    const si = on('2026-11-06', 'b2', 'SI-ONE')
    useTroopsStore.setState({
      troops: [
        {
          id: 't1',
          troopNumber: '101',
          flatFeePayments: [
            { ...ar, id: 'f1', category: 'leader_membership', amount: 50 },
            { ...si, id: 'f2', category: 'troop_fee', amount: 100 },
            { ...si, id: 'f3', category: 'thinking_day', amount: 40 }
          ]
        }
      ] as never,
      scoutMembers: [
        {
          id: 'm1',
          troopId: 't1',
          payments: [{ ...ar, id: 'p1', category: 'membership', amount: 75 }]
        }
      ] as never
    })
  }

  it('itemizes the Membership share with the Troop Fee and Thinking Day paid that day', async () => {
    seedTroopPaidBothWays()

    const printed = await printFirstCouncilShare()

    expect(printed.lines).toEqual([
      { label: 'troops.roster.payment.categoryMembership', amount: 30 },
      { label: 'troops.payment.leaderMembershipFeeLabel', amount: 20 },
      { label: 'troops.payment.troopFeeLabel', amount: 100 },
      { label: 'troops.payment.thinkingDayFeeLabel', amount: 40 }
    ])
    expect(printed.referenceNote).toBe(
      'troops.roster.payment.categoryMembership, troops.payment.leaderMembershipFeeLabel, ' +
        'troops.payment.troopFeeLabel, troops.payment.thinkingDayFeeLabel'
    )
  })

  it('warns that those fees have a receipt of their own', async () => {
    seedTroopPaidBothWays()
    render(
      <MemoryRouter>
        <Payments />
      </MemoryRouter>
    )

    fireEvent.click(screen.getAllByTitle('payments.table.printAndRecordCouncilShare')[0])

    expect(await screen.findByText('receipts.councilShareReceipt.separateFeesNote')).toBeTruthy()
  })

  it('stamps only the payments it is the council share receipt of', async () => {
    seedTroopPaidBothWays()

    await printFirstCouncilShare()

    const payments = useTroopsStore.getState().troops[0].flatFeePayments ?? []
    expect(payments.find((p) => p.id === 'f1')?.councilShareReceipt).toBeDefined()
    expect(payments.find((p) => p.id === 'f2')?.councilShareReceipt).toBeUndefined()
    expect(payments.find((p) => p.id === 'f3')?.councilShareReceipt).toBeUndefined()
  })
})
