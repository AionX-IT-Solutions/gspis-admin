import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useDistrictCommitteeStore } from '../store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '../store/districtCommitteeRegistration.store'
import type { DistrictCommitteeRegistration } from '../types/districtCommitteeRegistration.types'

export function useDistrictCommitteeRegistrations() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const loading = useSkeletonLoading()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:districtCommittee')
  const registrations = useDistrictCommitteeRegistrationStore((s) => s.registrations)
  const deleteRegistration = useDistrictCommitteeRegistrationStore((s) => s.deleteRegistration)
  const committees = useDistrictCommitteeStore((s) => s.committees)

  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<DistrictCommitteeRegistration | null>(null)

  const committeeById = useMemo(() => new Map(committees.map((c) => [c.id, c])), [committees])

  const filteredRegistrations = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return registrations
    return registrations.filter((reg) => {
      const committee = committeeById.get(reg.districtCommitteeId)
      return (
        (committee?.name ?? '').toLowerCase().includes(q) ||
        reg.schoolYear.toLowerCase().includes(q)
      )
    })
  }, [registrations, search, committeeById])

  // No picker step anymore — there's no standalone Committees list to pick an existing
  // District Committee from. The form itself is where a committee name gets typed/matched or
  // created (see useDistrictCommitteeRegistrationForm.ts).
  function startNewRegistration() {
    navigate('/district-committee-registration/new')
  }

  function handleConfirmDelete() {
    if (!deleteTarget || !canManage) return
    deleteRegistration(deleteTarget.id)
    toast.success(t('districtCommitteeRegistration.toast.deleted'))
    setDeleteTarget(null)
  }

  return {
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
  }
}
