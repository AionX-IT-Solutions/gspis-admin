import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { useCouncilBoardStore } from '@/features/councilBoard/store/councilBoard.store'
import type {
  LeaderCouncilBoardSubmission,
  LeaderCouncilBoardSubmissionMember
} from '@/features/troopLeaderSubmissions/types/councilBoardSubmission.types'
import { useCouncilBoardRegistrationStore } from '../store/councilBoardRegistration.store'
import {
  emptyAllocation,
  type CouncilBoardRegistration,
  type CouncilBoardRegistrationPerson
} from '../types/councilBoardRegistration.types'

// New directory entries get the directory's own first avatar color — matches
// useCouncilBoardRegistrationForm.ts's own NEW_DIRECTORY_AVATAR.
const NEW_DIRECTORY_AVATAR = '#6366f1'

// Same name-matching key useCouncilBoardRegistrationForm.ts's own nameKey uses, so a submitted
// "SANTOS, ANA M." matches the directory's existing "Ana Santos".
function nameKey(name: string): string {
  const words = name.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean)
  const full = words.filter((w) => w.length > 1)
  return (full.length ? full : words).sort().join(' ')
}

/**
 * See features/troops/lib/mergeTroopSubmission.ts for the full rationale. Council Board has no
 * persistent "council" entity to match-or-update the way Troop/BC/DC/TG do — there's only ever
 * one council, so every approved submission simply files a brand-new CouncilBoardRegistration,
 * the same "always a fresh filing" choice the manual New Registration page itself makes.
 *
 * Board rows are matched-or-created against the Council Board HR directory
 * (features/councilBoard), same nameKey matching useCouncilBoardRegistrationForm.ts's own
 * resolveDirectoryLink uses — unconditionally here, since the Approve button's own
 * manage:troopLeaderSubmissions permission is already the gate (same as every other category's
 * merge function); the manual form's extra manage:councilBoard check doesn't apply here. Staff
 * rows aren't part of that directory — same as the manual form, only board rows ever get a
 * councilBoardMemberId.
 *
 * ALLOCATION is deliberately left at emptyAllocation() — exactly matching OAVF/Honorary/
 * Associate Member's own submissions (see mergeOavfSubmission.ts) — staff computes it by opening
 * the filed registration (same headcount × rate auto-compute a hand-filed one gets) or via
 * Record Payment, not auto-filled here.
 */
export function mergeCouncilBoardSubmission(submission: LeaderCouncilBoardSubmission): void {
  if (!submission.councilName.trim()) {
    throw new Error('Submission has no Council Name — cannot file a registration for it.')
  }
  if (submission.board.length === 0 && submission.staff.length === 0) {
    throw new Error('Submission has no Board/Staff members — cannot file a registration for it.')
  }

  const { addMember: addDirectoryMember } = useCouncilBoardStore.getState()
  const { addRegistration } = useCouncilBoardRegistrationStore.getState()
  const membershipYear = getMembershipYearLabel(
    useOrgSettingsStore.getState().membershipYearStartMonth
  )
  const today = todayLocalIso()
  const now = new Date().toISOString()

  // Reads the store fresh each call, so two board rows naming the same new person in one
  // submission resolve to the one directory entry the first row's call just created.
  function resolveDirectoryLink(m: LeaderCouncilBoardSubmissionMember): string | undefined {
    const key = nameKey(m.name)
    const match = () =>
      useCouncilBoardStore.getState().members.find((d) => nameKey(d.fullName) === key)?.id
    const existingId = match()
    if (existingId) return existingId
    addDirectoryMember({
      fullName: m.name.trim(),
      position: m.position.trim(),
      birthDate: m.birthdate || undefined,
      email: m.email?.trim() || undefined,
      avatarColor: NEW_DIRECTORY_AVATAR
    })
    return match()
  }

  const board: CouncilBoardRegistrationPerson[] = submission.board
    .filter((m) => m.name.trim())
    .map((m) => ({
      councilBoardMemberId: resolveDirectoryLink(m),
      name: m.name.trim(),
      position: m.position.trim(),
      birthdate: m.birthdate,
      email: m.email,
      groupRepresented: m.groupRepresented,
      regStatus: m.regStatus,
      beneficiary: m.beneficiary
    }))
  const staff: CouncilBoardRegistrationPerson[] = submission.staff
    .filter((m) => m.name.trim())
    .map((m) => ({
      name: m.name.trim(),
      position: m.position.trim(),
      birthdate: m.birthdate,
      email: m.email,
      groupRepresented: m.groupRepresented,
      regStatus: m.regStatus,
      beneficiary: m.beneficiary
    }))

  const registration: CouncilBoardRegistration = {
    id: crypto.randomUUID(),
    schoolYear: submission.schoolYear || membershipYear,
    dateApplied: submission.dateApplied || today,
    region: submission.region ?? '',
    councilName: submission.councilName,
    councilAddress: submission.councilAddress,
    email: submission.email,
    councilBirthdate: submission.councilBirthdate,
    contactNumber: submission.contactNumber,
    registrationStatus: submission.registrationStatus ?? 'new',
    board,
    staff,
    allocation: emptyAllocation(),
    arNumber: '',
    arDate: '',
    processedByName: '',
    createdAt: now,
    updatedAt: now
  }
  addRegistration(registration)
}
