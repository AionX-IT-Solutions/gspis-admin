import { useTranslation } from 'react-i18next'
import type { RegistrationRemittance } from '../types/districtCommitteeRegistration.types'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'

interface DistrictCommitteeRemittanceBoxProps {
  remittance: RegistrationRemittance
  memberCounts: { reReg: number; new: number }
  dcGroupFee: string
  setDcGroupFee: (value: string) => void
  rorNo: string
  setRorNo: (value: string) => void
  rorDate: string
  setRorDate: (value: string) => void
  dccrNo: string
  setDccrNo: (value: string) => void
  dateOfDeposit: string
  setDateOfDeposit: (value: string) => void
  dccrSumNo: string
  setDccrSumNo: (value: string) => void
  branchCode: string
  setBranchCode: (value: string) => void
  adultsFrom: string
  setAdultsFrom: (value: string) => void
  adultsTo: string
  setAdultsTo: (value: string) => void
  canManage: boolean
}

function peso(n: number) {
  return n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** A computed amount on its blank — the Members/Program Development/Mutual Assistance lines are
 *  derived from the member headcount (see remittanceForHeadcount), never typed. */
function ComputedAmount({ value }: { value: number }) {
  return (
    <span className="paper-remit-amount">
      ₱
      <PaperValue style={{ width: 55, display: 'inline-block', textAlign: 'right' }}>
        {value ? peso(value) : ''}
      </PaperValue>
    </span>
  )
}

// The left footer box — COUNCIL ACTION REMITTANCE, plain fill-in-blank rows (not a ruled grid
// table), same convention as Troops' own RegistrationRemittanceBox. Folds in the D.C. Group
// Fee/ROR/DCCR/Adult Cards Issued block right below it, matching the real form's own single
// continuous box (unlike Troops, which splits that half into a separate ProcessingBox next to
// Troop No./Cards Issued — this form has no equivalent "processing" fields to pair it with).
export function DistrictCommitteeRemittanceBox({
  remittance,
  memberCounts,
  dcGroupFee,
  setDcGroupFee,
  rorNo,
  setRorNo,
  rorDate,
  setRorDate,
  dccrNo,
  setDccrNo,
  dateOfDeposit,
  setDateOfDeposit,
  dccrSumNo,
  setDccrSumNo,
  branchCode,
  setBranchCode,
  adultsFrom,
  setAdultsFrom,
  adultsTo,
  setAdultsTo,
  canManage
}: DistrictCommitteeRemittanceBoxProps) {
  const { t } = useTranslation()

  return (
    <div className="paper-section-gap">
      <div className="paper-caption-box">
        {t('districtCommitteeRegistration.form.remittanceSection')}
      </div>

      {/* Re-Reg/New are read-only here — counted live off the Members table above (see
          useDistrictCommitteeRegistrationForm.ts's memberCounts), not independently typed. */}
      <div className="paper-remit-row">
        <span>{t('districtCommitteeRegistration.form.membersLine')}</span>
        <span className="paper-remit-subrow-rereg" style={{ marginLeft: 'auto' }}>
          <PaperValue style={{ width: 30, display: 'inline-block' }}>
            {memberCounts.reReg || ''}
          </PaperValue>{' '}
          {t('districtCommitteeRegistration.form.reReg')}
        </span>
        <span className="paper-remit-subrow-new">
          <PaperValue style={{ width: 30, display: 'inline-block' }}>
            {memberCounts.new || ''}
          </PaperValue>{' '}
          {t('districtCommitteeRegistration.form.newStatus')}
        </span>
        <ComputedAmount value={remittance.memberFeeTotal} />
      </div>

      <div className="paper-remit-row">
        <span>{t('districtCommitteeRegistration.form.programDevelopmentFund')}</span>
        <ComputedAmount value={remittance.programDevelopmentFund} />
      </div>
      <div className="paper-remit-row">
        <span>{t('districtCommitteeRegistration.form.mutualAssistanceFund')}</span>
        <ComputedAmount value={remittance.mutualAssistanceFundContribution} />
      </div>
      <div className="paper-remit-row paper-remit-total bold">
        <span>{t('districtCommitteeRegistration.form.totalRemittance')}</span>
        <span className="paper-remit-amount">₱{peso(remittance.totalRemittance)}</span>
      </div>

      <div className="paper-remit-row bold paper-section-gap">
        <span>{t('districtCommitteeRegistration.form.dcGroupFee')}</span>
        <span className="paper-remit-amount">
          ₱
          <PaperInput
            type="number"
            min={0}
            value={dcGroupFee}
            onChange={(e) => setDcGroupFee(e.target.value)}
            disabled={!canManage}
            style={{ width: 55 }}
          />
        </span>
      </div>

      {/* Pinned to the bottom of the column (see .paper-footer-grid-remit in globals.css) so
          this row lands on the same line as the right column's trailing Processed/Approved By
          block, regardless of which column's content above runs longer. */}
      <div style={{ marginTop: 'auto' }}>
        <div className="paper-section-gap" style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
          <span style={{ flex: 1.3, display: 'flex', alignItems: 'baseline', gap: 4 }}>
            {t('districtCommitteeRegistration.form.rorNo')}
            <PaperInput
              value={rorNo}
              onChange={(e) => setRorNo(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1 }}
            />
          </span>
          <span>
            {t('districtCommitteeRegistration.form.rorDate')}{' '}
            <PaperInput
              type="date"
              value={rorDate}
              onChange={(e) => setRorDate(e.target.value)}
              disabled={!canManage}
              style={{ width: 95, display: 'inline-block' }}
            />
          </span>
        </div>
        <div className="paper-section-gap" style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
          <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
            {t('districtCommitteeRegistration.form.dccrNo')}
            <PaperInput
              value={dccrNo}
              onChange={(e) => setDccrNo(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1 }}
            />
          </span>
          <span>
            {t('districtCommitteeRegistration.form.dateOfDeposit')}{' '}
            <PaperInput
              type="date"
              value={dateOfDeposit}
              onChange={(e) => setDateOfDeposit(e.target.value)}
              disabled={!canManage}
              style={{ width: 110, display: 'inline-block' }}
            />
          </span>
        </div>
        <div className="paper-section-gap" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
            {t('districtCommitteeRegistration.form.dccrSumNo')}
            <PaperInput
              value={dccrSumNo}
              onChange={(e) => setDccrSumNo(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1 }}
            />
          </span>
          <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
            {t('districtCommitteeRegistration.form.branchCode')}
            <PaperInput
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1 }}
            />
          </span>
        </div>
        <div
          className="paper-section-gap"
          style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}
        >
          <span>{t('districtCommitteeRegistration.form.adultsCardsFrom')}</span>
          <PaperInput
            value={adultsFrom}
            onChange={(e) => setAdultsFrom(e.target.value)}
            disabled={!canManage}
            style={{ width: 70 }}
          />
          <span>{t('districtCommitteeRegistration.form.adultsCardsTo')}</span>
          <PaperInput
            value={adultsTo}
            onChange={(e) => setAdultsTo(e.target.value)}
            disabled={!canManage}
            style={{ width: 70 }}
          />
        </div>
      </div>
    </div>
  )
}
