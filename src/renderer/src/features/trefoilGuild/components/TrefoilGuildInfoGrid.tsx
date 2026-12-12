import { useTranslation } from 'react-i18next'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { PaperInput, PaperOption } from '@/features/troopRegistration/components/PaperField'

interface TrefoilGuildInfoGridProps {
  guildName: string
  setGuildName: (value: string) => void
  guildNameOptions: string[]
  guildNumber: string
  setGuildNumber: (value: string) => void
  guildAddress: string
  setGuildAddress: (value: string) => void
  guildTelNo: string
  setGuildTelNo: (value: string) => void
  guildEmail: string
  setGuildEmail: (value: string) => void
  registrationStatus: 'new' | 're-registered'
  setRegistrationStatus: (value: 'new' | 're-registered') => void
  canManage: boolean
}

// The printed form's own rows: Trefoil Guild Name beside Trefoil Guild Number, Trefoil Guild
// Address, Tel. No. beside email address, then Registration Status as a full row with its two
// boxes. `guildName` is also the guild lookup/match field (see useTrefoilGuildRegistrationForm.ts)
// — existing guilds are offered as suggestions, and a name that matches none becomes a new guild
// on Save. The Trefoil Guild Number is a pick from the Council's districts, doubling as this
// guild's own `district` — same as Barangay Committee's own District Committee Number.
export function TrefoilGuildInfoGrid({
  guildName,
  setGuildName,
  guildNameOptions,
  guildNumber,
  setGuildNumber,
  guildAddress,
  setGuildAddress,
  guildTelNo,
  setGuildTelNo,
  guildEmail,
  setGuildEmail,
  registrationStatus,
  setRegistrationStatus,
  canManage
}: TrefoilGuildInfoGridProps) {
  const { t } = useTranslation()
  // A guild saved back when the number was free text may carry one that isn't a district — kept
  // as its own option so it still shows (and saves unchanged) until someone picks one.
  const isLegacyNumber =
    !!guildNumber && !(ILOCOS_SUR_DISTRICTS as readonly string[]).includes(guildNumber)

  return (
    <div className="paper-info-grid paper-section-gap">
      <span className="paper-info-label">{t('trefoilGuildRegistration.form.guildName')}</span>
      <PaperInput
        value={guildName}
        onChange={(e) => setGuildName(e.target.value)}
        disabled={!canManage}
        list="trefoil-guild-names"
      />
      <datalist id="trefoil-guild-names">
        {guildNameOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <span className="paper-info-label">{t('trefoilGuildRegistration.form.guildNumber')}</span>
      <select
        className="paper-underline-input"
        value={guildNumber}
        onChange={(e) => setGuildNumber(e.target.value)}
        disabled={!canManage}
      >
        <option value="">{t('trefoilGuildRegistration.form.districtPlaceholder')}</option>
        {isLegacyNumber && <option value={guildNumber}>{guildNumber}</option>}
        {ILOCOS_SUR_DISTRICTS.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      <span className="paper-info-label">{t('trefoilGuildRegistration.form.guildAddress')}</span>
      <PaperInput
        value={guildAddress}
        onChange={(e) => setGuildAddress(e.target.value)}
        disabled={!canManage}
      />
      {/* The printed form leaves this row's right half empty. */}
      <span />
      <span />

      <span className="paper-info-label">{t('trefoilGuildRegistration.form.telNo')}</span>
      <PaperInput
        value={guildTelNo}
        onChange={(e) => setGuildTelNo(e.target.value)}
        disabled={!canManage}
      />
      <span className="paper-info-label">{t('trefoilGuildRegistration.form.email')}</span>
      <PaperInput
        type="email"
        value={guildEmail}
        onChange={(e) => setGuildEmail(e.target.value)}
        disabled={!canManage}
      />

      <div className="paper-full-row">
        <span className="paper-info-label">
          {t('trefoilGuildRegistration.form.registrationStatus')}
        </span>
        <div className="paper-checkbox-group" style={{ gap: 28, paddingLeft: 60 }}>
          <PaperOption
            type="radio"
            name="trefoilGuildRegistrationStatus"
            label={t('trefoilGuildRegistration.form.reReg')}
            checked={registrationStatus === 're-registered'}
            onChange={canManage ? () => setRegistrationStatus('re-registered') : undefined}
            disabled={!canManage}
          />
          <PaperOption
            type="radio"
            name="trefoilGuildRegistrationStatus"
            label={t('trefoilGuildRegistration.form.newStatus')}
            checked={registrationStatus === 'new'}
            onChange={canManage ? () => setRegistrationStatus('new') : undefined}
            disabled={!canManage}
          />
        </div>
      </div>
    </div>
  )
}
