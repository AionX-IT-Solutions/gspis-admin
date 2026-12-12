import { useTranslation } from 'react-i18next'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'
import type { GirlFormRow } from '../hooks/useIccgRegistrationForm'

interface IccgGirlsTableProps {
  girlRows: GirlFormRow[]
  updateGirlRow: (rowId: string, patch: Partial<GirlFormRow>) => void
  addExtraGirlRow: () => void
  canManage: boolean
}

// CGS REGISTERED GIRL MEMBERS — #/Name (Last Name, First Name, M.I.)/Grade-Year/e-mail address,
// the real form's own fixed 40-row table exactly (see GIRL_ROW_COUNT in
// useIccgRegistrationForm.ts). No per-row delete — a paper form's blank rows aren't deletable,
// they're just unused. "+ Add row" below the table only ever appends one more beyond the usual
// 40, for the rare troop that genuinely needs it.
export function IccgGirlsTable({
  girlRows,
  updateGirlRow,
  addExtraGirlRow,
  canManage
}: IccgGirlsTableProps) {
  const { t } = useTranslation()
  return (
    <div className="paper-section-gap">
      <div className="paper-caption-box">{t('iccgRegistration.form.girlsSection')}</div>
      <table className="paper-table">
        <thead>
          <tr>
            <th style={{ width: 24 }} />
            <th style={{ textAlign: 'left' }}>{t('iccgRegistration.form.name')}</th>
            <th style={{ width: 64 }}>{t('iccgRegistration.form.gradeYear')}</th>
            <th>{t('iccgRegistration.form.email')}</th>
          </tr>
        </thead>
        <tbody>
          {girlRows.map((girl, i) => (
            <tr key={girl.rowId}>
              <td style={{ textAlign: 'center' }}>{i + 1}</td>
              <td>
                <PaperInput
                  value={girl.fullName}
                  onChange={(e) => updateGirlRow(girl.rowId, { fullName: e.target.value })}
                  disabled={!canManage}
                />
              </td>
              <td>
                <PaperInput
                  value={girl.gradeYear ?? ''}
                  onChange={(e) => updateGirlRow(girl.rowId, { gradeYear: e.target.value })}
                  disabled={!canManage}
                  style={{ textAlign: 'center' }}
                />
              </td>
              <td>
                <PaperInput
                  type="email"
                  value={girl.email ?? ''}
                  onChange={(e) => updateGirlRow(girl.rowId, { email: e.target.value })}
                  disabled={!canManage}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {canManage && (
        <button type="button" className="paper-add-row-btn" onClick={addExtraGirlRow}>
          + {t('iccgRegistration.form.addGirl')}
        </button>
      )}
    </div>
  )
}
