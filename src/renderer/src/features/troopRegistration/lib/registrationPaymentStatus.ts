import {
  membershipFeeCouncilShareRatio,
  type TroopRegistration
} from '../types/troopRegistration.types'
import type { ScoutMember, Troop } from '@/features/troops/types/troop.types'
import type { ReceiptRecord } from '@/shared/types/receipt.types'

// The rates a troop owes are whatever its most recently filed Troop Registration recorded —
// same "current state" pattern the Payment tab itself uses to look up what a troop owes (see
// troops/hooks/useRecordBulkPaymentModal.ts's own findLatestRegistration).
function findLatestRegistration(
  registrations: TroopRegistration[],
  troopId: string
): TroopRegistration | undefined {
  return [...registrations]
    .filter((r) => r.troopId === troopId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

/** The Council-retained share of one individual 'membership' MemberPayment — its gross amount
 *  × the troop's latest filed registration's own council-share ratio. Used wherever a
 *  per-payment (not per-registration aggregate) figure is needed, e.g. Daily Collections'
 *  MEM. REG column and running-balance total (useDailyCollectionsTab.ts) — those show one row
 *  per payment, not one per registration, so they can't reuse findRecordedMembershipPayment's
 *  aggregate. Zero when the troop has no filed registration to pull a rate from. Also used for
 *  a Troop's own 'leader_membership' FlatFeePayments (same ratio, same share math) — it only
 *  reads `.amount`, so either payment shape works. */
export function membershipPaymentCouncilShare(
  payment: { amount: number },
  troopId: string,
  registrations: TroopRegistration[]
): number {
  const registration = findLatestRegistration(registrations, troopId)
  if (!registration) return 0
  return payment.amount * membershipFeeCouncilShareRatio(registration.remittance)
}

// A 'membership' MemberPayment and a 'leader_membership' FlatFeePayment both count toward the
// registration's council-retained share (see FlatFeeCategory's own comment on why) — this
// pulls the qualifying amount/date/receipt out of either shape into one common list so
// findRecordedMembershipPayment/findReceiptedCouncilShares below don't have to special-case
// which structure each one lives in.
interface QualifyingPayment {
  amount: number
  date: string
  receipt?: ReceiptRecord
  councilShareReceipt?: ReceiptRecord
}

// A troop's filings, oldest first — same-day filings by when each was created, so a re-filing
// made later the same day comes after the one it follows.
function troopFilings(registrations: TroopRegistration[], troopId: string): TroopRegistration[] {
  return registrations
    .filter((r) => r.troopId === troopId)
    .sort(
      (a, b) => a.dateApplied.localeCompare(b.dateApplied) || a.createdAt.localeCompare(b.createdAt)
    )
}

// The filing a payment made on `date` counts toward: the troop's latest filing dated on or
// before it. Filing again — for added members, or for a new School Year — never takes earlier
// payments away from the filing they were made under. Undefined for a payment dated before the
// troop's first filing.
function filingInEffect(filings: TroopRegistration[], date: string): TroopRegistration | undefined {
  let inEffect: TroopRegistration | undefined
  for (const filing of filings) {
    if (filing.dateApplied > date) break
    inEffect = filing
  }
  return inEffect
}

function qualifyingPayments(
  registration: TroopRegistration,
  registrations: TroopRegistration[],
  scoutMembers: ScoutMember[],
  troops: Troop[]
): QualifyingPayment[] {
  const memberPayments = scoutMembers
    .filter((m) => m.troopId === registration.troopId)
    .flatMap((m) => m.payments ?? [])
    .filter((p) => p.category === 'membership')
  const troop = troops.find((t) => t.id === registration.troopId)
  const leaderPayments = (troop?.flatFeePayments ?? []).filter(
    (p) => p.category === 'leader_membership'
  )
  const filings = troopFilings(registrations, registration.troopId)
  return [...memberPayments, ...leaderPayments]
    .filter((p) => filingInEffect(filings, p.date)?.id === registration.id)
    .map((p) => ({
      amount: p.amount,
      date: p.date,
      receipt: p.receipt,
      councilShareReceipt: p.councilShareReceipt
    }))
}

export interface RecordedMembershipPayment {
  /** The Council-retained share of what's actually been collected so far toward this
   *  registration — every qualifying 'membership'/'leader_membership' payment's amount,
   *  summed, × this registration's own council-share ratio. Deliberately NOT the filing's
   *  full typed total (councilRetainedMembershipShare(reg.remittance)) — a partial collection
   *  (e.g. only 1 of 10 filed members paid so far) should only credit the Council for what was
   *  actually handed over, the same "derive from what the Payment tab actually recorded"
   *  principle that decides whether this counts as paid at all. */
  amount: number
  /** The most recent qualifying payment's date/receipt — what a Cash Receipts row shows. */
  date: string
  receipt?: ReceiptRecord
}

/** Whether — and how much of — this registration's council-retained share of the GSP
 *  Membership Fee has actually been collected, derived entirely from the Payment tab's own
 *  bulk-payment ledger (ScoutMember.payments + the Troop's own 'leader_membership'
 *  FlatFeePayments, both written by addBulkPayment in troops.store.ts) instead of a separate
 *  recorded-payment flag, so there's only ever one place ("Record Bulk Payment" on the Payment
 *  tab) that marks a Membership Fee as paid. Counts the payments made while this filing was the
 *  troop's latest (see filingInEffect above): a filing stays Paid after the troop files again,
 *  and a re-filing for added members shows Paid only once they pay. */
export function findRecordedMembershipPayment(
  registration: TroopRegistration,
  registrations: TroopRegistration[],
  scoutMembers: ScoutMember[],
  troops: Troop[]
): RecordedMembershipPayment | undefined {
  const payments = qualifyingPayments(registration, registrations, scoutMembers, troops)
  if (payments.length === 0) return undefined
  const ratio = membershipFeeCouncilShareRatio(registration.remittance)
  const totalCollected = payments.reduce((sum, p) => sum + p.amount, 0)
  const latestPayment = [...payments].sort((a, b) => b.date.localeCompare(a.date))[0]
  return {
    amount: totalCollected * ratio,
    date: latestPayment.date,
    receipt: latestPayment.receipt
  }
}

export interface ReceiptedCouncilShare {
  /** The Council-retained share of the qualifying payments this one council-share receipt
   *  covers — never a partial/pending amount still waiting on that second receipt. */
  amount: number
  /** That council-share receipt's own date — when Council recognized this income, not when
   *  the Troop-level payment was originally collected. */
  date: string
  receipt: ReceiptRecord
}

/** This registration's council-retained share of the GSP Membership Fee that has been receipted
 *  a SECOND time via "Print Council Share Receipt" (see PrintCouncilShareReceiptModal), one entry
 *  per council-share receipt — the actual trigger for recognizing this money as Council income
 *  in Cash Receipts/SCRD/Budget (see registrationCashReceipts.ts's fromTroopRegistrations). One
 *  per receipt so each posts on its own date: a later receipt (e.g. for members a troop added)
 *  never moves an earlier one's income into its own month. Deliberately a SEPARATE function from
 *  findRecordedMembershipPayment above, which reflects only whether the Troop Leader has paid
 *  (drives the Registrations tab's Paid/Unpaid badge) — a payment can sit "Paid" for a while
 *  with nothing here, until staff actually prints the Council's own receipt for its cut. Only
 *  ever counts payments that qualify for findRecordedMembershipPayment in the first place (same
 *  troop/filing-in-effect rules), further narrowed to the ones whose councilShareReceipt has
 *  been stamped. Oldest receipt first. */
export function findReceiptedCouncilShares(
  registration: TroopRegistration,
  registrations: TroopRegistration[],
  scoutMembers: ScoutMember[],
  troops: Troop[]
): ReceiptedCouncilShare[] {
  const collectedByReceipt = new Map<string, { collected: number; receipt: ReceiptRecord }>()
  for (const p of qualifyingPayments(registration, registrations, scoutMembers, troops)) {
    const receipt = p.councilShareReceipt
    if (!receipt) continue
    const key = `${receipt.receiptType}|${receipt.receiptNumber}|${receipt.date}`
    const entry = collectedByReceipt.get(key)
    if (entry) entry.collected += p.amount
    else collectedByReceipt.set(key, { collected: p.amount, receipt })
  }
  const ratio = membershipFeeCouncilShareRatio(registration.remittance)
  return [...collectedByReceipt.values()]
    .map(({ collected, receipt }) => ({ amount: collected * ratio, date: receipt.date, receipt }))
    .sort((a, b) => a.date.localeCompare(b.date))
}
