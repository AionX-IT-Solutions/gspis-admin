import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useHonoraryMemberRegistrationStore } from '../store/honoraryMemberRegistration.store'
import { useHonoraryMemberStore } from '../store/honoraryMember.store'
import type { HonoraryMemberRegistration } from '../types/honoraryMemberRegistration.types'

export function useHonoraryMemberRegistrations() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const loading = useSkeletonLoading()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:honoraryMember')
  const registrations = useHonoraryMemberRegistrationStore((s) => s.registrations)
  const deleteRegistration = useHonoraryMemberRegistrationStore((s) => s.deleteRegistration)
  const members = useHonoraryMemberStore((s) => s.members)

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const [deleteTarget, setDeleteTarget] = useState<HonoraryMemberRegistration | null>(null)
  const [search, setSearch] = useState('')

  const filteredRegistrations = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return registrations
    return registrations.filter((r) => {
      const member = memberById.get(r.honoraryMemberId)
      return (
        (member ? `${member.lastName} ${member.firstName}` : '').toLowerCase().includes(q) ||
        r.schoolYear.toLowerCase().includes(q)
      )
    })
  }, [registrations, search, memberById])

  // No standalone Members list to pick an existing honoree from any more — a new registration's
  // own Last Name/First Name field IS the lookup (match or create), same as OAVF/Career Woman's
  // own useOavfRegistrations.ts.
  function startNewRegistration() {
    navigate('/honorary-member-registration/new')
  }
  function openRegistration(registration: HonoraryMemberRegistration) {
    navigate(`/honorary-member-registration/${registration.id}`)
  }

  function handleConfirmDelete() {
    if (!deleteTarget || !canManage) return
    deleteRegistration(deleteTarget.id)
    toast.success(t('honoraryMember.registration.toast.deleted'))
    setDeleteTarget(null)
  }

  return {
    loading,
    canManage,
    registrations: filteredRegistrations,
    memberById,
    search,
    setSearch,
    startNewRegistration,
    openRegistration,
    deleteTarget,
    setDeleteTarget,
    handleConfirmDelete
  }
}
