import { useTranslation } from 'react-i18next'
import { Modal } from '@/shared/components/ui/Modal'
import { Button } from '@/shared/components/ui/Button'
import { FormField, FieldInput } from '@/shared/components/ui/FormField'
import { ReceiptFieldsSection } from '@/shared/components/receipts/ReceiptFieldsSection'
import { formatAmount } from '@/shared/lib/utils'
import { useRecordCouncilBoardPaymentModal } from '../hooks/useRecordCouncilBoardPaymentModal'
import type { CouncilBoardRegistration } from '../types/councilBoardRegistration.types'
import type { ReceiptKind } from '@/shared/types/receipt.types'

interface RecordCouncilBoardPaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  registration: CouncilBoardRegistration | null
  initialReceiptType?: ReceiptKind
}

export function RecordCouncilBoardPaymentModal({
  open,
  onOpenChange,
  registration,
  initialReceiptType
}: RecordCouncilBoardPaymentModalProps) {
  const { t } = useTranslation()
  const { form, setForm, totalAmount, officialReceiptLines, receiptFields, handleSubmit } =
    useRecordCouncilBoardPaymentModal(open, onOpenChange, registration, initialReceiptType)

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t('councilBoardRegistration.payment.modalTitle', {
        schoolYear: registration?.schoolYear ?? ''
      })}
      size="lg"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" size="sm" onClick={handleSubmit}>
            {t('councilBoardRegistration.payment.submitButton')}
          </Button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 14 }}>
          {/* Read-only: the ALLOCATION lines on the form are where this amount is set. */}
          <FormField label={t('councilBoardRegistration.payment.amountLabel')}>
            <FieldInput value={`₱${formatAmount(totalAmount)}`} readOnly />
          </FormField>
          <FormField label={t('councilBoardRegistration.payment.dateLabel')} required>
            <FieldInput
              type="date"
              value={form.date}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
            />
          </FormField>
        </div>
        <FormField label={t('councilBoardRegistration.payment.paidByLabel')} required>
          <FieldInput
            aria-label={t('councilBoardRegistration.payment.paidByLabel')}
            value={form.paidByName}
            onChange={(e) => setForm((f) => ({ ...f, paidByName: e.target.value }))}
          />
        </FormField>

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
          officialReceiptLines={officialReceiptLines}
          officialReceiptTotalLabel={t('councilBoardRegistration.payment.totalLabel')}
          officialReceiptTotal={totalAmount}
          breakdown={receiptFields.breakdown}
          onBreakdownAmountChange={receiptFields.setBreakdownAmount}
          othersLabel={receiptFields.othersLabel}
          onOthersLabelChange={receiptFields.setOthersLabel}
          othersAmount={receiptFields.othersAmount}
          onOthersAmountChange={receiptFields.setOthersAmount}
          acknowledgmentTotal={receiptFields.acknowledgmentTotal}
          targetTotal={totalAmount}
        />
      </div>
    </Modal>
  )
}
