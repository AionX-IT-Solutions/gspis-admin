import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useCouncilBoardRegistrationStore } from '../store/councilBoardRegistration.store'
import type { CouncilBoardRegistration } from '../types/councilBoardRegistration.types'

export function useCouncilBoardRegistrations() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const loading = useSkeletonLoading()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:councilBoardRegistration')
  const registrations = useCouncilBoardRegistrationStore((s) => s.registrations)
  const deleteRegistration = useCouncilBoardRegistrationStore((s) => s.deleteRegistration)

  const [deleteTarget, setDeleteTarget] = useState<CouncilBoardRegistration | null>(null)
  const [search, setSearch] = useState('')

  const filteredRegistrations = useMemo(() => {
    const q = search.trim().toLowerCase()
    const sorted = [...registrations].sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))
    if (!q) return sorted
    return sorted.filter(
      (r) => r.schoolYear.toLowerCase().includes(q) || (r.controlNo ?? '').toLowerCase().includes(q)
    )
  }, [registrations, search])

  function startNewRegistration() {
    navigate('/council-board-registration/new')
  }
  function openRegistration(registration: CouncilBoardRegistration) {
    navigate(`/council-board-registration/${registration.id}`)
  }

  function handleConfirmDelete() {
    if (!deleteTarget || !canManage) return
    deleteRegistration(deleteTarget.id)
    toast.success(t('councilBoardRegistration.toast.deleted'))
    setDeleteTarget(null)
  }

  return {
    loading,
    canManage,
    registrations: filteredRegistrations,
    search,
    setSearch,
    startNewRegistration,
    openRegistration,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete
  }
}
