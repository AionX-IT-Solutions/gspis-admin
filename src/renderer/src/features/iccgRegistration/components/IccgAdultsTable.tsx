import { useTranslation } from 'react-i18next'
import { PaperInput } from '@/features/troopRegistration/components/PaperField'
import type { AdultFormRow } from '../hooks/useIccgRegistrationForm'

interface IccgAdultsTableProps {
  adultRows: AdultFormRow[]
  updateAdultRow: (rowId: string, patch: Partial<AdultFormRow>) => void
  addExtraAdultRow: () => void
  canManage: boolean
}

// CGS REGISTERED ADULT MEMBERS (at least 2) — #/Name/e-mail address, the real form's own fixed
// 2-row table exactly (see ADULT_ROW_COUNT in useIccgRegistrationForm.ts) — same "no per-row
// delete, + Add row only for the rare overflow case" treatment as IccgGirlsTable.
export function IccgAdultsTable({
  adultRows,
  updateAdultRow,
  addExtraAdultRow,
  canManage
}: IccgAdultsTableProps) {
  const { t } = useTranslation()
  return (
    <div className="paper-section-gap">
      <div className="paper-caption-box">{t('iccgRegistration.form.adultsSection')}</div>
      <table className="paper-table">
        <thead>
          <tr>
            <th style={{ width: 24 }} />
            <th style={{ textAlign: 'left' }}>{t('iccgRegistration.form.name')}</th>
            <th>{t('iccgRegistration.form.email')}</th>
          </tr>
        </thead>
        <tbody>
          {adultRows.map((adult, i) => (
            <tr key={adult.rowId}>
              <td style={{ textAlign: 'center' }}>{i + 1}</td>
              <td>
                <PaperInput
                  value={adult.fullName}
                  onChange={(e) => updateAdultRow(adult.rowId, { fullName: e.target.value })}
                  disabled={!canManage}
                />
              </td>
              <td>
                <PaperInput
                  type="email"
                  value={adult.email ?? ''}
                  onChange={(e) => updateAdultRow(adult.rowId, { email: e.target.value })}
                  disabled={!canManage}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {canManage && (
        <button type="button" className="paper-add-row-btn" onClick={addExtraAdultRow}>
          + {t('iccgRegistration.form.addAdult')}
        </button>
      )}
    </div>
  )
}
