import { useTranslation } from 'react-i18next'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'
import { groupRepresentedOptions } from '../types/councilBoardRegistration.types'
import type { PersonRow } from '../hooks/useCouncilBoardRegistrationForm'

interface CouncilBoardPeopleTableProps {
  /** Which of the printed form's two grids — they share every column. */
  kind: 'board' | 'staff'
  rows: PersonRow[]
  onChange: (rowId: string, patch: Partial<PersonRow>) => void
  canManage: boolean
}

// The printed form's COUNCIL BOARD grid (37 numbered rows) and its Council Staff grid (10) —
// same columns on both: #, NAME (Last Name, First Name, M.I.), POSITION, Birthdate MM/DD/YY,
// REG. STATUS Re-reg/New, E-mail Address, Group Represented, Beneficiary. Birthdate is one date
// input across the three MM/DD/YY columns, same as District Committee's own table. A blank row's
// default "New" stays unticked so the unused numbered lines read as blank, like the paper.
export function CouncilBoardPeopleTable({
  kind,
  rows,
  onChange,
  canManage
}: CouncilBoardPeopleTableProps) {
  const { t } = useTranslation()
  const caption =
    kind === 'board'
      ? t('councilBoardRegistration.form.boardCaption')
      : t('councilBoardRegistration.form.staffCaption')
  const label = (i: number, column: string) => `${caption} ${i + 1} ${column}`
  const NAME = t('councilBoardRegistration.form.name')
  const POSITION = t('councilBoardRegistration.form.position')

  return (
    <div className="paper-section-gap">
      <table className="paper-table">
        <thead>
          <tr className="paper-caption-row">
            <th colSpan={11} style={kind === 'staff' ? { textAlign: 'left' } : undefined}>
              {caption}
            </th>
          </tr>
          <tr>
            <th rowSpan={2} style={{ width: 16, padding: '3px 2px' }} />
            <th rowSpan={2}>
              {NAME}
              <div style={{ fontWeight: 400, textTransform: 'none' }}>
                {t('councilBoardRegistration.form.nameHint')}
              </div>
            </th>
            {/* Wide enough for a long typed title (Standing Committee Member, Troop Leaders
                Representative, ...) to stay readable — table-layout is auto, so without this
                hint Position just gets whatever's left over after every other column claims
                space. */}
            <th rowSpan={2} style={{ width: 150 }}>
              {POSITION}
            </th>
            <th colSpan={3}>{t('councilBoardRegistration.form.birthdate')}</th>
            <th colSpan={2}>{t('councilBoardRegistration.form.regStatus')}</th>
            <th rowSpan={2}>{t('councilBoardRegistration.form.email')}</th>
            <th rowSpan={2}>{t('councilBoardRegistration.form.groupRepresented')}</th>
            <th rowSpan={2}>{t('councilBoardRegistration.form.beneficiary')}</th>
          </tr>
          <tr>
            <th>MM</th>
            <th>DD</th>
            <th>YY</th>
            <th>{t('councilBoardRegistration.form.reReg')}</th>
            <th>{t('councilBoardRegistration.form.new')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const isBlank = !row.name.trim()
            const radioName = `${kind}-${row.rowId}-reg-status`
            return (
              <tr key={row.rowId}>
                <td className="center" style={{ width: 16, padding: '3px 2px' }}>
                  {i + 1}
                </td>
                <td>
                  <PaperInput
                    aria-label={label(i, NAME)}
                    value={row.name}
                    onChange={(e) => onChange(row.rowId, { name: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
                <td>
                  {/* Free-typed on both grids — a Council Staff row starts out defaulted to
                      "Council Staff" (see useCouncilBoardRegistrationForm.ts's own normalizing
                      effect) but, like Board, can be retyped to whatever title actually applies. */}
                  <PaperInput
                    aria-label={label(i, POSITION)}
                    value={row.position}
                    onChange={(e) => onChange(row.rowId, { position: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
                <td colSpan={3}>
                  <PaperInput
                    type="date"
                    aria-label={label(i, t('councilBoardRegistration.form.birthdate'))}
                    value={row.birthdate ?? ''}
                    onChange={(e) => onChange(row.rowId, { birthdate: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
                <td className="center">
                  <input
                    type="radio"
                    className="paper-radio"
                    name={radioName}
                    aria-label={label(i, t('councilBoardRegistration.form.reReg'))}
                    checked={!isBlank && row.regStatus === 're-reg'}
                    onChange={() => onChange(row.rowId, { regStatus: 're-reg' })}
                    disabled={!canManage}
                  />
                </td>
                <td className="center">
                  <input
                    type="radio"
                    className="paper-radio"
                    name={radioName}
                    aria-label={label(i, t('councilBoardRegistration.form.new'))}
                    checked={!isBlank && row.regStatus === 'new'}
                    onChange={() => onChange(row.rowId, { regStatus: 'new' })}
                    disabled={!canManage}
                  />
                </td>
                <td>
                  <PaperInput
                    type="email"
                    aria-label={label(i, t('councilBoardRegistration.form.email'))}
                    value={row.email ?? ''}
                    onChange={(e) => onChange(row.rowId, { email: e.target.value })}
                    disabled={!canManage}
                  />
                </td>
                <td>
                  <select
                    className="paper-underline-input"
                    aria-label={label(i, t('councilBoardRegistration.form.groupRepresented'))}
                    value={row.groupRepresented ?? ''}
                    onChange={(e) => onChange(row.rowId, { groupRepresented: e.target.value })}
                    disabled={!canManage}
                  >
                    <option value="" />
                    {groupRepresentedOptions(row.groupRepresented).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <PaperInput
                    aria-label={label(i, t('councilBoardRegistration.form.beneficiary'))}
                    value={row.beneficiary ?? ''}
                    onChange={(e) => onChange(row.rowId, { beneficiary: e.target.value })}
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
