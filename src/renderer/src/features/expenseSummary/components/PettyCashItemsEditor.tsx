import { useMemo } from 'react'
import { CornerDownRight, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { FieldInput, FieldSelect } from '@/shared/components/ui/FormField'
import { formatCurrency } from '@/shared/lib/utils'
import {
  expenseSummaryTotal,
  PETTY_CASH_COLUMNS,
  type ExpenseSummaryItem
} from '../types/expenseSummary.types'

interface PettyCashItemsEditorProps {
  items: ExpenseSummaryItem[]
  onAdd: () => void
  // Another particulars row under the same PCV (its date and PCV No. carried over), placed
  // right below it — one Petty Cash Voucher slip can pay for several things at once.
  onAddBelow: (id: string) => void
  onRemove: (id: string) => void
  onUpdate: (id: string, patch: Partial<ExpenseSummaryItem>) => void
}

// Each row is charged to one of the sheet's fixed columns (PETTY_CASH_COLUMNS). A row saved
// with some other category keeps it as an extra choice, so opening it never blanks it out.
function columnOptions(current: string) {
  const fixed: string[] = [...PETTY_CASH_COLUMNS]
  const options = current && !fixed.includes(current) ? [...fixed, current] : fixed
  return options.map((c) => ({ value: c, label: c }))
}

// The Petty Cash Fund Expenses rows — Date, PCV No., Particulars, OR No., Category, Amount —
// edited both inside the Petty Cash voucher's own form (NewVoucherModal) and from the
// Vouchers list's receipt icon (ExpenseSummaryModal), so the two never drift apart.
export function PettyCashItemsEditor({
  items,
  onAdd,
  onAddBelow,
  onRemove,
  onUpdate
}: PettyCashItemsEditorProps) {
  const { t } = useTranslation()
  const total = expenseSummaryTotal(items)
  const categorySubtotals = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of items) {
      if (!item.amount) continue
      const category = item.category.trim() || 'Other'
      map.set(category, (map.get(category) ?? 0) + item.amount)
    }
    return [...map.entries()]
  }, [items])

  const headerStyle = {
    fontSize: 10.5,
    fontWeight: 700,
    color: 'var(--text-muted)',
    textTransform: 'uppercase' as const
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 8, padding: '0 76px 0 0', ...headerStyle }}>
        <span style={{ width: 130, flexShrink: 0 }}>{t('expenseSummary.field.date')}</span>
        <span style={{ width: 90, flexShrink: 0 }}>{t('expenseSummary.field.pcvNumber')}</span>
        <span style={{ flex: 1 }}>{t('expenseSummary.field.particulars')}</span>
        <span style={{ width: 90, flexShrink: 0 }}>{t('expenseSummary.field.orNumber')}</span>
        <span style={{ width: 160, flexShrink: 0 }}>
          {t('expenseSummary.field.pettyCashColumn')}
        </span>
        <span style={{ width: 100, flexShrink: 0, textAlign: 'right' }}>
          {t('expenseSummary.field.amount')}
        </span>
      </div>
      {items.map((item) => (
        <div key={item.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <FieldInput
            type="date"
            value={item.date}
            onChange={(e) => onUpdate(item.id, { date: e.target.value })}
            style={{ width: 130, flexShrink: 0 }}
          />
          <FieldInput
            value={item.pcvNumber ?? ''}
            onChange={(e) => onUpdate(item.id, { pcvNumber: e.target.value })}
            style={{ width: 90, flexShrink: 0 }}
          />
          <FieldInput
            value={item.particulars}
            onChange={(e) => onUpdate(item.id, { particulars: e.target.value })}
            placeholder={t('expenseSummary.field.pettyCashParticularsPlaceholder')}
            style={{ flex: 1, minWidth: 0 }}
          />
          <FieldInput
            value={item.orNumber}
            onChange={(e) => onUpdate(item.id, { orNumber: e.target.value })}
            style={{ width: 90, flexShrink: 0 }}
          />
          <FieldSelect
            value={item.category}
            onChange={(e) => onUpdate(item.id, { category: e.target.value })}
            placeholder={t('expenseSummary.field.pettyCashCategoryPlaceholder')}
            options={columnOptions(item.category)}
            style={{ width: 160, flexShrink: 0 }}
          />
          <FieldInput
            type="number"
            min={0}
            value={item.amount || ''}
            onChange={(e) => onUpdate(item.id, { amount: parseFloat(e.target.value) || 0 })}
            placeholder="0.00"
            style={{ width: 100, flexShrink: 0, textAlign: 'right' }}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAddBelow(item.id)}
            title={t('expenseSummary.addParticularsBelow')}
            aria-label={t('expenseSummary.addParticularsBelow')}
            style={{ width: 30, height: 30, padding: 0, flexShrink: 0 }}
          >
            <CornerDownRight size={13} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onRemove(item.id)}
            disabled={items.length <= 1}
            aria-label={t('common.delete')}
            style={{ width: 30, height: 30, padding: 0, flexShrink: 0 }}
          >
            <Trash2 size={13} color="#f87171" />
          </Button>
        </div>
      ))}
      <Button
        variant="secondary"
        size="sm"
        leftIcon={<Plus size={12} />}
        onClick={onAdd}
        style={{ alignSelf: 'flex-start' }}
      >
        {t('expenseSummary.addParticulars')}
      </Button>
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
          fontSize: 13,
          fontWeight: 700,
          paddingTop: 8,
          marginTop: 2,
          borderTop: '1px solid var(--border-subtle)',
          color: 'var(--text-primary)'
        }}
      >
        <span>{t('expenseSummary.total')}:</span>
        <span>{formatCurrency(total)}</span>
      </div>
      {categorySubtotals.length > 0 && (
        // The sheet's Subtotal row — also exactly the debit lines saving puts on the voucher.
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            gap: '4px 16px',
            fontSize: 12,
            color: 'var(--text-secondary)'
          }}
        >
          {categorySubtotals.map(([category, amount]) => (
            <span key={category}>
              {category}: <strong>{formatCurrency(amount)}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
