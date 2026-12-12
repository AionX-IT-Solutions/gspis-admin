import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import {
  PaperInput,
  PaperValue,
  PaperOption
} from '@/features/troopRegistration/components/PaperField'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { useOavfRegistrationForm } from '../hooks/useOavfRegistrationForm'
import { OavfPaperHeader } from '../components/OavfPaperHeader'
import { OavfExportMenu } from '../components/OavfExportMenu'
import { OAVF_POSITIONS } from '../types/oavf.types'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Today's age as of `birthdate` — the paper form's own "AGE" blank is a derived display, never
// independently typed or stored (storing it would just be a second place for it to drift out of
// sync with Birthdate).
function ageFromBirthdate(birthdate: string): string {
  if (!birthdate) return ''
  const dob = new Date(birthdate)
  if (Number.isNaN(dob.getTime())) return ''
  const today = new Date()
  let age = today.getFullYear() - dob.getFullYear()
  const beforeBirthdayThisYear =
    today.getMonth() < dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())
  if (beforeBirthdayThisYear) age -= 1
  return age >= 0 ? String(age) : ''
}

// Paper-form-styled replica of the printed OAVF/Career Woman Member Registration Form — unlike
// Troops/District Committee, there's no separate Members tab any more: this one page edits the
// applicant's own profile fields (OavfMember) and this year's filing fields (OavfRegistration)
// together, exactly like the printed form combines both onto one page. See
// useOavfRegistrationForm.ts for the "Last Name/First Name IS the lookup" match-or-create logic.
export function OavfRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManage,
    isNew,
    member,
    lastName,
    setLastName,
    firstName,
    setFirstName,
    middleInitial,
    setMiddleInitial,
    civilStatus,
    setCivilStatus,
    sex,
    setSex,
    birthdate,
    setBirthdate,
    mobileNo,
    setMobileNo,
    email,
    setEmail,
    homeAddress,
    setHomeAddress,
    religion,
    setReligion,
    educationalAttainment,
    setEducationalAttainment,
    profession,
    setProfession,
    occupation,
    setOccupation,
    interests,
    setInterests,
    otherOrgAffiliated,
    setOtherOrgAffiliated,
    beneficiary,
    setBeneficiary,
    beneficiaryContactNo,
    setBeneficiaryContactNo,
    council,
    setCouncil,
    region,
    setRegion,
    district,
    setDistrict,
    controlNo,
    setControlNo,
    series,
    setSeries,
    dateApplied,
    setDateApplied,
    wasGirlScout,
    setWasGirlScout,
    gsRegion,
    setGsRegion,
    gsCouncil,
    setGsCouncil,
    dateLastRegistered,
    setDateLastRegistered,
    gsPosition,
    setGsPosition,
    membershipFeeTotal,
    setMembershipFeeTotal,
    arNumber,
    setArNumber,
    arDate,
    setArDate,
    processedByName,
    setProcessedByName,
    existing,
    handleSave
  } = useOavfRegistrationForm()

  const fullName = [lastName, firstName].filter(Boolean).join(', ') || '—'
  // An applicant saved with a district that isn't one of the Council's own — kept as its own
  // option so it still shows (and saves unchanged) until someone picks one.
  const isLegacyDistrict =
    !!district && !(ILOCOS_SUR_DISTRICTS as readonly string[]).includes(district)

  return (
    <motion.div
      key="oavf-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('oavf.registration.form.newTitle', { name: fullName })
            : t('oavf.registration.form.editTitle', { name: fullName })
        }
        subtitle={homeAddress}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/oavf')}
            >
              {t('common.back')}
            </Button>
            {!isNew && existing && member && (
              <OavfExportMenu data={{ member, registration: existing }} />
            )}
            {canManage && (
              <Button variant="primary" size="sm" onClick={handleSave}>
                {t('common.save')}
              </Button>
            )}
          </>
        }
      />

      <div className="paper-sheet">
        <OavfPaperHeader
          controlNo={controlNo}
          setControlNo={setControlNo}
          series={series}
          setSeries={setSeries}
          canManage={canManage}
        />

        <div className="paper-caption-field-row paper-section-gap" style={{ gap: 14 }}>
          <div className="paper-caption-field" style={{ flex: 2 }}>
            <PaperInput
              value={council}
              onChange={(e) => setCouncil(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.council')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 2 }}>
            <PaperInput
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.region')}</span>
          </div>
          {/* Not on the printed form (and never printed by its exports) — only what the
              Membership Status Report groups this applicant under, one of the Council's
              districts. */}
          <div className="paper-caption-field" style={{ flex: 1.4 }}>
            <select
              className="paper-underline-input"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              disabled={!canManage}
            >
              <option value="" />
              {isLegacyDistrict && <option value={district}>{district}</option>}
              {ILOCOS_SUR_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <span className="paper-caption-field-label">{t('oavf.form.district')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 1 }}>
            <PaperInput
              type="date"
              value={dateApplied}
              onChange={(e) => setDateApplied(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">
              {t('oavf.registration.form.dateApplied')}
            </span>
          </div>
        </div>

        <div className="paper-caption-field-row paper-section-gap">
          <div className="paper-caption-field" style={{ flex: 2.2 }}>
            <PaperInput
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.lastName')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 2.2 }}>
            <PaperInput
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.firstName')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 0.8 }}>
            <PaperInput
              value={middleInitial}
              onChange={(e) => setMiddleInitial(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.middleInitial')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 1.3 }}>
            <select
              className="paper-underline-input"
              value={civilStatus}
              onChange={(e) => setCivilStatus(e.target.value as typeof civilStatus)}
              disabled={!canManage}
            >
              <option value="" />
              <option value="Single">Single</option>
              <option value="Married">Married</option>
              <option value="Widowed">Widowed</option>
              <option value="Separated">Separated</option>
            </select>
            <span className="paper-caption-field-label">{t('oavf.form.civilStatus')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 1 }}>
            <select
              className="paper-underline-input"
              value={sex}
              onChange={(e) => setSex(e.target.value as typeof sex)}
              disabled={!canManage}
            >
              <option value="" />
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
            <span className="paper-caption-field-label">{t('oavf.form.sex')}</span>
          </div>
        </div>

        <div className="paper-caption-field-row paper-section-gap">
          <div className="paper-caption-field" style={{ flex: 1.3 }}>
            <PaperInput
              type="date"
              value={birthdate}
              onChange={(e) => setBirthdate(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.birthdate')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 0.6 }}>
            <PaperValue>{ageFromBirthdate(birthdate)}</PaperValue>
            <span className="paper-caption-field-label">{t('oavf.registration.form.age')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 1.3 }}>
            <PaperInput
              value={mobileNo}
              onChange={(e) => setMobileNo(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.mobileNo')}</span>
          </div>
          <div className="paper-caption-field" style={{ flex: 1.8 }}>
            <PaperInput
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label">{t('oavf.form.email')}</span>
          </div>
        </div>

        <div className="paper-info-grid paper-section-gap">
          <div className="paper-full-row">
            <span className="paper-info-label">{t('oavf.form.homeAddress')}</span>
            <PaperInput
              value={homeAddress}
              onChange={(e) => setHomeAddress(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <span className="paper-info-label">{t('oavf.form.religion')}</span>
          <PaperInput
            value={religion}
            onChange={(e) => setReligion(e.target.value)}
            disabled={!canManage}
          />
          <span className="paper-info-label">{t('oavf.form.educationalAttainment')}</span>
          <PaperInput
            value={educationalAttainment}
            onChange={(e) => setEducationalAttainment(e.target.value)}
            disabled={!canManage}
          />
          <span className="paper-info-label">{t('oavf.form.profession')}</span>
          <PaperInput
            value={profession}
            onChange={(e) => setProfession(e.target.value)}
            disabled={!canManage}
          />
          <span className="paper-info-label">{t('oavf.form.occupation')}</span>
          <PaperInput
            value={occupation}
            onChange={(e) => setOccupation(e.target.value)}
            disabled={!canManage}
          />
          <div className="paper-full-row">
            <span className="paper-info-label">{t('oavf.form.interests')}</span>
            <PaperInput
              value={interests}
              onChange={(e) => setInterests(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <div className="paper-full-row">
            <span className="paper-info-label">{t('oavf.form.otherOrgAffiliated')}</span>
            <PaperInput
              value={otherOrgAffiliated}
              onChange={(e) => setOtherOrgAffiliated(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <span className="paper-info-label">{t('oavf.form.beneficiary')}</span>
          <PaperInput
            value={beneficiary}
            onChange={(e) => setBeneficiary(e.target.value)}
            disabled={!canManage}
          />
          <span className="paper-info-label">{t('oavf.form.beneficiaryContactNo')}</span>
          <PaperInput
            value={beneficiaryContactNo}
            onChange={(e) => setBeneficiaryContactNo(e.target.value)}
            disabled={!canManage}
          />
        </div>

        <div className="paper-footer-grid paper-section-gap">
          <div>
            <div className="paper-caption-box" style={{ textAlign: 'left' }}>
              {t('oavf.form.wasGirlScoutLabel')}
            </div>
            <div className="paper-checkbox-group">
              <PaperOption
                type="radio"
                name="oavf-was-girl-scout"
                label={t('common.yes')}
                checked={wasGirlScout}
                onChange={() => setWasGirlScout(true)}
                disabled={!canManage}
              />
              <PaperOption
                type="radio"
                name="oavf-was-girl-scout"
                label={t('common.no')}
                checked={!wasGirlScout}
                onChange={() => setWasGirlScout(false)}
                disabled={!canManage}
              />
            </div>
            {/* Always printed on the real form regardless of Yes/No — a paper form has no
                conditional fields, it's filled in (or left blank) by hand either way. */}
            <div className="paper-caption-field-row paper-section-gap">
              <div className="paper-caption-field" style={{ flex: 1 }}>
                <PaperInput
                  value={gsRegion}
                  onChange={(e) => setGsRegion(e.target.value)}
                  disabled={!canManage}
                />
                <span className="paper-caption-field-label">{t('oavf.form.gsRegion')}</span>
              </div>
              <div className="paper-caption-field" style={{ flex: 1 }}>
                <PaperInput
                  value={gsCouncil}
                  onChange={(e) => setGsCouncil(e.target.value)}
                  disabled={!canManage}
                />
                <span className="paper-caption-field-label">{t('oavf.form.gsCouncil')}</span>
              </div>
            </div>
            <div className="paper-caption-field-row paper-section-gap">
              <div className="paper-caption-field">
                <PaperInput
                  type="date"
                  value={dateLastRegistered}
                  onChange={(e) => setDateLastRegistered(e.target.value)}
                  disabled={!canManage}
                />
                <span className="paper-caption-field-label">
                  {t('oavf.form.dateLastRegistered')}
                </span>
              </div>
            </div>
          </div>
          <div>
            <div className="paper-remit-row">
              <span>{t('oavf.registration.form.amountLabel')}</span>
              {/* Right after its label, like the AR number/Date/Processed by blanks below —
                  not pushed to the row's far edge (.paper-remit-amount's own margin-left: auto). */}
              <span className="paper-remit-amount" style={{ marginLeft: 0 }}>
                ₱
                <PaperInput
                  type="number"
                  min={0}
                  value={membershipFeeTotal}
                  onChange={(e) => setMembershipFeeTotal(e.target.value)}
                  disabled={!canManage}
                  style={{ width: 90 }}
                />
              </span>
            </div>
            <div className="paper-remit-row">
              <span>{t('oavf.registration.form.arNumberLabel')}</span>
              <PaperInput
                value={arNumber}
                onChange={(e) => setArNumber(e.target.value)}
                disabled={!canManage}
                style={{ maxWidth: 120 }}
              />
            </div>
            <div className="paper-remit-row">
              <span>{t('oavf.registration.form.arDateLabel')}</span>
              <PaperInput
                type="date"
                value={arDate}
                onChange={(e) => setArDate(e.target.value)}
                disabled={!canManage}
                style={{ maxWidth: 120 }}
              />
            </div>
            <div className="paper-remit-row">
              <span>{t('oavf.registration.form.processedByLabel')}</span>
              <PaperInput
                value={processedByName}
                onChange={(e) => setProcessedByName(e.target.value)}
                disabled={!canManage}
                style={{ maxWidth: 120 }}
              />
            </div>
          </div>
        </div>

        {/* Full page width, not the left footer column — 7 options at the real form's own
            label/gap sizing don't fit on one line inside a half-width column (see the Have You
            Been A Girl Scout box above), and the real form prints this as its own single line
            below that box, not squeezed inside it. Always printed, same as the Region/Council/
            Date Last Registered fields above — not conditional on Yes/No. */}
        <div className="paper-section-gap" style={{ fontSize: 10.5, display: 'flex', gap: 8 }}>
          <span className="paper-info-label" style={{ flexShrink: 0 }}>
            {t('oavf.form.gsPosition')}:
          </span>
          <div className="paper-checkbox-group" style={{ flexWrap: 'nowrap' }}>
            {OAVF_POSITIONS.map((p) => (
              <PaperOption
                key={p}
                type="radio"
                name="oavf-gs-position"
                label={p}
                checked={gsPosition === p}
                onChange={() => setGsPosition(p)}
                disabled={!canManage}
              />
            ))}
          </div>
        </div>

        <div className="paper-section-gap" style={{ fontSize: 9.5, fontStyle: 'italic' }}>
          {t('oavf.registration.form.feeNote')}
        </div>
      </div>
    </motion.div>
  )
}
