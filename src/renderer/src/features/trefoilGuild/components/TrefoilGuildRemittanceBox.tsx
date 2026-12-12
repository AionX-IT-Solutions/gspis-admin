import { useTranslation } from 'react-i18next'
import type { RegistrationRemittance } from '../types/trefoilGuildRegistration.types'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'

interface TrefoilGuildRemittanceBoxProps {
  remittance: RegistrationRemittance
  memberCounts: { reReg: number; new: number }
  tgGroupFee: string
  setTgGroupFee: (value: string) => void
  orNo: string
  setOrNo: (value: string) => void
  orDate: string
  setOrDate: (value: string) => void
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

/** A computed amount on its blank — the Members/Program Dev't. Fund/Mutual Assistance lines are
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

/** The form's own "Paid under…/DCCR No./Branch Code" lines sit indented under the group fee. */
const indentedLine = {
  display: 'flex',
  gap: 6,
  flexWrap: 'nowrap' as const,
  alignItems: 'baseline',
  paddingLeft: 36
}

// The left footer box — COUNCIL ACTION REMITTANCE, plain fill-in-blank rows, same convention as
// Barangay Committee's own BarangayCommitteeRemittanceBox, with the Trefoil Guild form's own
// lines under it: T.G. Group Fee, the indented O.R./DCCR/Branch Code lines, then No. of Cards
// Issued and ID Card Series Year.
export function TrefoilGuildRemittanceBox({
  remittance,
  memberCounts,
  tgGroupFee,
  setTgGroupFee,
  orNo,
  setOrNo,
  orDate,
  setOrDate,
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
}: TrefoilGuildRemittanceBoxProps) {
  const { t } = useTranslation()

  return (
    <div className="paper-section-gap">
      <div className="paper-caption-box">
        {t('trefoilGuildRegistration.form.remittanceSection')}
      </div>

      {/* Re-Reg/New are read-only here — counted live off the Members table above (see
          useTrefoilGuildRegistrationForm.ts's memberCounts), not independently typed. */}
      <div className="paper-remit-row">
        <span>{t('trefoilGuildRegistration.form.membersLine')}</span>
        <span className="paper-remit-subrow-rereg">
          <PaperValue style={{ width: 30, display: 'inline-block' }}>
            {memberCounts.reReg || ''}
          </PaperValue>{' '}
          {t('trefoilGuildRegistration.form.reRegAbbrev')}
        </span>
        <span className="paper-remit-subrow-new">
          <PaperValue style={{ width: 30, display: 'inline-block' }}>
            {memberCounts.new || ''}
          </PaperValue>{' '}
          {t('trefoilGuildRegistration.form.newStatus')}
        </span>
        <ComputedAmount value={remittance.memberFeeTotal} />
      </div>
      <div className="paper-remit-row">
        <span>{t('trefoilGuildRegistration.form.programDevelopmentFund')}</span>
        <ComputedAmount value={remittance.programDevelopmentFund} />
      </div>
      <div className="paper-remit-row">
        <span>{t('trefoilGuildRegistration.form.mutualAssistanceFund')}</span>
        <ComputedAmount value={remittance.mutualAssistanceFundContribution} />
      </div>
      <div className="paper-remit-row paper-remit-total bold" style={{ paddingLeft: 36 }}>
        <span>{t('trefoilGuildRegistration.form.totalRemittance')}</span>
        <span className="paper-remit-amount">₱{peso(remittance.totalRemittance)}</span>
      </div>

      <div className="paper-remit-row paper-section-gap">
        <span>{t('trefoilGuildRegistration.form.tgGroupFee')}</span>
        <span className="paper-remit-amount">
          ₱
          <PaperInput
            type="number"
            min={0}
            value={tgGroupFee}
            onChange={(e) => setTgGroupFee(e.target.value)}
            disabled={!canManage}
            style={{ width: 55 }}
          />
        </span>
      </div>

      <div style={indentedLine}>
        <span style={{ flex: 1.3, display: 'flex', alignItems: 'baseline', gap: 4 }}>
          {t('trefoilGuildRegistration.form.orNo')}
          <PaperInput
            value={orNo}
            onChange={(e) => setOrNo(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1 }}
          />
        </span>
        <span>
          {t('trefoilGuildRegistration.form.orDate')}{' '}
          <PaperInput
            type="date"
            value={orDate}
            onChange={(e) => setOrDate(e.target.value)}
            disabled={!canManage}
            style={{ width: 95, display: 'inline-block' }}
          />
        </span>
      </div>
      <div style={indentedLine}>
        <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
          {t('trefoilGuildRegistration.form.dccrNo')}
          <PaperInput
            value={dccrNo}
            onChange={(e) => setDccrNo(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1 }}
          />
        </span>
        <span>
          {t('trefoilGuildRegistration.form.dateOfDeposit')}{' '}
          <PaperInput
            type="date"
            value={dateOfDeposit}
            onChange={(e) => setDateOfDeposit(e.target.value)}
            disabled={!canManage}
            style={{ width: 95, display: 'inline-block' }}
          />
        </span>
      </div>
      <div style={indentedLine}>
        <span>{t('trefoilGuildRegistration.form.branchCode')}</span>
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
        <span>{t('trefoilGuildRegistration.form.cardsIssuedFrom')}</span>
        <PaperInput
          value={adultsFrom}
          onChange={(e) => setAdultsFrom(e.target.value)}
          disabled={!canManage}
          style={{ width: 80 }}
        />
        <span>{t('trefoilGuildRegistration.form.cardsIssuedTo')}</span>
        <PaperInput
          value={adultsTo}
          onChange={(e) => setAdultsTo(e.target.value)}
          disabled={!canManage}
          style={{ width: 80 }}
        />
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
        <span>{t('trefoilGuildRegistration.form.idCardSeriesYear')}</span>
        <PaperInput
          value={idCardSeriesYear}
          onChange={(e) => setIdCardSeriesYear(e.target.value)}
          disabled={!canManage}
          style={{ width: 80 }}
        />
      </div>
    </div>
  )
}
