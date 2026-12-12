import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { RegistrationSignatureBlock } from '@/features/troopRegistration/components/RegistrationSignatureBlock'
import { useTrefoilGuildRegistrationForm } from '../hooks/useTrefoilGuildRegistrationForm'
import { TrefoilGuildRegistrationExportMenu } from '../components/TrefoilGuildRegistrationExportMenu'
import { TrefoilGuildPaperHeader } from '../components/TrefoilGuildPaperHeader'
import { TrefoilGuildInfoGrid } from '../components/TrefoilGuildInfoGrid'
import { TrefoilGuildMembersTable } from '../components/TrefoilGuildMembersTable'
import { TrefoilGuildRemittanceBox } from '../components/TrefoilGuildRemittanceBox'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Paper-form-styled replica of the printed Trefoil Guild Registration Form — same treatment as
// Barangay Committee's own BarangayCommitteeRegistrationForm.tsx: the guild's own info is
// typed/matched right on the form (no separate Guilds list or picker step), and every field sits
// where the printed form has it.
export function TrefoilGuildRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    canManage,
    isNew,
    guild,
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
    remittance,
    memberCounts,
    tgGroupFee,
    setTgGroupFee,
    orNo,
    setOrNo,
    orDate,
    setOrDate,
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
  } = useTrefoilGuildRegistrationForm()

  return (
    <motion.div
      key="trefoil-guild-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('trefoilGuildRegistration.form.newTitle', { name: guildName || '—' })
            : t('trefoilGuildRegistration.form.editTitle', { name: guildName })
        }
        subtitle={guildAddress || guild?.address}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/trefoil-guild')}
            >
              {t('common.back')}
            </Button>
            {!isNew && guild && (
              <TrefoilGuildRegistrationExportMenu
                registration={{
                  // Live-edited guild info, not the last-saved record — matches every other
                  // field in this preview, which already reflects unsaved edits too.
                  guild: {
                    ...guild,
                    name: guildName,
                    guildNumber,
                    address: guildAddress,
                    telNo: guildTelNo,
                    email: guildEmail
                  },
                  controlNo,
                  series,
                  schoolYear,
                  dateApplied,
                  registrationStatus,
                  members: memberRows,
                  submittedByName,
                  submittedByDate,
                  remittance,
                  tgGroupFee: tgGroupFee.trim() ? parseFloat(tgGroupFee) : undefined,
                  orNo,
                  orDate,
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
        <TrefoilGuildPaperHeader
          controlNo={controlNo}
          setControlNo={setControlNo}
          series={series}
          setSeries={setSeries}
          canManage={canManage}
        />

        <TrefoilGuildInfoGrid
          guildName={guildName}
          setGuildName={setGuildName}
          guildNameOptions={guildNameOptions}
          guildNumber={guildNumber}
          setGuildNumber={setGuildNumber}
          guildAddress={guildAddress}
          setGuildAddress={setGuildAddress}
          guildTelNo={guildTelNo}
          setGuildTelNo={setGuildTelNo}
          guildEmail={guildEmail}
          setGuildEmail={setGuildEmail}
          registrationStatus={registrationStatus}
          setRegistrationStatus={setRegistrationStatus}
          canManage={canManage}
        />

        <TrefoilGuildMembersTable
          memberRows={memberRows}
          updateMemberRow={updateMemberRow}
          canManage={canManage}
        />

        <div className="paper-footer-grid paper-footer-grid-remit">
          <div>
            <RegistrationSignatureBlock
              label={t('trefoilGuildRegistration.form.submittedByLabel')}
              roleLabel={t('trefoilGuildRegistration.form.tgChairman')}
              name={submittedByName}
              setName={setSubmittedByName}
              date={submittedByDate}
              setDate={setSubmittedByDate}
              canManage={canManage}
            />
            <TrefoilGuildRemittanceBox
              remittance={remittance}
              memberCounts={memberCounts}
              tgGroupFee={tgGroupFee}
              setTgGroupFee={setTgGroupFee}
              orNo={orNo}
              setOrNo={setOrNo}
              orDate={orDate}
              setOrDate={setOrDate}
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
              label={t('trefoilGuildRegistration.form.processedByLabel')}
              roleLabel={t('trefoilGuildRegistration.form.registrationProcessor')}
              name={processedByName}
              setName={setProcessedByName}
              canManage={canManage}
            />
            <RegistrationSignatureBlock
              label={t('trefoilGuildRegistration.form.approvedByLabel')}
              roleLabel={t('trefoilGuildRegistration.form.councilExecutive')}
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
