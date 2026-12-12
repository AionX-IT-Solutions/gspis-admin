// The national GSP "Trefoil Guild Registration Form" the Council files with National HQ —
// mirrors features/barangayCommittee's BarangayCommitteeRegistration closely (no "Noted by"
// signatory, no "DCCR Sum No." line), minus the "Group Represented" roster column (the real
// Trefoil Guild form has no such column) and using "O.R. No." instead of "R.O.R. No." for the
// remittance paid-under field, matching the reference form exactly. Frozen at save time (see
// trefoilGuildRegistration.store.ts) so a past filing always reprints exactly as filed, even if
// the guild's roster changes later.

export interface RegistrationMember {
  /** Links back to the roster row this was filled from, if any — a member typed in fresh for
   *  this filing (not yet on the roster) simply has none. */
  memberId?: string
  position: string
  fullName: string
  birthdate?: string
  regStatus: 'new' | 're-reg'
  beneficiary?: string
}

export interface RegistrationRemittance {
  /** The printed form's own "Members" line is just ONE peso field ("Members: Re-reg___
   *  New___    P___") — Re-reg/New there are headcounts, not two separate amounts, and are
   *  never stored here since they're always derivable from `members[].regStatus` (see
   *  trefoilGuildRegistrationExport.ts) — storing a second copy would just be a second place
   *  for them to drift out of sync with the roster. */
  memberFeeTotal: number
  /** The flat per-member rate `memberFeeTotal` is expected to roughly track (default ₱50) —
   *  kept as its own editable field since the rate could change. No council-share field here
   *  — this fee is a pure pass-through and never posts to a voucher (see tgVoucher.ts). */
  memberFeePerMember: number
  programDevelopmentFund: number
  mutualAssistanceFundContribution: number
  /** A+B+C only, matching the printed form's own "Total Remittance" line — the T.G. Group Fee
   *  is a separate, council-retained figure printed in its own box (see tgGroupFee below), not
   *  folded into this total. */
  totalRemittance: number
}

export function emptyRemittance(): RegistrationRemittance {
  return {
    memberFeeTotal: 0,
    memberFeePerMember: 50,
    programDevelopmentFund: 0,
    mutualAssistanceFundContribution: 0,
    totalRemittance: 0
  }
}

// Per-member rates for the form's three remittance lines — together they make up the ₱50
// per-member fee (36.35 + 9.05 + 4.60), same split as District/Barangay Committee's own forms.
export const MEMBER_FEE_PER_MEMBER = 36.35
export const PROGRAM_DEVELOPMENT_FUND_PER_MEMBER = 9.05
export const MUTUAL_ASSISTANCE_FUND_PER_MEMBER = 4.6

const round2 = (n: number): number => Math.round(n * 100) / 100

/** The Members fee, Program Development Fund, and Mutual Assistance Fund lines for `headcount`
 *  registered members, each at its own per-member rate, and their A+B+C total — computed, never
 *  typed, so the remittance always matches who's actually on the filing. */
export function remittanceForHeadcount(
  base: RegistrationRemittance,
  headcount: number
): RegistrationRemittance {
  const memberFeeTotal = round2(headcount * MEMBER_FEE_PER_MEMBER)
  const programDevelopmentFund = round2(headcount * PROGRAM_DEVELOPMENT_FUND_PER_MEMBER)
  const mutualAssistanceFundContribution = round2(headcount * MUTUAL_ASSISTANCE_FUND_PER_MEMBER)
  return {
    ...base,
    memberFeeTotal,
    programDevelopmentFund,
    mutualAssistanceFundContribution,
    totalRemittance: round2(
      memberFeeTotal + programDevelopmentFund + mutualAssistanceFundContribution
    )
  }
}

export interface CardsIssued {
  adultsFrom?: string
  adultsTo?: string
}

export interface TrefoilGuildRegistration {
  id: string
  trefoilGuildId: string
  /** The physical booklet page's own "Nº" control number — blank on an unused page. */
  controlNo?: string
  /** The booklet's own print-run year ("Series 2014" on the physical form). */
  series?: string
  /** e.g. "2026-2027". */
  schoolYear: string
  dateApplied: string
  registrationStatus: 'new' | 're-registered'
  members: RegistrationMember[]
  /** TG Chairman. */
  submittedByName: string
  submittedByDate?: string
  remittance: RegistrationRemittance
  /** Flat fee, e.g. ₱200.00 — fully retained by the Council (the only remittance figure that
   *  is; see RegistrationRemittance's totalRemittance comment). Default matches the Council's
   *  own handwritten note on the reference form. */
  tgGroupFee?: number
  /** The reference form's own "Paid under O.R. No." field — an Official Receipt number, not
   *  the "R.O.R. No." wording District/Barangay Committee's own forms use. */
  orNo?: string
  orDate?: string
  dccrNo?: string
  dateOfDeposit?: string
  branchCode?: string
  cardsIssued: CardsIssued
  /** The form's own "ID Card Series Year" line, under No. of Cards Issued. */
  idCardSeriesYear?: string
  /** Registration Processor. */
  processedByName?: string
  /** Council Executive. */
  approvedByName?: string
  /** The approved Journal Voucher auto-created for this filing's Council-retained income
   *  (the T.G. Group Fee only) — see useTrefoilGuildRegistrationForm.ts. Re-saving updates
   *  this same voucher instead of creating a duplicate. Unset when no one with voucher-write
   *  permission has saved this filing yet, or on a filing predating this. */
  linkedVoucherId?: string
  createdAt: string
  updatedAt: string
}
