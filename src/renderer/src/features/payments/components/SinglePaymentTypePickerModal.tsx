import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/shared/components/ui/Modal'
import type { SinglePaymentType } from '../types/combinedPayment.types'

interface SinglePaymentTypePickerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  options: { type: SinglePaymentType; label: string }[]
  onSelect: (type: SinglePaymentType) => void
}

const optionStyle: CSSProperties = {
  textAlign: 'left',
  width: '100%',
  padding: '14px 16px',
  borderRadius: 10,
  border: '1px solid var(--border-default)',
  background: 'transparent',
  cursor: 'pointer',
  transition: 'background-color 0.15s, border-color 0.15s'
}

/** "Record Payment"'s first step — which single-applicant module (OAVF/Career Woman, Honorary
 *  Member, Associate Member, Council Board) this payment is for. The caller then opens that module's own
 *  unpaid-registration picker and Record Payment form. Same option-button look as
 *  ReceiptTypePickerModal. */
export function SinglePaymentTypePickerModal({
  open,
  onOpenChange,
  options,
  onSelect
}: SinglePaymentTypePickerModalProps) {
  const { t } = useTranslation()

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t('payments.singleTypePicker.title')}
      size="sm"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {options.map((option) => (
          <button
            key={option.type}
            type="button"
            style={optionStyle}
            onClick={() => onSelect(option.type)}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--accent-primary-subtle)'
              e.currentTarget.style.borderColor = 'var(--accent-primary)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent'
              e.currentTarget.style.borderColor = 'var(--border-default)'
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
              {option.label}
            </div>
          </button>
        ))}
      </div>
    </Modal>
  )
}
