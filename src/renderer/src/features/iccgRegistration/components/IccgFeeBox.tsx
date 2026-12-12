import { useTranslation } from 'react-i18next'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'
import { RegistrationSignatureBlock } from '@/features/troopRegistration/components/RegistrationSignatureBlock'
import type { IccgFee } from '../types/iccgRegistration.types'

interface IccgFeeBoxProps {
  fee: IccgFee
  updateFee: (patch: Partial<IccgFee>) => void
  girlsCount: number
  adultsCount: number
  processedByName: string
  setProcessedByName: (value: string) => void
  processedByDate: string
  setProcessedByDate: (value: string) => void
  canManage: boolean
}

function peso(n: number) {
  return n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// CGS Registration Fee box — No. of Girls/Amount, No. of Adult/Amount, Total (both the combined
// headcount and combined amount), AR No./Date, Date Deposited/DCCR No., then Processed By's own
// signature — matching the real form's own fee box exactly, including Processed By living HERE
// (bottom-right of the printed form) rather than grouped with Submitted/Noted/Approved By's own
// signature stack on the left. No per-member rate/Council-share-split sub-box — that had no
// equivalent blank on the printed form at all, and the Payments module owns that computation
// now, same as OAVF/Honorary/Associate Member never expose their own Council-share figure on
// the registration page either.
export function IccgFeeBox({
  fee,
  updateFee,
  girlsCount,
  adultsCount,
  processedByName,
  setProcessedByName,
  processedByDate,
  setProcessedByDate,
  canManage
}: IccgFeeBoxProps) {
  const { t } = useTranslation()
  return (
    <div className="paper-section-gap">
      <div className="paper-caption-box">{t('iccgRegistration.form.feeSection')}</div>

      {/* Amounts are never hand-typed — always headcount × the standard per-member rate (see
          useIccgRegistrationForm.ts's own auto-compute effect), same read-only treatment the
          headcount columns beside them already get. */}
      <div className="paper-remit-row">
        <span>{t('iccgRegistration.form.noOfGirls')}:</span>
        <PaperValue style={{ maxWidth: 40, textAlign: 'center' }}>{girlsCount}</PaperValue>
        <span className="paper-remit-amount">
          ₱<PaperValue style={{ minWidth: 90 }}>{peso(fee.amountGirls)}</PaperValue>
        </span>
      </div>
      <div className="paper-remit-row">
        <span>{t('iccgRegistration.form.noOfAdults')}:</span>
        <PaperValue style={{ maxWidth: 40, textAlign: 'center' }}>{adultsCount}</PaperValue>
        <span className="paper-remit-amount">
          ₱<PaperValue style={{ minWidth: 90 }}>{peso(fee.amountAdults)}</PaperValue>
        </span>
      </div>
      <div className="paper-remit-row paper-remit-total" style={{ fontWeight: 700 }}>
        <span>{t('iccgRegistration.form.total')}</span>
        <PaperValue style={{ maxWidth: 40, textAlign: 'center' }}>
          {girlsCount + adultsCount}
        </PaperValue>
        <span className="paper-remit-amount double">₱{peso(fee.total)}</span>
      </div>

      {/* Label-beside-blank, same line — .paper-info-grid's own convention (IccgInfoGrid.tsx),
          not .paper-caption-field-row's caption-BELOW-the-blank style (that one's for fields
          whose real paper counterpart prints that way, like OAVF's Last Name/First Name row —
          AR No./Date and Date Deposited/DCCR No. print label-then-blank instead, matching the
          form photo exactly). */}
      <div className="paper-info-grid paper-section-gap">
        <span className="paper-info-label">{t('iccgRegistration.form.arNo')}</span>
        <PaperInput
          value={fee.arNo ?? ''}
          onChange={(e) => updateFee({ arNo: e.target.value })}
          disabled={!canManage}
        />
        <span className="paper-info-label">{t('iccgRegistration.form.arDate')}</span>
        <PaperInput
          type="date"
          value={fee.arDate ?? ''}
          onChange={(e) => updateFee({ arDate: e.target.value })}
          disabled={!canManage}
        />
        <span className="paper-info-label">{t('iccgRegistration.form.dateOfDeposit')}</span>
        <PaperInput
          type="date"
          value={fee.dateOfDeposit ?? ''}
          onChange={(e) => updateFee({ dateOfDeposit: e.target.value })}
          disabled={!canManage}
        />
        <span className="paper-info-label">{t('iccgRegistration.form.dccrNo')}</span>
        <PaperInput
          value={fee.dccrNo ?? ''}
          onChange={(e) => updateFee({ dccrNo: e.target.value })}
          disabled={!canManage}
        />
      </div>

      <RegistrationSignatureBlock
        label={t('iccgRegistration.form.processedByLabel')}
        roleLabel={t('iccgRegistration.form.registrationProcessor')}
        name={processedByName}
        setName={setProcessedByName}
        date={processedByDate}
        setDate={setProcessedByDate}
        canManage={canManage}
      />
    </div>
  )
}
