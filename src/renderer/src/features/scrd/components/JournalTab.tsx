import { useMemo, useState } from 'react'
import type { jsPDF } from 'jspdf'
import { Card } from '@/shared/components/ui/Card'
import { FieldInput } from '@/shared/components/ui/FormField'
import {
  DataTable,
  useColumnVisibility,
  ColumnsButton,
  type Column
} from '@/shared/components/ui/DataTable'
import { TableToolbar } from '@/shared/components/ui/TableToolbar'
import { ExportMenu } from '@/shared/components/ui/ExportMenu'
import { DocumentPreviewModal } from '@/shared/components/ui/DocumentPreviewModal'
import { formatCurrency, formatDate } from '@/shared/lib/utils'
import { useToast } from '@/app/hooks/useToast'
import { useDocumentPreview } from '@/shared/hooks/useDocumentPreview'
import { useTranslation } from 'react-i18next'
import type { JournalDisplayRow } from '../hooks/useScrdComputations'

// On this journal specifically, the council-share-gated individual membership fees (OAVF/
// Honorary Member/Associate Member) display as the same bare "Membership"; PARTICULARS (which
// applicant) still tells them apart. The Troop Registration's council share is its own
// 'Council Support Fund' category and shows as that. Display-only: the stored
// category these rows actually carry stays its own distinct value — Council Budget's Source
// rules, Daily Collections' Mem. Reg. folding, and this table's own sourceModule-scoped grouping
// below all still key off it. SCRD Summary intentionally shows the OPPOSITE, more specific
// "Membership — X" labels for these same categories (see useScrdComputations.ts's own
// RECEIPT_CATEGORY_LABELS) — the two pages deliberately diverge.
const JOURNAL_MEMBERSHIP_CATEGORIES = [
  'OAVF/Career Woman Membership Fee',
  'Honorary Member Fee',
  'Associate Member Fee'
]
function journalCategoryLabel(category: string): string {
  return JOURNAL_MEMBERSHIP_CATEGORIES.includes(category) ? 'Membership' : category
}

interface JournalTabProps {
  rows: JournalDisplayRow[]
  loading: boolean
  emptyMessage: string
  onView: (rows: JournalDisplayRow[], monthLabel: string) => Promise<jsPDF>
  onExportExcel: (rows: JournalDisplayRow[], monthLabel: string) => void
  onExportPdf: (rows: JournalDisplayRow[], monthLabel: string) => void
  onExportWord: (rows: JournalDisplayRow[], monthLabel: string) => void
  monthLabel: string
  dateFrom: string
  dateTo: string
  onDateFromChange: (value: string) => void
  onDateToChange: (value: string) => void
  toastKeys: { excel: string; pdf: string; word: string }
}

export function JournalTab({
  rows,
  loading,
  emptyMessage,
  onView,
  onExportExcel,
  onExportPdf,
  onExportWord,
  monthLabel,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  toastKeys
}: JournalTabProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const preview = useDocumentPreview()
  const [search, setSearch] = useState('')

  // Display-only grouping: rows sharing the same non-empty reference number ARE THE SAME
  // physical receipt (e.g. a Service Invoice covering both Troop Fee and Thinking Day Fund in
  // one remittance) — "isang resibo, isang entry" (one receipt, one journal line), same as the
  // Council's real books. This is deliberately scoped to just the Journal table/export, not the
  // underlying `rows` — SCRD Summary's and Council Budget's per-category totals still need
  // Troop Fees and Thinking Day Fund counted separately, so useScrdComputations.ts's own
  // receiptRows (which those read from) stay ungrouped.
  //
  // Reference numbers are staff-typed per module, not system-enforced-unique across the whole
  // app — two genuinely unrelated rows (say, an Honorary Member fee and a Troop's own Membership
  // remittance) can coincidentally share the same typed number. Keying on `sourceModule` too
  // scopes the merge to rows that could plausibly BE one real receipt (same row-building branch
  // in useScrdComputations.ts/registrationCashReceipts.ts) without losing the legitimate
  // same-module, same-reference merges this grouping exists for.
  const groupedRows = useMemo(() => {
    // A Map preserves insertion order, so iterating groups.values() below naturally keeps
    // first-seen order without needing a separate index.
    const groups = new Map<string, JournalDisplayRow>()
    for (const r of rows) {
      const category = journalCategoryLabel(r.category)
      // No reference number to group by — every un-referenced row stands on its own, keyed by
      // its own id so it never collides with another un-referenced row.
      const key = r.reference ? `${r.reference}::${r.sourceModule ?? ''}` : r.id
      const existing = groups.get(key)
      if (existing) {
        existing.amount += r.amount
        // Keeps each fee's own share of the merged line so the exported report still puts
        // Troop Fees and Thinking Day Fund (etc.) under their own separate columns — see
        // JournalRow.categoryAmounts. The on-screen Category cell stays the combined label.
        const split = existing.categoryAmounts ?? {}
        split[category] = (split[category] ?? 0) + r.amount
        existing.categoryAmounts = split
        if (!existing.category.split(', ').includes(category)) {
          existing.category = `${existing.category}, ${category}`
        }
      } else {
        groups.set(key, { ...r, category, categoryAmounts: { [category]: r.amount } })
      }
    }
    return [...groups.values()]
  }, [rows])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return groupedRows
    return groupedRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.particulars.toLowerCase().includes(q) ||
        (r.reference?.toLowerCase().includes(q) ?? false) ||
        r.category.toLowerCase().includes(q)
    )
  }, [groupedRows, search])

  const journalColumns: Column<JournalDisplayRow>[] = [
    { key: 'date', header: t('scrd.columns.date'), render: (r) => formatDate(r.date) },
    { key: 'name', header: t('scrd.columns.payorPayee') },
    { key: 'particulars', header: t('scrd.columns.particulars') },
    { key: 'reference', header: t('scrd.columns.reference'), render: (r) => r.reference ?? '—' },
    { key: 'category', header: t('scrd.columns.category') },
    {
      key: 'receiptType',
      header: t('scrd.columns.receiptType'),
      render: (r) => r.receiptType ?? '—'
    },
    { key: 'bankAccount', header: t('scrd.columns.bankAccount') },
    {
      key: 'amount',
      header: t('scrd.columns.amount'),
      align: 'right',
      render: (r) => formatCurrency(r.amount)
    }
  ]

  const { hiddenColumns, toggleColumn } = useColumnVisibility(journalColumns)

  return (
    <>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'end',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 10
        }}
      >
        <div style={{ display: 'flex', alignItems: 'end', gap: 8 }}>
          <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
            From
            <FieldInput
              aria-label="From date"
              type="date"
              value={dateFrom}
              max={dateTo}
              onChange={(event) => onDateFromChange(event.target.value)}
              style={{ width: 150 }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
            To
            <FieldInput
              aria-label="To date"
              type="date"
              value={dateTo}
              min={dateFrom}
              onChange={(event) => onDateToChange(event.target.value)}
              style={{ width: 150 }}
            />
          </label>
        </div>
        <ExportMenu
          label={t('scrd.exportJournalLabel')}
          onView={async () => preview.openPreview(await onView(groupedRows, monthLabel))}
          onExportExcel={() => {
            onExportExcel(groupedRows, monthLabel)
            toast.success(t(toastKeys.excel))
          }}
          onExportPdf={() => {
            onExportPdf(groupedRows, monthLabel)
            toast.success(t(toastKeys.pdf))
          }}
          onExportWord={() => {
            onExportWord(groupedRows, monthLabel)
            toast.success(t(toastKeys.word))
          }}
        />
      </div>
      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('scrd.journalSearchPlaceholder')}
        count={filteredRows.length}
        columnsSlot={
          <ColumnsButton
            columns={journalColumns}
            hiddenColumns={hiddenColumns}
            onToggle={toggleColumn}
          />
        }
      />
      <Card padding="0px">
        <DataTable
          columns={journalColumns}
          data={filteredRows}
          hiddenColumns={hiddenColumns}
          loading={loading}
          emptyMessage={emptyMessage}
        />
      </Card>

      <DocumentPreviewModal
        open={preview.open}
        onClose={preview.closePreview}
        url={preview.url}
        title={t('scrd.exportJournalLabel')}
        onDownloadExcel={() => {
          onExportExcel(groupedRows, monthLabel)
          toast.success(t(toastKeys.excel))
        }}
        onDownloadPdf={() => {
          onExportPdf(groupedRows, monthLabel)
          toast.success(t(toastKeys.pdf))
        }}
        onDownloadWord={() => {
          onExportWord(groupedRows, monthLabel)
          toast.success(t(toastKeys.word))
        }}
      />
    </>
  )
}
