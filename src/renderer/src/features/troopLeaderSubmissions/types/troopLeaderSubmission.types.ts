// Mirrors gspis-app's features/troopLeader/types/leaderSubmission.ts — both apps read/write
// the same troopLeaderSubmissions Firestore collection (see firestore.rules). The sibling
// submission types for the other 7 categories (barangayCommitteeSubmission.types.ts etc.)
// follow this exact same convention against their own admin entity.

import type { LeaderSubmissionBase } from './leaderSubmissionBase.types'

export type { LeaderSubmissionStatus } from './leaderSubmissionBase.types'

export interface LeaderSubmissionMember {
  fullName: string
  birthdate: string
  level?: string
  guardianName?: string
  guardianContact?: string
  address?: string
  // Filled by gspis-website's paper-form replica (the mobile app never sends these) — same
  // names as RegistrationMember/ScoutMember so mergeTroopSubmission copies them straight across.
  gradeYear?: string
  beneficiary?: string
  patrol?: string
  /** What the applicant ticked; a roster match still always files as 're-reg' (see merge). */
  regStatus?: 'new' | 're-reg'
}

/** One row of the paper form's REGISTRATION OF LEADERS table (website only) — same shape as
 *  the admin RegistrationLeader. */
export interface LeaderSubmissionLeader {
  position: string
  name: string
  trained: boolean
  rboStatus: 'old' | 'new'
  birthdate?: string
  beneficiary?: string
}

export interface LeaderTroopSubmission extends LeaderSubmissionBase {
  troopNumber?: string
  troopName?: string
  level: string
  school?: string
  barangay?: string
  meetingPlace?: string
  leaderName: string
  assistantLeaderName?: string
  troopAddress?: string
  troopTelNo?: string
  district?: string
  sponsoringGroup?: string
  members: LeaderSubmissionMember[]
  // Everything below is optional and only sent by gspis-website (full paper form). An
  // app-made submission has none of it and merges exactly as before.
  districtCommitteeName?: string
  barangayCommitteeName?: string
  completeMailingAddress?: string
  troopBirthday?: string
  troopType?: 'school' | 'community'
  troopStatus?: 'new' | 're-registered'
  ageLevel?: 'Twinkler' | 'Star' | 'Junior' | 'Senior' | 'Cadet'
  schoolYear?: string
  dateApplied?: string
  leaders?: LeaderSubmissionLeader[]
  /** The paper form's "Submitted by" signature name — not `submittedByName`, which is the
   *  account holder (system field). */
  signedByName?: string
  signedByDate?: string
  notedByName?: string
  notedByDate?: string
}
