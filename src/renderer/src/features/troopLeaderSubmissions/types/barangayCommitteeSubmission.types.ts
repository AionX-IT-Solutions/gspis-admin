// Mirrors gspis-app's features/troopLeader/types/leaderBarangayCommitteeSubmission.ts — both
// apps read/write the same barangayCommitteeSubmissions Firestore collection (see
// firestore.rules). Field list matches the mobile type 1:1.

import type { LeaderSubmissionBase } from './leaderSubmissionBase.types'

export type { LeaderSubmissionStatus } from './leaderSubmissionBase.types'

export interface LeaderBarangayCommitteeSubmissionMember {
  position: string
  fullName: string
  birthdate: string
  groupRepresented?: string
  // gspis-website only (the paper form's REG. STATUS and Beneficiary columns).
  /** What the applicant ticked; a roster match still always files as 're-reg' (see merge). */
  regStatus?: 'new' | 're-reg'
  beneficiary?: string
}

export interface LeaderBarangayCommitteeSubmission extends LeaderSubmissionBase {
  name: string
  address?: string
  telNo?: string
  district?: string
  region?: string
  council?: string
  districtCommitteeName?: string
  schoolYear: string
  dateApplied?: string
  members: LeaderBarangayCommitteeSubmissionMember[]
  // gspis-website only — the app never sends these, and merges without them as before.
  registrationStatus?: 'new' | 're-registered'
  /** The paper form's "Submitted by" (BC Chairman) signature name — not `submittedByName`,
   *  which is the account holder. */
  signedByName?: string
  signedByDate?: string
}
