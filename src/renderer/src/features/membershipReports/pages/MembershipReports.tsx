import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Trash2, Paperclip, Eye } from 'lucide-react'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { Badge } from '@/shared/components/ui/Badge'
import { RefreshButton } from '@/shared/components/ui/RefreshButton'
import { FieldInput } from '@/shared/components/ui/FormField'
import { ExportMenu } from '@/shared/components/ui/ExportMenu'
import { DocumentPreviewModal } from '@/shared/components/ui/DocumentPreviewModal'
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import { downloadFile } from '@/shared/lib/storageSync'
import { formatCurrency, formatAmount } from '@/shared/lib/utils'
import { orgHeader } from '@/shared/data/signatories.data'
import { PaperInput, PaperValue } from '@/features/troopRegistration/components/PaperField'
import {
  useMembershipDailyCollectionReport,
  type MembershipReportDisplayRow
} from '../hooks/useMembershipDailyCollectionReport'
import {
  PERSON_TAG_COLUMNS,
  MEMBERSHIP_REPORT_PAGE_SIZE,
  type MembershipReportAttachment
} from '../types/membershipDailyCollection.types'

const ADULT_TAGS = PERSON_TAG_COLUMNS.filter((c) => c.group === 'adult')
const GIRL_TAGS = PERSON_TAG_COLUMNS.filter((c) => c.group === 'girl')

export function MembershipReports() {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; name: string } | null>(
    null
  )
  const [attachmentToDelete, setAttachmentToDelete] = useState<MembershipReportAttachment | null>(
    null
  )
  const {
    canManage,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    isRange,
    dateLabel,
    pages,
    bankBranchCode,
    setBankBranchCode,
    remarks,
    setRemarks,
    preparedByName,
    setPreparedByName,
    approvedByName,
    setApprovedByName,
    notedByName,
    setNotedByName,
    controlNo,
    setControlNo,
    series,
    setSeries,
    updateManualRow,
    setAutoRowOverride,
    isSaved,
    handleSave,
    handleRefresh,
    attachments,
    uploadingAttachment,
    handleUploadAttachment,
    handleDeleteAttachment,
    preview,
    handleView,
    handleExportExcel,
    handleExportPdf,
    handleExportWord
  } = useMembershipDailyCollectionReport()

  function updateRow(
    row: MembershipReportDisplayRow,
    patch: { payor?: string; district?: string; dateDeposited?: string; remarks?: string }
  ) {
    if (row.isManual) updateManualRow(row.id, patch)
    else setAutoRowOverride(row.id, patch)
  }

  const disabled = !canManage || isRange

  // The preview modal's <iframe> only renders what Chromium can (PDF, images) — a
  // .docx/.xlsx shows blank there, so those open in the OS's default app instead.
  async function handleViewAttachment(a: MembershipReportAttachment) {
    if (/\.(pdf|png|jpe?g|gif|webp|bmp|svg)$/i.test(a.name) || !window.api?.file?.open) {
      setPreviewAttachment({ url: a.url, name: a.name })
      return
    }
    try {
      await window.api.file.open({ url: a.url, filename: a.name })
    } catch {
      toast.error(t('membershipReports.openAttachmentFailed'))
    }
  }

  return (
    <div className="page-wrapper">
      {/* App chrome — date range, refresh, export — none of this is part of the physical
          paper form, so it stays as ordinary app UI above the replica, same split Troop
          Registration Form uses between its PageHeader and its .paper-sheet. */}
      <Card
        style={{ marginBottom: 0 }}
        header={
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div>
                <h2 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                  {t('membershipReports.cardTitle')}
                </h2>
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {isRange
                    ? t('membershipReports.rangeSubtitle')
                    : t('membershipReports.cardSubtitle')}
                </p>
              </div>
              <Badge variant={isRange ? 'outline' : isSaved ? 'success' : 'outline'}>
                {isRange
                  ? t('membershipReports.rangeBadge')
                  : isSaved
                    ? t('membershipReports.saved')
                    : t('membershipReports.draft')}
              </Badge>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FieldInput
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                style={{ width: 150 }}
              />
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>–</span>
              <FieldInput
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                style={{ width: 150 }}
              />
              <RefreshButton onRefresh={handleRefresh} />
              <ExportMenu
                label={t('membershipReports.exportLabel')}
                onView={handleView}
                onExportExcel={handleExportExcel}
                onExportPdf={handleExportPdf}
                onExportWord={handleExportWord}
              />
            </div>
          </div>
        }
      />

      {/* Paper-form replica — matches the physical "Daily Cash Collection Report" booklet
          page exactly: GSP letterhead, the same column layout/grouping (Number of Persons
          Registering > Adult Members / Young Girl Scouts), a Totals row, and the same
          Prepared By/Approved By/Noted By + Total Cash Collection/Deposit/(Under)Over
          Deposit/Bank Branch Code footer. Wider than Troop Registration's own .paper-sheet
          (900px) since this table has far more columns — overflow-x handles small screens.
          Extra left/right padding beyond the shared .paper-sheet class's own (26px) so the
          letterhead and table don't sit flush against the card edge at this size.

          The physical booklet page only has 20 pre-numbered rows — once a day's entries pass
          that, `pages` (useMembershipDailyCollectionReport.ts) has already split them into
          20-row chunks, so a day with 35 entries renders as two COMPLETE sheets here (own
          header, own Totals, own signature block each), same as grabbing a second booklet page
          would in real life. N°/Series/Date/Prepared-Approved-Noted By stay the one shared
          value across every page (still one report record per day); only each page's row
          numbering and cash totals are its own. */}
      {pages.map((page, pageIndex) => (
        <div
          key={pageIndex}
          className="paper-sheet"
          style={{
            maxWidth: 1800,
            paddingLeft: 40,
            paddingRight: 40,
            marginTop: pageIndex > 0 ? 24 : undefined
          }}
        >
          {pages.length > 1 && (
            <div
              style={{
                textAlign: 'center',
                fontSize: 10,
                fontWeight: 700,
                color: 'var(--text-muted, #666)',
                marginBottom: 4
              }}
            >
              {t('membershipReports.pageIndicator', { page: pageIndex + 1, total: pages.length })}
            </div>
          )}
          <div className="paper-header">
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: 2,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 2,
                fontSize: 10
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                N°{' '}
                <PaperInput
                  value={controlNo}
                  onChange={(e) => setControlNo(e.target.value)}
                  disabled={disabled}
                  style={{ width: 70 }}
                />
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {t('membershipReports.seriesLabel')}{' '}
                <PaperInput
                  value={series}
                  onChange={(e) => setSeries(e.target.value)}
                  disabled={disabled}
                  style={{ width: 50 }}
                />
              </span>
            </div>
            <div style={{ position: 'absolute', right: 0, top: 2, fontSize: 10 }}>
              {t('membershipReports.nationalCopy')}
            </div>
            <div className="paper-org-name">{orgHeader.orgName}</div>
            <div className="paper-form-title">{t('membershipReports.cardTitle').toUpperCase()}</div>
            <div className="paper-region-council">{orgHeader.region}</div>
            <div className="paper-region-council">{orgHeader.council}</div>
          </div>

          <div style={{ textAlign: 'center', marginBottom: 10, fontSize: 10.5 }}>
            <span style={{ fontWeight: 700 }}>{t('membershipReports.dateLabel')}</span>{' '}
            <PaperValue style={{ display: 'inline-block', width: 160 }}>{dateLabel}</PaperValue>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="paper-table" style={{ minWidth: 1300 }}>
              <thead>
                <tr>
                  <th rowSpan={3} style={{ minWidth: 170 }}>
                    {t('membershipReports.table.payor')}
                  </th>
                  <th rowSpan={3}>{t('membershipReports.table.troopNo')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.district')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.regFormNo')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.rorDate')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.rorNo')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.amount')}</th>
                  <th colSpan={PERSON_TAG_COLUMNS.length}>
                    {t('membershipReports.personsRegisteringGroup')}
                  </th>
                  <th rowSpan={3}>{t('membershipReports.table.totalCollected')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.totalDeposited')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.dateDeposited')}</th>
                  <th rowSpan={3}>{t('membershipReports.table.remarks')}</th>
                </tr>
                <tr>
                  <th colSpan={ADULT_TAGS.length}>{t('membershipReports.adultMembersGroup')}</th>
                  <th colSpan={GIRL_TAGS.length}>{t('membershipReports.youngGirlScoutsGroup')}</th>
                </tr>
                <tr>
                  {PERSON_TAG_COLUMNS.map((c) => (
                    <th key={c.key} className="center" title={c.label}>
                      {c.key}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row, rowIndexInPage) => (
                  <tr key={row.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ color: 'var(--text-muted, #666)', flexShrink: 0 }}>
                          {rowIndexInPage + 1}
                        </span>
                        <PaperInput
                          value={row.payor}
                          disabled={disabled}
                          onChange={(e) => updateRow(row, { payor: e.target.value })}
                          style={{ flex: 1 }}
                        />
                      </div>
                    </td>
                    <td>
                      {row.isManual ? (
                        <PaperInput
                          value={row.troopNo}
                          disabled={disabled}
                          onChange={(e) => updateManualRow(row.id, { troopNo: e.target.value })}
                        />
                      ) : (
                        row.troopNo || '—'
                      )}
                    </td>
                    <td>
                      <PaperInput
                        value={row.district}
                        disabled={disabled}
                        onChange={(e) => updateRow(row, { district: e.target.value })}
                      />
                    </td>
                    <td>
                      {row.isManual ? (
                        <PaperInput
                          value={row.regFormNo}
                          disabled={disabled}
                          onChange={(e) => updateManualRow(row.id, { regFormNo: e.target.value })}
                        />
                      ) : (
                        row.regFormNo || '—'
                      )}
                    </td>
                    <td>
                      {row.isManual ? (
                        <PaperInput
                          type="date"
                          value={row.rorDate}
                          disabled={disabled}
                          onChange={(e) => updateManualRow(row.id, { rorDate: e.target.value })}
                        />
                      ) : (
                        row.rorDate || '—'
                      )}
                    </td>
                    <td>
                      {row.isManual ? (
                        <PaperInput
                          value={row.rorNo}
                          disabled={disabled}
                          onChange={(e) => updateManualRow(row.id, { rorNo: e.target.value })}
                        />
                      ) : (
                        row.rorNo || '—'
                      )}
                    </td>
                    <td className="center" style={{ fontWeight: 700 }}>
                      {row.isManual ? (
                        <PaperInput
                          type="number"
                          min={0}
                          value={row.amount || ''}
                          disabled={disabled}
                          onChange={(e) =>
                            updateManualRow(row.id, { amount: parseFloat(e.target.value) || 0 })
                          }
                        />
                      ) : (
                        formatCurrency(row.amount)
                      )}
                    </td>
                    {PERSON_TAG_COLUMNS.map((c) => (
                      <td key={c.key} className="center">
                        {row.counts[c.key] || '—'}
                      </td>
                    ))}
                    <td className="center" style={{ fontWeight: 700 }}>
                      {formatCurrency(row.amount)}
                    </td>
                    {/* Read-only on an auto row — filled from the troop's own Troop Registration
                      Form Total Remittance (see membershipCollectionRows.ts's
                      applyTroopRemittanceDeposits). A hand-added row has no such source, so it
                      stays typed in, same split as the Amount column. */}
                    <td className="center" style={{ fontWeight: 700 }}>
                      {row.isManual ? (
                        <PaperInput
                          type="number"
                          min={0}
                          value={row.depositedAmount || ''}
                          disabled={disabled}
                          onChange={(e) =>
                            updateManualRow(row.id, {
                              depositedAmount: parseFloat(e.target.value) || 0
                            })
                          }
                        />
                      ) : row.depositedAmount ? (
                        formatCurrency(row.depositedAmount)
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <PaperInput
                        type="date"
                        value={row.dateDeposited}
                        disabled={disabled}
                        onChange={(e) => updateRow(row, { dateDeposited: e.target.value })}
                      />
                    </td>
                    <td>
                      <PaperInput
                        value={row.remarks}
                        disabled={disabled}
                        onChange={(e) => updateRow(row, { remarks: e.target.value })}
                      />
                    </td>
                  </tr>
                ))}
                {/* The physical booklet page prints all 20 numbered lines whether or not they're
                  filled in — these blank rows just continue the numbering with empty cells,
                  matching that pre-printed grid instead of stopping short at the last real
                  entry. Not editable: there's no "new row" action behind typing into one (see
                  MEMBERSHIP_REPORT_PAGE_SIZE's own doc comment), so making them look
                  interactive would be misleading. */}
                {Array.from(
                  { length: Math.max(0, MEMBERSHIP_REPORT_PAGE_SIZE - page.rows.length) },
                  (_, i) => (
                    <tr key={`blank-${i}`}>
                      <td>
                        <span style={{ color: 'var(--text-muted, #666)' }}>
                          {page.rows.length + i + 1}
                        </span>
                      </td>
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      <td />
                      {PERSON_TAG_COLUMNS.map((c) => (
                        <td key={c.key} />
                      ))}
                      <td />
                      <td />
                      <td />
                      <td />
                    </tr>
                  )
                )}
              </tbody>
              {/* NOT a <tfoot> — CSS's table display model always renders table-footer-group
                (what <tfoot> maps to by default) AFTER every table-row-group, regardless of
                where it sits in the source, which would have shoved this TOTALS row below the
                Prepared/Approved/Noted By section instead of right above it. A second <tbody>
                keeps plain source-order rendering (thead, then every tbody in document order),
                same as the one further down. */}
              <tbody>
                <tr>
                  {/* Payor through R.O.R. Date stay as their own ruled cells, same as the
                    booklet — "TOTALS" only occupies the R.O.R. No. column. */}
                  {Array.from({ length: 5 }, (_, i) => (
                    <td key={i} />
                  ))}
                  <td className="center" style={{ fontWeight: 700 }}>
                    {t('membershipReports.table.totals')}
                  </td>
                  <td className="center" style={{ fontWeight: 700 }}>
                    {formatCurrency(page.totalCashCollection)}
                  </td>
                  {PERSON_TAG_COLUMNS.map((c) => (
                    <td key={c.key} className="center" style={{ fontWeight: 700 }}>
                      {page.columnTotals[c.key] || '—'}
                    </td>
                  ))}
                  <td className="center" style={{ fontWeight: 700 }}>
                    {formatCurrency(page.totalCashCollection)}
                  </td>
                  <td className="center" style={{ fontWeight: 700 }}>
                    {formatCurrency(page.totalDeposited)}
                  </td>
                  <td />
                  <td />
                </tr>
                {/* Blank ruled row under TOTALS — the booklet keeps Payor through R.O.R. No. as
                  separate cells, then one span from Amount through Date Deposited carrying
                  the double dashed grand-total rule, then Remarks on its own. */}
                <tr>
                  {Array.from({ length: 6 }, (_, i) => (
                    <td key={i}>&nbsp;</td>
                  ))}
                  <td
                    colSpan={1 + PERSON_TAG_COLUMNS.length + 3}
                    style={{ verticalAlign: 'middle' }}
                  >
                    <div
                      style={{
                        height: 3,
                        borderTop: '1px dashed #12122a',
                        borderBottom: '1px dashed #12122a'
                      }}
                    />
                  </td>
                  <td />
                </tr>
              </tbody>
              {/* Footer — Prepared By/Approved By/Noted By on the left, the day's cash-vs-deposit
                summary on the right. A third <tbody> of the SAME table (not a separate table
                below it) — only sharing one table's column layout guarantees the summary
                box's left edge actually lines up with "Total Amount Collected" above it, which
                two independently auto-sized tables never reliably would. colSpan 7 + person-tag
                columns (every column through the last person-tag column) for the signature
                block, then 2+2 = 4 (Total Amount Collected through Remarks) for the label/value
                pair — the table's full column count. The signature block is ONE merged
                cell with an inner flexbox row (flex: 1 per name), not three separate <td>s —
                a colSpan split (6+6+7) would size each third by whatever data columns happen
                to fall under it (e.g. the wide Payor column under Prepared By), so the three
                names would never land visually equal. Flexbox divides the merged cell equally
                regardless of the table's own column widths, and naturally has no vertical line
                between the three names since they're not separate table cells. */}
              <tbody>
                <tr>
                  <td
                    colSpan={7 + PERSON_TAG_COLUMNS.length}
                    rowSpan={5}
                    style={{ verticalAlign: 'top', padding: 0 }}
                  >
                    <div style={{ display: 'flex' }}>
                      <div style={{ flex: 1, textAlign: 'center', padding: '3px 5px' }}>
                        <div style={{ fontWeight: 700 }}>
                          {t('membershipReports.preparedByLabel')}
                        </div>
                        <div style={{ height: 18 }} />
                        <PaperInput
                          value={preparedByName}
                          onChange={(e) => setPreparedByName(e.target.value)}
                          disabled={disabled}
                          style={{
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            textAlign: 'center'
                          }}
                        />
                        <div style={{ fontSize: 9.5 }}>{t('membershipReports.preparedByRole')}</div>
                      </div>
                      <div style={{ flex: 1, textAlign: 'center', padding: '3px 5px' }}>
                        <div style={{ fontWeight: 700 }}>
                          {t('membershipReports.approvedByLabel')}
                        </div>
                        <div style={{ height: 18 }} />
                        <PaperInput
                          value={approvedByName}
                          onChange={(e) => setApprovedByName(e.target.value)}
                          disabled={disabled}
                          style={{
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            textAlign: 'center'
                          }}
                        />
                        <div style={{ fontSize: 9.5 }}>{t('membershipReports.approvedByRole')}</div>
                      </div>
                      <div style={{ flex: 1, textAlign: 'center', padding: '3px 5px' }}>
                        <div style={{ fontWeight: 700 }}>{t('membershipReports.notedByLabel')}</div>
                        <div style={{ height: 18 }} />
                        <PaperInput
                          value={notedByName}
                          onChange={(e) => setNotedByName(e.target.value)}
                          disabled={disabled}
                          style={{
                            fontWeight: 700,
                            textTransform: 'uppercase',
                            textAlign: 'center'
                          }}
                        />
                        <div style={{ fontSize: 9.5 }}>{t('membershipReports.notedByRole')}</div>
                      </div>
                    </div>
                  </td>
                  <td colSpan={3}>{t('membershipReports.totalCashCollection')}</td>
                  <td colSpan={2} className="center" style={{ fontWeight: 700 }}>
                    ₱{formatAmount(page.totalCashCollection)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3}>{t('membershipReports.totalDeposited')}</td>
                  <td colSpan={2} className="center" style={{ fontWeight: 700 }}>
                    ₱{formatAmount(page.totalDeposited)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} style={{ fontWeight: 700 }}>
                    {t('membershipReports.underOverDeposit')}
                  </td>
                  <td colSpan={2} className="center" style={{ fontWeight: 700 }}>
                    ₱{formatAmount(page.underOverDeposit)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3}>{t('membershipReports.bankBranchCode')}</td>
                  <td colSpan={2} className="center">
                    <PaperInput
                      value={bankBranchCode}
                      disabled={disabled}
                      onChange={(e) => setBankBranchCode(e.target.value)}
                    />
                  </td>
                </tr>
                <tr>
                  <td colSpan={3}>{t('membershipReports.remarks')}</td>
                  <td colSpan={2} className="center">
                    <PaperInput
                      value={remarks}
                      disabled={disabled}
                      onChange={(e) => setRemarks(e.target.value)}
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* Attachments + Save — app functionality, not part of the paper replica. Extra
          left/right padding (beyond Card's own 20px default) to match the wider paper-sheet
          card just above it. */}
      <Card padding="20px 32px">
        <p
          style={{
            fontSize: 12,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
            color: 'var(--text-muted)',
            margin: '0 0 8px'
          }}
        >
          {t('membershipReports.attachments')}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
          {attachments.length === 0 && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {t('membershipReports.noAttachments')}
            </p>
          )}
          {attachments.map((a) => (
            <div
              key={a.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                borderRadius: 8,
                background: 'var(--glass-bg)',
                border: '1px solid var(--glass-border)'
              }}
            >
              <Paperclip size={13} color="var(--text-muted)" />
              <span
                style={{
                  flex: 1,
                  fontSize: 12,
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {a.name}
              </span>
              <button
                onClick={() => handleViewAttachment(a)}
                title={t('common.view')}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}
              >
                <Eye size={13} color="var(--text-muted)" />
              </button>
              {canManage && !isRange && (
                <button
                  onClick={() => setAttachmentToDelete(a)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}
                >
                  <Trash2 size={13} color="var(--text-muted)" />
                </button>
              )}
            </div>
          ))}
        </div>
        {canManage && !isRange && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleUploadAttachment(file)
                e.target.value = ''
              }}
            />
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Paperclip size={12} />}
              loading={uploadingAttachment}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('membershipReports.uploadAttachment')}
            </Button>
          </>
        )}

        {canManage && !isRange && (
          <div
            style={{
              marginTop: 12,
              paddingTop: 12,
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              justifyContent: 'flex-end'
            }}
          >
            <Button variant="primary" size="sm" onClick={handleSave}>
              {t('membershipReports.saveButton')}
            </Button>
          </div>
        )}
      </Card>

      <DocumentPreviewModal
        open={preview.open}
        onClose={preview.closePreview}
        url={preview.url}
        title={t('membershipReports.cardTitle')}
        onDownloadExcel={handleExportExcel}
        onDownloadPdf={handleExportPdf}
        onDownloadWord={handleExportWord}
      />

      <DocumentPreviewModal
        open={!!previewAttachment}
        onClose={() => setPreviewAttachment(null)}
        url={previewAttachment?.url ?? null}
        title={previewAttachment?.name ?? t('membershipReports.attachments')}
        onDownload={
          previewAttachment
            ? () => downloadFile(previewAttachment.url, previewAttachment.name)
            : undefined
        }
      />

      <ConfirmDialog
        open={!!attachmentToDelete}
        title={t('membershipReports.deleteAttachmentTitle')}
        message={t('membershipReports.deleteAttachmentMessage', {
          name: attachmentToDelete?.name ?? ''
        })}
        onConfirm={() => {
          if (attachmentToDelete) handleDeleteAttachment(attachmentToDelete.id)
          setAttachmentToDelete(null)
        }}
        onCancel={() => setAttachmentToDelete(null)}
        confirmLabel={t('common.delete')}
        danger
      />
    </div>
  )
}
