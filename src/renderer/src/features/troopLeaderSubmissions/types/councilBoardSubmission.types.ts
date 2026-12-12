// Mirrors gspis-app's features/troopLeader/types/leaderCouncilBoardSubmission.ts — both apps
// read/write the same councilBoardSubmissions Firestore collection (see firestore.rules). Field
// list matches the mobile type 1:1. Like ICCG, carries two independent rosters (board and
// staff) — unlike every other category, both rosters share one member shape (the real
// CouncilBoardRegistrationPerson's own `board`/`staff` are both typed the same way).

import type { LeaderSubmissionBase } from './leaderSubmissionBase.types'

export type { LeaderSubmissionStatus } from './leaderSubmissionBase.types'

export interface LeaderCouncilBoardSubmissionMember {
  // Matches CouncilBoardRegistrationPerson's own field name — `name`, not `fullName` like
  // every other category's roster member.
  name: string
  position: string
  birthdate?: string
  email?: string
  groupRepresented?: string
  // gspis-website only (the paper form's REG. STATUS and Beneficiary columns).
  regStatus?: 'new' | 're-reg'
  beneficiary?: string
}

export interface LeaderCouncilBoardSubmission extends LeaderSubmissionBase {
  councilName: string
  region?: string
  councilAddress?: string
  email?: string
  councilBirthdate?: string
  contactNumber?: string
  schoolYear: string
  dateApplied?: string
  board: LeaderCouncilBoardSubmissionMember[]
  staff: LeaderCouncilBoardSubmissionMember[]
  /** gspis-website only; the app never sends it, and approval keeps filing those as 'new'. */
  registrationStatus?: 'new' | 're-registered'
}
