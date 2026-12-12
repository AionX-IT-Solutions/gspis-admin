import { useTranslation } from 'react-i18next'
import type { RegistrationRemittance } from '../types/barangayCommitteeRegistration.types'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'

interface BarangayCommitteeRemittanceBoxProps {
  remittance: RegistrationRemittance
  memberCounts: { reReg: number; new: number }
  bcGroupFee: string
  setBcGroupFee: (value: string) => void
  rorNo: string
  setRorNo: (value: string) => void
  rorDate: string
  setRorDate: (value: string) => void
  dccrNo: string
  setDccrNo: (value: string) => void
  dateOfDeposit: string
  setDateOfDeposit: (value: string) => void
  branchCode: string
  setBranchCode: (value: string) => void
  adultsFrom: string
  setAdultsFrom: (value: string) => void
  adultsTo: string
  setAdultsTo: (value: string) => void
  idCardSeriesYear: string
  setIdCardSeriesYear: (value: string) => void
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

// The left footer box — COUNCIL ACTION REMITTANCE, plain fill-in-blank rows, same convention as
// District Committee's own DistrictCommitteeRemittanceBox, with the Barangay form's own lines
// under it: B.C. Group Fee, R.O.R./DCCR, Branch, then No. of Cards Issued and ID Card Series
// Year.
export function BarangayCommitteeRemittanceBox({
  remittance,
  memberCounts,
  bcGroupFee,
  setBcGroupFee,
  rorNo,
  setRorNo,
  rorDate,
  setRorDate,
  dccrNo,
  setDccrNo,
  dateOfDeposit,
  setDateOfDeposit,
  branchCode,
  setBranchCode,
  adultsFrom,
  setAdultsFrom,
  adultsTo,
  setAdultsTo,
  idCardSeriesYear,
  setIdCardSeriesYear,
  canManage
}: BarangayCommitteeRemittanceBoxProps) {
  const { t } = useTranslation()

  return (
    <div className="paper-section-gap">
      <div className="paper-caption-box">
        {t('barangayCommitteeRegistration.form.remittanceSection')}
      </div>

      {/* Re-Reg/New are read-only here — counted live off the Members table above (see
          useBarangayCommitteeRegistrationForm.ts's memberCounts), not independently typed. */}
      <div className="paper-remit-row">
        <span>{t('barangayCommitteeRegistration.form.membersLine')}</span>
        <span className="paper-remit-subrow-rereg" style={{ marginLeft: 'auto' }}>
          <PaperValue style={{ width: 30, display: 'inline-block' }}>
            {memberCounts.reReg || ''}
          </PaperValue>{' '}
          {t('barangayCommitteeRegistration.form.reReg')}
        </span>
        <span className="paper-remit-subrow-new">
          <PaperValue style={{ width: 30, display: 'inline-block' }}>
            {memberCounts.new || ''}
          </PaperValue>{' '}
          {t('barangayCommitteeRegistration.form.newStatus')}
        </span>
        <ComputedAmount value={remittance.memberFeeTotal} />
      </div>
      <div className="paper-remit-row">
        <span>{t('barangayCommitteeRegistration.form.programDevelopmentFund')}</span>
        <ComputedAmount value={remittance.programDevelopmentFund} />
      </div>
      <div className="paper-remit-row">
        <span>{t('barangayCommitteeRegistration.form.mutualAssistanceFund')}</span>
        <ComputedAmount value={remittance.mutualAssistanceFundContribution} />
      </div>
      <div className="paper-remit-row paper-remit-total bold">
        <span>{t('barangayCommitteeRegistration.form.totalRemittance')}</span>
        <span className="paper-remit-amount">₱{peso(remittance.totalRemittance)}</span>
      </div>

      <div className="paper-remit-row bold paper-section-gap">
        <span>{t('barangayCommitteeRegistration.form.bcGroupFee')}</span>
        <span className="paper-remit-amount">
          ₱
          <PaperInput
            type="number"
            min={0}
            value={bcGroupFee}
            onChange={(e) => setBcGroupFee(e.target.value)}
            disabled={!canManage}
            style={{ width: 55 }}
          />
        </span>
      </div>

      <div className="paper-section-gap" style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
        <span style={{ flex: 1.3, display: 'flex', alignItems: 'baseline', gap: 4 }}>
          {t('barangayCommitteeRegistration.form.rorNo')}
          <PaperInput
            value={rorNo}
            onChange={(e) => setRorNo(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1 }}
          />
        </span>
        <span>
          {t('barangayCommitteeRegistration.form.rorDate')}{' '}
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
          {t('barangayCommitteeRegistration.form.dccrNo')}
          <PaperInput
            value={dccrNo}
            onChange={(e) => setDccrNo(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1 }}
          />
        </span>
        <span>
          {t('barangayCommitteeRegistration.form.dateOfDeposit')}{' '}
          <PaperInput
            type="date"
            value={dateOfDeposit}
            onChange={(e) => setDateOfDeposit(e.target.value)}
            disabled={!canManage}
            style={{ width: 110, display: 'inline-block' }}
          />
        </span>
      </div>
      <div
        className="paper-section-gap"
        style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}
      >
        <span>{t('barangayCommitteeRegistration.form.branchCode')}</span>
        <PaperInput
          value={branchCode}
          onChange={(e) => setBranchCode(e.target.value)}
          disabled={!canManage}
          style={{ width: 90 }}
        />
      </div>

      <div
        className="paper-section-gap"
        style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}
      >
        <span>{t('barangayCommitteeRegistration.form.cardsIssuedFrom')}</span>
        <PaperInput
          value={adultsFrom}
          onChange={(e) => setAdultsFrom(e.target.value)}
          disabled={!canManage}
          style={{ width: 70 }}
        />
        <span>{t('barangayCommitteeRegistration.form.cardsIssuedTo')}</span>
        <PaperInput
          value={adultsTo}
          onChange={(e) => setAdultsTo(e.target.value)}
          disabled={!canManage}
          style={{ width: 70 }}
        />
      </div>
      <div
        className="paper-section-gap"
        style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}
      >
        <span>{t('barangayCommitteeRegistration.form.idCardSeriesYear')}</span>
        <PaperInput
          value={idCardSeriesYear}
          onChange={(e) => setIdCardSeriesYear(e.target.value)}
          disabled={!canManage}
          style={{ width: 70 }}
        />
      </div>
    </div>
  )
}
