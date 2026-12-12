import { createSubmissionsStore } from './createSubmissionsStore'
import type { LeaderBadgeworkSubmission } from '../types/badgeworkSubmission.types'

export const useBadgeworkSubmissionsStore = createSubmissionsStore<LeaderBadgeworkSubmission>(
  'badgeworkSubmissions',
  'badgework_submission_decided',
  'Badgework Report'
)
