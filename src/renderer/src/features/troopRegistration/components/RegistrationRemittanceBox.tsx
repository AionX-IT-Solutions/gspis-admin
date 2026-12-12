import { useTranslation } from 'react-i18next'
import {
  GSP_MEMBERSHIP_FEE_PER_MEMBER,
  type RegistrationRemittance
} from '../types/troopRegistration.types'
import { PaperInput, PaperValue } from './PaperField'

interface RegistrationRemittanceBoxProps {
  remittance: RegistrationRemittance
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
  canManage: boolean
}

function peso(n: number) {
  return n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// The left footer box — COUNCIL ACTION REMITTANCE. Plain fill-in-blank rows (see
// .paper-caption-box/.paper-remit-row in globals.css), not a ruled grid table — matches the
// real form's own convention, same as the header info block above it. "A. GSP Membership
// Fee"'s own ₱ blank is dormant — always empty, no stored value. Everything below it IS
// auto-filled from the Troop Members/Leaders tables above (see the roster-sync effect in
// useTroopRegistrationForm.ts), not independently typed — Girls/Leader/Co-Leader's own Re-Reg
// New headcounts and row totals, and B/C/D, each at its own flat per-member rate. Total
// Remittance further down derives "A" from that same roster-driven headcount × the ₱27.75
// per-member rate (membershipFeeBreakdownTotal) rather than from this blank line.
export function RegistrationRemittanceBox({
  remittance,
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
  canManage
}: RegistrationRemittanceBoxProps) {
  const { t } = useTranslation()

  // Re-Reg/New are read-only here — auto-filled from the Troop Members/Leaders tables above
  // (see useTroopRegistrationForm.ts's roster-sync effect), not independently typed. This
  // row's own ₱ total = (Re-Reg + New headcount) × the ₱27.75 per-member rate — this row's
  // own slice of membershipFeeBreakdownTotal, not the combined "A." total (which stays
  // dormant/blank above).
  const subRow = (label: string, reReg: number, isNew: number) => (
    <div className="paper-remit-subrow">
      <span className="paper-remit-subrow-label">{label}</span>
      <span className="paper-remit-subrow-rereg">
        <span className="paper-remit-amount">
          <PaperValue style={{ width: 45, display: 'inline-block' }}>{reReg || ''}</PaperValue>
        </span>{' '}
        Re-Reg
      </span>
      <span className="paper-remit-subrow-new">
        <span className="paper-remit-amount">
          <PaperValue style={{ width: 45, display: 'inline-block', marginRight: 4 }}>
            {isNew || ''}
          </PaperValue>
        </span>
        New
      </span>
      <span className="paper-remit-amount">
        ₱
        <PaperValue style={{ width: 55, display: 'inline-block' }}>
          {reReg + isNew ? peso((reReg + isNew) * GSP_MEMBERSHIP_FEE_PER_MEMBER) : ''}
        </PaperValue>
      </span>
    </div>
  )

  return (
    <div>
      <div className="paper-caption-box">{t('troopRegistration.form.remittanceSection')}</div>

      <div className="paper-remit-row bold">
        <span>{t('troopRegistration.form.gspMembershipFee')}</span>
        <PaperValue style={{ width: 85, margin: '0 6px 0 20px', display: 'inline-block' }} />
        <span className="paper-remit-amount">
          ₱
          <PaperValue style={{ width: 55, display: 'inline-block' }} />
        </span>
      </div>

      {subRow('Girls', remittance.membershipFeeGirlsReReg, remittance.membershipFeeGirlsNew)}
      {subRow('Leader', remittance.membershipFeeLeaderReReg, remittance.membershipFeeLeaderNew)}
      {subRow(
        'Co-Leader',
        remittance.membershipFeeCoLeaderReReg,
        remittance.membershipFeeCoLeaderNew
      )}

      {/* B/C/D are read-only — auto-filled from the same Girls/Leader/Co-Leader headcount as
          the rows above, each at its own flat per-member rate (see
          useTroopRegistrationForm.ts's roster-sync effect), not independently typed. */}
      <div className="paper-remit-row">
        <span>{t('troopRegistration.form.programDevelopmentFund')}</span>
        <span className="paper-remit-amount">
          ₱
          <PaperValue style={{ width: 55, display: 'inline-block' }}>
            {remittance.programDevelopmentFund ? peso(remittance.programDevelopmentFund) : ''}
          </PaperValue>
        </span>
      </div>
      <div className="paper-remit-row">
        <span>{t('troopRegistration.form.mutualAssistanceFund')}</span>
        <span className="paper-remit-amount">
          ₱
          <PaperValue style={{ width: 55, display: 'inline-block' }}>
            {remittance.mutualAssistanceFundContribution
              ? peso(remittance.mutualAssistanceFundContribution)
              : ''}
          </PaperValue>
        </span>
      </div>
      <div className="paper-remit-row">
        <span>{t('troopRegistration.form.magazineSubscriptionFee')}</span>
        <span className="paper-remit-amount">
          ₱
          <PaperValue style={{ width: 55, display: 'inline-block' }}>
            {remittance.magazineSubscriptionFee ? peso(remittance.magazineSubscriptionFee) : ''}
          </PaperValue>
        </span>
      </div>

      <div className="paper-remit-row paper-remit-total bold">
        <span>{t('troopRegistration.form.totalRemittance')}</span>
        <span className="paper-remit-amount">₱{peso(remittance.totalRemittance)}</span>
      </div>

      {/* Pinned to the bottom of the column (see .paper-footer-grid-remit in globals.css) so
          this row lands on the same line as RegistrationProcessingBox's own trailing
          Processed/Approved By block, regardless of which column's content above runs longer. */}
      <div style={{ marginTop: 'auto' }}>
        {/* nowrap, not wrap — ROR No./ROR Date/DCCR No. read as one line on the real form;
            each field's own width is trimmed just enough (a date only ever needs to show
            dd/mm/yyyy plus its picker icon) so all three actually fit one line at this
            column's width instead of DCCR No. wrapping onto its own line underneath. */}
        <div className="paper-section-gap" style={{ display: 'flex', gap: 6, flexWrap: 'nowrap' }}>
          <span>
            {t('troopRegistration.form.rorNo')}{' '}
            <PaperInput
              value={rorNo}
              onChange={(e) => setRorNo(e.target.value)}
              disabled={!canManage}
              style={{ width: 45, display: 'inline-block' }}
            />
          </span>
          <span>
            {t('troopRegistration.form.rorDate')}{' '}
            <PaperInput
              type="date"
              value={rorDate}
              onChange={(e) => setRorDate(e.target.value)}
              disabled={!canManage}
              style={{ width: 95, display: 'inline-block' }}
            />
          </span>
          {/* flex: 1, not a fixed width — the last blank on each of these two rows (this one,
              and Branch Code below) stretches to the row's own right edge instead of stopping
              at an arbitrary fixed width, so both rows end flush at the same right boundary. */}
          <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
            {t('troopRegistration.form.dccrNo')}
            <PaperInput
              value={dccrNo}
              onChange={(e) => setDccrNo(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1 }}
            />
          </span>
        </div>
        <div className="paper-section-gap" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span>
            {t('troopRegistration.form.dateOfDeposit')}{' '}
            <PaperInput
              type="date"
              value={dateOfDeposit}
              onChange={(e) => setDateOfDeposit(e.target.value)}
              disabled={!canManage}
              style={{ width: 110, display: 'inline-block' }}
            />
          </span>
          <span style={{ flex: 1, display: 'flex', alignItems: 'baseline', gap: 4 }}>
            {t('troopRegistration.form.branchCode')}
            <PaperInput
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1 }}
            />
          </span>
        </div>
      </div>
    </div>
  )
}
