import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useMembers } from '@/features/pos/hooks/useMembers'
import { memberDiscount, memberDiscountLabel } from '@/features/pos/lib/memberDiscount'
import { usePOSStore } from '@/features/pos/store/pos.store'
import type { CartLine, Member } from '@/features/pos/types/pos.types'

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
vi.mock('@/shared/hooks/useSkeletonLoading', () => ({ useSkeletonLoading: () => false }))
vi.mock('@/app/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() })
}))
vi.mock('@/app/hooks/usePermissions', () => ({
  usePermissions: () => ({ hasPermission: () => true })
}))

const base: Member = { id: 'm1', code: 'MEM-1', name: 'Juan', discountRate: 0 }
const percent: Member = { ...base, discountType: 'percent', discountRate: 0.05 }
const fixed: Member = { ...base, discountType: 'fixed', discountAmount: 50 }
// Saved before fixed discounts existed: no discountType on the document.
const older: Member = { ...base, discountRate: 0.1 }

describe('member discount amount', () => {
  it('takes a percentage of the sale', () => {
    expect(memberDiscount(percent, 200)).toBe(10)
  })

  it('takes the same fixed amount whatever the sale', () => {
    expect(memberDiscount(fixed, 200)).toBe(50)
    expect(memberDiscount(fixed, 1000)).toBe(50)
  })

  it('never takes a fixed discount past the sale itself', () => {
    expect(memberDiscount(fixed, 30)).toBe(30)
  })

  it('keeps members saved before this as percentage', () => {
    expect(memberDiscount(older, 200)).toBe(20)
  })
})

describe('how the discount reads', () => {
  it('shows a percentage or a peso amount', () => {
    expect(memberDiscountLabel(percent)).toBe('5%')
    expect(memberDiscountLabel(fixed)).toBe('₱50.00')
    expect(memberDiscountLabel(older)).toBe('10%')
  })

  it('keeps a part-percent and hides floating point noise', () => {
    expect(memberDiscountLabel({ ...percent, discountRate: 0.025 })).toBe('2.5%')
    expect(memberDiscountLabel({ ...percent, discountRate: 0.07 })).toBe('7%')
  })
})

describe('checking out a member', () => {
  const line = { productId: 'p1', sku: 'GS-1', name: 'Rope', unit: 'pcs' }

  function ring(member: Member, quantity: number, unitPrice: number) {
    usePOSStore.setState({
      products: [],
      sales: [],
      members: [member],
      selectedMemberId: member.id,
      cart: [{ ...line, quantity, unitPrice } as unknown as CartLine]
    })
    return usePOSStore.getState().checkout('Cashier', 'cash')
  }

  it('applies a fixed discount to the total', () => {
    const sale = ring(fixed, 2, 110)
    expect(sale?.subtotal).toBe(220)
    expect(sale?.discountAmount).toBe(50)
    expect(sale?.totalAmount).toBe(170)
  })

  it('cannot produce a negative total', () => {
    const sale = ring(fixed, 1, 30)
    expect(sale?.discountAmount).toBe(30)
    expect(sale?.totalAmount).toBe(0)
  })
})

describe('member form', () => {
  beforeEach(() => {
    usePOSStore.setState({ members: [] })
  })

  function save(change: (hook: ReturnType<typeof useMembers>) => void): Member {
    const { result } = renderHook(() => useMembers())
    act(() => change(result.current))
    act(() => result.current.handleSave())
    return usePOSStore.getState().members[0]
  }

  it('saves a fixed amount', () => {
    const saved = save((hook) => {
      hook.openAdd()
      hook.setForm((f) => ({
        ...f,
        code: 'MEM-2',
        name: 'Ana',
        discountType: 'fixed',
        discountValue: 75
      }))
    })
    expect(saved.discountType).toBe('fixed')
    expect(saved.discountAmount).toBe(75)
    expect(saved.discountRate).toBe(0)
  })

  it('saves a percentage as the same fraction as before', () => {
    const saved = save((hook) => {
      hook.openAdd()
      hook.setForm((f) => ({ ...f, code: 'MEM-3', name: 'Ben', discountValue: 12 }))
    })
    expect(saved.discountType).toBe('percent')
    expect(saved.discountRate).toBe(0.12)
    expect(saved.discountAmount).toBe(0)
  })

  it('opens an existing member with the right type and number', () => {
    const { result } = renderHook(() => useMembers())
    act(() => result.current.openEdit(fixed))
    expect(result.current.form.discountType).toBe('fixed')
    expect(result.current.form.discountValue).toBe(50)

    act(() => result.current.openEdit({ ...older, discountRate: 0.07 }))
    expect(result.current.form.discountType).toBe('percent')
    expect(result.current.form.discountValue).toBe(7)
  })
})
