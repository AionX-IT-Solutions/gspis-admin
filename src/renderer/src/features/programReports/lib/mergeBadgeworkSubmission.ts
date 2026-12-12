import { appendAuditLog } from '@/app/store/auditLog.store'
import { useAppStore } from '@/app/store/app.store'
import { persistDoc } from '@/shared/lib/firestoreSync'
import type { LeaderBadgeworkSubmission } from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'
import { useProgramReportsStore } from '../store/programReports.store'
import {
  applyBadgeworkReport,
  badgeworkReportLabel,
  type BadgeworkMergeMode
} from './badgeworkReport'

/** Approving a Badgework report (Membership Submissions → Badgework Reports): writes its numbers
 *  into Program Reports, then saves each changed item once. `extra` is the Add/Replace choice
 *  from BadgeworkModeModal ('replace' when none was needed). Throws with a user-facing message —
 *  and changes nothing — when Program Reports hasn't loaded yet or no longer matches the report;
 *  the caller shows it and leaves the report pending. */
export function mergeBadgeworkSubmission(
  submission: LeaderBadgeworkSubmission,
  extra?: unknown
): void {
  const mode: BadgeworkMergeMode = extra === 'add' ? 'add' : 'replace'
  const { lineItems, hydrated } = useProgramReportsStore.getState()
  if (!hydrated) throw new Error('Program Reports is still loading — try again in a moment.')

  const changed = applyBadgeworkReport(lineItems, submission, mode)
  const byId = new Map(changed.map((item) => [item.id, item]))
  useProgramReportsStore.setState({ lineItems: lineItems.map((item) => byId.get(item.id) ?? item) })
  for (const item of changed) persistDoc('programReportLineItems', item.id, item)

  appendAuditLog({
    action: 'program_report_line_item_updated',
    actorName: useAppStore.getState().currentUser?.fullName ?? 'System',
    entityType: 'program_report_line_item',
    summary: `Badgework report for ${badgeworkReportLabel(submission)} approved (${mode}) into ${changed
      .map((item) => item.code)
      .join(', ')}.`
  })
}
