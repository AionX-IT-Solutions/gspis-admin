import { amountColor } from '@/shared/lib/negativeAmount'
import { formatCurrency } from '@/shared/lib/utils'

/** A peso amount that turns red when negative (see negativeAmount.ts). Otherwise it keeps the
 *  colour of the text around it. */
export function Amount({ value }: { value: number }) {
  return <span style={{ color: amountColor(value) }}>{formatCurrency(value)}</span>
}
