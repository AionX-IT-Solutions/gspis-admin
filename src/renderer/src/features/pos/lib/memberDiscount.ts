import { formatCurrency } from '@/shared/lib/utils'
import type { Member } from '../types/pos.types'

/** What a member saves on a sale: a percentage of it, or a fixed amount off the whole sale, which
 *  can't take the total below zero. */
export function memberDiscount(member: Member, subtotal: number): number {
  const amount =
    member.discountType === 'fixed' ? (member.discountAmount ?? 0) : subtotal * member.discountRate
  return Math.round(Math.min(amount, subtotal) * 100) / 100
}

/** The rate as a percentage, without a stored 0.07 reading as 7.000000000000001. */
export function memberDiscountPercent(member: Pick<Member, 'discountRate'>): number {
  return Math.round(member.discountRate * 10000) / 100
}

/** "5%" or "₱50.00", for anywhere the discount is shown. */
export function memberDiscountLabel(member: Member): string {
  return member.discountType === 'fixed'
    ? formatCurrency(member.discountAmount ?? 0)
    : `${memberDiscountPercent(member)}%`
}
