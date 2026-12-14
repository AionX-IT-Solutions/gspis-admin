import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import {
  emptyRemittance,
  membershipFeeBreakdownTotal,
  type RegistrationLeader,
  type RegistrationMember,
  type TroopRegistration
} from '@/features/troopRegistration/types/troopRegistration.types'
import { guessAgeLevel } from '@/features/troopRegistration/hooks/useTroopRegistrationForm'
import type { LeaderTroopSubmission } from '@/features/troopLeaderSubmissions/types/troopLeaderSubmission.types'
import { useTroopsStore } from '../store/troops.store'
import { getMembershipYearLabel } from './membershipYear'
import type { Troop, ScoutMember } from '../types/troop.types'

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

/**
 * Turns an approved Troop Leader Submission (mobile self-service, deliberately identity-only —
 * no fee/remittance data, see leaderSubmission.ts) into the real Troop + roster + a filed
 * TroopRegistration for the current membership year, so Record Payment works immediately after
 * approval instead of requiring staff to hand-retype the whole filing first.
 *
 * Matches an existing Troop by troopNumber (case/whitespace-insensitive) so a re-registering
 * troop updates in place rather than creating a duplicate; each roster member is similarly
 * matched by fullName+birthdate within that troop to decide new vs. re-reg (also drives the
 * auto-computed remittance below). Throws with a user-facing message if the submission is
 * missing what a Troop needs — caller (useMembershipSubmissions) is expected to surface it and
 * leave the submission pending.
 */
export function mergeTroopSubmission(submission: LeaderTroopSubmission): void {
  if (!submission.leaderName.trim()) {
    throw new Error('Submission has no Troop Leader name — cannot file a registration for it.')
  }
  if (submission.members.length === 0) {
    throw new Error('Submission has no members — cannot file a registration for it.')
  }

  const { troops, scoutMembers, addTroop, updateTroop, addScoutMember, updateScoutMember } =
    useTroopsStore.getState()
  const { registrations, addRegistration } = useTroopRegistrationStore.getState()
  const membershipYear = getMembershipYearLabel(
    useOrgSettingsStore.getState().membershipYearStartMonth
  )
  const today = todayLocalIso()
  const now = new Date().toISOString()

  const troopNumberKey = norm(submission.troopNumber)
  const existingTroop = troopNumberKey
    ? troops.find((t) => norm(t.troopNumber) === troopNumberKey)
    : undefined

  // gspis-website sends the paper form's whole REGISTRATION OF LEADERS table; the mobile app
  // only ever sent the two names. Blank rows are unfilled lines, not leaders.
  const submittedLeaders = (submission.leaders ?? []).filter((l) => l.name.trim())
  const troopLeaderRow = submittedLeaders.find((l) => l.position === 'Troop Leader')
  const coLeaderRow = submittedLeaders.find((l) => l.position === 'Co-Leader')

  let troop: Troop
  if (existingTroop) {
    troop = {
      ...existingTroop,
      leaderName: submission.leaderName || existingTroop.leaderName,
      assistantLeaderName: submission.assistantLeaderName || existingTroop.assistantLeaderName,
      level: submission.level || existingTroop.level,
      school: submission.school || existingTroop.school,
      barangay: submission.barangay || existingTroop.barangay,
      meetingPlace: submission.meetingPlace || existingTroop.meetingPlace,
      troopAddress: submission.troopAddress || existingTroop.troopAddress,
      troopTelNo: submission.troopTelNo || existingTroop.troopTelNo,
      district: submission.district || existingTroop.district,
      sponsoringGroup: submission.sponsoringGroup || existingTroop.sponsoringGroup,
      districtCommitteeName:
        submission.districtCommitteeName || existingTroop.districtCommitteeName,
      barangayCommitteeName:
        submission.barangayCommitteeName || existingTroop.barangayCommitteeName,
      completeMailingAddress:
        submission.completeMailingAddress || existingTroop.completeMailingAddress,
      troopBirthday: submission.troopBirthday || existingTroop.troopBirthday,
      troopType: submission.troopType ?? existingTroop.troopType,
      leaderRboStatus: troopLeaderRow?.rboStatus ?? existingTroop.leaderRboStatus,
      leaderBeneficiary: troopLeaderRow?.beneficiary || existingTroop.leaderBeneficiary,
      assistantLeaderRboStatus: coLeaderRow?.rboStatus ?? existingTroop.assistantLeaderRboStatus,
      assistantLeaderBeneficiary:
        coLeaderRow?.beneficiary || existingTroop.assistantLeaderBeneficiary
    }
    updateTroop(troop.id, troop)
  } else {
    troop = {
      id: crypto.randomUUID(),
      troopNumber: submission.troopNumber?.trim() || `PENDING-${Date.now()}`,
      troopName: submission.troopName,
      level: submission.level,
      leaderName: submission.leaderName,
      assistantLeaderName: submission.assistantLeaderName,
      school: submission.school,
      barangay: submission.barangay,
      meetingPlace: submission.meetingPlace,
      isActive: true,
      troopAddress: submission.troopAddress,
      troopTelNo: submission.troopTelNo,
      district: submission.district,
      sponsoringGroup: submission.sponsoringGroup,
      districtCommitteeName: submission.districtCommitteeName,
      barangayCommitteeName: submission.barangayCommitteeName,
      completeMailingAddress: submission.completeMailingAddress,
      troopBirthday: submission.troopBirthday,
      troopType: submission.troopType,
      leaderRboStatus: troopLeaderRow?.rboStatus,
      leaderBeneficiary: troopLeaderRow?.beneficiary,
      assistantLeaderRboStatus: coLeaderRow?.rboStatus,
      assistantLeaderBeneficiary: coLeaderRow?.beneficiary
    }
    addTroop(troop)
  }

  const existingRoster = scoutMembers.filter((m) => m.troopId === troop.id)
  const registrationMembers: RegistrationMember[] = []
  let newCount = 0
  let reRegCount = 0

  for (const sm of submission.members) {
    const match = existingRoster.find(
      (m) => norm(m.fullName) === norm(sm.fullName) && m.birthdate === sm.birthdate
    )
    if (match) {
      // A roster record is proof this girl was registered before — 're-reg' regardless of
      // which box the applicant ticked.
      reRegCount++
      updateScoutMember(match.id, {
        level: sm.level || match.level,
        guardianName: sm.guardianName || match.guardianName,
        guardianContact: sm.guardianContact || match.guardianContact,
        address: sm.address || match.address,
        patrol: sm.patrol || match.patrol,
        gradeYear: sm.gradeYear || match.gradeYear,
        beneficiary: sm.beneficiary || match.beneficiary,
        lastRegistrationStatus: 're-reg',
        membershipYear,
        renewedAt: today,
        isActive: true
      })
      registrationMembers.push({
        scoutMemberId: match.id,
        patrol: sm.patrol || match.patrol || '',
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        gradeYear: sm.gradeYear || match.gradeYear,
        regStatus: 're-reg',
        beneficiary: sm.beneficiary || match.beneficiary
      })
    } else {
      // No roster record to contradict it, so the applicant's own Re-Reg/New tick stands
      // (a member registered on paper before this system existed is still a re-reg).
      const regStatus = sm.regStatus ?? 'new'
      if (regStatus === 're-reg') reRegCount++
      else newCount++
      const newMemberId = crypto.randomUUID()
      const newMember: ScoutMember = {
        id: newMemberId,
        troopId: troop.id,
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        level: sm.level,
        guardianName: sm.guardianName,
        guardianContact: sm.guardianContact,
        address: sm.address,
        patrol: sm.patrol,
        gradeYear: sm.gradeYear,
        beneficiary: sm.beneficiary,
        membershipYear,
        renewedAt: today,
        payments: [],
        isActive: true,
        lastRegistrationStatus: regStatus
      }
      addScoutMember(newMember)
      registrationMembers.push({
        scoutMemberId: newMemberId,
        patrol: sm.patrol || '',
        fullName: sm.fullName,
        birthdate: sm.birthdate,
        gradeYear: sm.gradeYear,
        regStatus,
        beneficiary: sm.beneficiary
      })
    }
  }

  const leaders: RegistrationLeader[] = submittedLeaders.length
    ? submittedLeaders
    : [
        { position: 'Troop Leader', name: submission.leaderName, trained: false, rboStatus: 'new' },
        ...(submission.assistantLeaderName?.trim()
          ? [
              {
                position: 'Co-Leader',
                name: submission.assistantLeaderName,
                trained: false,
                rboStatus: 'new' as const
              }
            ]
          : [])
      ]

  const schoolYear = submission.schoolYear || membershipYear

  // membershipFeeGirlsNew/ReReg are a HEADCOUNT (see membershipFeeBreakdownTotal), not a peso
  // amount — totalRemittance below turns that into the real pesos.
  const remittance = {
    ...emptyRemittance(),
    membershipFeeGirlsNew: newCount,
    membershipFeeGirlsReReg: reRegCount
  }
  // Thinking Day is once a school year: a second filing that year (added members) was already
  // charged it on the first.
  if (registrations.some((r) => r.troopId === troop.id && r.schoolYear === schoolYear)) {
    remittance.thinkingDayFee = 0
  }
  remittance.totalRemittance =
    membershipFeeBreakdownTotal(remittance) +
    remittance.programDevelopmentFund +
    remittance.mutualAssistanceFundContribution +
    remittance.magazineSubscriptionFee

  const registration: TroopRegistration = {
    id: crypto.randomUUID(),
    troopId: troop.id,
    schoolYear,
    dateApplied: submission.dateApplied || today,
    troopStatus: submission.troopStatus ?? (existingTroop ? 're-registered' : 'new'),
    ageLevel: submission.ageLevel ?? guessAgeLevel(submission.level || troop.level),
    leaders,
    members: registrationMembers,
    // The paper form's own "Submitted by" signature when the website sent one; the app never
    // did, so it keeps falling back to the Troop Leader's name.
    submittedByName: submission.signedByName || submission.leaderName,
    submittedByDate: submission.signedByDate,
    notedByName: submission.notedByName,
    notedByDate: submission.notedByDate,
    remittance,
    cardsIssued: {},
    // No standard rate exists for this one (see useTroopRegistrationForm.ts's troopFee
    // field, which also starts blank on a brand-new filing) — left for staff to fill in.
    createdAt: now,
    updatedAt: now
  }
  addRegistration(registration)
}
