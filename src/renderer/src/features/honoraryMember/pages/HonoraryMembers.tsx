import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Award, Eye, Plus, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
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
import { formatDate, formatAmount } from '@/shared/lib/utils'
import { isMembershipExpired, latestByDateApplied } from '@/shared/lib/membershipExpiry'
import type { HonoraryMemberRegistration } from '../types/honoraryMemberRegistration.types'
import { useHonoraryMemberRegistrations } from '../hooks/useHonoraryMemberRegistrations'
import { useHonoraryMemberRegistrationStore } from '../store/honoraryMemberRegistration.store'

// The Honorary Member fee is filed per school year, but the Council treats the membership
// itself as valid for a full 3 years from whichever Registration was last filed — same
// reasoning as OAVF/Career Woman (features/oavf/pages/OavfRegistrations.tsx), different span.
const HONORARY_MEMBER_VALIDITY_YEARS = 3

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// One list, no tabs, same Eye-to-view/Trash-to-delete action set as OAVF/Career Woman's own
// OavfRegistrations.tsx — recording, reprinting, and deleting a payment all live on the Payments
// page now, and an honoree's profile is edited on the registration page itself (see
// HonoraryMemberRegistrationForm.tsx/useHonoraryMemberRegistrationForm.ts).
export function HonoraryMembers() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()

  // Drill-down from the Membership Status Report — ?district=X narrows this list (an honoree's
  // district lives on their linked HonoraryMember) without touching its own free-text search.
  const districtParam = searchParams.get('district')
  function clearDistrictFilter() {
    setSearchParams({})
  }

  const {
    loading,
    canManage,
    registrations,
    memberById,
    search,
    setSearch,
    startNewRegistration,
    openRegistration,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete
  } = useHonoraryMemberRegistrations()
  const hydrateRegistrations = useHonoraryMemberRegistrationStore((s) => s.hydrate)
  const allRegistrations = useHonoraryMemberRegistrationStore((s) => s.registrations)

  const displayedRegistrations = useMemo(
    () =>
      districtParam
        ? registrations.filter(
            (r) => memberById.get(r.honoraryMemberId)?.district === districtParam
          )
        : registrations,
    [registrations, memberById, districtParam]
  )

  const columns: Column<HonoraryMemberRegistration>[] = [
    {
      key: 'name',
      header: t('honoraryMember.registration.table.name'),
      render: (r) => {
        const m = memberById.get(r.honoraryMemberId)
        return m ? `${m.lastName}, ${m.firstName}` : '—'
      }
    },
    {
      key: 'district',
      header: t('honoraryMember.table.district'),
      render: (r) => memberById.get(r.honoraryMemberId)?.district || '—'
    },
    { key: 'schoolYear', header: t('honoraryMember.registration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('honoraryMember.registration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'membershipStatus',
      header: t('honoraryMember.table.membershipStatus'),
      render: (r) => {
        const latest = latestByDateApplied(
          allRegistrations.filter((reg) => reg.honoraryMemberId === r.honoraryMemberId)
        )
        if (!latest)
          return <Badge variant="outline">{t('honoraryMember.table.noRegistration')}</Badge>
        return isMembershipExpired(latest.dateApplied, HONORARY_MEMBER_VALIDITY_YEARS) ? (
          <Badge variant="danger">{t('honoraryMember.table.expired')}</Badge>
        ) : (
          <Badge variant="success">{t('honoraryMember.table.active')}</Badge>
        )
      }
    },
    {
      key: 'arNumber',
      header: t('honoraryMember.table.paymentStatus'),
      render: (r) =>
        r.arNumber ? (
          <Badge variant="success">{t('honoraryMember.table.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('honoraryMember.table.unpaid')}</Badge>
        )
    },
    {
      key: 'membershipFeeTotal',
      header: t('honoraryMember.payment.table.amount'),
      align: 'right',
      render: (r) => `₱${formatAmount(r.membershipFeeTotal)}`
    },
    {
      key: 'id',
      header: t('common.actions'),
      sortable: false,
      align: 'right',
      render: (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openRegistration(r)}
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
      )
    }
  ]
  const { hiddenColumns, toggleColumn } = useColumnVisibility(columns)

  return (
    <motion.div
      key="honorary-members"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('honoraryMember.title')}
        subtitle={t('honoraryMember.registration.subtitle')}
        icon={<Award size={18} />}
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
                {t('honoraryMember.registration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('honoraryMember.registration.searchPlaceholder')}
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
          emptyMessage={t('honoraryMember.registration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('honoraryMember.registration.confirmDelete.title')}
        message={t('honoraryMember.registration.confirmDelete.message', {
          name: deleteTarget ? (memberById.get(deleteTarget.honoraryMemberId)?.lastName ?? '') : '',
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
