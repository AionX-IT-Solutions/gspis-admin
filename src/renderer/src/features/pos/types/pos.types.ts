export interface Product {
  id: string
  sku: string
  /** Also written as gspi-app's `barcode` field — desktop has one combined
   * SKU/barcode field, so the same value is persisted to both. */
  barcode: string
  name: string
  description: string
  /** gspi-app's Product.categoryId, from the shared `categories` collection.
   * Desktop doesn't offer categories: a product added here saves none, and
   * editing one leaves whatever gspi-app gave it. */
  categoryId: string
  /** gspi-app's Product.color (its category-tinted chips) — see categoryId. */
  color: string
  costPrice: number
  sellingPrice: number
  stockQuantity: number
  reorderLevel: number
  /** gspi-app's ProductUnit — desktop offers a fixed picker (see
   * lib/productUnits.ts) rather than gspi-app's per-business-type list,
   * since desktop has no business-category concept. */
  unit: string
  isActive: boolean
  imageUrl?: string
  createdAt: string
  updatedAt: string
}

export type MemberDiscountType = 'percent' | 'fixed'

export interface Member {
  id: string
  code: string
  name: string
  email?: string
  /** Fraction off the sale, for a percentage discount. */
  discountRate: number
  /** Unset on members saved before fixed discounts existed — those are percentage. */
  discountType?: MemberDiscountType
  /** Pesos off the whole sale, for a fixed discount. */
  discountAmount?: number
}

export interface CartLine {
  productId: string
  sku: string
  name: string
  /** Denormalized from the product at add-to-cart time (see addToCart) — the Sales Invoice's
   *  "Unit" column (pc, box, etc.) needs it printed per line. */
  unit: string
  unitPrice: number
  quantity: number
}

export type PaymentMethod = 'cash' | 'card' | 'e-wallet'

export interface SaleItem {
  productId: string
  sku: string
  name: string
  unit: string
  quantity: number
  unitPrice: number
  subtotal: number
}

export interface Sale {
  id: string
  saleNumber: string
  cashierName: string
  items: SaleItem[]
  memberId?: string
  memberName?: string
  /** Typed at the register for the Sales Invoice's Address blank. */
  customerAddress?: string
  discountAmount: number
  subtotal: number
  totalAmount: number
  paymentMethod: PaymentMethod
  createdAt: string
  voided?: boolean
  voidedAt?: string
  voidReason?: string
  /** Rung up on gspis-app; read-only here (see lib/mobileSale.ts). */
  fromMobile?: boolean
}

/** A gspis-app purchase order the vendor delivered: stock came in and cash went out, the same as
 *  a restock recorded here. */
export interface ReceivedPurchaseOrder {
  id: string
  status: string
  total: number
  receivedAt?: string
}

/** How many pieces were bought, not how many different products: 2 of one product is 2. */
export function itemsBought(sale: Pick<Sale, 'items'>): number {
  return sale.items.reduce((sum, item) => sum + item.quantity, 0)
}

/** Each SKU in a sale once — a sale can hold several products. */
export function saleSkus(sale: Pick<Sale, 'items'>): string[] {
  return [...new Set(sale.items.map((item) => item.sku))]
}

export interface Purchase {
  id: string
  productId: string
  quantity: number
  unitCost: number
  amount: number
  date: string
}
