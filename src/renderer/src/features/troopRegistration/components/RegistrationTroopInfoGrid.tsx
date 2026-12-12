import { useTranslation } from 'react-i18next'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import type { RegistrationAgeLevel } from '../types/troopRegistration.types'
import { PaperInput, PaperOption } from './PaperField'

interface RegistrationTroopInfoGridProps {
  troopName: string
  setTroopName: (value: string) => void
  troopAddress: string
  setTroopAddress: (value: string) => void
  troopTelNo: string
  setTroopTelNo: (value: string) => void
  districtCommitteeName: string
  setDistrictCommitteeName: (value: string) => void
  barangayCommitteeName: string
  setBarangayCommitteeName: (value: string) => void
  sponsoringGroup: string
  setSponsoringGroup: (value: string) => void
  completeMailingAddress: string
  setCompleteMailingAddress: (value: string) => void
  troopBirthday: string
  setTroopBirthday: (value: string) => void
  troopType: 'school' | 'community'
  setTroopType: (value: 'school' | 'community') => void
  ageLevel: RegistrationAgeLevel
  troopStatus: 'new' | 're-registered'
  setTroopStatus: (value: 'new' | 're-registered') => void
  dateApplied: string
  setDateApplied: (value: string) => void
  canManage: boolean
}

// The two-column info block, matching the real paper form's own row order exactly: Troop
// Name/Age Level, Troop Address/Sponsoring Group, Troop Tel. No/Complete Mailing Address,
// District Committee Name/Troop Birthday, Barangay Committee Name/Date Applied, then Troop
// Type and Troop Status each spanning the full row via .paper-full-row (no right-column pair).
// Every field here — including the linked Troop's own name/address/tel/barangay/sponsoring
// group/mailing address/troop type/birthday — is editable; editing them here persists straight
// to the Troop record on Save (see useTroopRegistrationForm's addTroop/updateTroop call).
export function RegistrationTroopInfoGrid({
  troopName,
  setTroopName,
  troopAddress,
  setTroopAddress,
  troopTelNo,
  setTroopTelNo,
  districtCommitteeName,
  setDistrictCommitteeName,
  barangayCommitteeName,
  setBarangayCommitteeName,
  sponsoringGroup,
  setSponsoringGroup,
  completeMailingAddress,
  setCompleteMailingAddress,
  troopBirthday,
  setTroopBirthday,
  troopType,
  setTroopType,
  ageLevel,
  troopStatus,
  setTroopStatus,
  dateApplied,
  setDateApplied,
  canManage
}: RegistrationTroopInfoGridProps) {
  const { t } = useTranslation()
  const isCommunity = troopType === 'community'

  return (
    <div className="paper-info-grid paper-section-gap">
      <span className="paper-info-label">{t('troopRegistration.form.troopName')}</span>
      <PaperInput
        value={troopName}
        onChange={(e) => setTroopName(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('troopRegistration.form.ageLevel')}</span>
      <span className="paper-value-line">{ageLevel}</span>

      <span className="paper-info-label">{t('troopRegistration.form.troopAddress')}</span>
      <PaperInput
        value={troopAddress}
        onChange={(e) => setTroopAddress(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('troopRegistration.form.sponsoringGroup')}</span>
      <PaperInput
        value={sponsoringGroup}
        onChange={(e) => setSponsoringGroup(e.target.value)}
        disabled={!canManage}
      />

      <span className="paper-info-label">{t('troopRegistration.form.troopTelNo')}</span>
      <PaperInput
        value={troopTelNo}
        onChange={(e) => setTroopTelNo(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('troopRegistration.form.completeMailingAddress')}</span>
      <PaperInput
        value={completeMailingAddress}
        onChange={(e) => setCompleteMailingAddress(e.target.value)}
        disabled={!canManage}
      />

      <span className="paper-info-label">{t('troopRegistration.form.districtCommitteeName')}</span>
      <select
        className="paper-underline-input"
        value={districtCommitteeName}
        onChange={(e) => setDistrictCommitteeName(e.target.value)}
        disabled={!canManage}
      >
        <option value="">{t('troopRegistration.form.districtCommitteeNamePlaceholder')}</option>
        {ILOCOS_SUR_DISTRICTS.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
      <span className="paper-info-label">{t('troopRegistration.form.troopBirthday')}</span>
      <PaperInput
        type="date"
        value={troopBirthday}
        onChange={(e) => setTroopBirthday(e.target.value)}
        disabled={!canManage}
      />

      <span className="paper-info-label">{t('troopRegistration.form.barangayCommitteeName')}</span>
      <PaperInput
        value={barangayCommitteeName}
        onChange={(e) => setBarangayCommitteeName(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('troopRegistration.form.dateApplied')}</span>
      <PaperInput
        type="date"
        value={dateApplied}
        onChange={(e) => setDateApplied(e.target.value)}
        disabled={!canManage}
      />

      <div className="paper-full-row">
        <span className="paper-info-label">{t('troopRegistration.form.troopType')}</span>
        <div className="paper-checkbox-group">
          <PaperOption
            type="radio"
            name="troopType"
            label={t('troopRegistration.form.schoolBased')}
            checked={!isCommunity}
            onChange={canManage ? () => setTroopType('school') : undefined}
            disabled={!canManage}
          />
          <PaperOption
            type="radio"
            name="troopType"
            label={t('troopRegistration.form.communityBased')}
            checked={isCommunity}
            onChange={canManage ? () => setTroopType('community') : undefined}
            disabled={!canManage}
          />
        </div>
      </div>

      <div className="paper-full-row">
        <span className="paper-info-label">{t('troopRegistration.form.troopStatus')}</span>
        <div className="paper-checkbox-group">
          <PaperOption
            type="radio"
            name="troopStatus"
            label={t('troopRegistration.form.statusReRegistered')}
            checked={troopStatus === 're-registered'}
            onChange={canManage ? () => setTroopStatus('re-registered') : undefined}
            disabled={!canManage}
          />
          <PaperOption
            type="radio"
            name="troopStatus"
            label={t('troopRegistration.form.statusNew')}
            checked={troopStatus === 'new'}
            onChange={canManage ? () => setTroopStatus('new') : undefined}
            disabled={!canManage}
          />
        </div>
      </div>
    </div>
  )
}
