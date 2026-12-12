import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BudgetSectionTable } from '@/features/budget/components/BudgetSectionTable'
import { groupCategories, sectionTotals } from '@/features/budget/lib/budgetCalculations'
import type { BudgetCategory } from '@/features/budget/types/budget.types'
import { ReportRow } from '@/features/accounting/components/ReportRow'
import { StatCard } from '@/features/dashboard/components/StatCard'
import { addTable, createPdf } from '@/shared/lib/pdfExport'
import { buildTable } from '@/shared/lib/docxExport'
import { formatCurrency } from '@/shared/lib/utils'
import { isNegativeAmount, isNegativeAmountText } from '@/shared/lib/negativeAmount'

const { t } = vi.hoisted(() => ({ t: (key: string) => key }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t, i18n: { language: 'en' } })
}))

const RED = 'rgb(239, 68, 68)'
const PLAIN = 'var(--text-primary)'
const months = (first: number) => [first, ...Array<number>(11).fill(0)]

function line(overrides: Partial<BudgetCategory>): BudgetCategory {
  return {
    id: 'c1',
    fiscalYear: '2026-2027',
    section: 'expense',
    group: 'I. OPERATIONS',
    subGroup: 'A. Personnel',
    name: 'Salaries',
    order: 1,
    budgetedAmount: 1000,
    monthlyActuals: months(0),
    priorYearBudget: 0,
    priorYearActual: 0,
    priorYearMonthlyActuals: [],
    ...overrides
  } as BudgetCategory
}

describe('telling a negative amount', () => {
  it('counts an amount below zero once rounded to the centavo', () => {
    expect(isNegativeAmount(-0.01)).toBe(true)
    expect(isNegativeAmount(-0.004)).toBe(false)
    expect(isNegativeAmount(0)).toBe(false)
    expect(isNegativeAmount(12)).toBe(false)
  })

  it('reads a negative amount that is already text', () => {
    for (const text of ['-1,250.00', '-₱1,250.00', '₱-1,250.00', '(1,250.00)', '−₱5.00']) {
      expect(isNegativeAmountText(text)).toBe(true)
    }
  })

  it('leaves any other text alone', () => {
    for (const text of ['1,250.00', '₱1,250.00', '-0.00', '-', '—', '2026-11-09', '-5 days', '']) {
      expect(isNegativeAmountText(text)).toBe(false)
    }
  })
})

describe('Council Budget colours a favorable variance green and a negative one red', () => {
  const renderExpenses = (items: BudgetCategory[]) =>
    render(
      <BudgetSectionTable
        section="expense"
        groups={groupCategories(items, 'expense')}
        canManage={false}
        onEdit={() => {}}
        onDelete={() => {}}
        onAddLine={() => {}}
      />
    )

  it('shows an expense under budget as positive and green', () => {
    renderExpenses([line({ budgetedAmount: 1000, monthlyActuals: months(400) })])
    const cells = screen.getAllByText(formatCurrency(600))
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of cells) expect(cell.style.color).toBe('rgb(52, 211, 153)')
  })

  it('shows an expense over budget as negative and red', () => {
    renderExpenses([line({ budgetedAmount: 1000, monthlyActuals: months(1500) })])
    const cells = screen.getAllByText(formatCurrency(-500))
    expect(cells.length).toBeGreaterThan(0)
    for (const cell of cells) expect(cell.style.color).toBe(RED)
  })

  it('keeps income variance as actual minus budget', () => {
    const income = line({
      section: 'income',
      budgetedAmount: 1000,
      monthlyActuals: months(400)
    })
    expect(sectionTotals([income], 'income').variance).toBe(-600)
    expect(
      sectionTotals([line({ budgetedAmount: 1000, monthlyActuals: months(400) })], 'expense')
        .variance
    ).toBe(600)
  })

  it('shows a negative actual in red', () => {
    renderExpenses([line({ budgetedAmount: 0, monthlyActuals: months(-200) })])
    for (const cell of screen.getAllByText(formatCurrency(-200))) expect(cell.style.color).toBe(RED)
  })
})

describe('Profit & Loss and the stat cards show a negative amount in red', () => {
  it('shows a negative line in red', () => {
    render(<ReportRow label="Refunds" value={-250} />)
    expect(screen.getByText(formatCurrency(-250)).style.color).toBe(RED)
  })

  it('keeps a positive line its normal colour', () => {
    render(<ReportRow label="Sales" value={250} />)
    expect(screen.getByText(formatCurrency(250)).style.color).toBe(PLAIN)
  })

  it('shows a negative figure on a stat card in red', () => {
    render(
      <StatCard
        title="Total Cash & Bank Balance"
        value={formatCurrency(-1000)}
        icon={null}
        color="#0ea5e9"
      />
    )
    expect(screen.getByText(formatCurrency(-1000)).style.color).toBe(RED)
  })
})

describe('report exports print a negative amount in red', () => {
  const redCalls = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.filter((args) => JSON.stringify(args).includes('239,68,68'))

  it('colours a negative cell of a PDF table', () => {
    const doc = createPdf()
    const spy = vi.spyOn(doc, 'setTextColor')
    addTable(doc, {
      head: [['Line', 'Amount']],
      body: [
        ['Refund', '-250.00'],
        ['Sale', '250.00']
      ],
      startY: 20
    })
    expect(redCalls(spy).length).toBeGreaterThan(0)
  })

  it('prints a PDF table with no negative amount without red', () => {
    const doc = createPdf()
    const spy = vi.spyOn(doc, 'setTextColor')
    addTable(doc, { head: [['Line', 'Amount']], body: [['Sale', '250.00']], startY: 20 })
    expect(redCalls(spy)).toEqual([])
  })

  it('colours a negative cell of a Word table, and nothing else', () => {
    expect(JSON.stringify(buildTable(['Line', 'Amount'], [['Refund', '-250.00']]))).toContain(
      'EF4444'
    )
    expect(JSON.stringify(buildTable(['Line', 'Amount'], [['Sale', '250.00']]))).not.toContain(
      'EF4444'
    )
  })
})
