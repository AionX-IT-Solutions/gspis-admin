import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Eye, Plus, Trash2, UserCheck } from 'lucide-react'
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
import type { AssociateMemberRegistration } from '../types/associateMemberRegistration.types'
import { useAssociateMemberRegistrations } from '../hooks/useAssociateMemberRegistrations'
import { useAssociateMemberRegistrationStore } from '../store/associateMemberRegistration.store'

// The Associate Member fee is filed per school year, but the Council treats the membership
// itself as valid for 1 year from whichever Registration was last filed — same reasoning as
// OAVF/Career Woman (features/oavf/pages/OavfRegistrations.tsx).
const ASSOCIATE_MEMBER_VALIDITY_YEARS = 1

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// One list, no tabs, same Eye-to-view/Trash-to-delete action set as Honorary Member's own
// HonoraryMembers.tsx — recording, reprinting, and deleting a payment all live on the Payments
// page now, and an applicant's profile is edited on the registration page itself (see
// AssociateMemberRegistrationForm.tsx/useAssociateMemberRegistrationForm.ts).
export function AssociateMembers() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()

  // Drill-down from the Membership Status Report — ?district=X narrows this list (an applicant's
  // district lives on their linked AssociateMember) without touching its own free-text search.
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
  } = useAssociateMemberRegistrations()
  const hydrateRegistrations = useAssociateMemberRegistrationStore((s) => s.hydrate)
  const allRegistrations = useAssociateMemberRegistrationStore((s) => s.registrations)

  const displayedRegistrations = useMemo(
    () =>
      districtParam
        ? registrations.filter(
            (r) => memberById.get(r.associateMemberId)?.district === districtParam
          )
        : registrations,
    [registrations, memberById, districtParam]
  )

  const columns: Column<AssociateMemberRegistration>[] = [
    {
      key: 'amfNumber',
      header: t('associateMember.table.amfNumber'),
      render: (r) => r.amfNumber || '—'
    },
    {
      key: 'name',
      header: t('associateMember.registration.table.name'),
      render: (r) => {
        const m = memberById.get(r.associateMemberId)
        return m ? `${m.lastName}, ${m.firstName}` : '—'
      }
    },
    {
      key: 'district',
      header: t('associateMember.table.district'),
      render: (r) => memberById.get(r.associateMemberId)?.district || '—'
    },
    { key: 'schoolYear', header: t('associateMember.registration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('associateMember.registration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'membershipStatus',
      header: t('associateMember.table.membershipStatus'),
      render: (r) => {
        const latest = latestByDateApplied(
          allRegistrations.filter((reg) => reg.associateMemberId === r.associateMemberId)
        )
        if (!latest)
          return <Badge variant="outline">{t('associateMember.table.noRegistration')}</Badge>
        return isMembershipExpired(latest.dateApplied, ASSOCIATE_MEMBER_VALIDITY_YEARS) ? (
          <Badge variant="danger">{t('associateMember.table.expired')}</Badge>
        ) : (
          <Badge variant="success">{t('associateMember.table.active')}</Badge>
        )
      }
    },
    {
      key: 'arNumber',
      header: t('associateMember.table.paymentStatus'),
      render: (r) =>
        r.arNumber ? (
          <Badge variant="success">{t('associateMember.table.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('associateMember.table.unpaid')}</Badge>
        )
    },
    {
      key: 'membershipFeeTotal',
      header: t('associateMember.payment.table.amount'),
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
      key="associate-members"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('associateMember.title')}
        subtitle={t('associateMember.registration.subtitle')}
        icon={<UserCheck size={18} />}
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
                {t('associateMember.registration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('associateMember.registration.searchPlaceholder')}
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
          emptyMessage={t('associateMember.registration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('associateMember.registration.confirmDelete.title')}
        message={t('associateMember.registration.confirmDelete.message', {
          name: deleteTarget
            ? (memberById.get(deleteTarget.associateMemberId)?.lastName ?? '')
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
