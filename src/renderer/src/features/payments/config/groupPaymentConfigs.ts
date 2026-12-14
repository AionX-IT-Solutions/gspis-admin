import { useMemo } from 'react'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '@/features/barangayCommittee/store/barangayCommitteeRegistration.store'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '@/features/districtCommittee/store/districtCommitteeRegistration.store'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useTrefoilGuildRegistrationStore } from '@/features/trefoilGuild/store/trefoilGuildRegistration.store'
import { MODULE_PERMISSIONS } from '@/app/lib/permissions'
import type { GroupEntityRosterInfo, GroupPaymentTypeConfig } from '../types/groupPayment.types'
import { paidSince, registrationYearFee, registrationYearStart } from '../lib/registrationYear'

// `useEntities`/`useRosterIndex` below select the raw, referentially-stable array from their
// store with useMemo wrapping the actual filter/sort/map — an inline `.filter()` straight off a
// Zustand selector returns a new array reference on every render, which makes
// useSyncExternalStore see a "changed" snapshot every time and loops forever (same pitfall
// noted elsewhere in this codebase, e.g. useTroopRegistrationForm.ts's own
// registrations/otherRegistrationsForTroop comment).

// Who a payment bills: the members listed on the entity's latest filed registration — that
// filing is who's actually registered. The roster itself can still hold people the filing no
// longer lists (clearing a member's row on the form, or deleting a registration, never removes
// their roster entry), so billing every active roster member could charge for more people than
// the form shows. A filing with no roster links at all (saved before members were linked) falls
// back to the whole active roster.
function registeredMemberIds(
  registration: { members: { memberId?: string }[] },
  activeIds: string[]
): string[] {
  const linked = registration.members.map((m) => m.memberId).filter((id): id is string => !!id)
  if (linked.length === 0) return activeIds
  const active = new Set(activeIds)
  return [...new Set(linked)].filter((id) => active.has(id))
}

// Builds `useRosterIndex`'s one-pass-over-everything Map — shared by all three configs since
// BarangayCommittee/DistrictCommittee/TrefoilGuild's own member/registration shapes agree on
// `isActive`, `id`, and `remittance.memberFeePerMember`/`schoolYear`/`dateApplied`/`members`,
// differing only in which field holds the entity id and which holds the group fee amount
// (passed in by the caller below instead of hardcoded here).
function buildRosterIndex<
  M extends { id: string; isActive: boolean; payments?: { date: string; category: string }[] },
  R extends {
    schoolYear: string
    dateApplied: string
    createdAt: string
    remittance: { memberFeePerMember: number }
    members: { memberId?: string }[]
  }
>(
  members: M[],
  registrations: R[],
  getMemberEntityId: (m: M) => string,
  getRegEntityId: (r: R) => string,
  getGroupFeeAmount: (r: R) => number,
  getPayorName: (r: R) => string | undefined
): Map<string, GroupEntityRosterInfo> {
  // Sorted ascending so the last write for a given entity id (in the loop below) is always
  // that entity's most recently filed registration — same-day filings by when each was created,
  // so a later re-filing the same day still wins.
  const latestByEntity = new Map<string, R>()
  const filingsByEntity = new Map<string, R[]>()
  for (const r of [...registrations].sort(
    (a, b) => a.dateApplied.localeCompare(b.dateApplied) || a.createdAt.localeCompare(b.createdAt)
  )) {
    const entityId = getRegEntityId(r)
    latestByEntity.set(entityId, r)
    filingsByEntity.set(entityId, [...(filingsByEntity.get(entityId) ?? []), r])
  }
  const yearStartByEntity = new Map<string, string>()
  for (const [entityId, latest] of latestByEntity) {
    yearStartByEntity.set(
      entityId,
      registrationYearStart(filingsByEntity.get(entityId) ?? [], latest)
    )
  }
  // A member who already paid Membership this registration year isn't billed again when the
  // entity adds members (see lib/registrationYear.ts).
  const unpaidByEntity = new Map<string, string[]>()
  for (const m of members) {
    if (!m.isActive) continue
    const entityId = getMemberEntityId(m)
    const yearStart = yearStartByEntity.get(entityId)
    if (
      yearStart &&
      (m.payments ?? []).some((p) => p.category === 'membership' && paidSince(p, yearStart))
    )
      continue
    const arr = unpaidByEntity.get(entityId)
    if (arr) arr.push(m.id)
    else unpaidByEntity.set(entityId, [m.id])
  }
  const entityIds = new Set([...unpaidByEntity.keys(), ...latestByEntity.keys()])
  const index = new Map<string, GroupEntityRosterInfo>()
  for (const id of entityIds) {
    const latest = latestByEntity.get(id)
    const unpaidIds = unpaidByEntity.get(id) ?? []
    index.set(id, {
      unpaidMemberIds: latest ? registeredMemberIds(latest, unpaidIds) : unpaidIds,
      registration: latest
        ? {
            schoolYear: latest.schoolYear,
            dateApplied: latest.dateApplied,
            yearStart: yearStartByEntity.get(id) ?? latest.dateApplied,
            membershipRate: latest.remittance.memberFeePerMember,
            groupFeeAmount: registrationYearFee(
              filingsByEntity.get(id) ?? [],
              latest,
              getGroupFeeAmount
            ),
            payorName: getPayorName(latest)
          }
        : undefined
    })
  }
  return index
}

export const barangayCommitteePaymentConfig: GroupPaymentTypeConfig = {
  key: 'barangayCommittee',
  permission: MODULE_PERMISSIONS.barangayCommittee,
  groupFeeCategory: 'bc_group_fee',
  groupFeeLabelKey: 'bcGroupFeeLabel',
  useEntities: () => {
    const committees = useBarangayCommitteeStore((s) => s.committees)
    return useMemo(() => committees.filter((c) => c.isActive), [committees])
  },
  useRosterIndex: () => {
    const members = useBarangayCommitteeStore((s) => s.members)
    const registrations = useBarangayCommitteeRegistrationStore((s) => s.registrations)
    return useMemo(
      () =>
        buildRosterIndex(
          members,
          registrations,
          (m) => m.barangayCommitteeId,
          (r) => r.barangayCommitteeId,
          (r) => r.bcGroupFee ?? 0,
          (r) => r.submittedByName
        ),
      [members, registrations]
    )
  },
  addBulkPayment: (input) => {
    useBarangayCommitteeStore.getState().addBulkPayment({
      barangayCommitteeId: input.entityId,
      memberIds: input.memberIds,
      memberLines: input.memberLines,
      flatLines: input.flatLines.map((l) => ({
        category: 'bc_group_fee' as const,
        amount: l.amount
      })),
      date: input.date,
      paidByName: input.paidByName,
      receipt: input.receipt
    })
  }
}

export const districtCommitteePaymentConfig: GroupPaymentTypeConfig = {
  key: 'districtCommittee',
  permission: MODULE_PERMISSIONS.districtCommittee,
  groupFeeCategory: 'dc_group_fee',
  groupFeeLabelKey: 'dcGroupFeeLabel',
  useEntities: () => {
    const committees = useDistrictCommitteeStore((s) => s.committees)
    return useMemo(() => committees.filter((c) => c.isActive), [committees])
  },
  useRosterIndex: () => {
    const members = useDistrictCommitteeStore((s) => s.members)
    const registrations = useDistrictCommitteeRegistrationStore((s) => s.registrations)
    return useMemo(
      () =>
        buildRosterIndex(
          members,
          registrations,
          (m) => m.districtCommitteeId,
          (r) => r.districtCommitteeId,
          (r) => r.dcGroupFee ?? 0,
          (r) => r.notedByName
        ),
      [members, registrations]
    )
  },
  addBulkPayment: (input) => {
    useDistrictCommitteeStore.getState().addBulkPayment({
      districtCommitteeId: input.entityId,
      memberIds: input.memberIds,
      memberLines: input.memberLines,
      flatLines: input.flatLines.map((l) => ({
        category: 'dc_group_fee' as const,
        amount: l.amount
      })),
      date: input.date,
      paidByName: input.paidByName,
      receipt: input.receipt
    })
  }
}

export const trefoilGuildPaymentConfig: GroupPaymentTypeConfig = {
  key: 'trefoilGuild',
  permission: MODULE_PERMISSIONS.trefoilGuild,
  groupFeeCategory: 'tg_group_fee',
  groupFeeLabelKey: 'tgGroupFeeLabel',
  useEntities: () => {
    const guilds = useTrefoilGuildStore((s) => s.guilds)
    return useMemo(() => guilds.filter((g) => g.isActive), [guilds])
  },
  useRosterIndex: () => {
    const members = useTrefoilGuildStore((s) => s.members)
    const registrations = useTrefoilGuildRegistrationStore((s) => s.registrations)
    return useMemo(
      () =>
        buildRosterIndex(
          members,
          registrations,
          (m) => m.trefoilGuildId,
          (r) => r.trefoilGuildId,
          (r) => r.tgGroupFee ?? 0,
          (r) => r.submittedByName
        ),
      [members, registrations]
    )
  },
  addBulkPayment: (input) => {
    useTrefoilGuildStore.getState().addBulkPayment({
      trefoilGuildId: input.entityId,
      memberIds: input.memberIds,
      memberLines: input.memberLines,
      flatLines: input.flatLines.map((l) => ({
        category: 'tg_group_fee' as const,
        amount: l.amount
      })),
      date: input.date,
      paidByName: input.paidByName,
      receipt: input.receipt
    })
  }
}

export const groupPaymentConfigs: GroupPaymentTypeConfig[] = [
  barangayCommitteePaymentConfig,
  districtCommitteePaymentConfig,
  trefoilGuildPaymentConfig
]
