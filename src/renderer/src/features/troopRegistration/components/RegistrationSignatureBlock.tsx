import { useTranslation } from 'react-i18next'
import { PaperInput } from './PaperField'

interface RegistrationSignatureBlockProps {
  /** "Submitted by:"/"Noted by:"/"Processed by:"/"Approved by:" — its own line, matching the
   *  real form's own label placement (above the blank signature space, not inline with it). */
  label: string
  roleLabel: string
  name: string
  setName: (value: string) => void
  /** Omit to render a plain, non-interactive blank instead of a bound input. */
  date?: string
  setDate?: (value: string) => void
  canManage: boolean
}

// Matches the real form's own signature block exactly: a bare label, blank space for a pen
// signature, the bold underlined NAME next to its own "Date" blank, with "Date" captioned
// underneath that blank the same way the role is captioned under the name — not a label beside
// the blank like a generic form field.
export function RegistrationSignatureBlock({
  label,
  roleLabel,
  name,
  setName,
  date,
  setDate,
  canManage
}: RegistrationSignatureBlockProps) {
  const { t } = useTranslation()
  return (
    <div className="paper-signature-block paper-section-gap">
      <div className="paper-sig-label">{label}</div>
      <div className="paper-sig-space" aria-hidden="true" />
      <PaperInput
        value={name}
        onChange={(e) => setName(e.target.value)}
        disabled={!canManage}
        className="paper-sig-name"
      />
      {setDate ? (
        <PaperInput
          type="date"
          value={date ?? ''}
          onChange={(e) => setDate(e.target.value)}
          disabled={!canManage}
          className="paper-sig-date-input"
        />
      ) : (
        <span className="paper-value-line paper-sig-date-input" />
      )}
      <div className="paper-sig-role">{roleLabel}</div>
      <span className="paper-sig-date-label">{t('troopRegistration.form.submittedByDate')}</span>
    </div>
  )
}
