import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Briefcase, Eye, Plus, Trash2 } from 'lucide-react'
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
import type { OavfRegistration } from '../types/oavf.types'
import { useOavfRegistrations } from '../hooks/useOavfRegistrations'
import { useOavfStore } from '../store/oavf.store'

// The paper form's own membership fee is a one-time-per-year filing, but the Council treats
// the membership itself as valid for a full year from whichever Registration was last filed
// — same reasoning as Associate Member (features/associateMember/pages/AssociateMembers.tsx).
const OAVF_VALIDITY_YEARS = 1

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] }
  },
  exit: { opacity: 0, y: -10, transition: { duration: 0.2 } }
}

// One list, no tabs, same Eye-to-view/Trash-to-delete action set every other ported module's
// own list uses (Troops/District Committee/Barangay Committee/Trefoil Guild) — Record
// Payment/Reprint/Council Share Receipt all moved onto OavfRegistrationForm.tsx itself, since
// that page already shows this one registration's every other field. No separate Members tab
// either — see OavfRegistrationForm.tsx/useOavfRegistrationForm.ts for where profile editing
// moved to.
export function OavfRegistrations() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()

  // Drill-down from the Membership Status Report — ?district=X narrows this list (an
  // applicant's district lives on their linked OavfMember) without touching its own free-text
  // search.
  const districtParam = searchParams.get('district')
  function clearDistrictFilter() {
    setSearchParams({})
  }

  const {
    loading: regLoading,
    canManage: canManageReg,
    registrations,
    memberById,
    search: regSearch,
    setSearch: setRegSearch,
    startNewRegistration,
    openRegistration,
    deleteTarget: regDeleteTarget,
    setDeleteTarget: setRegDeleteTarget,
    handleConfirmDelete: handleConfirmDeleteRegistration
  } = useOavfRegistrations()
  const hydrateRegistrations = useOavfStore((s) => s.hydrate)
  const allRegistrations = useOavfStore((s) => s.registrations)

  const displayedRegistrations = useMemo(
    () =>
      districtParam
        ? registrations.filter((r) => memberById.get(r.oavfMemberId)?.district === districtParam)
        : registrations,
    [registrations, memberById, districtParam]
  )

  const registrationColumns: Column<OavfRegistration>[] = [
    {
      key: 'name',
      header: t('oavf.registration.table.name'),
      render: (r) => {
        const m = memberById.get(r.oavfMemberId)
        return m ? `${m.lastName}, ${m.firstName}` : '—'
      }
    },
    {
      key: 'district',
      header: t('oavf.table.district'),
      render: (r) => memberById.get(r.oavfMemberId)?.district || '—'
    },
    { key: 'schoolYear', header: t('oavf.registration.table.schoolYear') },
    {
      key: 'dateApplied',
      header: t('oavf.registration.table.dateApplied'),
      render: (r) => (r.dateApplied ? formatDate(r.dateApplied) : '—')
    },
    {
      key: 'membershipStatus',
      header: t('oavf.table.membershipStatus'),
      render: (r) => {
        const latest = latestByDateApplied(
          allRegistrations.filter((reg) => reg.oavfMemberId === r.oavfMemberId)
        )
        if (!latest) return <Badge variant="outline">{t('oavf.table.noRegistration')}</Badge>
        return isMembershipExpired(latest.dateApplied, OAVF_VALIDITY_YEARS) ? (
          <Badge variant="danger">{t('oavf.table.expired')}</Badge>
        ) : (
          <Badge variant="success">{t('oavf.table.active')}</Badge>
        )
      }
    },
    {
      key: 'arNumber',
      header: t('oavf.table.paymentStatus'),
      render: (r) =>
        r.arNumber ? (
          <Badge variant="success">{t('oavf.table.paid')}</Badge>
        ) : (
          <Badge variant="outline">{t('oavf.table.unpaid')}</Badge>
        )
    },
    {
      key: 'membershipFeeTotal',
      header: t('oavf.payment.table.amount'),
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
      )
    }
  ]
  const { hiddenColumns: hiddenRegColumns, toggleColumn: toggleRegColumn } =
    useColumnVisibility(registrationColumns)

  return (
    <motion.div
      key="oavf-registrations"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('oavf.title')}
        subtitle={t('oavf.registration.subtitle')}
        icon={<Briefcase size={18} />}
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
                {t('oavf.registration.addButton')}
              </Button>
            )}
          </>
        }
      />

      <TableToolbar
        search={regSearch}
        onSearchChange={setRegSearch}
        searchPlaceholder={t('oavf.registration.searchPlaceholder')}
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
          <DistrictFilterChip district={districtParam} onClear={clearDistrictFilter} />
        )}
      </TableToolbar>
      <Card padding="0px">
        <DataTable
          columns={registrationColumns}
          data={displayedRegistrations}
          hiddenColumns={hiddenRegColumns}
          loading={regLoading}
          emptyMessage={t('oavf.registration.empty')}
        />
      </Card>

      <ConfirmDialog
        open={!!regDeleteTarget}
        title={t('oavf.registration.confirmDelete.title')}
        message={t('oavf.registration.confirmDelete.message', {
          name: regDeleteTarget
            ? (memberById.get(regDeleteTarget.oavfMemberId)?.lastName ?? '')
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
