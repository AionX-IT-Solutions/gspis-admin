// The national GSP "Catholic Guiding Section (CGS) Membership Registration Form" — filed
// once per school/troop per school year, listing that school's CGS-registered girl and adult
// members. Tied to an existing GSP Troop (the form's own "Registered with GSP Troop No."
// field), same as features/troopRegistration, but far simpler: no patrols, no leader T/NT/
// RBO tracking, and a flat Girls/Adults fee split instead of a lettered A–D remittance.
// Frozen at save time so a past filing always reprints exactly as filed, even if the Troop
// changes later.

export interface IccgGirlMember {
  /** Links back to the persistent roster row (features/iccgRegistration/types/
   *  iccgMember.types.ts) this was filled from, if any — a member typed in fresh for this
   *  filing (not yet on the roster) simply has none. */
  memberId?: string
  /** "Last Name, First Name, M.I." per the form's own column heading. */
  fullName: string
  gradeYear?: string
  email?: string
}

export interface IccgAdultMember {
  memberId?: string
  fullName: string
  email?: string
}

export interface IccgFee {
  /** The form's own "No. of Girls: ___  P ___" line — the headcount is never stored here
   *  since it's always derivable from `girls.length` (same reasoning as
   *  features/trefoilGuild's RegistrationMember re-reg/new counts). Always headcount ×
   *  (feePerMemberTotal - feePerMemberCouncilShare) below — the DEPOSIT portion (₱15/member),
   *  not the full ₱20/member fee — matching this box's own AR No./Date Deposited/DCCR No.
   *  fields, which track what gets walked to the bank, not what the troop was charged. */
  amountGirls: number
  amountAdults: number
  /** amountGirls + amountAdults — the form's own "Total" box, and what the Membership Daily
   *  Collection Report reads as this troop's Total Amount Deposited (see
   *  membershipCollectionRows.ts's applyIccgRegistrationDeposits). */
  total: number
  // The GSP Membership Fee is ₱20 per member — most of that (₱15) is forwarded to National
  // HQ, not the Council's own income. These two rates say how much of each peso actually
  // stays with the Council (₱5 of every ₱20); only the resulting share (not the full amount
  // remitted) is what posts to the Council Budget/Cash Receipts — same "council share"
  // pattern as features/troopRegistration's own GSP Membership Fee. Not editable from the
  // registration page (no equivalent blank on the printed form either) — only the Payments
  // module's own bulk-payment flow reads/suggests these (see
  // useRecordCombinedBulkPaymentModal.ts), same as every other council-share-gated module's
  // own rate never showing on its registration page.
  feePerMemberTotal: number
  feePerMemberCouncilShare: number
  arNo?: string
  /** The AR's own issue date, printed right beside "AR No." on the same line — distinct from
   *  dateOfDeposit below (a later date, once that cash actually reaches the bank). */
  arDate?: string
  dateOfDeposit?: string
  dccrNo?: string
}

export function emptyFee(): IccgFee {
  return {
    amountGirls: 0,
    amountAdults: 0,
    total: 0,
    feePerMemberTotal: 20,
    feePerMemberCouncilShare: 5
  }
}

export interface IccgRegistration {
  id: string
  troopId: string
  school: string
  ageLevel?: string
  /** e.g. "2026-2027". */
  schoolYear: string
  dateApplied: string
  /** The form's own printed control number, e.g. "03559" (top-right corner). */
  formNo?: string
  seriesYear?: string
  girls: IccgGirlMember[]
  adults: IccgAdultMember[]
  /** CGS Adult Leader. */
  submittedByName: string
  submittedByDate?: string
  /** School Principal. */
  notedByName?: string
  notedByDate?: string
  /** GSP Council Registration Processor — signed on the Fee box itself (bottom-right of the
   *  printed form), not grouped with Submitted/Noted/Approved By's own signature stack. */
  processedByName?: string
  processedByDate?: string
  /** Council Executive. */
  approvedByName?: string
  fee: IccgFee
  /** @deprecated Vestigial — the auto-voucher-on-save mechanism this backed was removed (see
   *  registrationCashReceipts.ts's header comment); no code sets a new value here anymore. */
  linkedVoucherId?: string
  createdAt: string
  updatedAt: string
}
