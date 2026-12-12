import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { useTroopRegistrationForm } from '../hooks/useTroopRegistrationForm'
import { TroopRegistrationExportMenu } from '../components/TroopRegistrationExportMenu'
import { RegistrationPaperHeader } from '../components/RegistrationPaperHeader'
import { RegistrationTroopInfoGrid } from '../components/RegistrationTroopInfoGrid'
import { RegistrationLeadersTable } from '../components/RegistrationLeadersTable'
import { RegistrationMembersTable } from '../components/RegistrationMembersTable'
import { RegistrationSignatureBlock } from '../components/RegistrationSignatureBlock'
import { RegistrationRemittanceBox } from '../components/RegistrationRemittanceBox'
import { RegistrationProcessingBox } from '../components/RegistrationProcessingBox'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Paper-form-styled replica of the printed Troop Registration Form (see
// troopRegistrationExport.ts) for on-screen data entry — visual redesign only, every field
// below is the exact same hook state/setter the previous Card-based layout used, just
// re-arranged into the paper form's own tables/checkboxes/sections instead of stacked cards.
// The per-member fee rates/Thinking Day Fee no longer have an editable UI here — they stay
// fixed at useTroopRegistrationForm's own emptyRemittance() defaults (or whatever an older
// filing already had saved) rather than being retyped per registration.
export function TroopRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManage,
    isNew,
    troop,
    troopNumber,
    troopName,
    setTroopName,
    troopAddress,
    setTroopAddress,
    troopTelNo,
    setTroopTelNo,
    district,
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
    formNo,
    setFormNo,
    schoolYear,
    dateApplied,
    setDateApplied,
    troopStatus,
    setTroopStatus,
    ageLevel,
    setAgeLevel,
    leaders,
    updateLeaderRow,
    members,
    updateMemberRow,
    submittedByName,
    setSubmittedByName,
    submittedByDate,
    setSubmittedByDate,
    notedByName,
    setNotedByName,
    notedByDate,
    setNotedByDate,
    remittance,
    troopNo,
    setTroopNo,
    cardsIssued,
    setCardsIssued,
    girlsIdCardSeriesYear,
    setGirlsIdCardSeriesYear,
    adultsIdCardSeriesYear,
    setAdultsIdCardSeriesYear,
    troopFee,
    setTroopFee,
    rorNo,
    setRorNo,
    rorDate,
    setRorDate,
    dccrNo,
    setDccrNo,
    dateOfDeposit,
    setDateOfDeposit,
    branchCode,
    setBranchCode,
    processedByName,
    setProcessedByName,
    processedByDate,
    setProcessedByDate,
    approvedByName,
    setApprovedByName,
    approvedByDate,
    setApprovedByDate,
    handleSave
  } = useTroopRegistrationForm()

  // Editing an existing registration whose linked Troop record is gone is a genuine data
  // problem — bail out same as before. Starting a NEW registration with no Troop matched yet
  // is the normal, expected state now (there's no separate Troops list to create one from
  // first), so `troop` staying undefined there is fine — the form itself creates it on Save.
  if (!isNew && !troop) {
    return (
      <div className="page-wrapper">
        <PageHeader
          title={t('troopRegistration.title')}
          icon={<ClipboardList size={18} />}
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('/troops?tab=registrations')}
            >
              {t('common.back')}
            </Button>
          }
        />
        <Card>
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {t('troopRegistration.troopNotFound')}
          </p>
        </Card>
      </div>
    )
  }

  return (
    <motion.div
      key="troop-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('troopRegistration.form.newTitle', { troopNumber: troopNumber || '—' })
            : t('troopRegistration.form.editTitle', { troopNumber })
        }
        subtitle={troopName || troop?.troopName}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/troops?tab=registrations')}
            >
              {t('common.back')}
            </Button>
            {/* troop is guaranteed defined here — the guard above already bailed out for
                !isNew && !troop, and TroopRegistrationExportMenu only renders in the !isNew
                branch. */}
            {!isNew && troop && (
              <TroopRegistrationExportMenu
                registration={{
                  // Live-edited values, not the last-saved Troop record — matches every other
                  // field in this preview, which already reflects unsaved edits too.
                  troop: {
                    ...troop,
                    troopNumber,
                    troopName,
                    troopAddress,
                    troopTelNo,
                    district,
                    districtCommitteeName,
                    barangayCommitteeName,
                    sponsoringGroup,
                    completeMailingAddress,
                    troopBirthday,
                    troopType
                  },
                  formNo,
                  schoolYear,
                  dateApplied,
                  troopStatus,
                  ageLevel,
                  leaders,
                  // Named rows only — the form's blank member slots are unfilled lines, not
                  // members, same as what handleSave actually files.
                  members: members.filter((m) => m.fullName.trim()),
                  submittedByName,
                  submittedByDate,
                  notedByName,
                  notedByDate,
                  remittance,
                  troopNo,
                  cardsIssued,
                  girlsIdCardSeriesYear,
                  adultsIdCardSeriesYear,
                  troopFee: troopFee.trim() ? parseFloat(troopFee) : undefined,
                  rorNo,
                  rorDate,
                  dccrNo,
                  dateOfDeposit,
                  branchCode,
                  processedByName,
                  processedByDate,
                  approvedByName,
                  approvedByDate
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
        <RegistrationPaperHeader
          formNo={formNo}
          setFormNo={setFormNo}
          ageLevel={ageLevel}
          setAgeLevel={setAgeLevel}
          canManage={canManage}
        />

        <RegistrationTroopInfoGrid
          troopName={troopName}
          setTroopName={setTroopName}
          troopAddress={troopAddress}
          setTroopAddress={setTroopAddress}
          troopTelNo={troopTelNo}
          setTroopTelNo={setTroopTelNo}
          districtCommitteeName={districtCommitteeName}
          setDistrictCommitteeName={setDistrictCommitteeName}
          barangayCommitteeName={barangayCommitteeName}
          setBarangayCommitteeName={setBarangayCommitteeName}
          sponsoringGroup={sponsoringGroup}
          setSponsoringGroup={setSponsoringGroup}
          completeMailingAddress={completeMailingAddress}
          setCompleteMailingAddress={setCompleteMailingAddress}
          troopBirthday={troopBirthday}
          setTroopBirthday={setTroopBirthday}
          troopType={troopType}
          setTroopType={setTroopType}
          ageLevel={ageLevel}
          troopStatus={troopStatus}
          setTroopStatus={setTroopStatus}
          dateApplied={dateApplied}
          setDateApplied={setDateApplied}
          canManage={canManage}
        />

        <RegistrationLeadersTable
          leaders={leaders}
          updateLeaderRow={updateLeaderRow}
          canManage={canManage}
        />

        <RegistrationMembersTable
          members={members}
          updateMemberRow={updateMemberRow}
          canManage={canManage}
        />

        <div className="paper-footer-grid">
          <RegistrationSignatureBlock
            label={t('troopRegistration.form.submittedByName')}
            roleLabel="Troop Leader"
            name={submittedByName}
            setName={setSubmittedByName}
            date={submittedByDate}
            setDate={setSubmittedByDate}
            canManage={canManage}
          />
          <RegistrationSignatureBlock
            label={t('troopRegistration.form.notedByName')}
            roleLabel="Principal / School Head / BC Chairman"
            name={notedByName}
            setName={setNotedByName}
            date={notedByDate}
            setDate={setNotedByDate}
            canManage={canManage}
          />
        </div>

        <div className="paper-footer-grid paper-footer-grid-remit">
          <RegistrationRemittanceBox
            remittance={remittance}
            rorNo={rorNo}
            setRorNo={setRorNo}
            rorDate={rorDate}
            setRorDate={setRorDate}
            dccrNo={dccrNo}
            setDccrNo={setDccrNo}
            dateOfDeposit={dateOfDeposit}
            setDateOfDeposit={setDateOfDeposit}
            branchCode={branchCode}
            setBranchCode={setBranchCode}
            canManage={canManage}
          />
          <RegistrationProcessingBox
            troopNo={troopNo}
            setTroopNo={setTroopNo}
            cardsIssued={cardsIssued}
            setCardsIssued={setCardsIssued}
            girlsIdCardSeriesYear={girlsIdCardSeriesYear}
            setGirlsIdCardSeriesYear={setGirlsIdCardSeriesYear}
            adultsIdCardSeriesYear={adultsIdCardSeriesYear}
            setAdultsIdCardSeriesYear={setAdultsIdCardSeriesYear}
            troopFee={troopFee}
            setTroopFee={setTroopFee}
            processedByName={processedByName}
            setProcessedByName={setProcessedByName}
            processedByDate={processedByDate}
            setProcessedByDate={setProcessedByDate}
            approvedByName={approvedByName}
            setApprovedByName={setApprovedByName}
            approvedByDate={approvedByDate}
            setApprovedByDate={setApprovedByDate}
            canManage={canManage}
          />
        </div>
      </div>
    </motion.div>
  )
}
