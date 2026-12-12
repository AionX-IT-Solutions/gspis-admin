import { describe, expect, it } from 'vitest'
import {
  computeBudgetAutoActuals,
  normalizeCategoryName
} from '@/features/budget/lib/budgetAutoActuals'
import type { BudgetCategory } from '@/features/budget/types/budget.types'
import type { BudgetSourceMapping } from '@/features/budget/types/budgetSourceMapping.types'
import type { CashReceipt } from '@/features/scrd/types/cashReceipts.types'

const FISCAL_YEAR = '2026-2027'

const incomeLine = {
  id: 'line-1',
  fiscalYear: FISCAL_YEAR,
  section: 'income',
  name: '1. Council Support Fund'
} as BudgetCategory

// The Troop Registration council share (Council Action Remittance), as registrationCashReceipts.ts
// now posts it.
const troopRemittance = {
  date: '2026-11-26',
  category: 'Council Support Fund',
  amount: 50,
  sourceModule: 'troop-membership'
} as CashReceipt

const manualCsfVoucher = {
  date: '2026-11-26',
  category: 'Council Support Fund',
  amount: 300,
  sourceModule: 'voucher'
} as CashReceipt

const actualsFor = (voucherCategories: string[], cashReceipts: CashReceipt[]) => {
  const mapping = {
    id: 'mapping-1',
    categoryName: normalizeCategoryName(incomeLine.name),
    rules: [{ id: 'rule-1', sourceTypes: ['voucher'], voucherCategories }]
  } as BudgetSourceMapping
  const entry = computeBudgetAutoActuals([incomeLine], FISCAL_YEAR, {
    sales: [],
    bookings: [],
    spaces: [],
    vouchers: [],
    payroll: [],
    cashReceipts,
    sourceMappings: [mapping]
  }).get(incomeLine.id)
  return entry?.months.reduce((sum, amount) => sum + amount, 0)
}

describe('Troop Council Action Remittance posted as Council Support Fund', () => {
  it('counts on a Budget line linked to Council Support Fund', () => {
    expect(actualsFor(['Council Support Fund'], [troopRemittance])).toBe(50)
  })

  it('keeps a Budget line saved with the old "Membership" tick counting it', () => {
    expect(actualsFor(['Membership'], [troopRemittance])).toBe(50)
  })

  it('does not pull other Council Support Fund receipts into an old "Membership" link', () => {
    expect(actualsFor(['Membership'], [troopRemittance, manualCsfVoucher])).toBe(50)
  })

  it('counts each receipt once when both are ticked', () => {
    expect(
      actualsFor(['Membership', 'Council Support Fund'], [troopRemittance, manualCsfVoucher])
    ).toBe(350)
  })
})
