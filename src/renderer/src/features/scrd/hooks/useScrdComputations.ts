import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { bankDisplayName, useBanksStore } from '../store/banks.store'
import { periodPosition, scrdPeriodLabels, type ScrdPeriod } from '../lib/scrdPeriod'
import { safeAmount, useBankBalances } from './useBankBalances'
import { useVouchersStore } from '@/features/vouchers/store/vouchers.store'
import {
  getExpenseVouchers,
  hasCashAdvance,
  cashAdvanceReimbursement
} from '@/features/vouchers/lib/expenseVouchers'
import { useCashReceiptRows } from './useCashReceiptRows'
import { usePOSStore } from '@/features/pos/store/pos.store'
import { useRentalsStore } from '@/features/rentals/store/rentals.store'
import { useDailyCollectionsStore } from '@/features/accounting/store/dailyCollections.store'
import { RECEIPT_KIND_LABELS } from '@/shared/types/receipt.types'
import type { JournalRow, BankAccountBalance } from '../lib/scrdExcelExport'

export interface JournalDisplayRow extends JournalRow {
  id: string
  /** Scopes JournalTab.tsx's "same reference number = same physical receipt" display grouping
   *  to rows that could plausibly share one real receipt — see CashReceipt.sourceModule's own
   *  comment for why. Rows with no family concept of their own (POS sales, rentals, Daily
   *  Collections manual lines) each get a fixed tag naming their own row-building branch below. */
  sourceModule?: string
}

// Categories excluded from "A. General Operations" because they're broken out
// into their own SCRD sections (matching the Council's real SUMMARY sheet).
const RECEIPT_SECTION_CATEGORIES = [
  'NES Sales',
  'Rental Income',
  'Interest Income',
  'Other Operations'
]

// More specific labels for the council-share-gated membership fees. Display-only: the stored
// category stays as-is, which Council Budget source rules and Daily Collections match on. The
// Troop Registration's council share is stored as 'Council Support Fund' and shows as that.
const RECEIPT_CATEGORY_LABELS: Record<string, string> = {
  'OAVF/Career Woman Membership Fee': 'Membership — Career Woman',
  'Honorary Member Fee': 'Membership — Honorary',
  'Associate Member Fee': 'Membership — Associate'
}

// Real account names (per the Council's April 2026 Cash Disbursement ledger)
// that belong under "II. Capital Outlay" / "III. Other Expenses" instead of
// the catch-all "A. Operating Expenses".
const CAPITAL_OUTLAY_NAMES = ['repair and maintenance - campsite', 'building improvement']
const OTHER_EXPENSE_NAMES = ['souvenir book expense', 'souvenir book expenses']

function bucketDisbursementCategory(category: string): 'capital' | 'other' | 'general' {
  const normalized = category.trim().toLowerCase()
  if (CAPITAL_OUTLAY_NAMES.includes(normalized)) return 'capital'
  if (OTHER_EXPENSE_NAMES.includes(normalized)) return 'other'
  return 'general'
}

/** The SCRD for one period (the page's From/To): the journals' rows stay all-time for the page to
 *  filter, while every Summary figure covers the period only — its Beginning Balance being the
 *  banks' opening balances (their historical anchor, see Bank.openingBalance) carried forward
 *  through everything dated before From. */
export function useScrdComputations({ dateFrom, dateTo }: ScrdPeriod) {
  const { t } = useTranslation()
  const { banks, movements } = useBankBalances()
  const range = useMemo(() => ({ dateFrom, dateTo }), [dateFrom, dateTo])
  const { monthLabel, periodLabel } = useMemo(() => scrdPeriodLabels(range), [range])
  const addBank = useBanksStore((s) => s.addBank)
  const updateBank = useBanksStore((s) => s.updateBank)
  const deleteBank = useBanksStore((s) => s.deleteBank)
  const restoreBank = useBanksStore((s) => s.restoreBank)
  const vouchers = useVouchersStore((s) => s.vouchers)
  const cashReceipts = useCashReceiptRows()
  // A cash-advance liquidation JV that overspent its advance owes the payee the excess back
  // in real cash — the mirror image of an underspent one's leftover refund, which
  // getReceiptRowsFromVouchers already turns into a "Cash Advance Refund" receipt row above.
  // Journal Vouchers are otherwise never disbursements (see getExpenseVouchers), so this
  // reimbursement leg needs its own row here to actually leave the bank balance.
  const cashAdvanceReimbursementRows = useMemo(
    () =>
      vouchers
        .filter(
          (v) => v.voucherType === 'journal_voucher' && v.status === 'approved' && hasCashAdvance(v)
        )
        .map((v) => ({ voucher: v, amount: cashAdvanceReimbursement(v, v.totalAmountSpent ?? 0) }))
        .filter((r) => r.amount > 0),
    [vouchers]
  )
  const sales = usePOSStore((s) => s.sales)
  const bookings = useRentalsStore((s) => s.bookings)
  const spaces = useRentalsStore((s) => s.spaces)
  const purchases = usePOSStore((s) => s.purchases)
  const receivedPurchaseOrders = usePOSStore((s) => s.receivedPurchaseOrders)
  const dailyCollectionReports = useDailyCollectionsStore((s) => s.reports)

  const [manualInterestIncome, setManualInterestIncome] = useState(0)
  const [manualOtherIncome, setManualOtherIncome] = useState(0)

  function setOpeningBalance(bankId: string, openingBalance: number) {
    updateBank(bankId, { openingBalance })
  }

  const openingBalanceTotal = useMemo(
    () => banks.reduce((sum, b) => sum + safeAmount(b.openingBalance), 0),
    [banks]
  )

  const receiptRows: JournalDisplayRow[] = useMemo(() => {
    const fromManual: JournalDisplayRow[] = cashReceipts.map((r) => ({
      id: r.id,
      date: r.date,
      name: r.payor,
      particulars: r.particulars,
      reference: r.referenceNumber,
      category: r.category,
      bankAccount: r.bankAccount,
      amount: safeAmount(r.amount),
      receiptType: r.receiptType,
      sourceModule: r.sourceModule
    }))
    const fromSales: JournalDisplayRow[] = sales
      .filter((s) => !s.voided)
      .map((s) => ({
        id: s.id,
        date: s.createdAt,
        name: s.cashierName,
        particulars: `NES Sales (${s.saleNumber})`,
        reference: s.saleNumber,
        category: 'NES Sales',
        bankAccount: 'Cash on Hand',
        amount: safeAmount(s.totalAmount),
        receiptType: 'Sales Invoice',
        sourceModule: 'pos-sale'
      }))
    const fromRentals: JournalDisplayRow[] = bookings
      .filter((b) => b.status === 'confirmed' || b.status === 'completed')
      .map((b) => ({
        id: b.id,
        date: b.bookingDate,
        name: b.renterName,
        particulars: `${spaces.find((sp) => sp.id === b.rentalSpaceId)?.name ?? 'Space'} Rental`,
        category: 'Rental Income',
        bankAccount: 'Cash on Hand',
        // What was actually collected (down payment or full settlement), not
        // the contract price — see useBankBalances for the same fallback.
        amount: safeAmount(b.amountPaid ?? b.totalAmount),
        receiptType: b.receipt ? RECEIPT_KIND_LABELS[b.receipt.receiptType] : undefined,
        sourceModule: 'rental'
      }))
    // Daily Collections' hand-entered rows — only the categories with no automated source of
    // their own (BC Fee/CSF/ICCG). The NES/Mem. Reg./Rentals columns on that same form are
    // skipped here since fromSales/cashReceipts/fromRentals above already count those
    // amounts from their real records — re-adding them from a manual entry would double-count.
    const fromDailyCollections: JournalDisplayRow[] = dailyCollectionReports.flatMap((r) =>
      r.manualReceipts.flatMap((line) => {
        const rows: JournalDisplayRow[] = []
        const push = (category: string, amount: number) => {
          if (amount > 0) {
            rows.push({
              id: `${line.id}-${category}`,
              date: r.date,
              name: line.receivedFrom,
              particulars: `${category} (${line.siNo})`,
              reference: line.siNo,
              category,
              bankAccount: 'Cash on Hand',
              amount: safeAmount(amount),
              sourceModule: 'daily-collections-manual'
            })
          }
        }
        push('BC Fee', line.bcFee)
        push('CSF', line.csf)
        push('CGS', line.iccg)
        return rows
      })
    )
    return [...fromManual, ...fromSales, ...fromRentals, ...fromDailyCollections].sort((a, b) =>
      a.date < b.date ? 1 : -1
    )
  }, [cashReceipts, sales, bookings, spaces, dailyCollectionReports])

  const disbursementRows: JournalDisplayRow[] = useMemo(
    () =>
      [
        ...getExpenseVouchers(vouchers).map((v) => ({
          id: v.id,
          date: v.date,
          name: v.payee,
          particulars: v.particulars,
          reference: v.checkNumber ? `Check ${v.checkNumber}` : v.voucherNumber,
          category: v.accountLines[0]?.account ?? 'General',
          bankAccount: v.bankAccountRef ?? 'Cash on Hand',
          amount: safeAmount(v.amount)
        })),
        ...cashAdvanceReimbursementRows.map(({ voucher: v, amount }) => ({
          id: `${v.id}-reimbursement`,
          date: v.date,
          name: v.payee,
          particulars: v.particulars,
          reference: v.voucherNumber,
          category: 'Cash Advance Reimbursement',
          bankAccount: v.bankAccountRef ?? 'Cash on Hand',
          amount: safeAmount(amount)
        }))
      ].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [vouchers, cashAdvanceReimbursementRows]
  )

  // The Summary covers the period only; the journals filter receiptRows/disbursementRows
  // themselves (see SCRD.tsx), so those stay all-time.
  const periodReceiptRows = useMemo(
    () => receiptRows.filter((r) => periodPosition(r.date, range) === 'in'),
    [receiptRows, range]
  )
  const periodDisbursementRows = useMemo(
    () => disbursementRows.filter((r) => periodPosition(r.date, range) === 'in'),
    [disbursementRows, range]
  )

  // Matches the Council's real SCRD format: NES Sales, Rental Income, Interest
  // Income and Other Income are their own sections; everything else manually
  // recorded falls under "A. General Operations".
  const nesSalesTotal = useMemo(
    () =>
      periodReceiptRows
        .filter((r) => r.category === 'NES Sales')
        .reduce((sum, r) => sum + r.amount, 0),
    [periodReceiptRows]
  )
  const rentalIncomeTotal = useMemo(
    () =>
      periodReceiptRows
        .filter((r) => r.category === 'Rental Income')
        .reduce((sum, r) => sum + r.amount, 0),
    [periodReceiptRows]
  )
  const interestIncomeFromReceipts = useMemo(
    () =>
      periodReceiptRows
        .filter((r) => r.category === 'Interest Income')
        .reduce((sum, r) => sum + r.amount, 0),
    [periodReceiptRows]
  )
  const interestIncome = interestIncomeFromReceipts + manualInterestIncome

  const otherIncomeCategories = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of periodReceiptRows) {
      if (r.category !== 'Other Operations') continue
      map.set(r.particulars, (map.get(r.particulars) ?? 0) + r.amount)
    }
    const rows = Array.from(map.entries()).map(([category, amount]) => ({ category, amount }))
    if (manualOtherIncome)
      rows.push({ category: t('scrd.summary.otherIncomeManualEntry'), amount: manualOtherIncome })
    return rows
  }, [periodReceiptRows, manualOtherIncome, t])

  const generalReceiptCategories = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of periodReceiptRows) {
      if (RECEIPT_SECTION_CATEGORIES.includes(r.category)) continue
      map.set(r.category, (map.get(r.category) ?? 0) + r.amount)
    }
    return Array.from(map.entries()).map(([category, amount]) => ({
      category: RECEIPT_CATEGORY_LABELS[category] ?? category,
      amount
    }))
  }, [periodReceiptRows])

  // Restocks recorded here plus purchase orders received on gspis-app, same total as its SCRD.
  const nesPurchases = useMemo(
    () => [
      ...purchases.map((p) => ({ date: p.date, amount: safeAmount(p.amount) })),
      ...receivedPurchaseOrders.map((po) => ({ date: po.receivedAt, amount: safeAmount(po.total) }))
    ],
    [purchases, receivedPurchaseOrders]
  )
  const nesPurchasesTotal = useMemo(
    () =>
      nesPurchases
        .filter((p) => periodPosition(p.date, range) === 'in')
        .reduce((sum, p) => sum + p.amount, 0),
    [nesPurchases, range]
  )

  const disbursementCategoryTotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const v of getExpenseVouchers(vouchers)) {
      if (periodPosition(v.date, range) !== 'in') continue
      for (const line of v.accountLines) {
        if (line.debit) map.set(line.account, (map.get(line.account) ?? 0) + safeAmount(line.debit))
      }
    }
    for (const { voucher, amount } of cashAdvanceReimbursementRows) {
      if (periodPosition(voucher.date, range) !== 'in') continue
      map.set(
        'Cash Advance Reimbursement',
        (map.get('Cash Advance Reimbursement') ?? 0) + safeAmount(amount)
      )
    }
    return Array.from(map.entries()).map(([category, amount]) => ({ category, amount }))
  }, [vouchers, cashAdvanceReimbursementRows, range])

  const generalDisbursementCategories = useMemo(
    () =>
      disbursementCategoryTotals.filter(
        (c) => bucketDisbursementCategory(c.category) === 'general'
      ),
    [disbursementCategoryTotals]
  )
  const capitalOutlayCategories = useMemo(
    () =>
      disbursementCategoryTotals.filter(
        (c) => bucketDisbursementCategory(c.category) === 'capital'
      ),
    [disbursementCategoryTotals]
  )
  const otherExpenseCategories = useMemo(
    () =>
      disbursementCategoryTotals.filter((c) => bucketDisbursementCategory(c.category) === 'other'),
    [disbursementCategoryTotals]
  )

  const receiptTotal =
    periodReceiptRows.reduce((sum, r) => sum + r.amount, 0) +
    manualInterestIncome +
    manualOtherIncome
  const disbursementTotal =
    periodDisbursementRows.reduce((sum, r) => sum + r.amount, 0) + nesPurchasesTotal
  // Everything dated before From, carried into the period on top of the banks' opening balances.
  const beginningBalance = useMemo(() => {
    const before = (date: string | undefined) => periodPosition(date, range) === 'before'
    const receiptsBefore = receiptRows
      .filter((r) => before(r.date))
      .reduce((sum, r) => sum + r.amount, 0)
    const disbursementsBefore =
      disbursementRows.filter((r) => before(r.date)).reduce((sum, r) => sum + r.amount, 0) +
      nesPurchases.filter((p) => before(p.date)).reduce((sum, p) => sum + p.amount, 0)
    return openingBalanceTotal + receiptsBefore - disbursementsBefore
  }, [openingBalanceTotal, receiptRows, disbursementRows, nesPurchases, range])
  const endingBalance = beginningBalance + receiptTotal - disbursementTotal

  // Each account's balance at From (its opening balance plus its movements before the period),
  // what moved in and out during the period, and its balance at To. Layers the session-local
  // manual income entries on top — "Cash on Hand" and the Cordillera Bank account (the
  // interest-bearing one on the real ledger) absorb them, same special-casing the hardcoded
  // version of this had. Never fed back into banks/{id}.currentBalance: useBankBalances persists
  // the all-time balance on its own, so neither a period nor an unsaved manual entry here can
  // make the persisted total flicker for other viewers/mobile.
  const bankAccountBalances: BankAccountBalance[] = useMemo(
    () =>
      banks.map((bank) => {
        const account = bankDisplayName(bank)
        let opening = safeAmount(bank.openingBalance)
        let receipts = 0
        let disbursements = 0
        for (const m of movements) {
          if (m.account !== account) continue
          const position = periodPosition(m.date, range)
          if (position === 'before') opening += m.kind === 'receipt' ? m.amount : -m.amount
          else if (position === 'in' && m.kind === 'receipt') receipts += m.amount
          else if (position === 'in') disbursements += m.amount
        }
        receipts +=
          (account === 'Cordillera Bank #8104' ? manualInterestIncome : 0) +
          (account === 'Cash on Hand' ? manualOtherIncome : 0)
        return {
          id: bank.id,
          account,
          opening,
          receipts,
          disbursements,
          closing: opening + receipts - disbursements
        }
      }),
    [banks, movements, range, manualInterestIncome, manualOtherIncome]
  )

  return {
    monthLabel,
    periodLabel,
    banks,
    addBank,
    deleteBank,
    restoreBank,
    setOpeningBalance,
    manualInterestIncome,
    setManualInterestIncome,
    manualOtherIncome,
    setManualOtherIncome,
    beginningBalance,
    receiptRows,
    disbursementRows,
    nesSalesTotal,
    rentalIncomeTotal,
    interestIncome,
    otherIncomeCategories,
    generalReceiptCategories,
    nesPurchasesTotal,
    generalDisbursementCategories,
    capitalOutlayCategories,
    otherExpenseCategories,
    receiptTotal,
    disbursementTotal,
    endingBalance,
    bankAccountBalances
  }
}
