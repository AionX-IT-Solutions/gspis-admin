import { motion } from 'framer-motion'
import { useMemo } from 'react'
import { IdCard, Plus, Trash2, Eye } from 'lucide-react'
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
import { RefreshButton } from '@/shared/components/ui/RefreshButton'
import { DistrictFilterChip } from '@/shared/components/ui/DistrictFilterChip'
import { actionsColumn } from '@/shared/lib/columnHelpers'
import { formatDate, formatAmount } from '@/shared/lib/utils'
import { useIccgRegistrationStore } from '../store/iccgRegistration.store'
import { useIccgMemberStore } from '../store/iccgMember.store'
import { TroopPickerModal } from '@/features/troopRegistration/components/TroopPickerModal'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import type { IccgRegistration } from '../types/iccgRegistration.types'
import { useIccgRegistrations } from '../hooks/useIccgRegistrations'
import { findRecordedIccgPayment } from '../lib/registrationPaymentStatus'

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// A single registrations list, same shape as Troops/Barangay Committee/District Committee/
// Trefoil Guild's own list pages now — no separate cross-troop "Members" tab. The persistent
// IccgMember roster this still reads from (for the Paid/Unpaid badge below) is managed entirely
// through the registration form itself: typing a girl/adult row that doesn't already match the
// troop's roster creates it there, same "the form IS the lookup" pattern DC's own
// committeeName field uses (see useIccgRegistrationForm.ts's handleSave). Recording/editing/
// deleting/reprinting a payment lives in the Payments module (see
// features/payments/pages/Payments.tsx).
export function IccgRegistrations() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  // Drill-down from the Membership Status Report — ?district=X narrows this list without
  // touching its own free-text search, same pattern as every other registration list page.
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
    troopById,
    showTroopPicker,
    setShowTroopPicker,
    openTroopPicker,
    startRegistrationForTroop,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete
  } = useIccgRegistrations()
  const troops = useTroopsStore((s) => s.troops)
  const hydrate = useIccgRegistrationStore((s) => s.hydrate)
  const allRegistrations = useIccgRegistrationStore((s) => s.registrations)
  const displayedRegistrations = useMemo(() => {
    if (!districtParam) return filteredRegistrations
    return filteredRegistrations.filter((r) => troopById.get(r.troopId)?.district === districtParam)
  }, [filteredRegistrations, troopById, districtParam])

  // Read directly (not hydrated here) — useFirestoreSync.ts already hydrates this store
  // app-wide; this page only needs its current value for the Paid/Unpaid badge below.
  const members = useIccgMemberStore((s) => s.members)

  const columns: Column<IccgRegistration>[] = [
    { key: 'school', header: t('iccgRegistration.table.school') },
    {
      key: 'troopNumber',
      header: t('iccgRegistration.table.troopNumber'),
      render: (r) => troopById.get(r.troopId)?.troopNumber ?? '—'
    },
    { key: 'schoolYear', header: t('iccgRegistration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('iccgRegistration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    { key: 'girls', header: t('iccgRegistration.table.girls'), render: (r) => r.girls.length },
    { key: 'adults', header: t('iccgRegistration.table.adults'), render: (r) => r.adults.length },
    {
      key: 'total',
      header: t('iccgRegistration.table.total'),
      render: (r) => `₱${formatAmount(r.fee.total)}`
    },
    {
      key: 'receipt',
      header: t('iccgRegistration.regPayment.table.status'),
      // Purely a read-only reflection of the Payments module's own ledger (see
      // findRecordedIccgPayment) — recording payment only ever happens there now.
      render: (r) =>
        findRecordedIccgPayment(r, allRegistrations, members) ? (
          <Badge variant="success">{t('common.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('common.unpaid')}</Badge>
        )
    },
    actionsColumn<IccgRegistration>(
      (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => navigate(`/iccg-registration/${r.id}`)}
            title={t('common.view')}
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
      key="iccg-registrations"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('iccgRegistration.title')}
        subtitle={t('iccgRegistration.subtitle')}
        icon={<IdCard size={18} />}
        actions={
          <>
            <RefreshButton onRefresh={() => hydrate(true)} />
            {canManage && (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus size={13} />}
                onClick={openTroopPicker}
              >
                {t('iccgRegistration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('iccgRegistration.searchPlaceholder')}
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
          emptyMessage={t('iccgRegistration.empty')}
        />
      </Card>

      <TroopPickerModal
        open={showTroopPicker}
        onOpenChange={setShowTroopPicker}
        troops={troops}
        onPick={startRegistrationForTroop}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('iccgRegistration.confirmDelete.title')}
        message={t('iccgRegistration.confirmDelete.message', {
          school: deleteTarget?.school ?? '',
          schoolYear: deleteTarget?.schoolYear ?? ''
        })}
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </motion.div>
  )
}
