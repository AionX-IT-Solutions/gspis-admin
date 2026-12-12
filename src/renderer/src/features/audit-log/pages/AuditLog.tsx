import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ClipboardList } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import {
  DataTable,
  useColumnVisibility,
  ColumnsButton,
  type Column
} from '@/shared/components/ui/DataTable'
import { TableToolbar } from '@/shared/components/ui/TableToolbar'
import { RefreshButton } from '@/shared/components/ui/RefreshButton'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { useAuditLogStore, type AuditLogEntry } from '@/app/store/auditLog.store'
import { formatDate } from '@/shared/lib/utils'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

export function AuditLog() {
  const { t } = useTranslation()
  const loading = useSkeletonLoading()
  const entries = useAuditLogStore((s) => s.entries)
  const hydrate = useAuditLogStore((s) => s.hydrate)
  const [search, setSearch] = useState('')

  useEffect(() => {
    hydrate()
  }, [hydrate])

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return entries
    return entries.filter(
      (e) =>
        e.actorName.toLowerCase().includes(q) ||
        e.summary.toLowerCase().includes(q) ||
        e.action.toLowerCase().includes(q) ||
        e.entityType.toLowerCase().includes(q)
    )
  }, [entries, search])

  const columns: Column<AuditLogEntry>[] = [
    {
      key: 'createdAt',
      header: t('auditLog.table.when'),
      render: (r) =>
        `${formatDate(r.createdAt)} ${new Date(r.createdAt).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' })}`
    },
    { key: 'actorName', header: t('auditLog.table.actor') },
    {
      key: 'entityType',
      header: t('auditLog.table.entity'),
      render: (r) => (
        <span style={{ textTransform: 'capitalize' }}>
          {r.entityType.replace('iccg', 'CGS').replace('_', ' ')}
        </span>
      )
    },
    {
      key: 'action',
      header: t('auditLog.table.action'),
      render: (r) => (
        <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11 }}>
          {r.action.replace('iccg', 'cgs')}
        </span>
      )
    },
    { key: 'summary', header: t('auditLog.table.summary') }
  ]

  const { hiddenColumns, toggleColumn } = useColumnVisibility(columns)

  return (
    <motion.div
      key="audit-log"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('auditLog.title')}
        subtitle={t('auditLog.subtitle', { count: entries.length })}
        icon={<ClipboardList size={18} />}
        actions={<RefreshButton onRefresh={() => hydrate(true)} />}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('auditLog.searchPlaceholder')}
        count={filteredEntries.length}
        columnsSlot={
          <ColumnsButton columns={columns} hiddenColumns={hiddenColumns} onToggle={toggleColumn} />
        }
      />

      <Card padding="0px">
        <DataTable
          columns={columns}
          data={filteredEntries}
          hiddenColumns={hiddenColumns}
          loading={loading}
          emptyMessage={t('auditLog.emptyMessage')}
        />
      </Card>
    </motion.div>
  )
}
