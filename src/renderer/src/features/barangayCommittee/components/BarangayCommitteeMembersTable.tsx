import { useTranslation } from 'react-i18next'
import type { MemberFormRow } from '../hooks/useBarangayCommitteeRegistrationForm'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface BarangayCommitteeMembersTableProps {
  memberRows: MemberFormRow[]
  updateMemberRow: (rowId: string, patch: Partial<MemberFormRow>) => void
  canManage: boolean
}

// POSITION / NAME / Birthdate (MM DD YY) / REG. STATUS (Re-reg, New) / Beneficiary — the printed
// Barangay Committee form's own columns exactly (it has a per-member Reg. Status where District
// Committee's form has Group Represented). POSITION is plain pre-printed text on every row —
// the 4 fixed rows (Chairman...Treasurer) print their own title, every other row "Member" (see
// useBarangayCommitteeRegistrationForm.ts's withFixedPositionRows). Birthdate is one real date
// input spanning the form's three MM/DD/YY columns. No delete column — this is a fixed 13-row
// page, not an open-ended table.
export function BarangayCommitteeMembersTable({
  memberRows,
  updateMemberRow,
  canManage
}: BarangayCommitteeMembersTableProps) {
  const { t } = useTranslation()

  return (
    <div className="paper-section-gap">
      <table className="paper-table">
        <thead>
          <tr>
            <th rowSpan={2}>{t('barangayCommitteeRegistration.form.position')}</th>
            <th>{t('barangayCommitteeRegistration.form.name')}</th>
            <th colSpan={3}>{t('barangayCommitteeRegistration.form.birthdate')}</th>
            <th colSpan={2}>{t('barangayCommitteeRegistration.form.regStatus')}</th>
            <th rowSpan={2}>{t('barangayCommitteeRegistration.form.beneficiary')}</th>
          </tr>
          <tr>
            <th>{t('barangayCommitteeRegistration.form.fullName')}</th>
            <th>MM</th>
            <th>DD</th>
            <th>YY</th>
            <th>{t('barangayCommitteeRegistration.form.reReg')}</th>
            <th>{t('barangayCommitteeRegistration.form.newStatus')}</th>
          </tr>
        </thead>
        <tbody>
          {memberRows.map((member) => {
            const named = !!member.fullName.trim()
            return (
              <tr key={member.rowId}>
                <td>{member.position}</td>
                <td>
                  <PaperInput
                    value={member.fullName}
                    onChange={(e) => updateMemberRow(member.rowId, { fullName: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
                <td colSpan={3}>
                  <PaperInput
                    type="date"
                    value={member.birthdate ?? ''}
                    onChange={(e) => updateMemberRow(member.rowId, { birthdate: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
                <td className="center">
                  <input
                    type="radio"
                    className="paper-radio"
                    checked={member.regStatus === 're-reg'}
                    onChange={
                      canManage
                        ? () => updateMemberRow(member.rowId, { regStatus: 're-reg' })
                        : undefined
                    }
                    disabled={!canManage}
                  />
                </td>
                <td className="center">
                  {/* An unfilled row's default 'new' status stays unticked, so the blank lines
                      read as blank like the paper form's. */}
                  <input
                    type="radio"
                    className="paper-radio"
                    checked={member.regStatus === 'new' && named}
                    onChange={
                      canManage
                        ? () => updateMemberRow(member.rowId, { regStatus: 'new' })
                        : undefined
                    }
                    disabled={!canManage}
                  />
                </td>
                <td>
                  <PaperInput
                    value={member.beneficiary ?? ''}
                    onChange={(e) => updateMemberRow(member.rowId, { beneficiary: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
