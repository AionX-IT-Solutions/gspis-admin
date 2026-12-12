import { useMemo, useState } from 'react'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { useTroopsStore } from '../store/troops.store'
import { getMembershipYearLabel, isMembershipCurrent } from '../lib/membershipYear'
import type { ScoutMember, Troop } from '../types/troop.types'

export function useTroopProfile(troop: Troop | null) {
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:troops')
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const [showDialog, setShowDialog] = useState(false)
  const [editTarget, setEditTarget] = useState<ScoutMember | null>(null)
  const [search, setSearch] = useState('')

  const currentMembershipYear = useMemo(() => getMembershipYearLabel(startMonth), [startMonth])

  const roster = useMemo(
    () =>
      troop
        ? scoutMembers
            .filter((m) => m.troopId === troop.id)
            .sort((a, b) => a.fullName.localeCompare(b.fullName))
        : [],
    [scoutMembers, troop]
  )

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return roster
    return roster.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        (m.guardianName?.toLowerCase().includes(q) ?? false) ||
        (m.level?.toLowerCase().includes(q) ?? false)
    )
  }, [roster, search])

  function isCurrent(member: ScoutMember) {
    return isMembershipCurrent(member.membershipYear, startMonth)
  }

  const openAdd = () => {
    setEditTarget(null)
    setShowDialog(true)
  }

  return {
    canManage,
    roster,
    filteredRoster,
    search,
    setSearch,
    currentMembershipYear,
    isCurrent,
    showDialog,
    setShowDialog,
    editTarget,
    openAdd
  }
}
