import type { PaymentMethod, Product, Sale } from '../types/pos.types'

/** What gspis-app's POS writes to the same `sales` collection: its own Order shape (see its
 *  src/types/order.ts), not this app's Sale. */
export interface MobileOrder {
  id: string
  orderNumber: string
  items: { id: string; productId: string; name: string; price: number; quantity: number }[]
  subtotal: number
  discount: number
  total: number
  paymentMethod: string
  status: 'completed' | 'refunded' | 'voided' | 'partially_refunded'
  statusReason?: string
  refundedAmount?: number
  cashierName: string
  customerName?: string
  createdAt: string
  updatedAt: string
}

export function isMobileOrder(doc: unknown): doc is MobileOrder {
  const order = doc as (Partial<MobileOrder> & { saleNumber?: unknown }) | null
  return (
    typeof order?.orderNumber === 'string' &&
    order.saleNumber === undefined &&
    Array.isArray(order.items)
  )
}

/** The phone calls admin's e-wallet just "wallet". */
const PAYMENT_METHOD: Record<string, PaymentMethod> = { wallet: 'e-wallet' }

/** A phone sale in this app's Sale shape, so every report counts it. Totals follow the phone's own
 *  reports: a partial refund counts only what was kept, and a void counts nothing. `fromMobile`
 *  keeps it read-only here, since voiding or deleting it from this app would rewrite the phone's
 *  record in admin's shape. */
export function mobileOrderToSale(order: MobileOrder, products: Product[]): Sale {
  const productById = new Map(products.map((p) => [p.id, p]))
  const voided = order.status === 'voided'
  return {
    id: order.id,
    saleNumber: order.orderNumber,
    cashierName: order.cashierName,
    items: order.items.map((item) => ({
      productId: item.productId,
      sku: productById.get(item.productId)?.sku ?? '',
      name: item.name,
      unit: productById.get(item.productId)?.unit ?? '',
      quantity: item.quantity,
      unitPrice: item.price,
      subtotal: item.price * item.quantity
    })),
    memberName: order.customerName,
    discountAmount: order.discount ?? 0,
    subtotal: order.subtotal,
    totalAmount: order.total - (order.refundedAmount ?? 0),
    paymentMethod: PAYMENT_METHOD[order.paymentMethod] ?? (order.paymentMethod as PaymentMethod),
    createdAt: order.createdAt,
    voided,
    voidedAt: voided ? order.updatedAt : undefined,
    voidReason: order.statusReason,
    fromMobile: true
  }
}
