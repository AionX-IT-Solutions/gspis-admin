import { useTranslation } from 'react-i18next'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'
import { formatAmount, formatDate } from '@/shared/lib/utils'
import type { AllocationInputs, AllocationKey } from '../hooks/useCouncilBoardRegistrationForm'

interface CouncilBoardAllocationBoxProps {
  remarks: string
  setRemarks: (value: string) => void
  arNumber: string
  arDate: string
  allocationInputs: AllocationInputs
  setAllocationInput: (key: AllocationKey, value: string) => void
  /** Amounts that aren't a plain number ("12abc", "-300") — flagged, and Save refuses them. */
  invalidKeys: AllocationKey[]
  /** Paid — the amounts stay as the AR was issued for until the payment is deleted. */
  amountsLocked: boolean
  grandTotal: number
  dccrNo: string
  setDccrNo: (value: string) => void
  dateDeposited: string
  setDateDeposited: (value: string) => void
  bankBranchCode: string
  setBankBranchCode: (value: string) => void
  membershipIdFrom: string
  setMembershipIdFrom: (value: string) => void
  membershipIdTo: string
  setMembershipIdTo: (value: string) => void
  canManage: boolean
}

// The printed form's bottom: REMARKS FROM NATIONAL HEADQUARTERS on the left, ALLOCATION on the
// right. President/Board Member/Standing Committee/Girl Representative/Council Staff amounts,
// and each one's own Re-reg/New counts, all default from the roster (headcount × the B.
// MEMBERSHIP FEE rate table for the amounts, see useCouncilBoardRegistrationForm.ts; the raw
// tally for the counts) but are independently editable afterward — once a field holds a value
// it no longer re-syncs with the roster, so staff can correct any of them. Program
// Development Fund/Mutual Assistance Fund/Council Fee/Council Quota have no given formula and
// are always typed. The Grand Total adds every amount line up. "Date"/"AR no." print the
// payment the Payments module recorded — read-only here.
export function CouncilBoardAllocationBox({
  remarks,
  setRemarks,
  arNumber,
  arDate,
  allocationInputs,
  setAllocationInput,
  invalidKeys,
  amountsLocked,
  grandTotal,
  dccrNo,
  setDccrNo,
  dateDeposited,
  setDateDeposited,
  bankBranchCode,
  setBankBranchCode,
  membershipIdFrom,
  setMembershipIdFrom,
  membershipIdTo,
  setMembershipIdTo,
  canManage
}: CouncilBoardAllocationBoxProps) {
  const { t } = useTranslation()
  const f = (key: string) => t(`councilBoardRegistration.form.${key}`)

  const amount = (label: string, key: AllocationKey) => {
    const invalid = invalidKeys.includes(key)
    return (
      <span className="paper-remit-amount">
        ₱
        <PaperInput
          aria-label={`${label} ₱`}
          aria-invalid={invalid || undefined}
          inputMode="decimal"
          value={allocationInputs[key]}
          onChange={(e) => setAllocationInput(key, e.target.value)}
          disabled={!canManage || amountsLocked}
          style={{ width: 70, textAlign: 'right', color: invalid ? '#f87171' : undefined }}
        />
      </span>
    )
  }
  // Re-reg/New, same treatment as the amount above: defaulted from the roster but a real
  // editable PaperInput — see this file's own top-of-file note and the hook's fill effect.
  const countInput = (label: string, column: string, key: AllocationKey) => {
    const invalid = invalidKeys.includes(key)
    return (
      <PaperInput
        aria-label={`${label} ${column}`}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        value={allocationInputs[key]}
        onChange={(e) => setAllocationInput(key, e.target.value)}
        disabled={!canManage || amountsLocked}
        style={{ width: 28, textAlign: 'center', color: invalid ? '#f87171' : undefined }}
      />
    )
  }
  const headcountRow = (
    label: string,
    reRegKey: AllocationKey,
    newKey: AllocationKey,
    amountKey: AllocationKey
  ) => (
    <div className="paper-remit-row">
      <span style={{ width: 130, whiteSpace: 'nowrap' }}>{label}</span>
      <span>{f('reReg')}</span>
      {countInput(label, f('reReg'), reRegKey)}
      <span>{f('new')}</span>
      {countInput(label, f('new'), newKey)}
      {amount(label, amountKey)}
    </div>
  )
  const amountRow = (label: string, key: AllocationKey) => (
    <div className="paper-remit-row">
      <span>{label}</span>
      {amount(label, key)}
    </div>
  )
  const blank = (label: string, value: string, onChange: (v: string) => void, type = 'text') => (
    <>
      <span>{label}</span>
      <PaperInput
        aria-label={label}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!canManage}
        style={{ flex: 1, minWidth: 0 }}
      />
    </>
  )

  return (
    <div className="paper-footer-grid" style={{ fontSize: 10.5 }}>
      <div>
        <div className="paper-info-label">{f('remarks')}</div>
        <textarea
          aria-label={f('remarks')}
          className="paper-underline-input"
          rows={9}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          disabled={!canManage}
          style={{ resize: 'vertical', lineHeight: '18px', marginTop: 4 }}
        />
      </div>
      <div>
        <div className="paper-caption-box">{f('allocation')}</div>
        {amountsLocked && (
          <div style={{ fontSize: 10, color: 'var(--text-muted)', margin: '4px 0' }}>
            {t('councilBoardRegistration.form.allocationLocked', { arNumber })}
          </div>
        )}
        <div className="paper-remit-row">
          <span>{f('date')}</span>
          <span className="paper-value-line" style={{ flex: 1 }}>
            {arDate ? formatDate(arDate) : ''}
          </span>
          <span>{f('arNo')}</span>
          <span className="paper-value-line" style={{ flex: 1 }}>
            {arNumber}
          </span>
        </div>
        {headcountRow(f('president'), 'presidentReReg', 'presidentNew', 'presidentAmount')}
        {headcountRow(f('boardMember'), 'boardMemberReReg', 'boardMemberNew', 'boardMemberAmount')}
        {headcountRow(
          f('standingCommittee'),
          'standingCommitteeReReg',
          'standingCommitteeNew',
          'standingCommitteeAmount'
        )}
        {headcountRow(
          f('girlRepresentative'),
          'girlRepresentativeReReg',
          'girlRepresentativeNew',
          'girlRepresentativeAmount'
        )}
        {headcountRow(
          f('councilStaff'),
          'councilStaffReReg',
          'councilStaffNew',
          'councilStaffAmount'
        )}
        {amountRow(f('programDevelopmentFund'), 'programDevelopmentFund')}
        {amountRow(f('mutualAssistanceFund'), 'mutualAssistanceFund')}
        {amountRow(f('councilFee'), 'councilFee')}
        {amountRow(f('councilQuota'), 'councilQuota')}
        <div className="paper-remit-row bold">
          <span>{f('grandTotal')}</span>
          <span className="paper-remit-amount">{`₱${formatAmount(grandTotal)}`}</span>
        </div>
        <div className="paper-remit-row">
          {blank(f('dccrNo'), dccrNo, setDccrNo)}
          {blank(f('dateDeposited'), dateDeposited, setDateDeposited, 'date')}
        </div>
        <div className="paper-remit-row">
          {blank(f('bankBranchCode'), bankBranchCode, setBankBranchCode)}
        </div>
        <div className="paper-remit-row">
          {blank(f('membershipIdFrom'), membershipIdFrom, setMembershipIdFrom)}
          {blank(f('membershipIdTo'), membershipIdTo, setMembershipIdTo)}
        </div>
      </div>
    </div>
  )
}
