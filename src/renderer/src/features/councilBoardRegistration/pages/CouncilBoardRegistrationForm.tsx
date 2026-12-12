import { motion } from 'framer-motion'
import { ArrowLeft, ClipboardList } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/components/ui/Button'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { useCouncilBoardRegistrationForm } from '../hooks/useCouncilBoardRegistrationForm'
import { CouncilBoardRegistrationExportMenu } from '../components/CouncilBoardRegistrationExportMenu'
import { CouncilBoardPaperHeader } from '../components/CouncilBoardPaperHeader'
import { CouncilBoardInfoGrid } from '../components/CouncilBoardInfoGrid'
import { CouncilBoardPeopleTable } from '../components/CouncilBoardPeopleTable'
import { CouncilBoardAllocationBox } from '../components/CouncilBoardAllocationBox'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Paper-form-styled replica of the printed Council Board Registration Form (National Copy) —
// same treatment as District Committee's own DistrictCommitteeRegistrationForm.tsx. See
// useCouncilBoardRegistrationForm.ts for the directory pre-fill and save rules.
export function CouncilBoardRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const form = useCouncilBoardRegistrationForm()
  const { canManage, isNew, schoolYear, existing, liveRegistration } = form

  return (
    <motion.div
      key="council-board-registration-form"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={
          isNew
            ? t('councilBoardRegistration.form.newTitle', { schoolYear })
            : t('councilBoardRegistration.form.editTitle', { schoolYear })
        }
        subtitle={form.councilName}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft size={13} />}
              onClick={() => navigate('/council-board-registrations')}
            >
              {t('common.back')}
            </Button>
            {!isNew && liveRegistration && (
              <CouncilBoardRegistrationExportMenu data={{ registration: liveRegistration }} />
            )}
            {canManage && (
              <Button variant="primary" size="sm" onClick={form.handleSave}>
                {t('common.save')}
              </Button>
            )}
          </>
        }
      />

      <div className="paper-sheet">
        <CouncilBoardPaperHeader
          controlNo={form.controlNo}
          setControlNo={form.setControlNo}
          series={form.series}
          setSeries={form.setSeries}
          region={form.region}
          setRegion={form.setRegion}
          canManage={canManage}
        />

        <CouncilBoardInfoGrid
          councilName={form.councilName}
          setCouncilName={form.setCouncilName}
          councilAddress={form.councilAddress}
          setCouncilAddress={form.setCouncilAddress}
          email={form.email}
          setEmail={form.setEmail}
          councilBirthdate={form.councilBirthdate}
          setCouncilBirthdate={form.setCouncilBirthdate}
          contactNumber={form.contactNumber}
          setContactNumber={form.setContactNumber}
          registrationStatus={form.registrationStatus}
          setRegistrationStatus={form.setRegistrationStatus}
          canManage={canManage}
        />

        <CouncilBoardPeopleTable
          kind="board"
          rows={form.boardRows}
          onChange={form.updateBoardRow}
          canManage={canManage}
        />
        <CouncilBoardPeopleTable
          kind="staff"
          rows={form.staffRows}
          onChange={form.updateStaffRow}
          canManage={canManage}
        />

        <CouncilBoardAllocationBox
          remarks={form.remarks}
          setRemarks={form.setRemarks}
          arNumber={existing?.arNumber ?? ''}
          arDate={existing?.arDate ?? ''}
          allocationInputs={form.allocationInputs}
          setAllocationInput={form.setAllocationInput}
          invalidKeys={form.invalidAllocationKeys}
          amountsLocked={form.allocationLocked}
          grandTotal={form.grandTotal}
          dccrNo={form.dccrNo}
          setDccrNo={form.setDccrNo}
          dateDeposited={form.dateDeposited}
          setDateDeposited={form.setDateDeposited}
          bankBranchCode={form.bankBranchCode}
          setBankBranchCode={form.setBankBranchCode}
          membershipIdFrom={form.membershipIdFrom}
          setMembershipIdFrom={form.setMembershipIdFrom}
          membershipIdTo={form.membershipIdTo}
          setMembershipIdTo={form.setMembershipIdTo}
          canManage={canManage}
        />
      </div>
    </motion.div>
  )
}
