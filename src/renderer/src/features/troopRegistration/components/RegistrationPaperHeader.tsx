import {
  REGISTRATION_AGE_LEVELS,
  type RegistrationAgeLevel
} from '../types/troopRegistration.types'
import { orgHeader } from '@/shared/data/signatories.data'
import { PaperOption, PaperInput } from './PaperField'

// Exact wording from the reference paper form's top-right age-level checkboxes (matches
// AGE_LEVEL_DESCRIPTIONS in troopRegistrationExport.ts).
const AGE_LEVEL_DESCRIPTIONS: Record<RegistrationAgeLevel, string> = {
  Twinkler: 'Twinkler - 4-5 years old/ Pre-school',
  Star: 'Star - 6-9 years old/Grades I-III',
  Junior: 'Junior - 9-12 years old/Grades IV-V',
  Senior: 'Senior - 12-16 years old/High School',
  Cadet: 'Cadet -16-21 years old/College'
}

interface RegistrationPaperHeaderProps {
  formNo: string
  setFormNo: (value: string) => void
  ageLevel: RegistrationAgeLevel
  setAgeLevel: (value: RegistrationAgeLevel) => void
  canManage: boolean
}

// GSP letterhead + the real form's top-right Age Level checklist and top-left "NO." control
// number box — blank on an unused booklet page, but editable here since Council staff do write
// one in once a copy is actually filed (School Year, required to save but with no slot anywhere
// on the paper original, lives outside the paper sheet instead — see TroopRegistrationForm.tsx).
export function RegistrationPaperHeader({
  formNo,
  setFormNo,
  ageLevel,
  setAgeLevel,
  canManage
}: RegistrationPaperHeaderProps) {
  return (
    <div className="paper-header">
      <div className="paper-no-box">
        <span>NO.</span>
        <PaperInput
          value={formNo}
          onChange={(e) => setFormNo(e.target.value)}
          disabled={!canManage}
        />
      </div>
      <div className="paper-checklist">
        {REGISTRATION_AGE_LEVELS.map((level) => (
          <PaperOption
            key={level}
            type="radio"
            name="ageLevel"
            label={AGE_LEVEL_DESCRIPTIONS[level]}
            checked={ageLevel === level}
            onChange={canManage ? () => setAgeLevel(level) : undefined}
            disabled={!canManage}
          />
        ))}
      </div>
      <div className="paper-org-name">{orgHeader.orgName}</div>
      <div className="paper-org-sub">National Headquarters</div>
      <div className="paper-org-sub">901 Padre Faura St., Ermita, Manila</div>
      <div className="paper-form-title">TROOP REGISTRATION FORM</div>
      <div className="paper-region-council">{orgHeader.region}</div>
      <div className="paper-region-council">{orgHeader.council}</div>
    </div>
  )
}
