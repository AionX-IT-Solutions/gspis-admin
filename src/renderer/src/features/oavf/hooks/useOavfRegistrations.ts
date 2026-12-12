import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useSkeletonLoading } from '@/shared/hooks/useSkeletonLoading'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOavfStore } from '../store/oavf.store'
import { useOavfMemberStore } from '../store/oavfMember.store'
import type { OavfRegistration } from '../types/oavf.types'

export function useOavfRegistrations() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const loading = useSkeletonLoading()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:oavf')
  const registrations = useOavfStore((s) => s.registrations)
  const deleteRegistration = useOavfStore((s) => s.deleteRegistration)
  const members = useOavfMemberStore((s) => s.members)

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const [deleteTarget, setDeleteTarget] = useState<OavfRegistration | null>(null)
  const [search, setSearch] = useState('')

  const filteredRegistrations = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return registrations
    return registrations.filter((r) => {
      const member = memberById.get(r.oavfMemberId)
      return (
        (member ? `${member.lastName} ${member.firstName}` : '').toLowerCase().includes(q) ||
        r.schoolYear.toLowerCase().includes(q)
      )
    })
  }, [registrations, search, memberById])

  // No standalone Members list to pick an existing applicant from any more — a new
  // registration's own Last Name/First Name field IS the lookup (match or create), same as
  // useDistrictCommitteeRegistrations.ts's own startNewRegistration.
  function startNewRegistration() {
    navigate('/oavf-registration/new')
  }
  function openRegistration(registration: OavfRegistration) {
    navigate(`/oavf-registration/${registration.id}`)
  }

  function handleConfirmDelete() {
    if (!deleteTarget || !canManage) return
    deleteRegistration(deleteTarget.id)
    toast.success(t('oavf.registration.toast.deleted'))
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
