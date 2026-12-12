import { useTranslation } from 'react-i18next'
import type { MemberFormRow } from '../hooks/useTrefoilGuildRegistrationForm'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'

interface TrefoilGuildMembersTableProps {
  memberRows: MemberFormRow[]
  updateMemberRow: (rowId: string, patch: Partial<MemberFormRow>) => void
  canManage: boolean
}

/** The column headers' own small second line ("(Last Name, First Name, MI)", "(MM/DD/YY)") —
 *  printed in plain, mixed-case type under the heading itself. */
const captionStyle = { fontSize: 9, fontWeight: 400, textTransform: 'none' as const }

// Position / Name / BIRTHDATE / REG. STATUS (Re-reg., New) / Beneficiary — the printed Trefoil
// Guild form's own columns exactly. POSITION is plain pre-printed text: the 3 fixed rows
// (Chairman, Secretary, Treasurer) print their own title, the first Member row prints "Members"
// over the rest, which stay blank (see useTrefoilGuildRegistrationForm.ts's
// withFixedPositionRows). Birthdate is one real date input spanning the form's three MM/DD/YY
// columns. No delete column — this is a fixed 12-row page, not an open-ended table.
export function TrefoilGuildMembersTable({
  memberRows,
  updateMemberRow,
  canManage
}: TrefoilGuildMembersTableProps) {
  const { t } = useTranslation()
  const isMemberRow = (m: MemberFormRow) => {
    const position = m.position.trim().toLowerCase()
    return !position || position === 'member'
  }
  const firstMemberRowId = memberRows.find(isMemberRow)?.rowId

  return (
    <div className="paper-section-gap">
      <table className="paper-table">
        <thead>
          <tr>
            <th rowSpan={2}>{t('trefoilGuildRegistration.form.position')}</th>
            <th rowSpan={2}>
              {t('trefoilGuildRegistration.form.name')}
              <div style={captionStyle}>{t('trefoilGuildRegistration.form.fullName')}</div>
            </th>
            <th rowSpan={2} colSpan={3}>
              {t('trefoilGuildRegistration.form.birthdate')}
              <div style={captionStyle}>{t('trefoilGuildRegistration.form.birthdateFormat')}</div>
            </th>
            <th colSpan={2}>{t('trefoilGuildRegistration.form.regStatus')}</th>
            <th rowSpan={2}>{t('trefoilGuildRegistration.form.beneficiary')}</th>
          </tr>
          <tr>
            <th style={captionStyle}>{t('trefoilGuildRegistration.form.reRegAbbrev')}</th>
            <th style={captionStyle}>{t('trefoilGuildRegistration.form.newStatus')}</th>
          </tr>
        </thead>
        <tbody>
          {memberRows.map((member) => {
            const named = !!member.fullName.trim()
            const positionLabel = !isMemberRow(member)
              ? member.position
              : member.rowId === firstMemberRowId
                ? t('trefoilGuildRegistration.form.membersRowLabel')
                : ''
            return (
              <tr key={member.rowId}>
                <td className="center">{positionLabel}</td>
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
