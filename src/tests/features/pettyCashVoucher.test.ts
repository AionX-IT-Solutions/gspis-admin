import { describe, expect, it } from 'vitest'
import {
  derivePettyCashLines,
  getExpenseVouchers,
  isPettyCashVoucher,
  expenseVoucherDebitLines
} from '@/features/vouchers/lib/expenseVouchers'
import {
  computeBudgetAutoActuals,
  normalizeCategoryName
} from '@/features/budget/lib/budgetAutoActuals'
import type { Voucher } from '@/features/vouchers/types/vouchers.types'
import {
  emptyExpenseSummaryItem,
  insertItemBelow
} from '@/features/expenseSummary/types/expenseSummary.types'
import type { BudgetCategory } from '@/features/budget/types/budget.types'
import type { BudgetSourceMapping } from '@/features/budget/types/budgetSourceMapping.types'

// The Council's sheet this mirrors: PCV 212789-212796, ₱4,333.35 across four columns.
const items = [
  { category: 'Miscellaneous', amount: 100 },
  { category: 'Office Supplies', amount: 475 },
  { category: 'Office Supplies', amount: 2188 },
  { category: 'Office Supplies', amount: 430.35 },
  { category: 'Transportation', amount: 50 },
  { category: 'Office Supplies', amount: 170 },
  { category: 'Maintenance - Linens', amount: 570 },
  { category: 'Miscellaneous', amount: 350 }
]

const pettyCashVoucher = (patch: Partial<Voucher> = {}): Voucher =>
  ({
    id: 'pcv-1',
    voucherNumber: '2026 - 12 - 203860',
    voucherType: 'check_voucher',
    pettyCash: true,
    date: '2026-12-05T00:00:00.000Z',
    status: 'approved',
    accountLines: [],
    amount: 0,
    ...patch
  }) as Voucher

describe('derivePettyCashLines', () => {
  it('sums one debit line per category and totals the voucher', () => {
    const { accountLines, amount } = derivePettyCashLines(items, [])
    expect(amount).toBeCloseTo(4333.35)
    expect(accountLines).toEqual([
      { account: 'Miscellaneous', debit: 450, credit: 0 },
      { account: 'Office Supplies', debit: expect.closeTo(3263.35), credit: 0 },
      { account: 'Transportation', debit: 50, credit: 0 },
      { account: 'Maintenance - Linens', debit: 570, credit: 0 }
    ])
  })

  it('keeps an itemized credit account, re-totalled so the voucher still balances', () => {
    const { accountLines } = derivePettyCashLines(items, [
      { account: 'Office Supplies', debit: 100, credit: 0 },
      { account: 'LBP Savings', description: 'Check 0012', debit: 0, credit: 100 }
    ])
    const credit = accountLines.filter((l) => l.credit > 0)
    expect(credit).toEqual([
      {
        account: 'LBP Savings',
        description: 'Check 0012',
        debit: 0,
        credit: expect.closeTo(4333.35)
      }
    ])
  })
})

describe('insertItemBelow', () => {
  it('adds a row under the clicked one with its date and PCV No.', () => {
    const rows = [
      { ...emptyExpenseSummaryItem(), id: 'a', date: '2026-12-01', pcvNumber: '212792' },
      { ...emptyExpenseSummaryItem(), id: 'b', date: '2026-12-03', pcvNumber: '212796' }
    ]
    const next = insertItemBelow(rows, 'a')
    expect(next.map((r) => r.id).slice(0, 1)).toEqual(['a'])
    expect(next[1]).toMatchObject({ date: '2026-12-01', pcvNumber: '212792', amount: 0 })
    expect(next[2].id).toBe('b')
  })
})

describe('petty cash as a disbursement', () => {
  it('is still an expense voucher', () => {
    const v = pettyCashVoucher()
    expect(isPettyCashVoucher(v)).toBe(true)
    expect(getExpenseVouchers([v])).toEqual([v])
  })

  it('splits its total across its debit lines, a plain Check Voucher stays on its first line', () => {
    const derived = derivePettyCashLines(items, [])
    const pcv = pettyCashVoucher(derived)
    expect(expenseVoucherDebitLines(pcv).map((l) => [l.account, l.amount])).toEqual(
      derived.accountLines.map((l) => [l.account, l.debit])
    )
    const plain = pettyCashVoucher({
      pettyCash: undefined,
      amount: 300,
      accountLines: [
        { account: 'Utilities', debit: 200, credit: 0 },
        { account: 'Repairs', debit: 100, credit: 0 }
      ]
    })
    expect(expenseVoucherDebitLines(plain)).toEqual([{ account: 'Utilities', amount: 300 }])
  })

  it('counts each PCV column against its own Council Budget line', () => {
    const lines = ['Office Supplies', 'Maintenance'].map(
      (name, i) =>
        ({ id: `line-${i}`, fiscalYear: '2026-2027', section: 'expense', name }) as BudgetCategory
    )
    const mappings = lines.map(
      (l) =>
        ({
          id: `m-${l.id}`,
          categoryName: normalizeCategoryName(l.name),
          rules: [{ id: 'r', sourceTypes: ['voucher'], voucherCategories: [l.name] }]
        }) as BudgetSourceMapping
    )
    const result = computeBudgetAutoActuals(lines, '2026-2027', {
      vouchers: [pettyCashVoucher(derivePettyCashLines(items, []))],
      sourceMappings: mappings,
      cashReceipts: [],
      sales: [],
      bookings: [],
      spaces: [],
      payroll: []
    } as unknown as Parameters<typeof computeBudgetAutoActuals>[2])
    const total = (id: string) => result.get(id)?.months.reduce((s, v) => s + v, 0)
    expect(total('line-0')).toBeCloseTo(3263.35)
    expect(total('line-1')).toBeCloseTo(570)
  })
})
