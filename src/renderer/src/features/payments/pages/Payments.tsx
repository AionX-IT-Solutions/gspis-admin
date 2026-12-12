import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Plus, Trash2, Printer, Wallet2, Landmark } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/shared/components/ui/Card'
import { Button } from '@/shared/components/ui/Button'
import { ConfirmDialog } from '@/shared/components/ui/ConfirmDialog'
import { PageHeader } from '@/shared/components/ui/PageHeader'
import { Tooltip } from '@/shared/components/ui/Tooltip'
import {
  DataTable,
  useColumnVisibility,
  ColumnsButton,
  type Column
} from '@/shared/components/ui/DataTable'
import { TableToolbar } from '@/shared/components/ui/TableToolbar'
import { actionsColumn } from '@/shared/lib/columnHelpers'
import { formatDate, formatAmount } from '@/shared/lib/utils'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useToast } from '@/app/hooks/useToast'
import { useAppStore } from '@/app/store/app.store'
import { usePrinterDeviceName } from '@/shared/hooks/usePrinterDeviceName'
import { printFailureKey, usePrintJob } from '@/shared/hooks/usePrintJob'
import { printReceipt } from '@/shared/lib/receiptPrint'
import { ReceiptTypePickerModal } from '@/shared/components/receipts/ReceiptTypePickerModal'
import { PrintCouncilShareReceiptModal } from '@/shared/components/receipts/PrintCouncilShareReceiptModal'
import type { CouncilShareReceiptTarget } from '@/shared/hooks/usePrintCouncilShareReceiptModal'
import type { ReceiptKind, ReceiptRecord } from '@/shared/types/receipt.types'
import {
  useTroopsStore,
  useTroopsStore as useTroopsStoreForIccg
} from '@/features/troops/store/troops.store'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import { membershipPaymentCouncilShare } from '@/features/troopRegistration/lib/registrationPaymentStatus'
import { useBarangayCommitteeStore } from '@/features/barangayCommittee/store/barangayCommittee.store'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { useTrefoilGuildStore } from '@/features/trefoilGuild/store/trefoilGuild.store'
import { useIccgMemberStore } from '@/features/iccgRegistration/store/iccgMember.store'
import { useOavfStore } from '@/features/oavf/store/oavf.store'
import { useOavfMemberStore } from '@/features/oavf/store/oavfMember.store'
import { OavfPaymentPickerModal } from '@/features/oavf/components/OavfPaymentPickerModal'
import { RecordOavfPaymentModal } from '@/features/oavf/components/RecordOavfPaymentModal'
import type { OavfRegistration } from '@/features/oavf/types/oavf.types'
import { useHonoraryMemberStore } from '@/features/honoraryMember/store/honoraryMember.store'
import { useHonoraryMemberRegistrationStore } from '@/features/honoraryMember/store/honoraryMemberRegistration.store'
import { HonoraryMemberPaymentPickerModal } from '@/features/honoraryMember/components/HonoraryMemberPaymentPickerModal'
import { RecordHonoraryMemberPaymentModal } from '@/features/honoraryMember/components/RecordHonoraryMemberPaymentModal'
import type { HonoraryMemberRegistration } from '@/features/honoraryMember/types/honoraryMemberRegistration.types'
import { useAssociateMemberStore } from '@/features/associateMember/store/associateMember.store'
import { useAssociateMemberRegistrationStore } from '@/features/associateMember/store/associateMemberRegistration.store'
import { AssociateMemberPaymentPickerModal } from '@/features/associateMember/components/AssociateMemberPaymentPickerModal'
import { RecordAssociateMemberPaymentModal } from '@/features/associateMember/components/RecordAssociateMemberPaymentModal'
import type { AssociateMemberRegistration } from '@/features/associateMember/types/associateMemberRegistration.types'
import { useCouncilBoardRegistrationStore } from '@/features/councilBoardRegistration/store/councilBoardRegistration.store'
import { CouncilBoardPaymentPickerModal } from '@/features/councilBoardRegistration/components/CouncilBoardPaymentPickerModal'
import { RecordCouncilBoardPaymentModal } from '@/features/councilBoardRegistration/components/RecordCouncilBoardPaymentModal'
import {
  allocationGrandTotal,
  type CouncilBoardRegistration
} from '@/features/councilBoardRegistration/types/councilBoardRegistration.types'
import { RecordCombinedBulkPaymentModal } from '../components/RecordCombinedBulkPaymentModal'
import { addCouncilShare, councilShareReceiptContents } from '../lib/councilShareLines'
import { SinglePaymentTypePickerModal } from '../components/SinglePaymentTypePickerModal'
import type {
  CombinedPaymentRow,
  DisplayPaymentRow,
  PaymentType,
  SinglePaymentType
} from '../types/combinedPayment.types'

const pageVariants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.25 } },
  exit: { opacity: 0, transition: { duration: 0.15 } }
}

function buildDisplayRow(id: string, rows: CombinedPaymentRow[]): DisplayPaymentRow {
  return {
    id,
    rows,
    date: rows[0].date,
    paidByName: rows[0].paidByName,
    totalAmount: rows.reduce((s, r) => s + r.totalAmount, 0),
    receipt: rows.find((r) => r.receipt)?.receipt,
    councilShareAmount: rows.reduce((s, r) => s + r.councilShareAmount, 0),
    councilShareReceipt: rows.find((r) => r.councilShareReceipt)?.councilShareReceipt
  }
}

function joinLabels(labels: string[], max = 3): string {
  const unique = [...new Set(labels)]
  if (unique.length <= max) return unique.join(', ')
  return `${unique.slice(0, max).join(', ')} +${unique.length - max}`
}

// The Payments module — one place to record AND manage bulk payments across every "roster +
// fee" registration module instead of each one's own, separately-triggered Payments tab (see
// groupPayment.types.ts's own comment for why Barangay/District Committee/Trefoil Guild share
// one generic recording flow here while Troops/ICCG keep their own, structurally different
// ones). Troops.tsx/BarangayCommittees.tsx/DistrictCommittees.tsx/TrefoilGuilds.tsx/
// IccgRegistrations.tsx no longer have a Payments tab at all — this page is the only place
// payments are recorded, viewed, edited, deleted, reprinted, or council-share-receipted now.
//
// Recording itself picks a receipt type first (ReceiptTypePickerModal), then opens one combined
// roster spanning every type at once, scoped to a district — see
// RecordCombinedBulkPaymentModal/useRecordCombinedBulkPaymentModal. Whatever gets checked there,
// one entity or a mix of several types, shares ONE printed receipt; this page re-groups the
// underlying per-store payment rows that share a receipt back into a single display row (see
// buildDisplayRow) so a combined transaction still reads as one row, not several.
export function Payments() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const toast = useToast()
  const printerDeviceName = usePrinterDeviceName()
  const { printingId, runPrint } = usePrintJob()
  const currentUser = useAppStore((s) => s.currentUser)

  // ── Row sources ──
  const troops = useTroopsStore((s) => s.troops)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const troopRegistrations = useTroopRegistrationStore((s) => s.registrations)
  const barangayCommittees = useBarangayCommitteeStore((s) => s.committees)
  const barangayCommitteeMembers = useBarangayCommitteeStore((s) => s.members)
  const districtCommittees = useDistrictCommitteeStore((s) => s.committees)
  const districtCommitteeMembers = useDistrictCommitteeStore((s) => s.members)
  const trefoilGuilds = useTrefoilGuildStore((s) => s.guilds)
  const trefoilGuildMembers = useTrefoilGuildStore((s) => s.members)
  const iccgMembers = useIccgMemberStore((s) => s.members)
  const iccgTroops = useTroopsStoreForIccg((s) => s.troops)
  const oavfRegistrations = useOavfStore((s) => s.registrations)
  const oavfMembers = useOavfMemberStore((s) => s.members)
  const honoraryRegistrations = useHonoraryMemberRegistrationStore((s) => s.registrations)
  const honoraryMembers = useHonoraryMemberStore((s) => s.members)
  const associateRegistrations = useAssociateMemberRegistrationStore((s) => s.registrations)
  const associateMembers = useAssociateMemberStore((s) => s.members)
  const councilBoardRegistrations = useCouncilBoardRegistrationStore((s) => s.registrations)

  const troopById = useMemo(() => new Map(troops.map((tr) => [tr.id, tr])), [troops])
  const bcById = useMemo(
    () => new Map(barangayCommittees.map((c) => [c.id, c])),
    [barangayCommittees]
  )
  const dcById = useMemo(
    () => new Map(districtCommittees.map((c) => [c.id, c])),
    [districtCommittees]
  )
  const tgById = useMemo(() => new Map(trefoilGuilds.map((g) => [g.id, g])), [trefoilGuilds])
  const iccgTroopById = useMemo(() => new Map(iccgTroops.map((tr) => [tr.id, tr])), [iccgTroops])
  const oavfMemberById = useMemo(() => new Map(oavfMembers.map((m) => [m.id, m])), [oavfMembers])
  const honoraryMemberById = useMemo(
    () => new Map(honoraryMembers.map((m) => [m.id, m])),
    [honoraryMembers]
  )
  const associateMemberById = useMemo(
    () => new Map(associateMembers.map((m) => [m.id, m])),
    [associateMembers]
  )

  const categoryLabels: Record<string, string> = {
    membership: t('troops.roster.payment.categoryMembership'),
    training: t('troops.roster.payment.categoryTraining'),
    camping: t('troops.roster.payment.categoryCamping'),
    troop_fee: t('troops.payment.troopFeeLabel'),
    thinking_day: t('troops.payment.thinkingDayFeeLabel'),
    leader_membership: t('troops.payment.leaderMembershipFeeLabel'),
    bc_group_fee: t('barangayCommittee.payment.bcGroupFeeLabel'),
    dc_group_fee: t('districtCommittee.payment.dcGroupFeeLabel'),
    tg_group_fee: t('trefoilGuild.payment.tgGroupFeeLabel'),
    girls_fee: t('iccgRegistration.payment.girlsFeeLabel'),
    adults_fee: t('iccgRegistration.payment.adultsFeeLabel')
  }

  const troopRows = useMemo(() => {
    const groups = new Map<string, CombinedPaymentRow>()
    for (const member of scoutMembers) {
      for (const payment of member.payments ?? []) {
        const bulkKey = payment.bulkPaymentId ?? payment.id
        const councilShare =
          payment.category === 'membership'
            ? membershipPaymentCouncilShare(payment, member.troopId, troopRegistrations)
            : 0
        const existing = groups.get(bulkKey)
        const categoryLabel = categoryLabels[payment.category] ?? payment.category
        if (existing) {
          existing.totalAmount += payment.amount
          if (!existing.categoryLabel.includes(categoryLabel)) {
            existing.categoryLabel = `${existing.categoryLabel}, ${categoryLabel}`
          }
          existing.receipt ??= payment.receipt
          existing.councilShareAmount += councilShare
          addCouncilShare(existing, categoryLabel, councilShare)
          existing.councilShareReceipt ??= payment.councilShareReceipt
        } else {
          groups.set(bulkKey, {
            type: 'troops',
            id: `troops-${bulkKey}`,
            bulkKey,
            entityId: member.troopId,
            entityLabel: troopById.get(member.troopId)?.troopNumber ?? '—',
            date: payment.date,
            categoryLabel,
            paidByName: payment.paidByName ?? '—',
            totalAmount: payment.amount,
            receipt: payment.receipt,
            councilShareAmount: councilShare,
            councilShareByFee: { [categoryLabel]: councilShare },
            councilShareReceipt: payment.councilShareReceipt
          })
        }
      }
    }
    for (const troop of troops) {
      for (const payment of troop.flatFeePayments ?? []) {
        const bulkKey = payment.bulkPaymentId ?? payment.id
        const councilShare =
          payment.category === 'leader_membership'
            ? membershipPaymentCouncilShare(payment, troop.id, troopRegistrations)
            : 0
        // The Council keeps all of a Troop Fee or Thinking Day, so those list at face value.
        const councilPart = payment.category === 'leader_membership' ? councilShare : payment.amount
        const existing = groups.get(bulkKey)
        const categoryLabel = categoryLabels[payment.category] ?? payment.category
        if (existing) {
          existing.totalAmount += payment.amount
          if (!existing.categoryLabel.includes(categoryLabel)) {
            existing.categoryLabel = `${existing.categoryLabel}, ${categoryLabel}`
          }
          existing.receipt ??= payment.receipt
          existing.councilShareAmount += councilShare
          addCouncilShare(existing, categoryLabel, councilPart)
          existing.councilShareReceipt ??= payment.councilShareReceipt
        } else {
          groups.set(bulkKey, {
            type: 'troops',
            id: `troops-${bulkKey}`,
            bulkKey,
            entityId: troop.id,
            entityLabel: troop.troopNumber,
            date: payment.date,
            categoryLabel,
            paidByName: payment.paidByName ?? '—',
            totalAmount: payment.amount,
            receipt: payment.receipt,
            councilShareAmount: councilShare,
            councilShareByFee: { [categoryLabel]: councilPart },
            councilShareReceipt: payment.councilShareReceipt
          })
        }
      }
    }
    return [...groups.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoutMembers, troops, troopRegistrations, troopById])

  function groupRosterRows<
    M extends {
      payments?: {
        amount: number
        category: string
        bulkPaymentId?: string
        id: string
        date: string
        paidByName?: string
        receipt?: ReceiptRecord
      }[]
    }
  >(
    type: PaymentType,
    entitiesById: Map<string, { id: string; name: string }>,
    members: M[],
    getEntityId: (member: M) => string,
    flatOwners: {
      id: string
      name: string
      flatFeePayments?: {
        amount: number
        category: string
        bulkPaymentId?: string
        id: string
        date: string
        paidByName?: string
        receipt?: ReceiptRecord
      }[]
    }[]
  ): CombinedPaymentRow[] {
    const groups = new Map<string, CombinedPaymentRow>()
    for (const member of members) {
      for (const payment of member.payments ?? []) {
        const bulkKey = payment.bulkPaymentId ?? payment.id
        const entityId = getEntityId(member)
        const existing = groups.get(bulkKey)
        const categoryLabel = categoryLabels[payment.category] ?? payment.category
        if (existing) {
          existing.totalAmount += payment.amount
          existing.receipt ??= payment.receipt
        } else {
          groups.set(bulkKey, {
            type,
            id: `${type}-${bulkKey}`,
            bulkKey,
            entityId,
            entityLabel: entitiesById.get(entityId)?.name ?? '—',
            date: payment.date,
            categoryLabel,
            paidByName: payment.paidByName ?? '—',
            totalAmount: payment.amount,
            receipt: payment.receipt,
            councilShareAmount: 0
          })
        }
      }
    }
    for (const owner of flatOwners) {
      for (const payment of owner.flatFeePayments ?? []) {
        const bulkKey = payment.bulkPaymentId ?? payment.id
        const existing = groups.get(bulkKey)
        const categoryLabel = categoryLabels[payment.category] ?? payment.category
        if (existing) {
          existing.totalAmount += payment.amount
          existing.receipt ??= payment.receipt
        } else {
          groups.set(bulkKey, {
            type,
            id: `${type}-${bulkKey}`,
            bulkKey,
            entityId: owner.id,
            entityLabel: owner.name,
            date: payment.date,
            categoryLabel,
            paidByName: payment.paidByName ?? '—',
            totalAmount: payment.amount,
            receipt: payment.receipt,
            councilShareAmount: 0
          })
        }
      }
    }
    return [...groups.values()]
  }

  const bcRows = useMemo(
    () =>
      groupRosterRows(
        'barangayCommittee',
        bcById,
        barangayCommitteeMembers,
        (m) => m.barangayCommitteeId,
        barangayCommittees
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [barangayCommitteeMembers, barangayCommittees, bcById]
  )
  const dcRows = useMemo(
    () =>
      groupRosterRows(
        'districtCommittee',
        dcById,
        districtCommitteeMembers,
        (m) => m.districtCommitteeId,
        districtCommittees
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [districtCommitteeMembers, districtCommittees, dcById]
  )
  const tgRows = useMemo(
    () =>
      groupRosterRows(
        'trefoilGuild',
        tgById,
        trefoilGuildMembers,
        (m) => m.trefoilGuildId,
        trefoilGuilds
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trefoilGuildMembers, trefoilGuilds, tgById]
  )

  const iccgRows = useMemo(() => {
    const groups = new Map<string, CombinedPaymentRow>()
    for (const member of iccgMembers) {
      for (const payment of member.payments ?? []) {
        const bulkKey = payment.bulkPaymentId ?? payment.id
        const existing = groups.get(bulkKey)
        const categoryLabel = categoryLabels[payment.category] ?? payment.category
        if (existing) {
          existing.totalAmount += payment.amount
          if (!existing.categoryLabel.includes(categoryLabel)) {
            existing.categoryLabel = `${existing.categoryLabel}, ${categoryLabel}`
          }
          existing.receipt ??= payment.receipt
          existing.councilShareAmount += payment.councilShareAmount
          addCouncilShare(existing, categoryLabel, payment.councilShareAmount)
          existing.councilShareReceipt ??= payment.councilShareReceipt
        } else {
          groups.set(bulkKey, {
            type: 'iccgRegistration',
            id: `iccgRegistration-${bulkKey}`,
            bulkKey,
            entityId: member.troopId,
            entityLabel: iccgTroopById.get(member.troopId)?.troopNumber ?? '—',
            date: payment.date,
            categoryLabel,
            paidByName: payment.paidByName ?? '—',
            totalAmount: payment.amount,
            receipt: payment.receipt,
            councilShareAmount: payment.councilShareAmount,
            councilShareByFee: { [categoryLabel]: payment.councilShareAmount },
            councilShareReceipt: payment.councilShareReceipt
          })
        }
      }
    }
    return [...groups.values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iccgMembers, iccgTroopById])

  // OAVF/Career Woman has no roster to bulk-pay — one applicant, one AR, filed and paid
  // individually (see OavfPaymentPickerModal/RecordOavfPaymentModal below), so unlike every
  // other type above this isn't grouped by bulkPaymentId at all: one row per paid registration,
  // `entityId`/`bulkKey` both the registration's own id since there's no separate payment
  // record to key off of — the fee fields just live on OavfRegistration itself.
  const oavfRows = useMemo(() => {
    const rows: CombinedPaymentRow[] = []
    for (const reg of oavfRegistrations) {
      if (!reg.arNumber) continue
      const member = oavfMemberById.get(reg.oavfMemberId)
      rows.push({
        type: 'oavf',
        id: `oavf-${reg.id}`,
        bulkKey: reg.id,
        entityId: reg.id,
        entityLabel: member ? `${member.lastName}, ${member.firstName}` : '—',
        date: reg.arDate || reg.dateApplied,
        categoryLabel: t('oavf.payment.feeLabel'),
        paidByName: reg.receipt?.payorName ?? '—',
        totalAmount: reg.membershipFeeTotal,
        receipt: reg.receipt,
        councilShareAmount: reg.membershipFeeCouncilShare,
        councilShareReceipt: reg.councilShareReceipt
      })
    }
    return rows
  }, [oavfRegistrations, oavfMemberById, t])

  // Honorary/Associate Member — the same single-applicant shape as OAVF just above.
  const honoraryRows = useMemo(() => {
    const rows: CombinedPaymentRow[] = []
    for (const reg of honoraryRegistrations) {
      if (!reg.arNumber) continue
      const member = honoraryMemberById.get(reg.honoraryMemberId)
      rows.push({
        type: 'honoraryMember',
        id: `honorary-${reg.id}`,
        bulkKey: reg.id,
        entityId: reg.id,
        entityLabel: member ? `${member.lastName}, ${member.firstName}` : '—',
        date: reg.arDate || reg.dateApplied,
        categoryLabel: t('honoraryMember.payment.feeLabel'),
        paidByName: reg.receipt?.payorName ?? '—',
        totalAmount: reg.membershipFeeTotal,
        receipt: reg.receipt,
        councilShareAmount: reg.membershipFeeCouncilShare,
        councilShareReceipt: reg.councilShareReceipt
      })
    }
    return rows
  }, [honoraryRegistrations, honoraryMemberById, t])

  const associateRows = useMemo(() => {
    const rows: CombinedPaymentRow[] = []
    for (const reg of associateRegistrations) {
      if (!reg.arNumber) continue
      const member = associateMemberById.get(reg.associateMemberId)
      rows.push({
        type: 'associateMember',
        id: `associate-${reg.id}`,
        bulkKey: reg.id,
        entityId: reg.id,
        entityLabel: member ? `${member.lastName}, ${member.firstName}` : '—',
        date: reg.arDate || reg.dateApplied,
        categoryLabel: t('associateMember.payment.feeLabel'),
        paidByName: reg.receipt?.payorName ?? '—',
        totalAmount: reg.membershipFeeTotal,
        receipt: reg.receipt,
        councilShareAmount: reg.membershipFeeCouncilShare,
        councilShareReceipt: reg.councilShareReceipt
      })
    }
    return rows
  }, [associateRegistrations, associateMemberById, t])

  // Council Board — one paid filing per school year, for its ALLOCATION Grand Total. No
  // National/Council split is defined for it yet, so no council-share receipt either.
  const councilBoardRows = useMemo(() => {
    const rows: CombinedPaymentRow[] = []
    for (const reg of councilBoardRegistrations) {
      if (!reg.arNumber) continue
      rows.push({
        type: 'councilBoard',
        id: `council-board-${reg.id}`,
        bulkKey: reg.id,
        entityId: reg.id,
        entityLabel: t('councilBoardRegistration.payment.entityLabel', {
          schoolYear: reg.schoolYear
        }),
        date: reg.arDate || reg.dateApplied,
        categoryLabel: t('councilBoardRegistration.payment.feeLabel'),
        paidByName: reg.receipt?.payorName ?? '—',
        totalAmount: allocationGrandTotal(reg.allocation),
        receipt: reg.receipt,
        councilShareAmount: 0
      })
    }
    return rows
  }, [councilBoardRegistrations, t])

  const allRows = useMemo(
    () => [
      ...troopRows,
      ...bcRows,
      ...dcRows,
      ...tgRows,
      ...iccgRows,
      ...oavfRows,
      ...honoraryRows,
      ...associateRows,
      ...councilBoardRows
    ],
    [
      troopRows,
      bcRows,
      dcRows,
      tgRows,
      iccgRows,
      oavfRows,
      honoraryRows,
      associateRows,
      councilBoardRows
    ]
  )

  // Re-groups the per-store rows above back into one row per PRINTED RECEIPT — several of them
  // (even across different types) can share one when recorded together via the combined bulk
  // payment flow. Each receipt has its own number (issued by generateReceiptNumber; older ones
  // were typed from a physical, sequentially-numbered booklet), so
  // receiptType+receiptNumber+date together are a safe proxy for "this is the same real-world
  // transaction" (the date guard additionally protects every payment recorded before this
  // combined flow existed from ever being merged by coincidence).
  const displayRows = useMemo<DisplayPaymentRow[]>(() => {
    const byReceiptKey = new Map<string, CombinedPaymentRow[]>()
    const standalone: CombinedPaymentRow[] = []
    for (const row of allRows) {
      if (row.receipt?.receiptNumber) {
        const key = `${row.receipt.receiptType}:${row.receipt.receiptNumber}:${row.date}`
        const arr = byReceiptKey.get(key)
        if (arr) arr.push(row)
        else byReceiptKey.set(key, [row])
      } else {
        standalone.push(row)
      }
    }
    const result: DisplayPaymentRow[] = []
    for (const [key, rows] of byReceiptKey) result.push(buildDisplayRow(key, rows))
    for (const row of standalone) result.push(buildDisplayRow(row.id, [row]))
    return result.sort((a, b) => b.date.localeCompare(a.date))
  }, [allRows])

  const [search, setSearch] = useState('')
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return displayRows
    return displayRows.filter(
      (r) =>
        r.rows.some((x) => x.entityLabel.toLowerCase().includes(q)) ||
        r.paidByName.toLowerCase().includes(q)
    )
  }, [displayRows, search])

  const typeLabels: Record<PaymentType, string> = {
    troops: t('payments.typePicker.troops'),
    barangayCommittee: t('payments.typePicker.barangayCommittee'),
    districtCommittee: t('payments.typePicker.districtCommittee'),
    trefoilGuild: t('payments.typePicker.trefoilGuild'),
    iccgRegistration: t('payments.typePicker.iccgRegistration'),
    oavf: t('payments.typePicker.oavf'),
    honoraryMember: t('payments.typePicker.honoraryMember'),
    associateMember: t('payments.typePicker.associateMember'),
    councilBoard: t('payments.typePicker.councilBoard')
  }

  const permissionFor: Record<PaymentType, boolean> = {
    troops: hasPermission('manage:troops'),
    barangayCommittee: hasPermission('manage:barangayCommittee'),
    districtCommittee: hasPermission('manage:districtCommittee'),
    trefoilGuild: hasPermission('manage:trefoilGuild'),
    iccgRegistration: hasPermission('manage:iccgRegistration'),
    oavf: hasPermission('manage:oavf'),
    honoraryMember: hasPermission('manage:honoraryMember'),
    associateMember: hasPermission('manage:associateMember'),
    councilBoard: hasPermission('manage:councilBoardRegistration')
  }
  function canManageRow(row: DisplayPaymentRow): boolean {
    return row.rows.every((x) => permissionFor[x.type])
  }

  // ── Record Bulk Payment flow: receipt type first, then the combined cross-type roster ──
  const [showReceiptTypePicker, setShowReceiptTypePicker] = useState(false)
  const [showCombinedForm, setShowCombinedForm] = useState(false)
  const [recordReceiptType, setRecordReceiptType] = useState<ReceiptKind>('service_invoice')

  function handlePickReceiptType(type: ReceiptKind) {
    setRecordReceiptType(type)
    setShowReceiptTypePicker(false)
    setShowCombinedForm(true)
  }

  // ── Record Payment (single applicant) — OAVF/Career Woman, Honorary Member and Associate
  // Member have no roster to bulk-pay, so they don't go through the district-scoped combined
  // flow above at all: pick which one (skipped when only one is permitted), then an unpaid
  // registration, then that module's own existing Record Payment form — the same form its own
  // page uses, always on the Acknowledgment Receipt. Council Board's yearly filing is paid
  // the same way, as a whole.
  const singlePaymentTypes = (
    ['oavf', 'honoraryMember', 'associateMember', 'councilBoard'] as const
  ).filter((type) => permissionFor[type])
  const [showSingleTypePicker, setShowSingleTypePicker] = useState(false)
  const [showOavfPicker, setShowOavfPicker] = useState(false)
  const [oavfPaymentTarget, setOavfPaymentTarget] = useState<OavfRegistration | null>(null)
  const [showHonoraryPicker, setShowHonoraryPicker] = useState(false)
  const [honoraryPaymentTarget, setHonoraryPaymentTarget] =
    useState<HonoraryMemberRegistration | null>(null)
  const [showAssociatePicker, setShowAssociatePicker] = useState(false)
  const [associatePaymentTarget, setAssociatePaymentTarget] =
    useState<AssociateMemberRegistration | null>(null)
  const [showCouncilBoardPicker, setShowCouncilBoardPicker] = useState(false)
  const [councilBoardPaymentTarget, setCouncilBoardPaymentTarget] =
    useState<CouncilBoardRegistration | null>(null)

  function openSinglePaymentPicker(type: SinglePaymentType) {
    setShowSingleTypePicker(false)
    if (type === 'oavf') setShowOavfPicker(true)
    else if (type === 'honoraryMember') setShowHonoraryPicker(true)
    else if (type === 'associateMember') setShowAssociatePicker(true)
    else setShowCouncilBoardPicker(true)
  }

  function handleRecordSinglePayment() {
    if (singlePaymentTypes.length === 1) openSinglePaymentPicker(singlePaymentTypes[0])
    else setShowSingleTypePicker(true)
  }

  function openOavfPayment(registration: OavfRegistration) {
    setShowOavfPicker(false)
    setOavfPaymentTarget(registration)
  }

  function openHonoraryPayment(registration: HonoraryMemberRegistration) {
    setShowHonoraryPicker(false)
    setHonoraryPaymentTarget(registration)
  }

  function openAssociatePayment(registration: AssociateMemberRegistration) {
    setShowAssociatePicker(false)
    setAssociatePaymentTarget(registration)
  }

  function openCouncilBoardPayment(registration: CouncilBoardRegistration) {
    setShowCouncilBoardPicker(false)
    setCouncilBoardPaymentTarget(registration)
  }

  // ── Delete ──
  const deleteTroopPaymentGroup = useTroopsStore((s) => s.deletePaymentGroup)
  const deleteBcPaymentGroup = useBarangayCommitteeStore((s) => s.deletePaymentGroup)
  const deleteDcPaymentGroup = useDistrictCommitteeStore((s) => s.deletePaymentGroup)
  const deleteTgPaymentGroup = useTrefoilGuildStore((s) => s.deletePaymentGroup)
  const deleteIccgPaymentGroup = useIccgMemberStore((s) => s.deletePaymentGroup)
  const updateOavfRegistration = useOavfStore((s) => s.updateRegistration)
  const updateHonoraryRegistration = useHonoraryMemberRegistrationStore((s) => s.updateRegistration)
  const updateAssociateRegistration = useAssociateMemberRegistrationStore(
    (s) => s.updateRegistration
  )
  const updateCouncilBoardRegistration = useCouncilBoardRegistrationStore(
    (s) => s.updateRegistration
  )

  // ── Print Council Share Receipt — the SECOND, internal receipt for the Council's own
  // retained share of a Troop/ICCG Membership Fee remittance (see
  // usePrintCouncilShareReceiptModal's own doc comment). Only Troops/ICCG have this
  // pass-through split (see groupRosterRows above — BC/DC/TG rows always carry
  // councilShareAmount: 0), so only those two row types get stamped. A combined row spanning
  // several entities/types gets ONE combined council-share receipt covering all of them at
  // once, same "isang resibo, isang entry" treatment as the member-facing receipt above.
  const setTroopMembershipCouncilShareReceipt = useTroopsStore(
    (s) => s.setMembershipCouncilShareReceipt
  )
  const setIccgCouncilShareReceipt = useIccgMemberStore((s) => s.setCouncilShareReceipt)
  const [councilReceiptType, setCouncilReceiptType] = useState<ReceiptKind>('service_invoice')
  const [councilReceiptTarget, setCouncilReceiptTarget] = useState<DisplayPaymentRow | null>(null)
  const councilShareTarget: CouncilShareReceiptTarget | null = councilReceiptTarget
    ? {
        key: councilReceiptTarget.id,
        label: joinLabels(councilReceiptTarget.rows.map((x) => x.entityLabel)),
        ...councilShareReceiptContents(allRows, councilReceiptTarget.rows),
        payorName: councilReceiptTarget.receipt?.payorName ?? councilReceiptTarget.paidByName,
        existingReceipt: councilReceiptTarget.councilShareReceipt
      }
    : null

  function openCouncilShareReceipt(row: DisplayPaymentRow) {
    setCouncilReceiptType(row.councilShareReceipt?.receiptType ?? 'service_invoice')
    setCouncilReceiptTarget(row)
  }

  function handleCouncilSharePrinted(receipt: ReceiptRecord) {
    if (!councilReceiptTarget) return
    for (const row of councilReceiptTarget.rows) {
      if (row.councilShareAmount <= 0) continue
      if (row.type === 'troops') {
        setTroopMembershipCouncilShareReceipt({
          troopId: row.entityId,
          bulkKey: row.bulkKey,
          receipt
        })
      } else if (row.type === 'iccgRegistration') {
        setIccgCouncilShareReceipt({ bulkKey: row.bulkKey, receipt })
      } else if (row.type === 'oavf') {
        updateOavfRegistration(row.entityId, { councilShareReceipt: receipt })
      } else if (row.type === 'honoraryMember') {
        updateHonoraryRegistration(row.entityId, { councilShareReceipt: receipt })
      } else if (row.type === 'associateMember') {
        updateAssociateRegistration(row.entityId, { councilShareReceipt: receipt })
      }
    }
  }

  const [deleteTarget, setDeleteTarget] = useState<DisplayPaymentRow | null>(null)

  function handleConfirmDelete() {
    if (!deleteTarget) return
    for (const row of deleteTarget.rows) {
      switch (row.type) {
        case 'troops':
          deleteTroopPaymentGroup({ troopId: row.entityId, bulkKey: row.bulkKey })
          break
        case 'barangayCommittee':
          deleteBcPaymentGroup({ barangayCommitteeId: row.entityId, bulkKey: row.bulkKey })
          break
        case 'districtCommittee':
          deleteDcPaymentGroup({ districtCommitteeId: row.entityId, bulkKey: row.bulkKey })
          break
        case 'trefoilGuild':
          deleteTgPaymentGroup({ trefoilGuildId: row.entityId, bulkKey: row.bulkKey })
          break
        case 'iccgRegistration':
          deleteIccgPaymentGroup(row.bulkKey)
          break
        case 'oavf':
          // No separate payment record to remove — the fee/AR fields live on the registration
          // itself, so "deleting" this payment means reverting it back to unpaid (same pattern
          // as the single-applicant modules' own Payment tabs used before this page existed).
          updateOavfRegistration(row.entityId, {
            membershipFeeTotal: 0,
            membershipFeeCouncilShare: 0,
            arNumber: '',
            arDate: '',
            processedByName: '',
            receipt: undefined,
            councilShareReceipt: undefined
          })
          break
        case 'honoraryMember':
        case 'associateMember': {
          // Same "revert to unpaid" as OAVF just above — exactly what each module's own page
          // resets when deleting a payment there.
          const unpaid = {
            membershipFeeTotal: 0,
            membershipFeeCouncilShare: 0,
            arNumber: '',
            arDate: '',
            processedByName: '',
            receipt: undefined,
            councilShareReceipt: undefined
          }
          if (row.type === 'honoraryMember') updateHonoraryRegistration(row.entityId, unpaid)
          else updateAssociateRegistration(row.entityId, unpaid)
          break
        }
        case 'councilBoard':
          // Back to unpaid — only the payment fields; the filing's rows and ALLOCATION amounts
          // are the form's own and stay as typed.
          updateCouncilBoardRegistration(row.entityId, {
            arNumber: '',
            arDate: '',
            processedByName: '',
            receipt: undefined
          })
          break
      }
    }
    setDeleteTarget(null)
  }
  async function handleReprint(row: DisplayPaymentRow) {
    const { receipt } = row
    if (!receipt) return
    const result = await runPrint(row.id, () => printReceipt(receipt, printerDeviceName))
    if (!result.ok) toast.error(t(printFailureKey(result, 'receipts.toast.printFailed')))
  }

  const columns: Column<DisplayPaymentRow>[] = [
    {
      key: 'type',
      header: t('payments.table.type'),
      render: (r) =>
        r.rows.length > 1
          ? t('payments.table.combinedType', { count: r.rows.length })
          : typeLabels[r.rows[0].type]
    },
    {
      key: 'entityLabel',
      header: t('payments.table.entity'),
      render: (r) => joinLabels(r.rows.map((x) => x.entityLabel))
    },
    {
      key: 'date',
      header: t('payments.table.date'),
      render: (r) => (r.date ? formatDate(r.date) : '—')
    },
    {
      key: 'categoryLabel',
      header: t('payments.table.category'),
      render: (r) =>
        joinLabels(
          r.rows.flatMap((x) => x.categoryLabel.split(', ')),
          4
        )
    },
    { key: 'paidByName', header: t('payments.table.paidBy') },
    {
      key: 'totalAmount',
      header: t('payments.table.amount'),
      render: (r) => `₱${formatAmount(r.totalAmount)}`
    },
    actionsColumn<DisplayPaymentRow>(
      (r) => (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
          {r.receipt && (
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Printer size={13} />}
              loading={printingId === r.id}
              disabled={printingId !== null}
              onClick={() => handleReprint(r)}
              title={t('receipts.printButton')}
            />
          )}
          {r.councilShareAmount > 0 && canManageRow(r) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => openCouncilShareReceipt(r)}
              title={
                r.councilShareReceipt
                  ? t('payments.table.reprintCouncilShare')
                  : t('payments.table.printAndRecordCouncilShare')
              }
            >
              <Landmark size={13} />
            </Button>
          )}
          {canManageRow(r) && (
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
      ),
      t('common.actions')
    )
  ]
  const { hiddenColumns, toggleColumn } = useColumnVisibility(columns)

  return (
    <motion.div
      key="payments"
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className="page-wrapper"
    >
      <PageHeader
        title={t('payments.title')}
        subtitle={t('payments.subtitle')}
        icon={<Wallet2 size={18} />}
        actions={
          <>
            {/* Each button says which registrations it pays for — the two flows cover
                different types (one applicant at a time vs. a district's groups at once). */}
            <Tooltip content={t('payments.recordSingleButtonTooltip')} side="bottom">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus size={13} />}
                onClick={handleRecordSinglePayment}
                disabled={singlePaymentTypes.length === 0}
              >
                {t('payments.recordSingleButton')}
              </Button>
            </Tooltip>
            <Tooltip content={t('payments.recordButtonTooltip')} side="bottom">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus size={13} />}
                onClick={() => setShowReceiptTypePicker(true)}
              >
                {t('payments.recordButton')}
              </Button>
            </Tooltip>
          </>
        }
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('payments.searchPlaceholder')}
        count={filteredRows.length}
        columnsSlot={
          <ColumnsButton columns={columns} hiddenColumns={hiddenColumns} onToggle={toggleColumn} />
        }
      />

      <Card padding="0px">
        <DataTable
          columns={columns}
          data={filteredRows}
          hiddenColumns={hiddenColumns}
          emptyMessage={t('payments.empty')}
        />
      </Card>

      <ReceiptTypePickerModal
        open={showReceiptTypePicker}
        onOpenChange={setShowReceiptTypePicker}
        onSelect={handlePickReceiptType}
      />

      <RecordCombinedBulkPaymentModal
        open={showCombinedForm}
        onOpenChange={setShowCombinedForm}
        initialReceiptType={recordReceiptType}
      />

      <SinglePaymentTypePickerModal
        open={showSingleTypePicker}
        onOpenChange={setShowSingleTypePicker}
        options={singlePaymentTypes.map((type) => ({ type, label: typeLabels[type] }))}
        onSelect={openSinglePaymentPicker}
      />

      <OavfPaymentPickerModal
        open={showOavfPicker}
        onOpenChange={setShowOavfPicker}
        onPick={openOavfPayment}
      />

      <RecordOavfPaymentModal
        open={!!oavfPaymentTarget}
        onOpenChange={(open) => !open && setOavfPaymentTarget(null)}
        registration={oavfPaymentTarget}
      />

      <HonoraryMemberPaymentPickerModal
        open={showHonoraryPicker}
        onOpenChange={setShowHonoraryPicker}
        onPick={openHonoraryPayment}
      />

      <RecordHonoraryMemberPaymentModal
        open={!!honoraryPaymentTarget}
        onOpenChange={(open) => !open && setHonoraryPaymentTarget(null)}
        registration={honoraryPaymentTarget}
        initialReceiptType="acknowledgment_receipt"
      />

      <AssociateMemberPaymentPickerModal
        open={showAssociatePicker}
        onOpenChange={setShowAssociatePicker}
        onPick={openAssociatePayment}
      />

      <RecordAssociateMemberPaymentModal
        open={!!associatePaymentTarget}
        onOpenChange={(open) => !open && setAssociatePaymentTarget(null)}
        registration={associatePaymentTarget}
        initialReceiptType="acknowledgment_receipt"
      />

      <CouncilBoardPaymentPickerModal
        open={showCouncilBoardPicker}
        onOpenChange={setShowCouncilBoardPicker}
        onPick={openCouncilBoardPayment}
      />

      <RecordCouncilBoardPaymentModal
        open={!!councilBoardPaymentTarget}
        onOpenChange={(open) => !open && setCouncilBoardPaymentTarget(null)}
        registration={councilBoardPaymentTarget}
        initialReceiptType="acknowledgment_receipt"
      />

      <PrintCouncilShareReceiptModal
        target={councilShareTarget}
        defaultCashierName={currentUser?.fullName ?? ''}
        onClose={() => setCouncilReceiptTarget(null)}
        onPrinted={handleCouncilSharePrinted}
        initialReceiptType={councilReceiptType}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title={t('payments.confirmDelete.title')}
        message={t('payments.confirmDelete.message', {
          category: deleteTarget
            ? joinLabels(
                deleteTarget.rows.flatMap((x) => x.categoryLabel.split(', ')),
                4
              )
            : '',
          entity: deleteTarget ? joinLabels(deleteTarget.rows.map((x) => x.entityLabel)) : ''
        })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </motion.div>
  )
}
