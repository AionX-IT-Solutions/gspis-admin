import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/shared/components/ui/Modal'
import { Button } from '@/shared/components/ui/Button'
import { FormField, FieldInput, FieldSelect } from '@/shared/components/ui/FormField'
import { ReceiptFieldsSection } from '@/shared/components/receipts/ReceiptFieldsSection'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { formatAmount } from '@/shared/lib/utils'
import type { ReceiptKind } from '@/shared/types/receipt.types'
import type { CombinedEntityCandidate } from '../types/combinedPayment.types'
import { useRecordCombinedBulkPaymentModal } from '../hooks/useRecordCombinedBulkPaymentModal'

interface RecordCombinedBulkPaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialReceiptType: ReceiptKind
}

// Only the types this flow's own district-scoped roster can ever produce a candidate for — a
// narrower set than Payments.tsx's own PaymentType, which also covers types (like 'oavf') that
// show up in that page's display table but never go through this roster-candidate flow at all
// (OAVF has no roster to bulk-pay; see OavfPaymentPickerModal/RecordOavfPaymentModal instead).
type SectionType = CombinedEntityCandidate['type']

const DISTRICT_OPTIONS = ILOCOS_SUR_DISTRICTS.map((d) => ({ value: d, label: d }))

const SECTION_TYPES: SectionType[] = [
  'troops',
  'barangayCommittee',
  'districtCommittee',
  'trefoilGuild',
  'iccgRegistration'
]

function peso(n: number): string {
  return `₱${formatAmount(n)}`
}

// Troops/ICCG bill more than one headcount bucket at once (Girls+Leaders, Girls+Adults) — a
// plain "{{count}} member(s)" would hide that the amount shown already includes the
// Leader/Co-Leader or Adults share, not just the roster count. Barangay/District Committee/
// Trefoil Guild only ever have the one bucket, so they keep the plain count.
function countLabel(
  c: CombinedEntityCandidate,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  if (c.type === 'troops') {
    return c.leaderCount > 0
      ? t('payments.record.troopMemberCount', { members: c.memberCount, leaders: c.leaderCount })
      : t('payments.record.memberCount', { count: c.memberCount })
  }
  if (c.type === 'iccgRegistration') {
    return t('payments.record.iccgMemberCount', {
      girls: c.girlMemberIds.length,
      adults: c.adultMemberIds.length
    })
  }
  return t('payments.record.memberCount', { count: c.memberCount })
}

// The combined cross-type Record Bulk Payment screen — picks a district, then shows every
// Troop/Barangay Committee/District Committee/Trefoil Guild/ICCG roster in that district with
// something owed under the already-picked receipt type, grouped into sections with a checkbox
// each. See useRecordCombinedBulkPaymentModal's own comment for the full flow.
export function RecordCombinedBulkPaymentModal({
  open,
  onOpenChange,
  initialReceiptType
}: RecordCombinedBulkPaymentModalProps) {
  const { t } = useTranslation()
  const {
    form,
    setForm,
    candidates,
    selectedKeys,
    selected,
    toggleKey,
    selectAll,
    clearSelection,
    isServiceInvoice,
    grandTotal,
    officialReceiptLines,
    receiptFields,
    handleSubmit
  } = useRecordCombinedBulkPaymentModal(open, onOpenChange, initialReceiptType)

  const typeLabels: Record<SectionType, string> = {
    troops: t('payments.typePicker.troops'),
    barangayCommittee: t('payments.typePicker.barangayCommittee'),
    districtCommittee: t('payments.typePicker.districtCommittee'),
    trefoilGuild: t('payments.typePicker.trefoilGuild'),
    iccgRegistration: t('payments.typePicker.iccgRegistration')
  }

  const candidatesByType = useMemo(() => {
    const map = new Map<SectionType, CombinedEntityCandidate[]>()
    for (const type of SECTION_TYPES) map.set(type, [])
    for (const c of candidates) map.get(c.type)?.push(c)
    return map
  }, [candidates])

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t('payments.record.title')}
      size="xl"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" size="sm" onClick={handleSubmit}>
            {t('payments.record.submitButton')}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <FormField label={t('payments.record.districtLabel')} required>
          <FieldSelect
            value={form.district}
            onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))}
            options={DISTRICT_OPTIONS}
            placeholder={t('payments.record.districtPlaceholder')}
          />
        </FormField>

        {form.district && candidates.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {t('payments.record.noCandidates')}
          </div>
        )}

        {form.district && candidates.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {t('payments.record.selectedCount', {
                  count: selected.length,
                  total: candidates.length
                })}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                {isServiceInvoice && (
                  <Button variant="ghost" size="sm" onClick={selectAll}>
                    {t('payments.record.selectAll')}
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={clearSelection}>
                  {t('payments.record.clearSelection')}
                </Button>
              </div>
            </div>

            <div
              style={{
                border: '1px solid var(--border-subtle)',
                borderRadius: 8,
                maxHeight: 320,
                overflowY: 'auto'
              }}
            >
              {SECTION_TYPES.map((type) => {
                const rows = candidatesByType.get(type) ?? []
                if (rows.length === 0) return null
                return (
                  <div key={type} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <div
                      style={{
                        padding: '8px 12px',
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                        color: 'var(--text-muted)',
                        background: 'var(--surface-subtle, rgba(0,0,0,0.03))'
                      }}
                    >
                      {typeLabels[type]}
                    </div>
                    {rows.map((c) => (
                      <label
                        key={c.key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 12px',
                          cursor: 'pointer',
                          fontSize: 13
                        }}
                      >
                        <input
                          type={isServiceInvoice ? 'checkbox' : 'radio'}
                          name={isServiceInvoice ? undefined : 'acknowledgment-receipt-entity'}
                          checked={selectedKeys.has(c.key)}
                          onChange={() => toggleKey(c.key)}
                        />
                        <span style={{ flex: 1 }}>{c.entityName}</span>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {countLabel(c, t)}
                        </span>
                        <span style={{ fontWeight: 600, minWidth: 90, textAlign: 'right' }}>
                          {peso(c.previewAmount)}
                        </span>
                      </label>
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 13,
            fontWeight: 700,
            padding: '8px 10px',
            borderRadius: 8,
            background: 'var(--accent-primary-subtle)'
          }}
        >
          <span>{t('payments.record.totalLabel')}</span>
          <span>{peso(grandTotal)}</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
          <FormField label={t('troops.payment.dateLabel')} required>
            <FieldInput
              type="date"
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            />
          </FormField>
          <FormField label={t('troops.payment.paidByLabel')} required>
            <FieldInput
              value={form.paidByName}
              onChange={(e) => setForm((f) => ({ ...f, paidByName: e.target.value }))}
            />
          </FormField>
        </div>

        <ReceiptFieldsSection
          receiptType={receiptFields.receiptType}
          onReceiptTypeChange={receiptFields.setReceiptType}
          tin={receiptFields.tin}
          onTinChange={receiptFields.setTin}
          address={receiptFields.address}
          onAddressChange={receiptFields.setAddress}
          businessStyle={receiptFields.businessStyle}
          onBusinessStyleChange={receiptFields.setBusinessStyle}
          modeOfPayment={receiptFields.modeOfPayment}
          onModeOfPaymentChange={receiptFields.setModeOfPayment}
          checkNumber={receiptFields.checkNumber}
          onCheckNumberChange={receiptFields.setCheckNumber}
          officialReceiptLines={isServiceInvoice ? officialReceiptLines : []}
          officialReceiptTotalLabel={t('payments.record.totalLabel')}
          officialReceiptTotal={grandTotal}
          breakdown={receiptFields.breakdown}
          onBreakdownAmountChange={receiptFields.setBreakdownAmount}
          othersLabel={receiptFields.othersLabel}
          onOthersLabelChange={receiptFields.setOthersLabel}
          othersAmount={receiptFields.othersAmount}
          onOthersAmountChange={receiptFields.setOthersAmount}
          acknowledgmentTotal={receiptFields.acknowledgmentTotal}
          targetTotal={grandTotal}
        />
      </div>
    </Modal>
  )
}
