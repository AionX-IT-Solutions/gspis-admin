import { useTranslation } from 'react-i18next'
import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'
import type { Troop } from '@/features/troops/types/troop.types'

interface IccgInfoGridProps {
  troop: Troop
  school: string
  setSchool: (value: string) => void
  ageLevel: string
  setAgeLevel: (value: string) => void
  schoolYear: string
  setSchoolYear: (value: string) => void
  dateApplied: string
  setDateApplied: (value: string) => void
  canManage: boolean
}

// Matches the real paper form's own row order exactly: School/Region, Age Level/Council,
// Registered with GSP Troop No./GSP Troop Name — the latter two (and Region/Council) are
// read-only here, pulled straight off the linked Troop or the org-wide letterhead data, same
// "read-only paper blank for data that lives elsewhere" treatment as other modules' own
// Troop-info grids. School Year/Date Applied aren't on the printed form's own visible face, but
// every other registration module needs them to file one record per school year — shown as
// their own trailing row instead of squeezed into the printed layout.
export function IccgInfoGrid({
  troop,
  school,
  setSchool,
  ageLevel,
  setAgeLevel,
  schoolYear,
  setSchoolYear,
  dateApplied,
  setDateApplied,
  canManage
}: IccgInfoGridProps) {
  const { t } = useTranslation()
  return (
    <div className="paper-info-grid paper-section-gap">
      <span className="paper-info-label">{t('iccgRegistration.form.school')}</span>
      <PaperInput
        value={school}
        onChange={(e) => setSchool(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('iccgRegistration.form.region')}</span>
      <PaperValue>{orgHeader.region}</PaperValue>

      <span className="paper-info-label">{t('iccgRegistration.form.ageLevel')}</span>
      <PaperInput
        value={ageLevel}
        onChange={(e) => setAgeLevel(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('iccgRegistration.form.council')}</span>
      <PaperValue>{orgHeader.council}</PaperValue>

      <span className="paper-info-label">{t('iccgRegistration.form.troopNo')}</span>
      <PaperValue>{troop.troopNumber}</PaperValue>
      <span className="paper-info-label">{t('iccgRegistration.form.troopName')}</span>
      <PaperValue>{troop.troopName}</PaperValue>

      <span className="paper-info-label">{t('iccgRegistration.form.schoolYear')}</span>
      <PaperInput
        value={schoolYear}
        onChange={(e) => setSchoolYear(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('iccgRegistration.form.dateApplied')}</span>
      <PaperInput
        type="date"
        value={dateApplied}
        onChange={(e) => setDateApplied(e.target.value)}
        disabled={!canManage}
      />
    </div>
  )
}
