import { useTranslation } from 'react-i18next'
import type { MemberFormRow } from '../hooks/useDistrictCommitteeRegistrationForm'
import { DISTRICT_COMMITTEE_POSITIONS } from '../types/districtCommittee.types'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface DistrictCommitteeMembersTableProps {
  memberRows: MemberFormRow[]
  updateMemberRow: (rowId: string, patch: Partial<MemberFormRow>) => void
  canManage: boolean
}

const FIXED_POSITIONS = new Set<string>(DISTRICT_COMMITTEE_POSITIONS.filter((p) => p !== 'Member'))

// POSITION/NAME/Birthdate(MM/DD/YY)/Group Represented/Beneficiary — the real paper form's own
// column order exactly, one continuous table (unlike Troops' separate Leaders/Members tables,
// this form has no such split). POSITION is plain pre-printed text on every row, never typed —
// the 8 fixed rows (Chairman...DFA) print their own title, and every other row prints "Member"
// — matching the blank booklet page exactly (see useDistrictCommitteeRegistrationForm.ts's
// withFixedPositionRows). Every other field stays fully editable on every row regardless of
// whether it's roster-linked — unlike Troops, there's no separate "Committee Profile" page
// members get managed on instead, so this form is the only place to ever correct one. Birthdate
// is a real date input (one field) spanning the photographed form's own three MM/DD/YY columns.
// No trailing delete column — this is a fixed 17-row page (see MEMBER_ROW_COUNT), not an
// open-ended table, so no row here is ever removable.
export function DistrictCommitteeMembersTable({
  memberRows,
  updateMemberRow,
  canManage
}: DistrictCommitteeMembersTableProps) {
  const { t } = useTranslation()

  return (
    <div className="paper-section-gap">
      <table className="paper-table">
        <thead>
          <tr>
            <th rowSpan={2} style={{ textAlign: 'left' }}>
              {t('districtCommitteeRegistration.form.position')}
            </th>
            <th rowSpan={2} style={{ textAlign: 'left' }}>
              {t('districtCommitteeRegistration.form.fullName')}
            </th>
            <th colSpan={3}>{t('districtCommitteeRegistration.form.birthdate')}</th>
            <th rowSpan={2}>{t('districtCommitteeRegistration.form.groupRepresented')}</th>
            <th rowSpan={2}>{t('districtCommitteeRegistration.form.beneficiary')}</th>
          </tr>
          <tr>
            <th>MM</th>
            <th>DD</th>
            <th>YY</th>
          </tr>
        </thead>
        <tbody>
          {memberRows.map((member) => {
            const isFixed = FIXED_POSITIONS.has(member.position)
            return (
              <tr key={member.rowId}>
                <td style={{ fontWeight: isFixed ? 700 : undefined }}>{member.position}</td>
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
                <td>
                  <PaperInput
                    value={member.groupRepresented ?? ''}
                    onChange={(e) =>
                      updateMemberRow(member.rowId, { groupRepresented: e.target.value })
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
