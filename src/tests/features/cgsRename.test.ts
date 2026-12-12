import { describe, expect, it } from 'vitest'
import {
  computeBudgetAutoActuals,
  normalizeCategoryName
} from '@/features/budget/lib/budgetAutoActuals'
import type { BudgetCategory } from '@/features/budget/types/budget.types'
import type { BudgetSourceMapping } from '@/features/budget/types/budgetSourceMapping.types'
import { RESERVED_AUTO_CATEGORIES } from '@/features/scrd/lib/registrationCashReceipts'
import type { CashReceipt } from '@/features/scrd/types/cashReceipts.types'

const FISCAL_YEAR = '2026-2027'

const incomeLine = {
  id: 'line-1',
  fiscalYear: FISCAL_YEAR,
  section: 'income',
  name: 'Registration Fees'
} as BudgetCategory

const mappingTo = (voucherCategories: string[]) =>
  ({
    id: 'mapping-1',
    categoryName: normalizeCategoryName(incomeLine.name),
    rules: [{ id: 'rule-1', sourceTypes: ['voucher'], voucherCategories }]
  }) as BudgetSourceMapping

const actualsFor = (voucherCategories: string[]) => {
  const entry = computeBudgetAutoActuals([incomeLine], FISCAL_YEAR, {
    sales: [],
    bookings: [],
    spaces: [],
    vouchers: [],
    payroll: [],
    cashReceipts: [
      { date: '2026-08-15', category: 'CGS Registration Fee', amount: 100 } as CashReceipt
    ],
    sourceMappings: [mappingTo(voucherCategories)]
  }).get(incomeLine.id)
  return entry?.months.reduce((sum, amount) => sum + amount, 0)
}

describe('renaming ICCG to CGS', () => {
  it('keeps a Budget income line linked under the old name counting its receipts', () => {
    expect(actualsFor(['ICCG Registration Fee'])).toBe(100)
  })

  it('counts a Budget income line linked under the new name', () => {
    expect(actualsFor(['CGS Registration Fee'])).toBe(100)
  })

  it('still keeps vouchers under the old name out of Cash Receipts, so nothing counts twice', () => {
    expect(RESERVED_AUTO_CATEGORIES).toContain('ICCG Registration Fee')
    expect(RESERVED_AUTO_CATEGORIES).toContain('CGS Registration Fee')
  })
})
