import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { RegistrationSignatureBlock } from '@/features/troopRegistration/components/RegistrationSignatureBlock'
import { useBarangayCommitteeRegistrationForm } from '../hooks/useBarangayCommitteeRegistrationForm'
import { BarangayCommitteeRegistrationExportMenu } from '../components/BarangayCommitteeRegistrationExportMenu'
import { BarangayCommitteePaperHeader } from '../components/BarangayCommitteePaperHeader'
import { BarangayCommitteeInfoGrid } from '../components/BarangayCommitteeInfoGrid'
import { BarangayCommitteeMembersTable } from '../components/BarangayCommitteeMembersTable'
import { BarangayCommitteeRemittanceBox } from '../components/BarangayCommitteeRemittanceBox'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Paper-form-styled replica of the printed Barangay Committee Registration Form — same
// treatment as District Committee's own DistrictCommitteeRegistrationForm.tsx: the committee's
// own info is typed/matched right on the form (no separate Committees list or picker step), and
// every field sits where the printed form has it.
export function BarangayCommitteeRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManage,
    isNew,
    committee,
    committeeName,
    setCommitteeName,
    committeeNameOptions,
    committeeAddress,
    setCommitteeAddress,
    committeeTelNo,
    setCommitteeTelNo,
    districtCommitteeName,
    setDistrictCommitteeName,
    parentCommitteeAddress,
    parentCommitteeTelNo,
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
    remittance,
    memberCounts,
    bcGroupFee,
    setBcGroupFee,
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
    adultsFrom,
    setAdultsFrom,
    adultsTo,
    setAdultsTo,
    idCardSeriesYear,
    setIdCardSeriesYear,
    processedByName,
    setProcessedByName,
    approvedByName,
    setApprovedByName,
    handleSave
  } = useBarangayCommitteeRegistrationForm()

  return (
    <motion.div
      key="barangay-committee-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('barangayCommitteeRegistration.form.newTitle', { name: committeeName || '—' })
            : t('barangayCommitteeRegistration.form.editTitle', { name: committeeName })
        }
        subtitle={committeeAddress || committee?.address}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/barangay-committee')}
            >
              {t('common.back')}
            </Button>
            {!isNew && committee && (
              <BarangayCommitteeRegistrationExportMenu
                registration={{
                  // Live-edited committee info, not the last-saved record — matches every other
                  // field in this preview, which already reflects unsaved edits too.
                  committee: {
                    ...committee,
                    name: committeeName,
                    address: committeeAddress,
                    telNo: committeeTelNo,
                    districtCommitteeName
                  },
                  districtCommitteeAddress: parentCommitteeAddress,
                  districtCommitteeTelNo: parentCommitteeTelNo,
                  schoolYear,
                  dateApplied,
                  registrationStatus,
                  members: memberRows,
                  submittedByName,
                  submittedByDate,
                  remittance,
                  bcGroupFee: bcGroupFee.trim() ? parseFloat(bcGroupFee) : undefined,
                  rorNo,
                  rorDate,
                  dccrNo,
                  dateOfDeposit,
                  branchCode,
                  cardsIssued: { adultsFrom, adultsTo },
                  idCardSeriesYear,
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
        <BarangayCommitteePaperHeader />

        <BarangayCommitteeInfoGrid
          committeeName={committeeName}
          setCommitteeName={setCommitteeName}
          committeeNameOptions={committeeNameOptions}
          committeeAddress={committeeAddress}
          setCommitteeAddress={setCommitteeAddress}
          committeeTelNo={committeeTelNo}
          setCommitteeTelNo={setCommitteeTelNo}
          districtCommitteeName={districtCommitteeName}
          setDistrictCommitteeName={setDistrictCommitteeName}
          parentCommitteeAddress={parentCommitteeAddress}
          parentCommitteeTelNo={parentCommitteeTelNo}
          registrationStatus={registrationStatus}
          setRegistrationStatus={setRegistrationStatus}
          canManage={canManage}
        />

        <BarangayCommitteeMembersTable
          memberRows={memberRows}
          updateMemberRow={updateMemberRow}
          canManage={canManage}
        />

        <div className="paper-footer-grid paper-footer-grid-remit">
          <div>
            <RegistrationSignatureBlock
              label={t('barangayCommitteeRegistration.form.submittedByLabel')}
              roleLabel={t('barangayCommitteeRegistration.form.bcChairman')}
              name={submittedByName}
              setName={setSubmittedByName}
              date={submittedByDate}
              setDate={setSubmittedByDate}
              canManage={canManage}
            />
            <BarangayCommitteeRemittanceBox
              remittance={remittance}
              memberCounts={memberCounts}
              bcGroupFee={bcGroupFee}
              setBcGroupFee={setBcGroupFee}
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
              adultsFrom={adultsFrom}
              setAdultsFrom={setAdultsFrom}
              adultsTo={adultsTo}
              setAdultsTo={setAdultsTo}
              idCardSeriesYear={idCardSeriesYear}
              setIdCardSeriesYear={setIdCardSeriesYear}
              canManage={canManage}
            />
          </div>
          <div>
            <RegistrationSignatureBlock
              label={t('barangayCommitteeRegistration.form.processedByLabel')}
              roleLabel={t('barangayCommitteeRegistration.form.registrationProcessor')}
              name={processedByName}
              setName={setProcessedByName}
              canManage={canManage}
            />
            <RegistrationSignatureBlock
              label={t('barangayCommitteeRegistration.form.approvedByLabel')}
              roleLabel={t('barangayCommitteeRegistration.form.councilExecutive')}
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
