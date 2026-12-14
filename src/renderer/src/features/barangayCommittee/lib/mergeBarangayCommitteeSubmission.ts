import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import type { LeaderBarangayCommitteeSubmission } from '@/features/troopLeaderSubmissions/types/barangayCommitteeSubmission.types'
import { useBarangayCommitteeStore } from '../store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '../store/barangayCommitteeRegistration.store'
import {
  emptyRemittance,
  remittanceForHeadcount,
  type RegistrationMember,
  type BarangayCommitteeRegistration
} from '../types/barangayCommitteeRegistration.types'
import type { BarangayCommittee, BarangayCommitteeMember } from '../types/barangayCommittee.types'

// Matches the Registration form's own default (useBarangayCommitteeRegistrationForm.ts's
// `useState('15.00')`) — the same starting figure staff would see filing this by hand.
const BC_GROUP_FEE_DEFAULT = 15

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

/** See features/troops/lib/mergeTroopSubmission.ts for the full rationale — this is the
 *  identical pattern for Barangay Committee: match-or-create the committee by name, match-or-
 *  create each roster member by fullName+birthdate, then file a Registration with an
 *  auto-computed Members fee (count × the form's own default per-member rate) and the standard
 *  B.C. Group Fee default. */
export function mergeBarangayCommitteeSubmission(
  submission: LeaderBarangayCommitteeSubmission
): void {
  if (!submission.name.trim()) {
    throw new Error('Submission has no Committee Name — cannot file a registration for it.')
  }
  if (submission.members.length === 0) {
    throw new Error('Submission has no members — cannot file a registration for it.')
  }

  const { committees, members, addCommittee, updateCommittee, addMember, updateMember } =
    useBarangayCommitteeStore.getState()
  const { registrations, addRegistration } = useBarangayCommitteeRegistrationStore.getState()
  const membershipYear = getMembershipYearLabel(
    useOrgSettingsStore.getState().membershipYearStartMonth
  )
  const today = todayLocalIso()
  const now = new Date().toISOString()

  const nameKey = norm(submission.name)
  const existingCommittee = committees.find((c) => norm(c.name) === nameKey)

  let committee: BarangayCommittee
  if (existingCommittee) {
    committee = {
      ...existingCommittee,
      address: submission.address || existingCommittee.address,
      telNo: submission.telNo || existingCommittee.telNo,
      district: submission.district || existingCommittee.district,
      region: submission.region || existingCommittee.region,
      council: submission.council || existingCommittee.council,
      districtCommitteeName:
        submission.districtCommitteeName || existingCommittee.districtCommitteeName
    }
    updateCommittee(committee.id, committee)
  } else {
    committee = {
      id: crypto.randomUUID(),
      name: submission.name,
      address: submission.address,
      telNo: submission.telNo,
      districtCommitteeName: submission.districtCommitteeName,
      district: submission.district,
      region: submission.region,
      council: submission.council,
      isActive: true
    }
    addCommittee(committee)
  }

  const existingRoster = members.filter((m) => m.barangayCommitteeId === committee.id)
  const registrationMembers: RegistrationMember[] = []
  let newCount = 0
  let reRegCount = 0

  for (const sm of submission.members) {
    const match = existingRoster.find(
      (m) => norm(m.fullName) === norm(sm.fullName) && m.birthdate === sm.birthdate
    )
    if (match) {
      // A roster record is proof of a past registration — 're-reg' whatever the applicant ticked.
      reRegCount++
      updateMember(match.id, {
        position: sm.position || match.position,
        groupRepresented: sm.groupRepresented || match.groupRepresented,
        beneficiary: sm.beneficiary || match.beneficiary,
        lastRegistrationStatus: 're-reg',
        isActive: true
      })
      registrationMembers.push({
        memberId: match.id,
        position: sm.position,
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        groupRepresented: sm.groupRepresented,
        regStatus: 're-reg',
        beneficiary: sm.beneficiary || match.beneficiary
      })
    } else {
      // No roster record to contradict it, so the applicant's own Re-Reg/New tick stands.
      const regStatus = sm.regStatus ?? 'new'
      if (regStatus === 're-reg') reRegCount++
      else newCount++
      const newMemberId = crypto.randomUUID()
      const newMember: BarangayCommitteeMember = {
        id: newMemberId,
        barangayCommitteeId: committee.id,
        position: sm.position,
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        groupRepresented: sm.groupRepresented,
        beneficiary: sm.beneficiary,
        isActive: true,
        payments: [],
        lastRegistrationStatus: regStatus
      }
      addMember(newMember)
      registrationMembers.push({
        memberId: newMemberId,
        position: sm.position,
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        groupRepresented: sm.groupRepresented,
        regStatus,
        beneficiary: sm.beneficiary
      })
    }
  }

  // The paper form has no separate "Submitted By" name field on the mobile submission — the
  // roster's own Chairman row is who actually signs that line; fall back to whoever's account
  // submitted this if no Chairman row was included.
  const chairman = submission.members.find((m) => /chair/i.test(m.position))

  // Same per-member computation the registration form itself uses (remittanceForHeadcount).
  const remittance = remittanceForHeadcount(emptyRemittance(), newCount + reRegCount)

  // The Group Fee is once a school year: a second filing that year (added members) was
  // already charged it on the first.
  const groupFeeAlreadyFiled = registrations.some(
    (r) => r.barangayCommitteeId === committee.id && r.schoolYear === membershipYear
  )

  const registration: BarangayCommitteeRegistration = {
    id: crypto.randomUUID(),
    barangayCommitteeId: committee.id,
    schoolYear: membershipYear,
    dateApplied: today,
    registrationStatus:
      submission.registrationStatus ?? (existingCommittee ? 're-registered' : 'new'),
    members: registrationMembers,
    // gspis-website sends the paper form's own signature; the app never did.
    submittedByName: submission.signedByName || chairman?.fullName || submission.submittedByName,
    submittedByDate: submission.signedByDate,
    remittance,
    bcGroupFee: groupFeeAlreadyFiled ? undefined : BC_GROUP_FEE_DEFAULT,
    cardsIssued: {},
    createdAt: now,
    updatedAt: now
  }
  addRegistration(registration)
}
