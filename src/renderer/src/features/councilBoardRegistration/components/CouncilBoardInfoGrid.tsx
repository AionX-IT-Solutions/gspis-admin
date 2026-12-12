import { useTranslation } from 'react-i18next'
import { PaperInput, PaperOption } from '@/features/troopRegistration/components/PaperField'

interface CouncilBoardInfoGridProps {
  councilName: string
  setCouncilName: (value: string) => void
  councilAddress: string
  setCouncilAddress: (value: string) => void
  email: string
  setEmail: (value: string) => void
  councilBirthdate: string
  setCouncilBirthdate: (value: string) => void
  contactNumber: string
  setContactNumber: (value: string) => void
  /** Unset until one of the two boxes is picked. */
  registrationStatus?: 'new' | 're-registered'
  setRegistrationStatus: (value: 'new' | 're-registered') => void
  canManage: boolean
}

// The printed form's own two-column block, row for row: Name of Council / Council Birthdate,
// Council Address / Contact number, E-mail Address / Registration Status (Re-register/New).
export function CouncilBoardInfoGrid({
  councilName,
  setCouncilName,
  councilAddress,
  setCouncilAddress,
  email,
  setEmail,
  councilBirthdate,
  setCouncilBirthdate,
  contactNumber,
  setContactNumber,
  registrationStatus,
  setRegistrationStatus,
  canManage
}: CouncilBoardInfoGridProps) {
  const { t } = useTranslation()
  const field = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    type = 'text'
  ) => (
    <>
      <span className="paper-info-label">{label}</span>
      <PaperInput
        aria-label={label}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={!canManage}
      />
    </>
  )

  return (
    <div className="paper-info-grid paper-section-gap">
      {field(t('councilBoardRegistration.form.councilName'), councilName, setCouncilName)}
      {field(
        t('councilBoardRegistration.form.councilBirthdate'),
        councilBirthdate,
        setCouncilBirthdate,
        'date'
      )}
      {field(t('councilBoardRegistration.form.councilAddress'), councilAddress, setCouncilAddress)}
      {field(t('councilBoardRegistration.form.contactNumber'), contactNumber, setContactNumber)}
      {field(t('councilBoardRegistration.form.email'), email, setEmail, 'email')}
      <span className="paper-info-label">
        {t('councilBoardRegistration.form.registrationStatus')}
      </span>
      <div className="paper-checkbox-group">
        <PaperOption
          type="radio"
          name="council-board-registration-status"
          label={t('councilBoardRegistration.form.statusReRegister')}
          checked={registrationStatus === 're-registered'}
          onChange={canManage ? () => setRegistrationStatus('re-registered') : undefined}
          disabled={!canManage}
        />
        <PaperOption
          type="radio"
          name="council-board-registration-status"
          label={t('councilBoardRegistration.form.statusNew')}
          checked={registrationStatus === 'new'}
          onChange={canManage ? () => setRegistrationStatus('new') : undefined}
          disabled={!canManage}
        />
      </div>
    </div>
  )
}
