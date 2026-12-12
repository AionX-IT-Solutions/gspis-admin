import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Eye, Medal, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { Badge } from '@/shared/components/ui/Badge'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import { Modal } from '@/shared/components/ui/Modal'
import {
  DataTable,
  useColumnVisibility,
  ColumnsButton,
  type Column
} from '@/shared/components/ui/DataTable'
import { TableToolbar } from '@/shared/components/ui/TableToolbar'
import { RefreshButton } from '@/shared/components/ui/RefreshButton'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { formatDate } from '@/shared/lib/utils'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useToast } from '@/app/hooks/useToast'
import { useBadgeworkSubmissionsStore } from '@/features/troopLeaderSubmissions/store/badgeworkSubmissions.store'
import {
  TroopLeaderSubmissionDecisionModal,
  type TroopLeaderSubmissionDecisionTarget
} from '@/features/troopLeaderSubmissions/components/TroopLeaderSubmissionDecisionModal'
import type { LeaderSubmissionStatus } from '@/features/troopLeaderSubmissions/types/leaderSubmissionBase.types'
import type { LeaderBadgeworkSubmission } from '@/features/troopLeaderSubmissions/types/badgeworkSubmission.types'
import { useProgramReportsStore } from '../store/programReports.store'
import {
  badgeworkMonthLabel,
  badgeworkReportLabel,
  codesWithExistingNumbers,
  type BadgeworkMergeMode
} from '../lib/badgeworkReport'
import { mergeBadgeworkSubmission } from '../lib/mergeBadgeworkSubmission'
import { BadgeworkModeModal } from '../components/BadgeworkModeModal'
import { BadgeworkReportDetail } from '../components/BadgeworkReportDetail'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

const STATUS_VARIANT: Record<LeaderSubmissionStatus, 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger'
}

interface ReportRow {
  id: string
  report: string
  covers: string
  submittedByName: string
  status: LeaderSubmissionStatus
  createdAt: string
}

function coversLabel(s: LeaderBadgeworkSubmission): string {
  return s.coverage === 'troop'
    ? `Troop or school: ${s.coverageName ?? ''}`.trim()
    : 'Whole district'
}

function DetailRow({ label, value }: { label: string; value?: string }) {
  if (!value) return null
  return (
    <div style={{ display: 'flex', gap: 8, fontSize: 13, padding: '4px 0' }}>
      <span style={{ color: 'var(--c-text-3)', minWidth: 140 }}>{label}</span>
      <span>{value}</span>
    </div>
  )
}

/** Council Programs → Badgework Reports: districts' monthly Badgework numbers filed by members on
 *  gspis-website. Approving one copies its numbers into Program Reports for that district and
 *  month — asking Add or Replace first when that month already has numbers. */
export function BadgeworkReports() {
  const { t } = useTranslation()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const loading = useSkeletonLoading()

  const submissions = useBadgeworkSubmissionsStore((s) => s.submissions)
  const hydrate = useBadgeworkSubmissionsStore((s) => s.hydrate)
  const decide = useBadgeworkSubmissionsStore((s) => s.decideSubmission)
  const deleteSubmission = useBadgeworkSubmissionsStore((s) => s.deleteSubmission)
  // Approval writes into Program Reports, so load it too — merge refuses until it has loaded.
  const lineItems = useProgramReportsStore((s) => s.lineItems)
  const hydrateProgramReports = useProgramReportsStore((s) => s.hydrate)
  useEffect(() => {
    void hydrate()
    void hydrateProgramReports()
  }, [hydrate, hydrateProgramReports])

  const canManage = hasPermission('manage:programReports')
  const [search, setSearch] = useState('')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [pendingMode, setPendingMode] = useState<{
    submission: LeaderBadgeworkSubmission
    codes: string[]
  } | null>(null)
  const [decision, setDecision] = useState<TroopLeaderSubmissionDecisionTarget | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ReportRow | null>(null)

  const rows: ReportRow[] = useMemo(() => {
    const q = search.trim().toLowerCase()
    return submissions
      .map((s) => ({
        id: s.id,
        report: badgeworkReportLabel(s),
        covers: coversLabel(s),
        submittedByName: s.submittedByName,
        status: s.status,
        createdAt: s.createdAt
      }))
      .filter(
        (r) =>
          !q || r.report.toLowerCase().includes(q) || r.submittedByName.toLowerCase().includes(q)
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }, [submissions, search])

  const findReport = (id: string) => submissions.find((s) => s.id === id)
  const detail = detailId ? (findReport(detailId) ?? null) : null

  function openDecision(
    submission: LeaderBadgeworkSubmission,
    status: LeaderSubmissionStatus,
    mode?: BadgeworkMergeMode
  ) {
    const report = badgeworkReportLabel(submission)
    setDecision({
      id: submission.id,
      primaryLabel: report,
      submittedByName: submission.submittedByName,
      status,
      extra: mode,
      approveHint: status === 'approved' ? t('badgeworkReports.approveHint', { report }) : undefined
    })
  }

  function startApprove(id: string) {
    const submission = findReport(id)
    if (!submission) return
    const codes = codesWithExistingNumbers(lineItems, submission)
    if (codes.length > 0) {
      setPendingMode({ submission, codes })
      return
    }
    openDecision(submission, 'approved', 'replace')
  }

  // Approving writes into Program Reports first. A refusal — Program Reports still loading, or
  // its Badgework items no longer matching the report — shows why and leaves the report pending.
  function decideReport(
    id: string,
    status: LeaderSubmissionStatus,
    notes?: string,
    extra?: unknown
  ): boolean {
    const submission = findReport(id)
    if (!submission) return false
    if (status === 'approved') {
      try {
        mergeBadgeworkSubmission(submission, extra)
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : t('troopLeaderSubmissions.toast.mergeFailed')
        )
        return false
      }
    }
    decide(id, status, notes)
    return true
  }

  const columns: Column<ReportRow>[] = [
    { key: 'report', header: t('badgeworkReports.table.report') },
    { key: 'covers', header: t('badgeworkReports.table.covers') },
    { key: 'submittedByName', header: t('troopLeaderSubmissions.table.submittedBy') },
    {
      key: 'status',
      header: t('troopLeaderSubmissions.table.status'),
      render: (r) => <Badge variant={STATUS_VARIANT[r.status]}>{t(`common.${r.status}`)}</Badge>
    },
    {
      key: 'id',
      header: t('troopLeaderSubmissions.table.action'),
      sortable: false,
      align: 'right',
      render: (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setDetailId(r.id)}
            title={t('common.view')}
          >
            <Eye size={13} />
          </Button>
          {r.status === 'pending' && canManage && (
            <>
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Check size={12} />}
                onClick={() => startApprove(r.id)}
              >
                {t('troopLeaderSubmissions.approveButton')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                leftIcon={<X size={12} />}
                onClick={() => {
                  const submission = findReport(r.id)
                  if (submission) openDecision(submission, 'rejected')
                }}
              >
                {t('troopLeaderSubmissions.rejectButton')}
              </Button>
            </>
          )}
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDeleteTarget(r)}
              title={t('common.delete')}
            >
              <Trash2 size={13} color="#f87171" />
            </Button>
          )}
        </div>
      )
    }
  ]

  const { hiddenColumns, toggleColumn } = useColumnVisibility(columns)

  return (
    <motion.div
      key="badgeworkReports"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('badgeworkReports.title')}
        icon={<Medal size={18} />}
        actions={<RefreshButton onRefresh={() => hydrate(true)} />}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('badgeworkReports.searchPlaceholder')}
        count={rows.length}
        columnsSlot={
          <ColumnsButton columns={columns} hiddenColumns={hiddenColumns} onToggle={toggleColumn} />
        }
      />
      <Card padding="0px">
        <DataTable
          columns={columns}
          data={rows}
          hiddenColumns={hiddenColumns}
          loading={loading}
          emptyMessage={t('badgeworkReports.empty')}
        />
      </Card>

      <BadgeworkModeModal
        open={!!pendingMode}
        report={pendingMode ? badgeworkReportLabel(pendingMode.submission) : ''}
        codes={pendingMode?.codes ?? []}
        suggested={pendingMode?.submission.coverage === 'troop' ? 'add' : 'replace'}
        onCancel={() => setPendingMode(null)}
        onConfirm={(mode) => {
          if (pendingMode) openDecision(pendingMode.submission, 'approved', mode)
          setPendingMode(null)
        }}
      />
      <TroopLeaderSubmissionDecisionModal
        decision={decision}
        decideSubmission={decideReport}
        onClose={() => setDecision(null)}
        managePermission="manage:programReports"
      />

      <Modal
        open={!!detail}
        onOpenChange={(open) => !open && setDetailId(null)}
        title={t('badgeworkReports.detailTitle')}
        size="lg"
      >
        {detail && (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <Badge variant={STATUS_VARIANT[detail.status]}>{t(`common.${detail.status}`)}</Badge>
              <span style={{ fontSize: 12, color: 'var(--c-text-3)' }}>
                {t('troopLeaderSubmissions.detail.submittedOn', {
                  date: formatDate(detail.createdAt)
                })}
              </span>
            </div>
            <DetailRow label="District" value={detail.district} />
            <DetailRow
              label="Month"
              value={badgeworkMonthLabel(detail.programYear, detail.monthIndex)}
            />
            <DetailRow label="Program Year" value={detail.programYear} />
            <DetailRow label="Covers" value={coversLabel(detail)} />
            <DetailRow
              label={t('troopLeaderSubmissions.detail.submittedBy')}
              value={detail.submittedByName}
            />
            <DetailRow label={t('users.table.email')} value={detail.submittedByEmail} />

            <BadgeworkReportDetail submission={detail} />

            {detail.reviewNotes && (
              <>
                <div
                  style={{ marginTop: 16, marginBottom: 4, fontSize: 12, color: 'var(--c-text-3)' }}
                >
                  {t('troopLeaderSubmissions.detail.reviewNotes')}
                </div>
                <p style={{ fontSize: 13 }}>{detail.reviewNotes}</p>
              </>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('troopLeaderSubmissions.confirmDelete.title')}
        message={t('troopLeaderSubmissions.confirmDelete.message', {
          primary: deleteTarget?.report ?? ''
        })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => {
          if (deleteTarget) {
            deleteSubmission(deleteTarget.id)
            toast.success(t('troopLeaderSubmissions.toast.deleted'))
          }
          setDeleteTarget(null)
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </motion.div>
  )
}
