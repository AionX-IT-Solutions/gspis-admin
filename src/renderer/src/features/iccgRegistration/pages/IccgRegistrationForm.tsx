import { motion } from 'framer-motion'
import { ArrowLeft, IdCard } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { RegistrationSignatureBlock } from '@/features/troopRegistration/components/RegistrationSignatureBlock'
import { useIccgRegistrationForm } from '../hooks/useIccgRegistrationForm'
import { IccgRegistrationExportMenu } from '../components/IccgRegistrationExportMenu'
import { IccgPaperHeader } from '../components/IccgPaperHeader'
import { IccgInfoGrid } from '../components/IccgInfoGrid'
import { IccgGirlsTable } from '../components/IccgGirlsTable'
import { IccgAdultsTable } from '../components/IccgAdultsTable'
import { IccgFeeBox } from '../components/IccgFeeBox'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Paper-form-styled replica of the printed Catholic Guiding Section Membership Registration
// Form — same visual redesign-only treatment as DistrictCommitteeRegistrationForm.tsx: every
// field below is the exact same hook state/setter the previous Card-based layout used, just
// re-arranged into the paper form's own tables/boxes instead of stacked cards.
export function IccgRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManage,
    isNew,
    troop,
    school,
    setSchool,
    ageLevel,
    setAgeLevel,
    schoolYear,
    setSchoolYear,
    dateApplied,
    setDateApplied,
    formNo,
    setFormNo,
    seriesYear,
    setSeriesYear,
    girls,
    updateGirlRow,
    addExtraGirlRow,
    adults,
    updateAdultRow,
    addExtraAdultRow,
    girlsCount,
    adultsCount,
    submittedByName,
    setSubmittedByName,
    submittedByDate,
    setSubmittedByDate,
    notedByName,
    setNotedByName,
    notedByDate,
    setNotedByDate,
    processedByName,
    setProcessedByName,
    processedByDate,
    setProcessedByDate,
    approvedByName,
    setApprovedByName,
    fee,
    updateFee,
    handleSave
  } = useIccgRegistrationForm()

  if (!troop) {
    return (
      <div className="page-wrapper">
        <PageHeader
          title={t('iccgRegistration.title')}
          icon={<IdCard size={18} />}
          actions={
            <Button variant="secondary" size="sm" onClick={() => navigate('/iccg-registrations')}>
              {t('common.back')}
            </Button>
          }
        />
        <Card>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {t('iccgRegistration.troopNotFound')}
          </p>
        </Card>
      </div>
    )
  }

  return (
    <motion.div
      key="iccg-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('iccgRegistration.form.newTitle', { troopNumber: troop.troopNumber })
            : t('iccgRegistration.form.editTitle', { troopNumber: troop.troopNumber })
        }
        subtitle={troop.troopName}
        icon={<IdCard size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/iccg-registrations')}
            >
              {t('common.back')}
            </Button>
            {!isNew && (
              <IccgRegistrationExportMenu
                registration={{
                  troop,
                  school,
                  ageLevel,
                  schoolYear,
                  dateApplied,
                  formNo,
                  seriesYear,
                  girls,
                  adults,
                  submittedByName,
                  submittedByDate,
                  notedByName,
                  notedByDate,
                  processedByName,
                  processedByDate,
                  approvedByName,
                  fee
                }}
              />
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
        <IccgPaperHeader
          formNo={formNo}
          setFormNo={setFormNo}
          seriesYear={seriesYear}
          setSeriesYear={setSeriesYear}
          canManage={canManage}
        />

        <IccgInfoGrid
          troop={troop}
          school={school}
          setSchool={setSchool}
          ageLevel={ageLevel}
          setAgeLevel={setAgeLevel}
          schoolYear={schoolYear}
          setSchoolYear={setSchoolYear}
          dateApplied={dateApplied}
          setDateApplied={setDateApplied}
          canManage={canManage}
        />

        <IccgGirlsTable
          girlRows={girls}
          updateGirlRow={updateGirlRow}
          addExtraGirlRow={addExtraGirlRow}
          canManage={canManage}
        />

        <IccgAdultsTable
          adultRows={adults}
          updateAdultRow={updateAdultRow}
          addExtraAdultRow={addExtraAdultRow}
          canManage={canManage}
        />

        <div className="paper-footer-grid paper-section-gap">
          <div>
            <RegistrationSignatureBlock
              label={t('iccgRegistration.form.submittedByLabel')}
              roleLabel={t('iccgRegistration.form.cgsAdultLeader')}
              name={submittedByName}
              setName={setSubmittedByName}
              date={submittedByDate}
              setDate={setSubmittedByDate}
              canManage={canManage}
            />
            <RegistrationSignatureBlock
              label={t('iccgRegistration.form.notedByLabel')}
              roleLabel={t('iccgRegistration.form.schoolPrincipal')}
              name={notedByName}
              setName={setNotedByName}
              date={notedByDate}
              setDate={setNotedByDate}
              canManage={canManage}
            />
            <RegistrationSignatureBlock
              label={t('iccgRegistration.form.approvedByLabel')}
              roleLabel={t('iccgRegistration.form.councilExecutive')}
              name={approvedByName}
              setName={setApprovedByName}
              canManage={canManage}
            />
          </div>
          <IccgFeeBox
            fee={fee}
            updateFee={updateFee}
            girlsCount={girlsCount}
            adultsCount={adultsCount}
            processedByName={processedByName}
            setProcessedByName={setProcessedByName}
            processedByDate={processedByDate}
            setProcessedByDate={setProcessedByDate}
            canManage={canManage}
          />
        </div>
      </div>
    </motion.div>
  )
}
