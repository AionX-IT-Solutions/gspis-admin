import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import { isBlankMemberRow, type MemberFormRow } from '../hooks/useTroopRegistrationForm'
import { PaperInput } from './PaperField'

interface RegistrationMembersTableProps {
  members: MemberFormRow[]
  updateMemberRow: (rowId: string, patch: Partial<MemberFormRow>) => void
  canManage: boolean
}

// The real paper form only has room for 8 member rows per printed "Name of Patrol/Cluster"
// block — once a patrol fills up, Council staff start a new block and the row numbering
// begins again at 1. Chunking here is purely by position (not the member's own `patrol`
// field), matching that fixed 8-row layout. `members` always arrives padded to all four
// printed blocks (see useTroopRegistrationForm.ts's MEMBER_ROW_COUNT), so every numbered
// line shows even before anyone's typed into it.
const PATROL_SIZE = 8

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size))
  return groups
}

// A row linked to the Troop's own roster (has `scoutMemberId`) mirrors Name/Grade-Year/Re-Reg-
// New straight off that roster record (see useTroopRegistrationForm.ts's roster-sync effect)
// and stays read-only here for those fields — add/remove/rename happens on the Troop's own
// Members page (TroopProfile.tsx) instead, same as the real form's own roster never being
// edited from a registration filing. Birthdate is the one exception: it's always editable here
// regardless of scoutMemberId, and the roster-sync effect preserves whatever's typed in
// (existingRow?.birthdate ?? m.birthdate) the same way it already does for Beneficiary, so an
// edit here doesn't just get overwritten on the next sync. A fresh row typed in here (no
// scoutMemberId yet) has no roster record to sync from at all, so every field on it is editable
// and it only becomes a real roster ScoutMember once this registration is saved (see
// handleSave's "Any member row typed in fresh" branch).

// REGISTRATION OF TROOP MEMBERS — a "Name of Patrol/Cluster" caption row (a bare label, same
// as the printed PDF/DOCX export — see troopRegistrationExport.ts's groupByPatrol comment —
// not an editable field) ahead of every chunk of PATROL_SIZE members, row numbering restarting
// at 1 per chunk — the row-number column has no "#" header text, just the numbers themselves.
// Birthdate (MM/DD/YY) and Reg. Status (Re-Reg/New) are both two-row headers with sub-columns,
// matching the export's own head structure exactly. No trailing delete column — rows only ever
// come from the roster or from Save turning a freshly-typed one into a real roster entry, never
// removed from this table itself.
export function RegistrationMembersTable({
  members,
  updateMemberRow,
  canManage
}: RegistrationMembersTableProps) {
  const { t } = useTranslation()
  const colCount = 9

  return (
    <div className="paper-section-gap">
      <table className="paper-table">
        <thead>
          <tr className="paper-caption-row">
            <th colSpan={colCount}>{t('troopRegistration.form.membersSection')}</th>
          </tr>
          <tr>
            <th rowSpan={2} style={{ width: 16, padding: '3px 2px' }} />
            <th rowSpan={2} style={{ textAlign: 'left' }}>
              {t('troopRegistration.form.name')}
            </th>
            <th colSpan={3}>{t('troopRegistration.form.birthdate')}</th>
            <th rowSpan={2}>{t('troopRegistration.form.gradeYear')}</th>
            <th colSpan={2}>{t('troopRegistration.form.regStatus')}</th>
            <th rowSpan={2}>{t('troopRegistration.form.beneficiary')}</th>
          </tr>
          <tr>
            <th>MM</th>
            <th>DD</th>
            <th>YY</th>
            <th>Re-Reg</th>
            <th>New</th>
          </tr>
        </thead>
        <tbody>
          {chunk(members, PATROL_SIZE).map((group, groupIndex) => (
            <Fragment key={group[0]?.rowId ?? groupIndex}>
              <tr>
                <td colSpan={colCount} style={{ background: '#e2e2e8' }}>
                  {t('troopRegistration.form.patrolClusterName')}
                </td>
              </tr>
              {group.map((member, index) => {
                const isAdHoc = !member.scoutMemberId
                // An untouched slot — its default 'new' status stays unticked, so the empty
                // numbered lines read as blank like the paper form.
                const isBlank = isBlankMemberRow(member)
                return (
                  <tr key={member.rowId}>
                    <td className="center" style={{ width: 16, padding: '3px 2px' }}>
                      {index + 1}
                    </td>
                    <td>
                      {isAdHoc ? (
                        <PaperInput
                          value={member.fullName}
                          onChange={(e) =>
                            updateMemberRow(member.rowId, { fullName: e.target.value })
                          }
                          disabled={!canManage}
                        />
                      ) : (
                        member.fullName
                      )}
                    </td>
                    <td colSpan={3}>
                      <PaperInput
                        type="date"
                        value={member.birthdate}
                        onChange={(e) =>
                          updateMemberRow(member.rowId, { birthdate: e.target.value })
                        }
                        disabled={!canManage}
                      />
                    </td>
                    <td className="center">
                      {isAdHoc ? (
                        <PaperInput
                          value={member.gradeYear ?? ''}
                          onChange={(e) =>
                            updateMemberRow(member.rowId, { gradeYear: e.target.value })
                          }
                          disabled={!canManage}
                        />
                      ) : (
                        (member.gradeYear ?? '')
                      )}
                    </td>
                    <td className="center">
                      <input
                        type="radio"
                        className="paper-radio"
                        checked={member.regStatus === 're-reg'}
                        onChange={
                          isAdHoc && canManage
                            ? () => updateMemberRow(member.rowId, { regStatus: 're-reg' })
                            : undefined
                        }
                        disabled={!isAdHoc || !canManage}
                        readOnly={!isAdHoc}
                      />
                    </td>
                    <td className="center">
                      <input
                        type="radio"
                        className="paper-radio"
                        checked={member.regStatus === 'new' && !isBlank}
                        onChange={
                          isAdHoc && canManage
                            ? () => updateMemberRow(member.rowId, { regStatus: 'new' })
                            : undefined
                        }
                        disabled={!isAdHoc || !canManage}
                        readOnly={!isAdHoc}
                      />
                    </td>
                    <td>
                      <PaperInput
                        value={member.beneficiary ?? ''}
                        onChange={(e) =>
                          updateMemberRow(member.rowId, { beneficiary: e.target.value })
                        }
                        disabled={!canManage}
                      />
                    </td>
                  </tr>
                )
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  )
}
