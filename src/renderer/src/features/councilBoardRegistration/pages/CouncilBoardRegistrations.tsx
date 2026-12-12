import { motion } from 'framer-motion'
import { ClipboardList, Eye, Plus, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { Badge } from '@/shared/components/ui/Badge'
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import {
  DataTable,
  useColumnVisibility,
  ColumnsButton,
  type Column
} from '@/shared/components/ui/DataTable'
import { TableToolbar } from '@/shared/components/ui/TableToolbar'
import { RefreshButton } from '@/shared/components/ui/RefreshButton'
import { actionsColumn } from '@/shared/lib/columnHelpers'
import { formatAmount, formatDate } from '@/shared/lib/utils'
import { useCouncilBoardRegistrations } from '../hooks/useCouncilBoardRegistrations'
import { useCouncilBoardRegistrationStore } from '../store/councilBoardRegistration.store'
import {
  allocationGrandTotal,
  type CouncilBoardRegistration,
  type CouncilBoardRegistrationPerson
} from '../types/councilBoardRegistration.types'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

const named = (rows: CouncilBoardRegistrationPerson[]) => rows.filter((r) => r.name.trim()).length

// Registrations-only list, same as District Committee's own page — the filing itself is edited
// on its paper-form page (CouncilBoardRegistrationForm.tsx), and recording/reprinting/deleting
// its payment lives on the Payments page.
export function CouncilBoardRegistrations() {
  const { t } = useTranslation()
  const {
    loading,
    canManage,
    registrations,
    search,
    setSearch,
    startNewRegistration,
    openRegistration,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete
  } = useCouncilBoardRegistrations()
  const hydrateRegistrations = useCouncilBoardRegistrationStore((s) => s.hydrate)

  const columns: Column<CouncilBoardRegistration>[] = [
    {
      key: 'controlNo',
      header: t('councilBoardRegistration.table.controlNo'),
      render: (r) => r.controlNo || '—'
    },
    { key: 'schoolYear', header: t('councilBoardRegistration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('councilBoardRegistration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'registrationStatus',
      header: t('councilBoardRegistration.table.registrationStatus'),
      // Unticked on the form → nothing to show.
      render: (r) =>
        r.registrationStatus ? (
          <Badge variant={r.registrationStatus === 'new' ? 'primary' : 'outline'}>
            {r.registrationStatus === 'new'
              ? t('councilBoardRegistration.status.new')
              : t('councilBoardRegistration.status.reRegistered')}
          </Badge>
        ) : (
          '—'
        )
    },
    {
      key: 'board',
      header: t('councilBoardRegistration.table.board'),
      align: 'right',
      render: (r) => named(r.board)
    },
    {
      key: 'staff',
      header: t('councilBoardRegistration.table.staff'),
      align: 'right',
      render: (r) => named(r.staff)
    },
    {
      key: 'arNumber',
      header: t('councilBoardRegistration.table.payment'),
      render: (r) =>
        r.arNumber ? (
          <Badge variant="success">{t('common.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('common.unpaid')}</Badge>
        )
    },
    {
      key: 'allocation',
      header: t('councilBoardRegistration.table.grandTotal'),
      align: 'right',
      render: (r) => `₱${formatAmount(allocationGrandTotal(r.allocation))}`
    },
    actionsColumn<CouncilBoardRegistration>(
      (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openRegistration(r)}
            title={canManage ? t('common.edit') : t('common.view')}
          >
            <Eye size={13} />
          </Button>
          {canManage && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDeleteTarget(r)}
              title={t('common.delete')}
            >
              <Trash2 size={13} />
            </Button>
          )}
        </div>
      ),
      t('common.actions')
    )
  ]
  const { hiddenColumns, toggleColumn } = useColumnVisibility(columns)

  return (
    <motion.div
      key="council-board-registrations"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('councilBoardRegistration.title')}
        subtitle={t('councilBoardRegistration.subtitle')}
        icon={<ClipboardList size={18} />}
        actions={
          <>
            <RefreshButton onRefresh={() => hydrateRegistrations(true)} />
            {canManage && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus size={13} />}
                onClick={startNewRegistration}
              >
                {t('councilBoardRegistration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('councilBoardRegistration.searchPlaceholder')}
        count={registrations.length}
        columnsSlot={
          <ColumnsButton columns={columns} hiddenColumns={hiddenColumns} onToggle={toggleColumn} />
        }
      />
      <Card padding="0px">
        <DataTable
          columns={columns}
          data={registrations}
          hiddenColumns={hiddenColumns}
          loading={loading}
          emptyMessage={t('councilBoardRegistration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('councilBoardRegistration.confirmDelete.title')}
        message={t('councilBoardRegistration.confirmDelete.message', {
          schoolYear: deleteTarget?.schoolYear ?? ''
        })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </motion.div>
  )
}
