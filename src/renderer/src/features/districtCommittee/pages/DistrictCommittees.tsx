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
import { useDistrictCommitteeRegistrations } from '../hooks/useDistrictCommitteeRegistrations'
import { useDistrictCommitteeRegistrationStore } from '../store/districtCommitteeRegistration.store'
import { useDistrictCommitteeStore } from '../store/districtCommittee.store'
import type { DistrictCommitteeRegistration } from '../types/districtCommitteeRegistration.types'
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
// form itself (see useDistrictCommitteeRegistrationForm.ts) — this page is registrations-only
// now, same as Troops' own page.
export function DistrictCommittees() {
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
  } = useDistrictCommitteeRegistrations()
  const hydrateRegistrations = useDistrictCommitteeRegistrationStore((s) => s.hydrate)
  const displayedRegistrations = useMemo(() => {
    if (!districtParam) return filteredRegistrations
    return filteredRegistrations.filter(
      (r) => committeeById.get(r.districtCommitteeId)?.district === districtParam
    )
  }, [filteredRegistrations, committeeById, districtParam])
  const members = useDistrictCommitteeStore((s) => s.members)
  const allRegistrations = useDistrictCommitteeRegistrationStore((s) => s.registrations)

  const columns: Column<DistrictCommitteeRegistration>[] = [
    {
      key: 'name',
      header: t('districtCommitteeRegistration.table.committeeName'),
      render: (r) => committeeById.get(r.districtCommitteeId)?.name ?? '—'
    },
    { key: 'schoolYear', header: t('districtCommitteeRegistration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('districtCommitteeRegistration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'registrationStatus',
      header: t('districtCommitteeRegistration.table.registrationStatus'),
      render: (r) => (
        <Badge variant={r.registrationStatus === 'new' ? 'primary' : 'outline'}>
          {r.registrationStatus === 'new'
            ? t('districtCommitteeRegistration.form.statusNew')
            : t('districtCommitteeRegistration.form.statusReRegistered')}
        </Badge>
      )
    },
    {
      key: 'payment',
      header: t('districtCommitteeRegistration.payment.table.status'),
      render: (r) =>
        hasRecordedMembershipPayment(r, allRegistrations, members) ? (
          <Badge variant="success">{t('common.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('common.unpaid')}</Badge>
        )
    },
    actionsColumn<DistrictCommitteeRegistration>(
      (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/district-committee-registration/${r.id}`)}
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
      key="district-committee"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('districtCommittee.title')}
        subtitle={t('districtCommitteeRegistration.subtitle')}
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
                {t('districtCommitteeRegistration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('districtCommitteeRegistration.searchPlaceholder')}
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
          emptyMessage={t('districtCommitteeRegistration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('districtCommitteeRegistration.confirmDelete.title')}
        message={t('districtCommitteeRegistration.confirmDelete.message', {
          name: deleteTarget
            ? (committeeById.get(deleteTarget.districtCommitteeId)?.name ?? '')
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
