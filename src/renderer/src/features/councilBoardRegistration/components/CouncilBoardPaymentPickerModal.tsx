import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/shared/components/ui/Modal'
import { FieldInput } from '@/shared/components/ui/FormField'
import { formatAmount } from '@/shared/lib/utils'
import { useCouncilBoardRegistrationStore } from '../store/councilBoardRegistration.store'
import {
  allocationGrandTotal,
  type CouncilBoardRegistration
} from '../types/councilBoardRegistration.types'

interface CouncilBoardPaymentPickerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (registration: CouncilBoardRegistration) => void
}

/** Picks which unpaid Council Board filing to record a payment against, opened from the
 *  Payments module's own "Record Payment" button — scoped to filings with no AR No. yet
 *  (already-paid ones are corrected via that same page's row action instead). Same shape as
 *  AssociateMemberPaymentPickerModal, keyed by school year + Nº since there's no applicant. */
export function CouncilBoardPaymentPickerModal({
  open,
  onOpenChange,
  onPick
}: CouncilBoardPaymentPickerModalProps) {
  const { t } = useTranslation()
  const registrations = useCouncilBoardRegistrationStore((s) => s.registrations)
  const [search, setSearch] = useState('')

  const unpaidRegistrations = useMemo(
    () =>
      registrations
        .filter((r) => !r.arNumber)
        .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied)),
    [registrations]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return unpaidRegistrations
    return unpaidRegistrations.filter(
      (r) => r.schoolYear.toLowerCase().includes(q) || (r.controlNo ?? '').toLowerCase().includes(q)
    )
  }, [unpaidRegistrations, search])

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t('councilBoardRegistration.payment.pickerTitle')}
      size="md"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <FieldInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('councilBoardRegistration.payment.pickerPlaceholder')}
          autoComplete="off"
        />
        <div style={{ maxHeight: 320, overflowY: 'auto' }}>
          {filtered.length === 0 && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '10px 4px' }}>
              {t('councilBoardRegistration.payment.pickerEmpty')}
            </p>
          )}
          {filtered.map((r) => (
            <div
              key={r.id}
              onClick={() => onPick(r)}
              style={{
                padding: '10px 12px',
                cursor: 'pointer',
                borderBottom: '1px solid var(--border-subtle)',
                fontSize: 13,
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12
              }}
            >
              <span style={{ fontWeight: 600 }}>{r.schoolYear}</span>
              <span style={{ color: 'var(--text-muted)' }}>
                {r.controlNo ? `Nº ${r.controlNo} · ` : ''}
                {`₱${formatAmount(allocationGrandTotal(r.allocation))}`}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  )
}
