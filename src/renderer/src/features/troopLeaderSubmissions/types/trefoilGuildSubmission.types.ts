// Mirrors gspis-app's features/troopLeader/types/leaderTrefoilGuildSubmission.ts — both apps
// read/write the same trefoilGuildSubmissions Firestore collection (see firestore.rules).
// Field list matches the mobile type 1:1.

import type { LeaderSubmissionBase } from './leaderSubmissionBase.types'

export type { LeaderSubmissionStatus } from './leaderSubmissionBase.types'

export interface LeaderTrefoilGuildSubmissionMember {
  position: string
  fullName: string
  birthdate: string
  beneficiary?: string
  /** gspis-website only — what the applicant ticked; a roster match still always files as
   *  're-reg' (see merge). */
  regStatus?: 'new' | 're-reg'
}

export interface LeaderTrefoilGuildSubmission extends LeaderSubmissionBase {
  name: string
  guildNumber?: string
  address?: string
  telNo?: string
  email?: string
  region?: string
  council?: string
  district?: string
  schoolYear: string
  dateApplied?: string
  members: LeaderTrefoilGuildSubmissionMember[]
  // gspis-website only — the app never sends these, and merges without them as before.
  registrationStatus?: 'new' | 're-registered'
  /** "Submitted by" (TG Chairman) signature name — not `submittedByName`, which is the
   *  account holder. */
  signedByName?: string
  signedByDate?: string
}
