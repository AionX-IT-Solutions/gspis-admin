import { describe, expect, it } from 'vitest'
import { itemsBought, saleSkus, type SaleItem } from '@/features/pos/types/pos.types'
import { salesInvoiceFills } from '@/shared/lib/preprintedForms'

function line(name: string, quantity: number): SaleItem {
  return {
    productId: name,
    sku: name,
    name,
    unit: 'pcs',
    quantity,
    unitPrice: 110,
    subtotal: 110 * quantity
  }
}

describe('how many were bought', () => {
  it('counts pieces, so 2 of one product is 2', () => {
    expect(itemsBought({ items: [line('Rope', 2)] })).toBe(2)
  })

  it('adds up across products', () => {
    expect(itemsBought({ items: [line('Rope', 2), line('Cap', 3)] })).toBe(5)
  })

  it('prints the same number in the Sales Invoice Quantity column', () => {
    const fills = salesInvoiceFills({
      createdAt: '2026-11-06T00:00:00.000Z',
      items: [line('Rope', 2)],
      discountAmount: 0,
      totalAmount: 220
    })
    const quantity = fills.find((f) => f.slot.align === 'center' && f.slot.x === 15.9)
    expect(quantity?.text).toBe('2')
  })
})

describe('SKUs on a sale', () => {
  it('lists every product sold', () => {
    expect(saleSkus({ items: [line('GS-1', 2), line('GS-2', 1)] })).toEqual(['GS-1', 'GS-2'])
  })

  it('shows a product once even if it was rung up on two lines', () => {
    expect(saleSkus({ items: [line('GS-1', 1), line('GS-1', 3)] })).toEqual(['GS-1'])
  })
})
