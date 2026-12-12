// The national GSP "Troop Registration Form" the Council files with National HQ once per
// troop per school year. The SAVED record is frozen (see troopRegistration.store.ts) — a
// past year's export of a filing nobody reopens still reprints exactly as filed. The LIVE
// edit form is not, though: its own Troop Members table re-syncs to the Troop's current
// active roster on every open (see useTroopRegistrationForm.ts's roster-sync effect), so
// re-saving an older filing after the roster's grown persists that current roster, not the
// original one.

export interface RegistrationLeader {
  /** "Troop Leader", "Co-Leader", ... — repeatable, defaults to those two rows. */
  position: string
  name: string
  /** The form's "T/NT" column. */
  trained: boolean
  rboStatus: 'old' | 'new'
  birthdate?: string
  beneficiary?: string
}

export interface RegistrationMember {
  /** Links back to the roster row this was filled from, if any — a member typed in fresh
   *  for this filing (not yet on the roster) simply has none. */
  scoutMemberId?: string
  patrol: string
  fullName: string
  birthdate: string
  gradeYear?: string
  regStatus: 'new' | 're-reg'
  beneficiary?: string
}

// The form's own top-right age-level checkboxes — same taxonomy/order as the app's
// TROOP_LEVELS (features/troops/types/troop.types.ts), kept as its own field since this one
// is frozen per filing while a Troop's `level` can keep changing year to year.
export const REGISTRATION_AGE_LEVELS = ['Twinkler', 'Star', 'Junior', 'Senior', 'Cadet'] as const
export type RegistrationAgeLevel = (typeof REGISTRATION_AGE_LEVELS)[number]

export interface RegistrationRemittance {
  membershipFeeGirlsReReg: number
  membershipFeeGirlsNew: number
  membershipFeeLeaderReReg: number
  membershipFeeLeaderNew: number
  membershipFeeCoLeaderReReg: number
  membershipFeeCoLeaderNew: number
  // The GSP Membership Fee lines above are the FULL amount remitted per member (e.g. ₱50)
  // — most of that is forwarded on to National HQ, not the Council's own income. These two
  // rates say how much of each peso actually stays with the Council (e.g. ₱10 of every
  // ₱50) — kept as editable fields rather than a hardcoded ratio since National's split can
  // change. See councilRetainedMembershipShare() below for how they're applied; only the
  // resulting share (not the full remitted total) is what posts to the Council Budget/Cash
  // Receipts (see useTroopRegistrationForm.ts's remittance-voucher sync).
  membershipFeePerMemberTotal: number
  membershipFeePerMemberCouncilShare: number
  programDevelopmentFund: number
  mutualAssistanceFundContribution: number
  magazineSubscriptionFee: number
  /** Flat per-troop fee, e.g. ₱10 — fully retained by the Council (paper form has no
   *  national/council split for this one, unlike the membership fee above). */
  thinkingDayFee: number
  totalRemittance: number
}

export function emptyRemittance(): RegistrationRemittance {
  return {
    membershipFeeGirlsReReg: 0,
    membershipFeeGirlsNew: 0,
    membershipFeeLeaderReReg: 0,
    membershipFeeLeaderNew: 0,
    membershipFeeCoLeaderReReg: 0,
    membershipFeeCoLeaderNew: 0,
    membershipFeePerMemberTotal: 50,
    membershipFeePerMemberCouncilShare: 10,
    programDevelopmentFund: 0,
    mutualAssistanceFundContribution: 0,
    magazineSubscriptionFee: 0,
    thinkingDayFee: 10,
    totalRemittance: 0
  }
}

/** What fraction of every peso of GSP Membership Fee actually stays with the Council (the rest
 *  is a pass-through forwarded to National HQ) — e.g. ₱10 council share / ₱50 per-member total
 *  = 0.2. Zero when the per-member total rate is unset/zero (avoids a divide-by-zero) rather
 *  than throwing. Shared by councilRetainedMembershipShare below (applied to this filing's own
 *  typed totals) and registrationPaymentStatus.ts's findRecordedMembershipPayment (applied to
 *  what the Payment tab has actually collected so far, which can be less than the filing's
 *  full typed total). */
export function membershipFeeCouncilShareRatio(remittance: RegistrationRemittance): number {
  if (remittance.membershipFeePerMemberTotal <= 0) return 0
  return remittance.membershipFeePerMemberCouncilShare / remittance.membershipFeePerMemberTotal
}

/** The flat GSP membership fee charged per Re-Reg/New entry on the Girls/Leader/Co-Leader
 *  breakdown — e.g. 12 people × ₱27.75 = ₱333.00. */
export const GSP_MEMBERSHIP_FEE_PER_MEMBER = 27.75
/** B. Program Development Fund's own flat rate per Girls/Leader/Co-Leader headcount. */
export const PROGRAM_DEVELOPMENT_FUND_PER_MEMBER = 7
/** C. Contribution to the Mutual Assistance Fund's own flat rate per headcount. */
export const MUTUAL_ASSISTANCE_FUND_PER_MEMBER = 4
/** D. GS Magazine Troop Subscription Fee's own flat rate per headcount. */
export const MAGAZINE_SUBSCRIPTION_FEE_PER_MEMBER = 1.25

/** However many people fall in the Girls/Leader/Co-Leader Re-Reg+New breakdown, summed —
 *  the shared headcount that A/B/C/D's own flat per-member rates all multiply against. */
export function membershipFeeHeadcount(remittance: RegistrationRemittance): number {
  return (
    remittance.membershipFeeGirlsReReg +
    remittance.membershipFeeGirlsNew +
    remittance.membershipFeeLeaderReReg +
    remittance.membershipFeeLeaderNew +
    remittance.membershipFeeCoLeaderReReg +
    remittance.membershipFeeCoLeaderNew
  )
}

/** The real "A. GSP Membership Fee" peso total: membershipFeeHeadcount() ×
 *  GSP_MEMBERSHIP_FEE_PER_MEMBER. Used for Total Remittance and the Council's retained share
 *  — the "A. GSP Membership Fee" line itself is left blank on the form/replica (dormant, same
 *  as the Girls/Leader/Co-Leader rows' own unused ₱ blanks), not printed anywhere. */
export function membershipFeeBreakdownTotal(remittance: RegistrationRemittance): number {
  return membershipFeeHeadcount(remittance) * GSP_MEMBERSHIP_FEE_PER_MEMBER
}

/** The portion of the GSP Membership Fee lines that's actually the Council's own income
 *  (the rest is a pass-through forwarded to National HQ) — e.g. total remitted ₱2,000 ×
 *  (₱10 council share / ₱50 per-member total) = ₱400 retained. */
export function councilRetainedMembershipShare(remittance: RegistrationRemittance): number {
  return membershipFeeBreakdownTotal(remittance) * membershipFeeCouncilShareRatio(remittance)
}

export interface CardsIssued {
  girlsFrom?: string
  girlsTo?: string
  adultsFrom?: string
  adultsTo?: string
}

export interface TroopRegistration {
  id: string
  troopId: string
  /** The paper form's top-left "NO." control number — blank on an unused booklet page, but
   *  editable here since Council staff do write one in once a copy is actually filed. */
  formNo?: string
  /** e.g. "2026-2027". */
  schoolYear: string
  dateApplied: string
  troopStatus: 'new' | 're-registered'
  ageLevel: RegistrationAgeLevel
  leaders: RegistrationLeader[]
  members: RegistrationMember[]
  submittedByName: string
  submittedByDate?: string
  notedByName?: string
  notedByDate?: string
  remittance: RegistrationRemittance
  troopNo?: string
  cardsIssued: CardsIssued
  girlsIdCardSeriesYear?: string
  adultsIdCardSeriesYear?: string
  troopFee?: number
  rorNo?: string
  rorDate?: string
  dccrNo?: string
  dateOfDeposit?: string
  branchCode?: string
  processedByName?: string
  processedByDate?: string
  /** Council Executive. */
  approvedByName?: string
  approvedByDate?: string
  /** @deprecated Vestigial — the auto-voucher-on-save mechanism this backed was removed (see
   *  registrationCashReceipts.ts's header comment); no code sets a new value here anymore. */
  linkedVoucherId?: string
  createdAt: string
  updatedAt: string
}
