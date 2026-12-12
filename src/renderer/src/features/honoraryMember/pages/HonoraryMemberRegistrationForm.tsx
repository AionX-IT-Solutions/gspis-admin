import type { CSSProperties } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { PaperInput, PaperOption } from '@/features/troopRegistration/components/PaperField'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { useHonoraryMemberRegistrationForm } from '../hooks/useHonoraryMemberRegistrationForm'
import { HonoraryMemberPaperHeader } from '../components/HonoraryMemberPaperHeader'
import { HonoraryMemberExportMenu } from '../components/HonoraryMemberExportMenu'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

/** The printed form sets every field label in capitals ("LAST NAME", "HOME ADDRESS", …). */
const capsLabel: CSSProperties = { textTransform: 'uppercase' }
/** A label-then-blank line the full width of the page, e.g. "HOME ADDRESS ______". */
const fillLine: CSSProperties = { display: 'flex', gap: 8, alignItems: 'baseline' }

// Paper-form-styled replica of the printed Honorary Member Registration Form (HMF) — same
// treatment as OAVF/Career Woman's own OavfRegistrationForm.tsx: no separate Members tab, this
// one page edits the honoree's own profile fields (HonoraryMember) and this year's filing fields
// (HonoraryMemberRegistration) together, exactly like the printed form combines both onto one
// page. See useHonoraryMemberRegistrationForm.ts for the "Last Name/First Name IS the lookup"
// match-or-create logic.
export function HonoraryMemberRegistrationForm() {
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
    council,
    setCouncil,
    region,
    setRegion,
    nhq,
    setNhq,
    district,
    setDistrict,
    homeAddress,
    setHomeAddress,
    phone,
    setPhone,
    email,
    setEmail,
    businessAddress,
    setBusinessAddress,
    businessPhone,
    setBusinessPhone,
    profession,
    setProfession,
    occupation,
    setOccupation,
    beneficiary,
    setBeneficiary,
    controlNo,
    setControlNo,
    series,
    setSeries,
    wasGirlScout,
    setWasGirlScout,
    dateLastRegistered,
    setDateLastRegistered,
    position,
    setPosition,
    existing,
    handleSave
  } = useHonoraryMemberRegistrationForm()

  const fullName = [lastName, firstName].filter(Boolean).join(', ') || '—'
  // An honoree saved with a district that isn't one of the Council's own — kept as its own
  // option so it still shows (and saves unchanged) until someone picks one.
  const isLegacyDistrict =
    !!district && !(ILOCOS_SUR_DISTRICTS as readonly string[]).includes(district)

  return (
    <motion.div
      key="honorary-member-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('honoraryMember.registration.form.newTitle', { name: fullName })
            : t('honoraryMember.registration.form.editTitle', { name: fullName })
        }
        subtitle={homeAddress}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/honorary-members')}
            >
              {t('common.back')}
            </Button>
            {!isNew && existing && member && (
              <HonoraryMemberExportMenu data={{ member, registration: existing }} />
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
        <HonoraryMemberPaperHeader
          controlNo={controlNo}
          setControlNo={setControlNo}
          series={series}
          setSeries={setSeries}
          canManage={canManage}
        />

        <div className="paper-caption-field-row paper-section-gap" style={{ gap: 14 }}>
          <div className="paper-caption-field" style={{ flex: 2.5 }}>
            <PaperInput
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label" style={capsLabel}>
              {t('honoraryMember.form.lastName')}
            </span>
          </div>
          <div className="paper-caption-field" style={{ flex: 2.8 }}>
            <PaperInput
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label" style={capsLabel}>
              {t('honoraryMember.form.firstName')}
            </span>
          </div>
          <div className="paper-caption-field" style={{ flex: 0.8 }}>
            <PaperInput
              value={middleInitial}
              onChange={(e) => setMiddleInitial(e.target.value)}
              disabled={!canManage}
            />
            <span className="paper-caption-field-label" style={capsLabel}>
              {t('honoraryMember.form.middleInitial')}
            </span>
          </div>
          <div className="paper-caption-field" style={{ flex: 1.7 }}>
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
            <span className="paper-caption-field-label" style={capsLabel}>
              {t('honoraryMember.form.civilStatus')}
            </span>
          </div>
          <div className="paper-caption-field" style={{ flex: 0.9 }}>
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
            <span className="paper-caption-field-label" style={capsLabel}>
              {t('honoraryMember.form.sex')}
            </span>
          </div>
        </div>

        <div className="paper-section-gap" style={{ ...fillLine, fontSize: 10.5 }}>
          <span className="paper-info-label" style={capsLabel}>
            {t('honoraryMember.form.council')}
          </span>
          <PaperInput
            value={council}
            onChange={(e) => setCouncil(e.target.value)}
            disabled={!canManage}
            style={{ flex: 2, minWidth: 0 }}
          />
          <span className="paper-info-label" style={capsLabel}>
            {t('honoraryMember.form.region')}
          </span>
          <PaperInput
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            disabled={!canManage}
            style={{ flex: 2, minWidth: 0 }}
          />
          <span className="paper-info-label" style={capsLabel}>
            {t('honoraryMember.form.nhq')}
          </span>
          <PaperInput
            value={nhq}
            onChange={(e) => setNhq(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1, minWidth: 0 }}
          />
          {/* Not on the printed form (and never printed by its exports) — only what the
              Membership Status Report groups this honoree under, one of the Council's
              districts. */}
          <span className="paper-info-label" style={capsLabel}>
            {t('honoraryMember.form.district')}
          </span>
          <select
            className="paper-underline-input"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            disabled={!canManage}
            style={{ flex: 1.4, minWidth: 0 }}
          >
            <option value="" />
            {isLegacyDistrict && <option value={district}>{district}</option>}
            {ILOCOS_SUR_DISTRICTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div
          className="paper-section-gap"
          style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 10.5 }}
        >
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.homeAddress')}
            </span>
            <PaperInput
              value={homeAddress}
              onChange={(e) => setHomeAddress(e.target.value)}
              disabled={!canManage}
            />
          </div>
          {/* One "PHONE / E-MAIL" line on the printed form, kept as its two own fields. */}
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.phone')} / {t('honoraryMember.form.email')}
            </span>
            <PaperInput
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1, minWidth: 0 }}
            />
            <span>/</span>
            <PaperInput
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!canManage}
              style={{ flex: 1.4, minWidth: 0 }}
            />
          </div>
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.businessAddress')}
            </span>
            <PaperInput
              value={businessAddress}
              onChange={(e) => setBusinessAddress(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.businessPhone')}
            </span>
            <PaperInput
              value={businessPhone}
              onChange={(e) => setBusinessPhone(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.profession')}
            </span>
            <PaperInput
              value={profession}
              onChange={(e) => setProfession(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.occupation')}
            </span>
            <PaperInput
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <div style={fillLine}>
            <span className="paper-info-label" style={capsLabel}>
              {t('honoraryMember.form.beneficiary')}
            </span>
            <PaperInput
              value={beneficiary}
              onChange={(e) => setBeneficiary(e.target.value)}
              disabled={!canManage}
            />
          </div>
        </div>

        {/* The printed form's own Girl Scout block, set in from the left margin as it's printed —
            always filled in (or left blank) regardless of Yes/No, a paper form has no
            conditional fields. */}
        <div
          className="paper-section-gap"
          style={{
            marginLeft: '24%',
            maxWidth: 420,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 10.5
          }}
        >
          <div className="paper-info-label">{t('honoraryMember.form.wasGirlScoutLabel')}</div>
          <div className="paper-checkbox-group" style={{ gap: 48, paddingLeft: 60 }}>
            <PaperOption
              type="radio"
              name="honorary-was-girl-scout"
              label={t('common.yes')}
              checked={wasGirlScout}
              onChange={() => setWasGirlScout(true)}
              disabled={!canManage}
            />
            <PaperOption
              type="radio"
              name="honorary-was-girl-scout"
              label={t('common.no')}
              checked={!wasGirlScout}
              onChange={() => setWasGirlScout(false)}
              disabled={!canManage}
            />
          </div>
          <div style={{ ...fillLine, paddingLeft: 12 }}>
            <span style={{ whiteSpace: 'nowrap' }}>
              {t('honoraryMember.form.dateLastRegistered')}
            </span>
            <PaperInput
              type="date"
              value={dateLastRegistered}
              onChange={(e) => setDateLastRegistered(e.target.value)}
              disabled={!canManage}
            />
          </div>
          <div style={{ ...fillLine, paddingLeft: 12 }}>
            <span>{t('honoraryMember.form.position')}</span>
            <PaperInput
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              disabled={!canManage}
            />
          </div>
        </div>

        <div className="paper-section-gap" style={{ textAlign: 'center', fontSize: 10.5 }}>
          {t('honoraryMember.registration.form.submitNote')}
        </div>
      </div>
    </motion.div>
  )
}
