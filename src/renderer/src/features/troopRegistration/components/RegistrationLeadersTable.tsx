import { useTranslation } from 'react-i18next'
import type { LeaderFormRow } from '../hooks/useTroopRegistrationForm'
import { PaperInput, PaperOption, PaperValue } from './PaperField'

interface RegistrationLeadersTableProps {
  leaders: LeaderFormRow[]
  updateLeaderRow: (rowId: string, patch: Partial<LeaderFormRow>) => void
  canManage: boolean
}

// REGISTRATION OF LEADERS — T/NT and RBO Status are single-select per row (radio pairs, one
// `name` group per leader row so each leader's own choice doesn't affect any other row), same
// OLD/NEW split-column convention as the PDF export's checkmark columns (see
// troopRegistrationExport.ts's leaderChecks), just real inputs instead of a printed checkmark.
// Troop Leader/Co-Leader are fixed, non-removable slots (see useTroopRegistrationForm's
// FIXED_LEADER_POSITIONS) — there's no "add leader" row beyond those two, so no delete-button
// column either (it could only ever have been blank, since both rows it would ever show are
// always the two fixed, non-removable ones).
export function RegistrationLeadersTable({
  leaders,
  updateLeaderRow,
  canManage
}: RegistrationLeadersTableProps) {
  const { t } = useTranslation()

  return (
    <div className="paper-section-gap">
      <table className="paper-table">
        <thead>
          <tr className="paper-caption-row">
            <th colSpan={9}>{t('troopRegistration.form.leadersSection')}</th>
          </tr>
          <tr>
            <th rowSpan={2}>{t('troopRegistration.form.position')}</th>
            <th rowSpan={2}>{t('troopRegistration.form.trained')}</th>
            <th colSpan={2}>{t('troopRegistration.form.rboStatus')}</th>
            <th rowSpan={2}>{t('troopRegistration.form.name')}</th>
            <th colSpan={3}>{t('troopRegistration.form.birthdate')}</th>
            <th rowSpan={2}>{t('troopRegistration.form.beneficiary')}</th>
          </tr>
          <tr>
            <th>OLD</th>
            <th>NEW</th>
            <th>MM</th>
            <th>DD</th>
            <th>YY</th>
          </tr>
        </thead>
        <tbody>
          {leaders.map((leader) => (
            <tr key={leader.rowId}>
              <td>
                <PaperValue>{leader.position}</PaperValue>
              </td>
              <td>
                <div className="paper-checkbox-group">
                  <PaperOption
                    type="radio"
                    name={`trained-${leader.rowId}`}
                    label="T"
                    checked={leader.trained}
                    onChange={
                      canManage ? () => updateLeaderRow(leader.rowId, { trained: true }) : undefined
                    }
                    disabled={!canManage}
                  />
                  <PaperOption
                    type="radio"
                    name={`trained-${leader.rowId}`}
                    label="NT"
                    checked={!leader.trained}
                    onChange={
                      canManage
                        ? () => updateLeaderRow(leader.rowId, { trained: false })
                        : undefined
                    }
                    disabled={!canManage}
                  />
                </div>
              </td>
              <td className="center">
                <input
                  type="radio"
                  className="paper-radio"
                  name={`rbo-${leader.rowId}`}
                  checked={leader.rboStatus === 'old'}
                  onChange={
                    canManage
                      ? () => updateLeaderRow(leader.rowId, { rboStatus: 'old' })
                      : undefined
                  }
                  disabled={!canManage}
                />
              </td>
              <td className="center">
                <input
                  type="radio"
                  className="paper-radio"
                  name={`rbo-${leader.rowId}`}
                  checked={leader.rboStatus === 'new'}
                  onChange={
                    canManage
                      ? () => updateLeaderRow(leader.rowId, { rboStatus: 'new' })
                      : undefined
                  }
                  disabled={!canManage}
                />
              </td>
              <td>
                <PaperInput
                  value={leader.name}
                  onChange={(e) => updateLeaderRow(leader.rowId, { name: e.target.value })}
                  disabled={!canManage}
                />
              </td>
              <td colSpan={3}>
                <PaperInput
                  type="date"
                  value={leader.birthdate ?? ''}
                  onChange={(e) => updateLeaderRow(leader.rowId, { birthdate: e.target.value })}
                  disabled={!canManage}
                />
              </td>
              <td>
                <PaperInput
                  value={leader.beneficiary ?? ''}
                  onChange={(e) => updateLeaderRow(leader.rowId, { beneficiary: e.target.value })}
                  disabled={!canManage}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
