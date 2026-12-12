import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Tent, Plus, Trash2, Eye } from 'lucide-react'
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
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { useTroopRegistrations } from '@/features/troopRegistration/hooks/useTroopRegistrations'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import type { TroopRegistration } from '@/features/troopRegistration/types/troopRegistration.types'
import { findRecordedMembershipPayment } from '@/features/troopRegistration/lib/registrationPaymentStatus'
import { useTroopsStore } from '../store/troops.store'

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
// features/payments/pages/Payments.tsx) — this page is registrations-only now, same as
// Barangay/District Committee, Trefoil Guild, and ICCG's own pages.
export function Troops() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const loading = useSkeletonLoading()

  // Drill-down from the Membership Status Report — ?district=X[&ageLevel=Twinkler] narrows
  // the Registrations tab without touching its own free-text search.
  const districtParam = searchParams.get('district')
  const ageLevelParam = searchParams.get('ageLevel')
  function clearDistrictFilter() {
    setSearchParams({})
  }

  const {
    canManage: canManageReg,
    search: regSearch,
    setSearch: setRegSearch,
    filteredRegistrations,
    troopById,
    startNewRegistration,
    deleteTarget: regDeleteTarget,
    setDeleteTarget: setRegDeleteTarget,
    handleConfirmDelete: handleConfirmDeleteRegistration
  } = useTroopRegistrations()
  const hydrateRegistrations = useTroopRegistrationStore((s) => s.hydrate)
  const allRegistrations = useTroopRegistrationStore((s) => s.registrations)
  const displayedRegistrations = useMemo(() => {
    if (!districtParam) return filteredRegistrations
    return filteredRegistrations.filter((r) => {
      if (troopById.get(r.troopId)?.district !== districtParam) return false
      if (ageLevelParam && r.ageLevel !== ageLevelParam) return false
      return true
    })
  }, [filteredRegistrations, troopById, districtParam, ageLevelParam])
  const allTroops = useTroopsStore((s) => s.troops)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)

  const registrationColumns: Column<TroopRegistration>[] = [
    {
      key: 'troopNumber',
      header: t('troopRegistration.table.troopNumber'),
      render: (r) => troopById.get(r.troopId)?.troopNumber ?? '—'
    },
    {
      key: 'troopName',
      header: t('troopRegistration.table.troopName'),
      render: (r) => troopById.get(r.troopId)?.troopName ?? '—'
    },
    { key: 'schoolYear', header: t('troopRegistration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('troopRegistration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'troopStatus',
      header: t('troopRegistration.table.troopStatus'),
      render: (r) => (
        <Badge variant={r.troopStatus === 'new' ? 'primary' : 'outline'}>
          {r.troopStatus === 'new'
            ? t('troopRegistration.form.statusNew')
            : t('troopRegistration.form.statusReRegistered')}
        </Badge>
      )
    },
    {
      key: 'troopNo',
      header: t('troopRegistration.table.troopNo'),
      render: (r) => r.troopNo || '—'
    },
    {
      key: 'receipt',
      header: t('troopRegistration.payment.table.status'),
      // Purely a read-only reflection of the Payments module's own ledger (see
      // findRecordedMembershipPayment) — recording payment only ever happens there now.
      render: (r) =>
        findRecordedMembershipPayment(r, allRegistrations, scoutMembers, allTroops) ? (
          <Badge variant="success">{t('common.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('common.unpaid')}</Badge>
        )
    },
    actionsColumn<TroopRegistration>(
      (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/troop-registration/${r.id}`)}
            title={canManageReg ? t('common.edit') : t('common.view')}
          >
            <Eye size={13} />
          </Button>
          {canManageReg && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setRegDeleteTarget(r)}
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
  const { hiddenColumns: hiddenRegColumns, toggleColumn: toggleRegColumn } =
    useColumnVisibility(registrationColumns)

  return (
    <motion.div
      key="troops"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('troops.title')}
        subtitle={t('troopRegistration.subtitle')}
        icon={<Tent size={18} />}
        actions={
          <>
            <RefreshButton onRefresh={() => hydrateRegistrations(true)} />
            {canManageReg && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus size={13} />}
                onClick={startNewRegistration}
              >
                {t('troopRegistration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={regSearch}
        onSearchChange={setRegSearch}
        searchPlaceholder={t('troopRegistration.searchPlaceholder')}
        count={displayedRegistrations.length}
        columnsSlot={
          <ColumnsButton
            columns={registrationColumns}
            hiddenColumns={hiddenRegColumns}
            onToggle={toggleRegColumn}
          />
        }
      >
        {districtParam && (
          <DistrictFilterChip
            district={districtParam}
            extraLabel={ageLevelParam ?? undefined}
            onClear={clearDistrictFilter}
          />
        )}
      </TableToolbar>
      <Card padding="0px">
        <DataTable
          columns={registrationColumns}
          data={displayedRegistrations}
          hiddenColumns={hiddenRegColumns}
          loading={loading}
          emptyMessage={t('troopRegistration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!regDeleteTarget}
        title={t('troopRegistration.confirmDelete.title')}
        message={t('troopRegistration.confirmDelete.message', {
          troopNumber: regDeleteTarget
            ? (troopById.get(regDeleteTarget.troopId)?.troopNumber ?? '')
            : '',
          schoolYear: regDeleteTarget?.schoolYear ?? ''
        })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleConfirmDeleteRegistration}
        onCancel={() => setRegDeleteTarget(null)}
      />
    </motion.div>
  )
}
