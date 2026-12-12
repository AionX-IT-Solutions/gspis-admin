import { createSubmissionsStore } from './createSubmissionsStore'
import type { LeaderCouncilBoardSubmission } from '../types/councilBoardSubmission.types'

export const useCouncilBoardSubmissionsStore = createSubmissionsStore<LeaderCouncilBoardSubmission>(
  'councilBoardSubmissions',
  'council_board_submission_decided',
  'Council Board'
)
