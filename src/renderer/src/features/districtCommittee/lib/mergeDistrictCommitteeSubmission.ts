import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import type { LeaderDistrictCommitteeSubmission } from '@/features/troopLeaderSubmissions/types/districtCommitteeSubmission.types'
import { useDistrictCommitteeStore } from '../store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '../store/districtCommitteeRegistration.store'
import {
  emptyRemittance,
  remittanceForHeadcount,
  type RegistrationMember,
  type DistrictCommitteeRegistration
} from '../types/districtCommitteeRegistration.types'
import type { DistrictCommittee, DistrictCommitteeMember } from '../types/districtCommittee.types'

// Matches the Registration form's own default (useDistrictCommitteeRegistrationForm.ts's
// `useState('22.50')`) — the same starting figure staff would see filing this by hand.
const DC_GROUP_FEE_DEFAULT = 22.5

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

/** See features/troops/lib/mergeTroopSubmission.ts for the full rationale — identical pattern
 *  for District Committee: match-or-create the committee by name, match-or-create each roster
 *  member by fullName+birthdate, then file a Registration with an auto-computed Members fee
 *  (count × the form's own default per-member rate) and the standard D.C. Group Fee default. */
export function mergeDistrictCommitteeSubmission(
  submission: LeaderDistrictCommitteeSubmission
): void {
  if (!submission.name.trim()) {
    throw new Error('Submission has no Committee Name — cannot file a registration for it.')
  }
  if (submission.members.length === 0) {
    throw new Error('Submission has no members — cannot file a registration for it.')
  }

  const { committees, members, addCommittee, updateCommittee, addMember, updateMember } =
    useDistrictCommitteeStore.getState()
  const { registrations, addRegistration } = useDistrictCommitteeRegistrationStore.getState()
  const membershipYear = getMembershipYearLabel(
    useOrgSettingsStore.getState().membershipYearStartMonth
  )
  const today = todayLocalIso()
  const now = new Date().toISOString()

  const nameKey = norm(submission.name)
  const existingCommittee = committees.find((c) => norm(c.name) === nameKey)

  let committee: DistrictCommittee
  if (existingCommittee) {
    committee = {
      ...existingCommittee,
      address: submission.address || existingCommittee.address,
      telNo: submission.telNo || existingCommittee.telNo,
      district: submission.district || existingCommittee.district,
      region: submission.region || existingCommittee.region,
      council: submission.council || existingCommittee.council
    }
    updateCommittee(committee.id, committee)
  } else {
    committee = {
      id: crypto.randomUUID(),
      name: submission.name,
      address: submission.address,
      telNo: submission.telNo,
      district: submission.district,
      region: submission.region,
      council: submission.council,
      isActive: true
    }
    addCommittee(committee)
  }

  const existingRoster = members.filter((m) => m.districtCommitteeId === committee.id)
  const registrationMembers: RegistrationMember[] = []
  let newCount = 0
  let reRegCount = 0

  for (const sm of submission.members) {
    const match = existingRoster.find(
      (m) => norm(m.fullName) === norm(sm.fullName) && m.birthdate === sm.birthdate
    )
    if (match) {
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
      newCount++
      const newMemberId = crypto.randomUUID()
      const newMember: DistrictCommitteeMember = {
        id: newMemberId,
        districtCommitteeId: committee.id,
        position: sm.position,
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        groupRepresented: sm.groupRepresented,
        beneficiary: sm.beneficiary,
        isActive: true,
        payments: [],
        lastRegistrationStatus: 'new'
      }
      addMember(newMember)
      registrationMembers.push({
        memberId: newMemberId,
        position: sm.position,
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        groupRepresented: sm.groupRepresented,
        regStatus: 'new',
        beneficiary: sm.beneficiary
      })
    }
  }

  // No dedicated "Submitted By"/"Noted By" fields on the mobile submission — the roster's own
  // DFA and Dist. Commissioner/Chairman rows are who actually sign those lines; fall back to
  // whoever's account submitted this if either role wasn't included.
  const dfa = submission.members.find((m) => /dfa|field adviser/i.test(m.position))
  const commissioner = submission.members.find((m) => /commissioner|chair/i.test(m.position))

  // Same per-member computation the registration form itself uses (remittanceForHeadcount).
  const remittance = remittanceForHeadcount(emptyRemittance(), newCount + reRegCount)

  // The Group Fee is once a school year: a second filing that year (added members) was
  // already charged it on the first.
  const groupFeeAlreadyFiled = registrations.some(
    (r) => r.districtCommitteeId === committee.id && r.schoolYear === membershipYear
  )

  const registration: DistrictCommitteeRegistration = {
    id: crypto.randomUUID(),
    districtCommitteeId: committee.id,
    schoolYear: membershipYear,
    dateApplied: today,
    registrationStatus:
      submission.registrationStatus ?? (existingCommittee ? 're-registered' : 'new'),
    members: registrationMembers,
    // gspis-website sends the paper form's own signatures; the app never did.
    submittedByName: submission.signedByName || dfa?.fullName || submission.submittedByName,
    submittedByDate: submission.signedByDate,
    notedByName: submission.notedByName || commissioner?.fullName,
    notedByDate: submission.notedByDate,
    remittance,
    dcGroupFee: groupFeeAlreadyFiled ? undefined : DC_GROUP_FEE_DEFAULT,
    cardsIssued: {},
    createdAt: now,
    updatedAt: now
  }
  addRegistration(registration)
}
