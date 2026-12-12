import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePOSStore } from '@/features/pos/store/pos.store'

vi.mock('@/shared/lib/firestoreSync', () => ({
  persistDoc: vi.fn(),
  deleteDocById: vi.fn(),
  hydrateCollection: vi.fn(),
  reportHydrateFailure: vi.fn()
}))

vi.mock('@/app/store/auditLog.store', () => ({ appendAuditLog: vi.fn() }))

const line = {
  productId: 'p1',
  sku: 'SKU',
  name: 'Rope',
  unit: 'pc',
  quantity: 1,
  unitPrice: 110
}

function ring(address: string) {
  usePOSStore.setState({ cart: [line] as never, customerAddress: address })
  return usePOSStore.getState().checkout('Cashier', 'cash')
}

beforeEach(() => {
  usePOSStore.setState({ products: [], cart: [], sales: [], customerAddress: '' })
})

describe('customer address at the register', () => {
  it('goes on the sale so the Sales Invoice can print it, and a reprint still has it', () => {
    expect(ring('  Pantay Daya, Vigan City ')?.customerAddress).toBe('Pantay Daya, Vigan City')
  })

  it('stays off the sale when nothing was typed', () => {
    expect(ring('   ')?.customerAddress).toBeUndefined()
  })

  it('is cleared for the next customer', () => {
    ring('Pantay Daya, Vigan City')
    expect(usePOSStore.getState().customerAddress).toBe('')
  })
})
