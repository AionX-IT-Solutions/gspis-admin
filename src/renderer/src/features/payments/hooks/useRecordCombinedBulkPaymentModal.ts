import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useAppStore } from '@/app/store/app.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { useReceiptFields } from '@/shared/hooks/useReceiptFields'
import type { ReceiptBreakdownLine, ReceiptKind, ReceiptRecord } from '@/shared/types/receipt.types'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import type { TroopRegistration } from '@/features/troopRegistration/types/troopRegistration.types'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useIccgRegistrationStore } from '@/features/iccgRegistration/store/iccgRegistration.store'
import type { IccgRegistration } from '@/features/iccgRegistration/types/iccgRegistration.types'
import {
  barangayCommitteePaymentConfig,
  districtCommitteePaymentConfig,
  trefoilGuildPaymentConfig
} from '../config/groupPaymentConfigs'
import type { CombinedEntityCandidate } from '../types/combinedPayment.types'
import {
  amountPaidSince,
  flatFeeOutstanding,
  paidSince,
  registrationYearFee,
  registrationYearStart
} from '../lib/registrationYear'

const groupConfigByType = {
  barangayCommittee: barangayCommitteePaymentConfig,
  districtCommittee: districtCommitteePaymentConfig,
  trefoilGuild: trefoilGuildPaymentConfig
} as const

function emptyForm() {
  return {
    district: '',
    date: todayLocalIso(),
    paidByName: ''
  }
}

// Mirrors each single-entity hook's own "most recently filed wins" rule (see
// useRecordBulkPaymentModal.ts / useRecordIccgBulkPaymentModal.ts) — kept separate here since
// Troops and ICCG aren't part of groupPaymentConfigs's generic useRosterIndex.
function findLatestTroopRegistration(
  registrations: TroopRegistration[],
  troopId: string
): TroopRegistration | undefined {
  return [...registrations]
    .filter((r) => r.troopId === troopId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

function findLatestIccgRegistration(
  registrations: IccgRegistration[],
  troopId: string
): IccgRegistration | undefined {
  return [...registrations]
    .filter((r) => r.troopId === troopId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

// A troop filed before its Registration form started mirroring the picked "District Committee
// Name" onto the structured `district` field (see useTroopRegistrationForm.ts's handleSave) may
// still have `district` unset even though its registration's own District Committee Name is one
// of the Council's 33 canonical districts — fall back to that so existing troops aren't
// invisible to this district-scoped roster until someone happens to re-save their registration.
function troopDistrict(troop: {
  district?: string
  districtCommitteeName?: string
}): string | undefined {
  return troop.district || troop.districtCommitteeName
}

// The combined, cross-type Record Bulk Payment flow — replaces the old "pick ONE module, then
// a receipt type, then that module's own single-entity form" flow (see Payments.tsx's own
// history). Receipt type is picked first via ReceiptTypePickerModal, same as before; what's new
// is that this screen's own roster spans Troops/Barangay Committee/District Committee/Trefoil
// Guild/ICCG at once, scoped to one district at a time. A Service Invoice can cover several
// entities, while an Acknowledgment Receipt is limited to one entity. The selected payments all
// share ONE printed receipt (same receiptNumber/receiptType/date), so a multi-entity Service
// Invoice displays as a single combined row on the Payments page (see DisplayPaymentRow).
export function useRecordCombinedBulkPaymentModal(
  open: boolean,
  onOpenChange: (open: boolean) => void,
  initialReceiptType: ReceiptKind
) {
  const { t } = useTranslation()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const currentUser = useAppStore((s) => s.currentUser)
  const isServiceInvoice = initialReceiptType === 'service_invoice'

  const troops = useTroopsStore((s) => s.troops)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const troopRegistrations = useTroopRegistrationStore((s) => s.registrations)
  const addTroopBulkPayment = useTroopsStore((s) => s.addBulkPayment)
  const canManageTroops = hasPermission('manage:troops')

  const bcEntities = barangayCommitteePaymentConfig.useEntities()
  const bcRoster = barangayCommitteePaymentConfig.useRosterIndex()
  // Note: deliberately NOT `hasPermission(config.permission)` — that field is each module's
  // page-level VIEW permission (e.g. 'view:barangayCommittee'), too loose a gate for actually
  // recording a payment. Matches Troops/ICCG's own 'manage:X' check above.
  const canManageBc = hasPermission('manage:barangayCommittee')
  const dcEntities = districtCommitteePaymentConfig.useEntities()
  const dcRoster = districtCommitteePaymentConfig.useRosterIndex()
  const canManageDc = hasPermission('manage:districtCommittee')
  const tgEntities = trefoilGuildPaymentConfig.useEntities()
  const tgRoster = trefoilGuildPaymentConfig.useRosterIndex()
  const canManageTg = hasPermission('manage:trefoilGuild')

  const iccgMembers = useIccgMemberStore((s) => s.members)
  const iccgRegistrations = useIccgRegistrationStore((s) => s.registrations)
  const addIccgBulkPayment = useIccgMemberStore((s) => s.addBulkPayment)
  const canManageIccg = hasPermission('manage:iccgRegistration')

  const [form, setForm] = useState(emptyForm())
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const receiptFields = useReceiptFields({}, open, initialReceiptType)
  const autoPaidByName = useRef('')

  useEffect(() => {
    if (open) {
      autoPaidByName.current = ''
      setForm(emptyForm())
      setSelectedKeys(new Set())
    }
  }, [open])

  const candidates = useMemo<CombinedEntityCandidate[]>(() => {
    if (!form.district) return []
    const list: CombinedEntityCandidate[] = []

    if (canManageTroops) {
      for (const troop of troops) {
        if (troopDistrict(troop) !== form.district) continue
        const registration = findLatestTroopRegistration(troopRegistrations, troop.id)
        if (!registration) continue
        // Only what the troop hasn't paid yet this registration year — a troop that adds
        // members pays for those members alone (see lib/registrationYear.ts).
        const troopFilings = troopRegistrations.filter((r) => r.troopId === troop.id)
        const yearStart = registrationYearStart(troopFilings, registration)
        const activeMemberIds = scoutMembers
          .filter(
            (m) =>
              m.troopId === troop.id &&
              m.isActive &&
              !(m.payments ?? []).some(
                (p) => p.category === 'membership' && paidSince(p, yearStart)
              )
          )
          .map((m) => m.id)
        // The troop's own filed per-member rate — "the FULL amount remitted per member" (see
        // RegistrationRemittance.membershipFeePerMemberTotal's own comment), i.e. what's
        // actually collected/billed per Girl/Leader/Co-Leader. NOT GSP_MEMBERSHIP_FEE_PER_MEMBER
        // (27.75) — that flat constant only drives the paper form's own dormant "A." display
        // total and the Council's internal Total Remittance figure, a different, smaller number
        // than what the troop is actually billed.
        const membershipRate = registration.remittance.membershipFeePerMemberTotal
        // Leaders' Membership is paid as one lump sum on the Troop (see FlatFeePayment), so
        // what's been paid says how many leaders are covered, not which ones.
        const leadersPaid =
          membershipRate > 0
            ? Math.round(
                amountPaidSince(troop.flatFeePayments, 'leader_membership', yearStart) /
                  membershipRate
              )
            : 0
        const leaderCount = Math.max(0, registration.leaders.length - leadersPaid)
        const troopFeeAmount = flatFeeOutstanding(
          registrationYearFee(troopFilings, registration, (r) => r.troopFee ?? 0),
          troop.flatFeePayments,
          'troop_fee',
          yearStart
        )
        const thinkingDayFeeAmount = flatFeeOutstanding(
          registrationYearFee(troopFilings, registration, (r) => r.remittance.thinkingDayFee ?? 0),
          troop.flatFeePayments,
          'thinking_day',
          yearStart
        )
        const previewAmount = isServiceInvoice
          ? troopFeeAmount + thinkingDayFeeAmount
          : membershipRate * activeMemberIds.length + membershipRate * leaderCount
        if (previewAmount <= 0) continue
        list.push({
          key: `troops:${troop.id}`,
          type: 'troops',
          entityId: troop.id,
          entityName: troop.troopNumber,
          payorName:
            registration.leaders.find(
              (leader) =>
                leader.position.trim().toLowerCase() === 'troop leader' && leader.name.trim()
            )?.name ?? registration.leaders.find((leader) => leader.name.trim())?.name,
          previewAmount,
          memberCount: activeMemberIds.length,
          activeMemberIds,
          membershipRate,
          leaderCount,
          troopFeeAmount,
          thinkingDayFeeAmount
        })
      }
    }

    function pushGroupCandidates(type: 'barangayCommittee' | 'districtCommittee' | 'trefoilGuild') {
      const entities =
        type === 'barangayCommittee'
          ? bcEntities
          : type === 'districtCommittee'
            ? dcEntities
            : tgEntities
      const roster =
        type === 'barangayCommittee' ? bcRoster : type === 'districtCommittee' ? dcRoster : tgRoster
      const canManage =
        type === 'barangayCommittee'
          ? canManageBc
          : type === 'districtCommittee'
            ? canManageDc
            : canManageTg
      if (!canManage) return
      const config = groupConfigByType[type]
      for (const entity of entities) {
        if (entity.district !== form.district) continue
        const info = roster.get(entity.id)
        if (!info?.registration) continue
        const membershipRate = info.registration.membershipRate
        // Only the members and Group Fee not yet paid this registration year (see
        // lib/registrationYear.ts) — the roster index already left out who has paid.
        const groupFeeAmount = flatFeeOutstanding(
          info.registration.groupFeeAmount,
          entity.flatFeePayments,
          config.groupFeeCategory,
          info.registration.yearStart
        )
        const previewAmount = isServiceInvoice
          ? groupFeeAmount
          : membershipRate * info.unpaidMemberIds.length
        if (previewAmount <= 0) continue
        list.push({
          key: `${type}:${entity.id}`,
          type,
          entityId: entity.id,
          entityName: entity.name,
          previewAmount,
          memberCount: info.unpaidMemberIds.length,
          activeMemberIds: info.unpaidMemberIds,
          membershipRate,
          groupFeeAmount
        })
      }
    }
    pushGroupCandidates('barangayCommittee')
    pushGroupCandidates('districtCommittee')
    pushGroupCandidates('trefoilGuild')

    // ICCG never bills via Service Invoice (see useRecordIccgBulkPaymentModal.ts) — nothing to
    // show for this type once the Service Invoice booklet is the one already picked.
    if (!isServiceInvoice && canManageIccg) {
      for (const troop of troops) {
        if (troopDistrict(troop) !== form.district) continue
        const registration = findLatestIccgRegistration(iccgRegistrations, troop.id)
        // Members who already paid this registration year aren't billed again when the troop
        // adds more (see lib/registrationYear.ts).
        const yearStart =
          registration &&
          registrationYearStart(
            iccgRegistrations.filter((r) => r.troopId === troop.id),
            registration
          )
        const troopIccgMembers = iccgMembers.filter(
          (m) =>
            m.troopId === troop.id &&
            m.isActive &&
            !(yearStart && (m.payments ?? []).some((p) => paidSince(p, yearStart)))
        )
        if (troopIccgMembers.length === 0) continue
        const amountPerGirl = registration?.fee.feePerMemberTotal ?? 20
        const amountPerAdult = registration?.fee.feePerMemberTotal ?? 20
        const councilShareAmountPerGirl = registration?.fee.feePerMemberCouncilShare ?? 5
        const councilShareAmountPerAdult = registration?.fee.feePerMemberCouncilShare ?? 5
        const girlMemberIds = troopIccgMembers.filter((m) => m.role === 'girl').map((m) => m.id)
        const adultMemberIds = troopIccgMembers.filter((m) => m.role === 'adult').map((m) => m.id)
        const previewAmount =
          amountPerGirl * girlMemberIds.length + amountPerAdult * adultMemberIds.length
        if (previewAmount <= 0) continue
        list.push({
          key: `iccgRegistration:${troop.id}`,
          type: 'iccgRegistration',
          entityId: troop.id,
          entityName: troop.troopNumber,
          previewAmount,
          memberCount: girlMemberIds.length + adultMemberIds.length,
          girlMemberIds,
          adultMemberIds,
          amountPerGirl,
          amountPerAdult,
          councilShareAmountPerGirl,
          councilShareAmountPerAdult
        })
      }
    }

    return list
  }, [
    form.district,
    isServiceInvoice,
    troops,
    scoutMembers,
    troopRegistrations,
    canManageTroops,
    bcEntities,
    bcRoster,
    canManageBc,
    dcEntities,
    dcRoster,
    canManageDc,
    tgEntities,
    tgRoster,
    canManageTg,
    iccgMembers,
    iccgRegistrations,
    canManageIccg
  ])

  const selected = useMemo(
    () => candidates.filter((c) => selectedKeys.has(c.key)),
    [candidates, selectedKeys]
  )

  useEffect(() => {
    const previousSuggestion = autoPaidByName.current
    const canReplace = !form.paidByName.trim() || form.paidByName === previousSuggestion
    if (!canReplace) return

    const suggestion =
      selected.length === 1 && selected[0].type === 'troops'
        ? (selected[0].payorName?.trim() ?? '')
        : ''
    if (suggestion !== form.paidByName) {
      setForm((current) => ({ ...current, paidByName: suggestion }))
    }
    autoPaidByName.current = suggestion
  }, [form.paidByName, selected])

  function toggleKey(key: string) {
    setSelectedKeys((prev) => {
      if (!isServiceInvoice) {
        return prev.has(key) ? new Set() : new Set([key])
      }
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  function selectAll() {
    if (!isServiceInvoice) {
      setSelectedKeys(new Set(candidates.slice(0, 1).map((c) => c.key)))
      return
    }
    setSelectedKeys(new Set(candidates.map((c) => c.key)))
  }
  function clearSelection() {
    setSelectedKeys(new Set())
  }

  const grandTotal = selected.reduce((s, c) => s + c.previewAmount, 0)

  // Service Invoice tab's itemized preview — one line per entity+fee actually being collected,
  // so a cashier reviewing a multi-entity transaction can see exactly what each one owes
  // instead of one opaque lump sum.
  const officialReceiptLines = useMemo<ReceiptBreakdownLine[]>(() => {
    if (!isServiceInvoice) return []
    const lines: ReceiptBreakdownLine[] = []
    for (const c of selected) {
      if (c.type === 'troops') {
        if (c.troopFeeAmount > 0)
          lines.push({
            label: `${t('troops.payment.troopFeeLabel')} — ${c.entityName}`,
            amount: c.troopFeeAmount
          })
        if (c.thinkingDayFeeAmount > 0)
          lines.push({
            label: `${t('troops.payment.thinkingDayFeeLabel')} — ${c.entityName}`,
            amount: c.thinkingDayFeeAmount
          })
      } else if (
        (c.type === 'barangayCommittee' ||
          c.type === 'districtCommittee' ||
          c.type === 'trefoilGuild') &&
        c.groupFeeAmount > 0
      ) {
        const config = groupConfigByType[c.type]
        lines.push({
          label: `${t(`${config.key}.payment.${config.groupFeeLabelKey}`)} — ${c.entityName}`,
          amount: c.groupFeeAmount
        })
      }
    }
    return lines
  }, [selected, isServiceInvoice, t])

  // Acknowledgment Receipt tab's fixed-row breakdown for its one selected entity — see
  // shared/lib/receiptCategories.ts's MEMBERSHIP_FEE_CATEGORIES for the fixed rows. Trefoil
  // Guild has no fixed row of its own (same as its single-entity flow), and ICCG's Adults fee
  // also belongs in the AR booklet's free-text "Others" row.
  const { arEntries, othersAmount, othersDetailLabel } = useMemo(() => {
    if (isServiceInvoice)
      return { arEntries: {} as Record<string, number>, othersAmount: 0, othersDetailLabel: '' }
    const entries: Record<string, number> = {}
    let others = 0
    const otherDetails: string[] = []
    for (const c of selected) {
      if (c.type === 'troops') {
        entries['Girl'] = (entries['Girl'] ?? 0) + c.membershipRate * c.activeMemberIds.length
        entries['Leader'] = (entries['Leader'] ?? 0) + c.membershipRate * c.leaderCount
      } else if (c.type === 'barangayCommittee') {
        entries['Barangay Committee Members'] =
          (entries['Barangay Committee Members'] ?? 0) + c.membershipRate * c.activeMemberIds.length
      } else if (c.type === 'districtCommittee') {
        entries['District Committee Members'] =
          (entries['District Committee Members'] ?? 0) + c.membershipRate * c.activeMemberIds.length
      } else if (c.type === 'trefoilGuild') {
        const amount = c.membershipRate * c.activeMemberIds.length
        others += amount
        if (amount > 0) otherDetails.push(`TG: ${c.entityName}`)
      } else if (c.type === 'iccgRegistration') {
        entries['Girl'] = (entries['Girl'] ?? 0) + c.amountPerGirl * c.girlMemberIds.length
        const adultsAmount = c.amountPerAdult * c.adultMemberIds.length
        others += adultsAmount
        if (adultsAmount > 0) otherDetails.push(`CGS Adults: ${c.entityName}`)
      }
    }
    return { arEntries: entries, othersAmount: others, othersDetailLabel: otherDetails.join('; ') }
  }, [selected, isServiceInvoice])

  useEffect(() => {
    receiptFields.autoFillBreakdown(arEntries, {
      label: othersDetailLabel || t('payments.record.othersLabel'),
      amount: othersAmount
    })
    // `open` is deliberately included — see the identical comment on every other payment hook's
    // own autoFillBreakdown effect for why.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arEntries, othersAmount, othersDetailLabel, open])

  function handleSubmit() {
    if (!form.district) {
      toast.error(t('payments.record.toast.districtRequired'))
      return
    }
    if (selected.length === 0) {
      toast.error(t('payments.record.toast.entitiesRequired'))
      return
    }
    if (!isServiceInvoice && selected.length > 1) {
      toast.error(t('payments.record.toast.singleEntityRequired'))
      return
    }
    if (!form.paidByName.trim()) {
      toast.error(t('troops.payment.toast.paidByRequired'))
      return
    }
    const receiptLines =
      receiptFields.receiptType === 'acknowledgment_receipt'
        ? receiptFields.buildAcknowledgmentLines()
        : officialReceiptLines
    if (receiptLines.length === 0) {
      toast.error(t('receipts.toast.breakdownRequired'))
      return
    }
    const collected = receiptLines.reduce((s, l) => s + l.amount, 0)
    if (Math.abs(collected - grandTotal) > 0.01) {
      toast.error(t('receipts.toast.breakdownMismatch'))
      return
    }

    // One receipt, shared by reference across every store call below — the Payments page
    // groups rows back into a single combined entry by matching receiptType+receiptNumber+date
    // (see buildDisplayRows in Payments.tsx).
    const receipt: ReceiptRecord = {
      receiptType: receiptFields.receiptType,
      receiptNumber: receiptFields.receiptNumber,
      date: new Date(form.date).toISOString(),
      referenceNote: t('payments.record.referenceNote', {
        district: form.district,
        count: selected.length
      }),
      payorName: form.paidByName.trim(),
      tin: receiptFields.tin.trim() || undefined,
      address: receiptFields.address.trim() || undefined,
      businessStyle: receiptFields.businessStyle.trim() || undefined,
      modeOfPayment: receiptFields.modeOfPayment,
      lines: receiptLines,
      cashierName: currentUser?.fullName ?? 'Cashier'
    }
    const date = form.date
    const paidByName = form.paidByName.trim()

    for (const c of selected) {
      if (c.type === 'troops') {
        const memberLines = (
          isServiceInvoice
            ? []
            : [{ category: 'membership' as const, amountPerMember: c.membershipRate }]
        ).filter((l) => l.amountPerMember > 0)
        const flatLines = [
          { category: 'troop_fee' as const, amount: isServiceInvoice ? c.troopFeeAmount : 0 },
          {
            category: 'thinking_day' as const,
            amount: isServiceInvoice ? c.thinkingDayFeeAmount : 0
          },
          {
            category: 'leader_membership' as const,
            amount: isServiceInvoice ? 0 : c.membershipRate * c.leaderCount
          }
        ].filter((l) => l.amount > 0)
        addTroopBulkPayment({
          troopId: c.entityId,
          memberIds: c.activeMemberIds,
          memberLines,
          flatLines,
          date,
          paidByName,
          receipt
        })
      } else if (c.type === 'iccgRegistration') {
        const lines = [
          {
            memberIds: c.girlMemberIds,
            amountPerMember: c.amountPerGirl,
            councilShareAmountPerMember: c.councilShareAmountPerGirl,
            category: 'girls_fee' as const
          },
          {
            memberIds: c.adultMemberIds,
            amountPerMember: c.amountPerAdult,
            councilShareAmountPerMember: c.councilShareAmountPerAdult,
            category: 'adults_fee' as const
          }
        ].filter((l) => l.amountPerMember > 0 && l.memberIds.length > 0)
        addIccgBulkPayment({ lines, date, paidByName, receipt })
      } else {
        const config = groupConfigByType[c.type]
        const memberLines = (
          isServiceInvoice
            ? []
            : [{ category: 'membership' as const, amountPerMember: c.membershipRate }]
        ).filter((l) => l.amountPerMember > 0)
        const flatLines = [
          { category: config.groupFeeCategory, amount: isServiceInvoice ? c.groupFeeAmount : 0 }
        ].filter((l) => l.amount > 0)
        config.addBulkPayment({
          entityId: c.entityId,
          memberIds: c.activeMemberIds,
          memberLines,
          flatLines,
          date,
          paidByName,
          receipt
        })
      }
    }

    toast.success(t('payments.record.toast.recorded'))
    onOpenChange(false)
  }

  return {
    form,
    setForm,
    candidates,
    selectedKeys,
    selected,
    toggleKey,
    selectAll,
    clearSelection,
    isServiceInvoice,
    grandTotal,
    officialReceiptLines,
    receiptFields,
    handleSubmit
  }
}
