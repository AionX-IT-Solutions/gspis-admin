import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Landmark, Plus, Trash2, Eye } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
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
import { DistrictFilterChip } from '@/shared/components/ui/DistrictFilterChip'
import { RefreshButton } from '@/shared/components/ui/RefreshButton'
import { actionsColumn } from '@/shared/lib/columnHelpers'
import { formatDate } from '@/shared/lib/utils'
import { useBarangayCommitteeRegistrations } from '../hooks/useBarangayCommitteeRegistrations'
import { useBarangayCommitteeRegistrationStore } from '../store/barangayCommitteeRegistration.store'
import { useBarangayCommitteeStore } from '../store/barangayCommittee.store'
import type { BarangayCommitteeRegistration } from '../types/barangayCommitteeRegistration.types'
import { hasRecordedMembershipPayment } from '../lib/registrationPaymentStatus'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// Recording/editing/deleting/reprinting a payment all moved to the Payments module (see
// features/payments/pages/Payments.tsx), and committee info now lives on the registration
// form itself (see useBarangayCommitteeRegistrationForm.ts) — this page is registrations-only
// now, same as District Committee's and Troops' own pages.
export function BarangayCommittees() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  // Drill-down from the Membership Status Report — ?district=X narrows this list without
  // touching its own free-text search.
  const districtParam = searchParams.get('district')
  function clearDistrictFilter() {
    setSearchParams({})
  }

  const {
    loading,
    canManage,
    search,
    setSearch,
    filteredRegistrations,
    committeeById,
    startNewRegistration,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete
  } = useBarangayCommitteeRegistrations()
  const hydrateRegistrations = useBarangayCommitteeRegistrationStore((s) => s.hydrate)
  const displayedRegistrations = useMemo(() => {
    if (!districtParam) return filteredRegistrations
    return filteredRegistrations.filter(
      (r) => committeeById.get(r.barangayCommitteeId)?.district === districtParam
    )
  }, [filteredRegistrations, committeeById, districtParam])
  const members = useBarangayCommitteeStore((s) => s.members)
  const allRegistrations = useBarangayCommitteeRegistrationStore((s) => s.registrations)

  const columns: Column<BarangayCommitteeRegistration>[] = [
    {
      key: 'name',
      header: t('barangayCommitteeRegistration.table.committeeName'),
      render: (r) => committeeById.get(r.barangayCommitteeId)?.name ?? '—'
    },
    { key: 'schoolYear', header: t('barangayCommitteeRegistration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('barangayCommitteeRegistration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'registrationStatus',
      header: t('barangayCommitteeRegistration.table.registrationStatus'),
      render: (r) => (
        <Badge variant={r.registrationStatus === 'new' ? 'primary' : 'outline'}>
          {r.registrationStatus === 'new'
            ? t('barangayCommitteeRegistration.form.statusNew')
            : t('barangayCommitteeRegistration.form.statusReRegistered')}
        </Badge>
      )
    },
    {
      key: 'payment',
      header: t('barangayCommitteeRegistration.payment.table.status'),
      render: (r) =>
        hasRecordedMembershipPayment(r, allRegistrations, members) ? (
          <Badge variant="success">{t('common.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('common.unpaid')}</Badge>
        )
    },
    actionsColumn<BarangayCommitteeRegistration>(
      (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/barangay-committee-registration/${r.id}`)}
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
      key="barangay-committee"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('barangayCommittee.title')}
        subtitle={t('barangayCommitteeRegistration.subtitle')}
        icon={<Landmark size={18} />}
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
                {t('barangayCommitteeRegistration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('barangayCommitteeRegistration.searchPlaceholder')}
        count={displayedRegistrations.length}
        columnsSlot={
          <ColumnsButton columns={columns} hiddenColumns={hiddenColumns} onToggle={toggleColumn} />
        }
      >
        {districtParam && (
          <DistrictFilterChip district={districtParam} onClear={clearDistrictFilter} />
        )}
      </TableToolbar>
      <Card padding="0px">
        <DataTable
          columns={columns}
          data={displayedRegistrations}
          hiddenColumns={hiddenColumns}
          loading={loading}
          emptyMessage={t('barangayCommitteeRegistration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('barangayCommitteeRegistration.confirmDelete.title')}
        message={t('barangayCommitteeRegistration.confirmDelete.message', {
          name: deleteTarget
            ? (committeeById.get(deleteTarget.barangayCommitteeId)?.name ?? '')
            : '',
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
