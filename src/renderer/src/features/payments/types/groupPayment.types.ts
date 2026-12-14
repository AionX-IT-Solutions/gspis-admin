import type { Permission } from '@/app/lib/permissions'
import type { ReceiptRecord } from '@/shared/types/receipt.types'

export interface GroupPaymentEntity {
  id: string
  name: string
  /** Which of the Council's 33 districts this entity belongs to — read by the combined
   *  cross-type bulk payment flow (features/payments/hooks/useRecordCombinedBulkPaymentModal.ts)
   *  to filter the roster down to one district at a time. Optional since a few older records
   *  may predate the field being required on the entity's own form. */
  district?: string
  /** The flat Group Fee payments already recorded for this entity — read so the combined flow
   *  doesn't bill a Group Fee already paid this registration year. */
  flatFeePayments?: { date: string; amount: number; category: string }[]
}

/** One entity's active roster + latest-filed rates, indexed by entity id — the all-at-once
 *  counterpart to useActiveMemberIds/useLatestRegistration below. Those two are hooks
 *  parameterized by a single entityId, which the combined cross-type flow can't call in a loop
 *  over however many entities a district happens to have (Rules of Hooks). This computes the
 *  same data for every entity in one pass instead. */
export interface GroupEntityRosterInfo {
  /** Active members on the latest filing who haven't paid Membership yet this registration
   *  year — who a Membership payment bills. */
  unpaidMemberIds: string[]
  registration?: GroupLatestRegistration
}

export interface GroupBulkPaymentInput {
  entityId: string
  memberIds: string[]
  memberLines: { category: 'membership'; amountPerMember: number }[]
  flatLines: { category: string; amount: number }[]
  date: string
  paidByName: string
  /** Stamped identically onto every line this transaction creates — the Record Bulk Payment
   *  flow always prints a receipt. Lets the Payments page reprint it later from any row
   *  sharing this transaction's bulkPaymentId. */
  receipt?: ReceiptRecord
}

export interface GroupLatestRegistration {
  schoolYear: string
  dateApplied: string
  /** When this registration year began — payments from then on are already paid for it (see
   *  lib/registrationYear.ts's registrationYearStart). */
  yearStart: string
  membershipRate: number
  /** This registration year's Group Fee — the highest any of its filings set (see
   *  lib/registrationYear.ts's registrationYearFee), before subtracting what's been paid. */
  groupFeeAmount: number
  /** Chairman (or equivalent high official) who signed this entity's latest filed registration
   *  — Barangay/Trefoil Guild's own `submittedByName`, District Committee's own `notedByName`.
   *  Suggested as the combined Record Bulk Payment flow's default "Paid By" (see
   *  useRecordCombinedBulkPaymentModal.ts), same role Troops' own leader name plays there. */
  payorName?: string
}

/** One "roster + flat group fee" payment type (Barangay Committee, District Committee,
 *  Trefoil Guild) — these three modules' own Record Bulk Payment store actions
 *  (addBulkPayment/updatePaymentGroup/deletePaymentGroup) differ only in entity id field name
 *  and which FlatFeeCategory string the group fee uses. The combined cross-type bulk payment
 *  flow (useRecordCombinedBulkPaymentModal.ts) reads all three through this one config shape
 *  instead of three separately hardcoded blocks; each module's own Zustand store is untouched
 *  — a config's `addBulkPayment` just adapts the combined flow's one call shape to that store's
 *  own field names (e.g. `barangayCommitteeId` vs `districtCommitteeId`). */
export interface GroupPaymentTypeConfig {
  /** Stable key for this type, e.g. 'barangayCommittee' — also the i18n prefix: every label
   *  this flow shows reads `t(`${key}.payment.*`)`, matching each module's own existing
   *  translation strings verbatim (so no new i18n keys were needed for the generic flow). */
  key: string
  permission: Permission | undefined
  /** The flat per-group fee's own FlatFeeCategory string, e.g. 'bc_group_fee'. */
  groupFeeCategory: string
  /** The i18n key (under `${key}.payment.`) for the flat group fee's own label — each module
   *  already had its own name for this ('bcGroupFeeLabel' / 'dcGroupFeeLabel' /
   *  'tgGroupFeeLabel'), kept as-is rather than renamed to one shared key so no existing
   *  translation strings had to move. */
  groupFeeLabelKey: string
  useEntities: () => GroupPaymentEntity[]
  /** Every entity's active roster + latest-filed rates in one pass — see GroupEntityRosterInfo. */
  useRosterIndex: () => Map<string, GroupEntityRosterInfo>
  addBulkPayment: (input: GroupBulkPaymentInput) => void
}
