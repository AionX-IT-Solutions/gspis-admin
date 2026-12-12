import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { RegistrationSignatureBlock } from '@/features/troopRegistration/components/RegistrationSignatureBlock'
import { useDistrictCommitteeRegistrationForm } from '../hooks/useDistrictCommitteeRegistrationForm'
import { DistrictCommitteeRegistrationExportMenu } from '../components/DistrictCommitteeRegistrationExportMenu'
import { DistrictCommitteePaperHeader } from '../components/DistrictCommitteePaperHeader'
import { DistrictCommitteeInfoGrid } from '../components/DistrictCommitteeInfoGrid'
import { DistrictCommitteeMembersTable } from '../components/DistrictCommitteeMembersTable'
import { DistrictCommitteeRemittanceBox } from '../components/DistrictCommitteeRemittanceBox'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Paper-form-styled replica of the printed District Committee Registration Form — same visual
// redesign-only treatment as TroopRegistrationForm.tsx: every field below is the exact same
// hook state/setter the previous Card-based layout used, just re-arranged into the paper
// form's own tables/boxes instead of stacked cards.
export function DistrictCommitteeRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManage,
    isNew,
    committee,
    committeeName,
    setCommitteeName,
    committeeAddress,
    setCommitteeAddress,
    committeeTelNo,
    setCommitteeTelNo,
    controlNo,
    setControlNo,
    series,
    setSeries,
    schoolYear,
    dateApplied,
    registrationStatus,
    setRegistrationStatus,
    memberRows,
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
    memberCounts,
    dcGroupFee,
    setDcGroupFee,
    rorNo,
    setRorNo,
    rorDate,
    setRorDate,
    dccrNo,
    setDccrNo,
    dateOfDeposit,
    setDateOfDeposit,
    dccrSumNo,
    setDccrSumNo,
    branchCode,
    setBranchCode,
    adultsFrom,
    setAdultsFrom,
    adultsTo,
    setAdultsTo,
    processedByName,
    setProcessedByName,
    approvedByName,
    setApprovedByName,
    handleSave
  } = useDistrictCommitteeRegistrationForm()

  return (
    <motion.div
      key="district-committee-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('districtCommitteeRegistration.form.newTitle', { name: committeeName || '—' })
            : t('districtCommitteeRegistration.form.editTitle', { name: committeeName })
        }
        subtitle={committeeAddress || committee?.address}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/district-committee')}
            >
              {t('common.back')}
            </Button>
            {!isNew && committee && (
              <DistrictCommitteeRegistrationExportMenu
                registration={{
                  committee,
                  controlNo,
                  series,
                  schoolYear,
                  dateApplied,
                  registrationStatus,
                  members: memberRows,
                  submittedByName,
                  submittedByDate,
                  notedByName,
                  notedByDate,
                  remittance,
                  dcGroupFee: dcGroupFee.trim() ? parseFloat(dcGroupFee) : undefined,
                  rorNo,
                  rorDate,
                  dccrNo,
                  dateOfDeposit,
                  dccrSumNo,
                  branchCode,
                  cardsIssued: { adultsFrom, adultsTo },
                  processedByName,
                  approvedByName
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
        <DistrictCommitteePaperHeader
          controlNo={controlNo}
          setControlNo={setControlNo}
          series={series}
          setSeries={setSeries}
          canManage={canManage}
        />

        <DistrictCommitteeInfoGrid
          committeeName={committeeName}
          setCommitteeName={setCommitteeName}
          committeeAddress={committeeAddress}
          setCommitteeAddress={setCommitteeAddress}
          committeeTelNo={committeeTelNo}
          setCommitteeTelNo={setCommitteeTelNo}
          registrationStatus={registrationStatus}
          setRegistrationStatus={setRegistrationStatus}
          canManage={canManage}
        />

        <DistrictCommitteeMembersTable
          memberRows={memberRows}
          updateMemberRow={updateMemberRow}
          canManage={canManage}
        />

        <div className="paper-footer-grid paper-footer-grid-remit">
          <div>
            <RegistrationSignatureBlock
              label={t('districtCommitteeRegistration.form.submittedByLabel')}
              roleLabel={t('districtCommitteeRegistration.form.districtFieldAdviser')}
              name={submittedByName}
              setName={setSubmittedByName}
              date={submittedByDate}
              setDate={setSubmittedByDate}
              canManage={canManage}
            />
            <DistrictCommitteeRemittanceBox
              remittance={remittance}
              memberCounts={memberCounts}
              dcGroupFee={dcGroupFee}
              setDcGroupFee={setDcGroupFee}
              rorNo={rorNo}
              setRorNo={setRorNo}
              rorDate={rorDate}
              setRorDate={setRorDate}
              dccrNo={dccrNo}
              setDccrNo={setDccrNo}
              dateOfDeposit={dateOfDeposit}
              setDateOfDeposit={setDateOfDeposit}
              dccrSumNo={dccrSumNo}
              setDccrSumNo={setDccrSumNo}
              branchCode={branchCode}
              setBranchCode={setBranchCode}
              adultsFrom={adultsFrom}
              setAdultsFrom={setAdultsFrom}
              adultsTo={adultsTo}
              setAdultsTo={setAdultsTo}
              canManage={canManage}
            />
          </div>
          <div>
            <RegistrationSignatureBlock
              label={t('districtCommitteeRegistration.form.notedByLabel')}
              roleLabel={t('districtCommitteeRegistration.form.distComChairman')}
              name={notedByName}
              setName={setNotedByName}
              date={notedByDate}
              setDate={setNotedByDate}
              canManage={canManage}
            />
            <RegistrationSignatureBlock
              label={t('districtCommitteeRegistration.form.processedByLabel')}
              roleLabel={t('districtCommitteeRegistration.form.registrationProcessor')}
              name={processedByName}
              setName={setProcessedByName}
              canManage={canManage}
            />
            <RegistrationSignatureBlock
              label={t('districtCommitteeRegistration.form.approvedByLabel')}
              roleLabel={t('districtCommitteeRegistration.form.councilExecutive')}
              name={approvedByName}
              setName={setApprovedByName}
              canManage={canManage}
            />
          </div>
        </div>
      </div>
    </motion.div>
  )
}
