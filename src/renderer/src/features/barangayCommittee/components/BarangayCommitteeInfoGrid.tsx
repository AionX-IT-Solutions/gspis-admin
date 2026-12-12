import { useTranslation } from 'react-i18next'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import {
  PaperInput,
  PaperOption,
  PaperValue
} from '@/features/troopRegistration/components/PaperField'

interface BarangayCommitteeInfoGridProps {
  committeeName: string
  setCommitteeName: (value: string) => void
  committeeNameOptions: string[]
  committeeAddress: string
  setCommitteeAddress: (value: string) => void
  committeeTelNo: string
  setCommitteeTelNo: (value: string) => void
  districtCommitteeName: string
  setDistrictCommitteeName: (value: string) => void
  parentCommitteeAddress: string
  parentCommitteeTelNo: string
  registrationStatus: 'new' | 're-registered'
  setRegistrationStatus: (value: 'new' | 're-registered') => void
  canManage: boolean
}

// The printed form's own two side-by-side columns: this committee's Name/Address/Tel. No. on
// the left (the paper labels these "District Committee …" too), its parent District
// Committee's Number/Address/Tel. No. on the right, then Registration Status as a full row.
// `committeeName` is also the committee lookup/match field (see
// useBarangayCommitteeRegistrationForm.ts) — existing committees are offered as suggestions, and
// a name that matches none becomes a new committee on Save. The parent is a pick from the
// Council's districts (one District Committee per district/municipality), doubling as this
// committee's own `district`; its Address/Tel. No. are read-only, straight off that District
// Committee's own record.
export function BarangayCommitteeInfoGrid({
  committeeName,
  setCommitteeName,
  committeeNameOptions,
  committeeAddress,
  setCommitteeAddress,
  committeeTelNo,
  setCommitteeTelNo,
  districtCommitteeName,
  setDistrictCommitteeName,
  parentCommitteeAddress,
  parentCommitteeTelNo,
  registrationStatus,
  setRegistrationStatus,
  canManage
}: BarangayCommitteeInfoGridProps) {
  const { t } = useTranslation()
  // A committee saved back when the parent was free text may carry one that isn't a district —
  // kept as its own option so it still shows (and saves unchanged) until someone picks one.
  const isLegacyParent =
    !!districtCommitteeName &&
    !(ILOCOS_SUR_DISTRICTS as readonly string[]).includes(districtCommitteeName)

  return (
    <div className="paper-info-grid paper-section-gap">
      <span className="paper-info-label">
        {t('barangayCommitteeRegistration.form.committeeName')}
      </span>
      <PaperInput
        value={committeeName}
        onChange={(e) => setCommitteeName(e.target.value)}
        disabled={!canManage}
        list="barangay-committee-names"
      />
      <datalist id="barangay-committee-names">
        {committeeNameOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <span className="paper-info-label">
        {t('barangayCommitteeRegistration.form.districtCommitteeNumber')}
      </span>
      <select
        className="paper-underline-input"
        value={districtCommitteeName}
        onChange={(e) => setDistrictCommitteeName(e.target.value)}
        disabled={!canManage}
      >
        <option value="">{t('districtCommittee.form.districtPlaceholder')}</option>
        {isLegacyParent && <option value={districtCommitteeName}>{districtCommitteeName}</option>}
        {ILOCOS_SUR_DISTRICTS.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      <span className="paper-info-label">
        {t('barangayCommitteeRegistration.form.committeeAddress')}
      </span>
      <PaperInput
        value={committeeAddress}
        onChange={(e) => setCommitteeAddress(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">
        {t('barangayCommitteeRegistration.form.districtCommitteeAddress')}
      </span>
      <PaperValue>{parentCommitteeAddress}</PaperValue>

      <span className="paper-info-label">{t('barangayCommitteeRegistration.form.telNo')}</span>
      <PaperInput
        value={committeeTelNo}
        onChange={(e) => setCommitteeTelNo(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('barangayCommitteeRegistration.form.telNo')}</span>
      <PaperValue>{parentCommitteeTelNo}</PaperValue>

      <div className="paper-full-row">
        <span className="paper-info-label">
          {t('barangayCommitteeRegistration.form.registrationStatus')}
        </span>
        <div className="paper-checkbox-group">
          <PaperOption
            type="radio"
            name="barangayRegistrationStatus"
            label={t('barangayCommitteeRegistration.form.reReg')}
            checked={registrationStatus === 're-registered'}
            onChange={canManage ? () => setRegistrationStatus('re-registered') : undefined}
            disabled={!canManage}
          />
          <PaperOption
            type="radio"
            name="barangayRegistrationStatus"
            label={t('barangayCommitteeRegistration.form.newStatus')}
            checked={registrationStatus === 'new'}
            onChange={canManage ? () => setRegistrationStatus('new') : undefined}
            disabled={!canManage}
          />
        </div>
      </div>
    </div>
  )
}
