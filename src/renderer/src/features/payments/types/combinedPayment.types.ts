import type { ReceiptRecord } from '@/shared/types/receipt.types'

export type PaymentType =
  | 'troops'
  | 'barangayCommittee'
  | 'districtCommittee'
  | 'trefoilGuild'
  | 'iccgRegistration'
  | 'oavf'
  | 'honoraryMember'
  | 'associateMember'
  | 'councilBoard'

/** The single-applicant types — no roster to bulk-pay, so each is recorded one registration at
 *  a time through the Payments page's own "Record Payment" button, not the combined flow.
 *  Council Board joins them: its one filing a year is paid as a whole, for the form's own
 *  ALLOCATION Grand Total. */
export type SinglePaymentType = Extract<
  PaymentType,
  'oavf' | 'honoraryMember' | 'associateMember' | 'councilBoard'
>

/** One underlying store's own bulk-payment transaction, reshaped into the Payments page's
 *  common row shape — one per `bulkKey` within its own store, same as before the combined
 *  cross-type recording flow existed. Multiple of these can now share one printed receipt (see
 *  DisplayPaymentRow) when recorded together via RecordCombinedBulkPaymentModal. */
export interface CombinedPaymentRow {
  type: PaymentType
  id: string
  bulkKey: string
  entityId: string
  entityLabel: string
  date: string
  categoryLabel: string
  paidByName: string
  totalAmount: number
  receipt?: ReceiptRecord
  councilShareAmount: number
  /** What the Council keeps of each fee on this row: its share of Membership, all of a Troop Fee
   *  or Thinking Day. So this can add up to more than councilShareAmount. */
  councilShareByFee?: Record<string, number>
  councilShareReceipt?: ReceiptRecord
}

/** One row of the Payments page's table — either a single CombinedPaymentRow shown as-is, or
 *  several of them grouped together because they were recorded in the same combined bulk
 *  payment and share one physical receipt (same receiptType + receiptNumber + date). Editing,
 *  deleting, reprinting, or council-share-receipting a grouped row acts on every row it
 *  contains at once — it's one real-world remittance event, not several. */
export interface DisplayPaymentRow {
  id: string
  rows: CombinedPaymentRow[]
  date: string
  paidByName: string
  totalAmount: number
  receipt?: ReceiptRecord
  councilShareAmount: number
  councilShareReceipt?: ReceiptRecord
}

/** One entity a cashier can check off in the combined cross-type bulk payment flow — always
 *  computed for a single, already-fixed ReceiptKind (see ReceiptTypePickerModal, picked before
 *  this flow's screen even opens), so unlike the single-entity Record Bulk Payment modals there
 *  is no in-form AR/SI toggle to react to. Bills only what the entity hasn't paid yet this
 *  registration year (see lib/registrationYear.ts): its member id lists, counts and fee amounts
 *  already leave out members and flat fees that are paid. Beyond that it pays everyone at once
 *  — the combined flow doesn't support holding out individual members the way the
 *  single-entity forms did, which keeps a multi-entity selection screen tractable. */
export type CombinedEntityCandidate =
  | {
      key: string
      type: 'troops'
      entityId: string
      entityName: string
      payorName?: string
      previewAmount: number
      memberCount: number
      activeMemberIds: string[]
      membershipRate: number
      leaderCount: number
      troopFeeAmount: number
      thinkingDayFeeAmount: number
    }
  | {
      key: string
      type: 'barangayCommittee' | 'districtCommittee' | 'trefoilGuild'
      entityId: string
      entityName: string
      previewAmount: number
      memberCount: number
      activeMemberIds: string[]
      membershipRate: number
      groupFeeAmount: number
    }
  | {
      key: string
      type: 'iccgRegistration'
      entityId: string
      entityName: string
      previewAmount: number
      memberCount: number
      girlMemberIds: string[]
      adultMemberIds: string[]
      amountPerGirl: number
      amountPerAdult: number
      councilShareAmountPerGirl: number
      councilShareAmountPerAdult: number
    }
