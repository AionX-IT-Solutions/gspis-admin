import type { ReceiptBreakdownLine } from '@/shared/types/receipt.types'
import type { CombinedPaymentRow } from '../types/combinedPayment.types'

/** Keeps each fee's share apart as a row merges the fees paid together. */
export function addCouncilShare(
  row: Pick<CombinedPaymentRow, 'councilShareByFee'>,
  fee: string,
  amount: number
): void {
  row.councilShareByFee = {
    ...row.councilShareByFee,
    [fee]: (row.councilShareByFee?.[fee] ?? 0) + amount
  }
}

type ShareRow = Pick<
  CombinedPaymentRow,
  'categoryLabel' | 'councilShareAmount' | 'councilShareByFee'
>

/** Each fee by name with the Council's part of it, the way a cashier itemizes the booklet by hand.
 *  A fee with nothing for the Council, like a committee's per-member pass-through, gets no line. */
export function councilShareLines(rows: ShareRow[]): ReceiptBreakdownLine[] {
  const byFee = new Map<string, number>()
  for (const row of rows) {
    const fees = row.councilShareByFee ?? { [row.categoryLabel]: row.councilShareAmount }
    for (const [fee, amount] of Object.entries(fees)) {
      if (amount > 0) byFee.set(fee, (byFee.get(fee) ?? 0) + amount)
    }
  }
  return [...byFee].map(([label, amount]) => ({ label, amount }))
}

function total(lines: ReceiptBreakdownLine[]): number {
  return lines.reduce((sum, line) => sum + line.amount, 0)
}

/** What a council share receipt prints for `rows`. A troop pays Membership on an Acknowledgment
 *  Receipt and its Troop Fee and Thinking Day on a Service Invoice of their own, so those are
 *  separate rows, and this brings in what the same entity paid that same day. `addsSeparateFees`
 *  flags that, because printing that Service Invoice too puts the same money on two receipts. */
export function councilShareReceiptContents(
  allRows: (ShareRow & Pick<CombinedPaymentRow, 'type' | 'entityId' | 'date'>)[],
  rows: (ShareRow & Pick<CombinedPaymentRow, 'type' | 'entityId' | 'date'>)[]
): { lines: ReceiptBreakdownLine[]; addsSeparateFees: boolean } {
  const lines = councilShareLines(
    allRows.filter((candidate) =>
      rows.some(
        (row) =>
          row.type === candidate.type &&
          row.entityId === candidate.entityId &&
          row.date === candidate.date
      )
    )
  )
  return { lines, addsSeparateFees: total(lines) - total(councilShareLines(rows)) > 0.005 }
}
