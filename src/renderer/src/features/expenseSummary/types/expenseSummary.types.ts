// The itemized backup for a Journal Voucher's cash-advance liquidation. A JV only carries
// the liquidation totals (Total Amount Spent, Amount Refunded, etc.) — this is the
// per-receipt detail (one row per expense) that adds up to that Total Amount Spent figure.
// Kept as its own record (one per voucher, `id` === the voucher's id) so it can be edited
// and re-exported independently of the JV itself, rather than as a tab inside it.

export interface ExpenseSummaryItem {
  id: string
  date: string
  // Petty Cash Fund Expenses only (a pettyCash Check Voucher's summary) — the number of the
  // Petty Cash Voucher slip this expense was paid out on. Unset on a cash advance's Summary
  // of Expenses, which has no PCV column.
  pcvNumber?: string
  particulars: string
  orNumber: string
  category: string
  amount: number
}

export interface ExpenseSummary {
  id: string
  voucherId: string
  // Which Council Budget expense line this whole cash advance charges to (e.g. "6.
  // Trainings") — picked once per liquidation rather than per item, since a cash advance
  // is normally issued for one purpose even though its receipts are itemized individually.
  // '' on records saved before this field existed. See deriveCashAdvanceLiquidation, which
  // prefixes each item's category with this to link the JV's debit lines back to Budget.
  budgetCategory: string
  items: ExpenseSummaryItem[]
  updatedAt: string
}

/** The Petty Cash Fund Expenses sheet's category columns — fixed, in the Council's own order,
 *  and always printed even when a column has nothing in it. Each particulars row is charged
 *  to one of these (it becomes that voucher debit line's account). */
export const PETTY_CASH_COLUMNS = [
  'Maintenance - Linens',
  'Transportation',
  'Office Supplies',
  'Miscellaneous'
] as const

/** A particulars row that will count (particulars and an amount) but has no column picked —
 *  saving is refused rather than silently dropping it or inventing an "Other" column. */
export function pettyCashRowMissingColumn(item: ExpenseSummaryItem): boolean {
  return !!item.particulars.trim() && item.amount > 0 && !item.category.trim()
}

export function emptyExpenseSummaryItem(): ExpenseSummaryItem {
  return {
    id: crypto.randomUUID(),
    date: '',
    particulars: '',
    orNumber: '',
    category: '',
    amount: 0
  }
}

/** A new row right below `id`, carrying over its date and PCV No. — another particulars line
 *  paid out on the same Petty Cash Voucher slip. Only on that explicit click, never by
 *  default: a plain Add still starts fully blank. */
export function insertItemBelow(items: ExpenseSummaryItem[], id: string): ExpenseSummaryItem[] {
  const index = items.findIndex((i) => i.id === id)
  if (index === -1) return [...items, emptyExpenseSummaryItem()]
  const source = items[index]
  const added = { ...emptyExpenseSummaryItem(), date: source.date, pcvNumber: source.pcvNumber }
  return [...items.slice(0, index + 1), added, ...items.slice(index + 1)]
}

export function expenseSummaryTotal(items: ExpenseSummaryItem[]): number {
  return items.reduce((sum, i) => sum + (i.amount || 0), 0)
}
