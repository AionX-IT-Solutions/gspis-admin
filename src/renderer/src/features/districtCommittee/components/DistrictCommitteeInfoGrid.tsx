import { useTranslation } from 'react-i18next'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { PaperInput, PaperOption } from '@/features/troopRegistration/components/PaperField'

interface DistrictCommitteeInfoGridProps {
  committeeName: string
  setCommitteeName: (value: string) => void
  committeeAddress: string
  setCommitteeAddress: (value: string) => void
  committeeTelNo: string
  setCommitteeTelNo: (value: string) => void
  registrationStatus: 'new' | 're-registered'
  setRegistrationStatus: (value: 'new' | 're-registered') => void
  canManage: boolean
}

// Matches the real paper form's own row order exactly: District Committee Name/Address, Tel.
// No. on its own full row, then Registration Status (Re-registered/New) as another full row.
// `committeeName` is also the committee lookup/match field (see
// useDistrictCommitteeRegistrationForm.ts) — editing it here persists straight to the
// committee record on Save, same "the form IS the Committee CRUD now" treatment Troops gives
// its own Troop Name/Address/Tel. No. It's a pick from the Council's districts, same as Troop
// Registration's own District Committee Name box (see RegistrationTroopInfoGrid) — a district
// committee is named for its district — and that pick doubles as the committee's `district`
// (the Membership Status Report's own grouping), so there's no separate District field.
export function DistrictCommitteeInfoGrid({
  committeeName,
  setCommitteeName,
  committeeAddress,
  setCommitteeAddress,
  committeeTelNo,
  setCommitteeTelNo,
  registrationStatus,
  setRegistrationStatus,
  canManage
}: DistrictCommitteeInfoGridProps) {
  const { t } = useTranslation()
  // A committee saved back when this was free text may carry a name that isn't one of the
  // districts — kept as its own option so it still shows (and saves unchanged) until someone
  // picks a district, instead of the select silently reading blank.
  const isLegacyName =
    !!committeeName && !(ILOCOS_SUR_DISTRICTS as readonly string[]).includes(committeeName)

  return (
    <div className="paper-info-grid paper-section-gap">
      <span className="paper-info-label">
        {t('districtCommitteeRegistration.form.committeeName')}
      </span>
      <select
        className="paper-underline-input"
        value={committeeName}
        onChange={(e) => setCommitteeName(e.target.value)}
        disabled={!canManage}
      >
        <option value="">{t('districtCommittee.form.districtPlaceholder')}</option>
        {isLegacyName && <option value={committeeName}>{committeeName}</option>}
        {ILOCOS_SUR_DISTRICTS.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
      <span className="paper-info-label">
        {t('districtCommitteeRegistration.form.committeeAddress')}
      </span>
      <PaperInput
        value={committeeAddress}
        onChange={(e) => setCommitteeAddress(e.target.value)}
        disabled={!canManage}
      />

      <div className="paper-full-row">
        <span className="paper-info-label">
          {t('districtCommitteeRegistration.form.committeeTelNo')}
        </span>
        <PaperInput
          value={committeeTelNo}
          onChange={(e) => setCommitteeTelNo(e.target.value)}
          disabled={!canManage}
          style={{ maxWidth: 260 }}
        />
      </div>

      <div className="paper-full-row">
        <span className="paper-info-label">
          {t('districtCommitteeRegistration.form.registrationStatus')}
        </span>
        <div className="paper-checkbox-group">
          <PaperOption
            type="radio"
            name="registrationStatus"
            label={t('districtCommitteeRegistration.form.statusReRegistered')}
            checked={registrationStatus === 're-registered'}
            onChange={canManage ? () => setRegistrationStatus('re-registered') : undefined}
            disabled={!canManage}
          />
          <PaperOption
            type="radio"
            name="registrationStatus"
            label={t('districtCommitteeRegistration.form.statusNew')}
            checked={registrationStatus === 'new'}
            onChange={canManage ? () => setRegistrationStatus('new') : undefined}
            disabled={!canManage}
          />
        </div>
      </div>
    </div>
  )
}
