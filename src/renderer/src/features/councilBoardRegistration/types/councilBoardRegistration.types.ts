import type { ReceiptRecord } from '@/shared/types/receipt.types'

// The national GSP "Council Board Registration Form" (the National Copy) the Council files with
// National HQ once per school year — its own Council Board and Council Staff, same "frozen at
// save time, reprints exactly as filed" treatment as District Committee's own registration (see
// features/districtCommittee/types/districtCommitteeRegistration.types.ts).

export interface CouncilBoardRegistrationPerson {
  /** The Council Board directory entry (features/councilBoard) this row was saved into —
   *  unset on a Council Staff row, and on a board row saved by someone who can't edit that
   *  directory. */
  councilBoardMemberId?: string
  /** "Last Name, First Name, M.I." as typed — one column on the printed form. */
  name: string
  /** Free-typed, like the printed form's own blank — PRESIDENT_POSITION/
   *  STANDING_COMMITTEE_POSITION/GIRL_REPRESENTATIVE_POSITION below match against whatever's
   *  typed here (anchored patterns, not exact-list equality) to keep the ALLOCATION box's own
   *  headcount/rate buckets accurate without constraining what gets typed. */
  position: string
  birthdate?: string
  /** Unticked until someone picks Re-reg or New, like the paper's own boxes. */
  regStatus?: 'new' | 're-reg'
  email?: string
  /** One of GROUP_REPRESENTED_CODES' own codes (IPP, BSPC, ...) — the printed form's own back
   *  page spells out that this column takes a code, not free text. */
  groupRepresented?: string
  beneficiary?: string
}

// Council Staff's Position is free-typed too (see useCouncilBoardRegistrationForm.ts's own
// normalizing effect and CouncilBoardPeopleTable.tsx) — a newly-named staff row just defaults
// straight to this, the form's own B. MEMBERSHIP FEE naming just the one "Council Staff" rate
// regardless of a staff member's actual job title, but it can be retyped to anything. Kept as a
// one-entry constant (not a bare string literal) so the default and this comment stay together.
export const COUNCIL_STAFF_POSITIONS = ['Council Staff'] as const

// The printed form's own back page spells out a DIFFERENT, older code set verbatim (IPP/BSPC/
// TL/SPB/ML/SCC — see drawPdfBackPage/wBackPage's own legend, kept there as a faithful copy of
// the physical National HQ form) — but these picks are the Council's own actual current
// practice, the same CP/CB/DC/TL/YA/GR/CS codes as the Position legend, no longer the older
// set. TL is the one code both share.
export const GROUP_REPRESENTED_CODES = [
  // Not one of the form's own printed codes — lets a row be marked as deliberately answered
  // rather than just left blank/unfilled.
  { code: 'N/A', meaning: 'Not Applicable' },
  { code: 'TL', meaning: 'Troop Leader' },
  { code: 'CP', meaning: 'Council President' },
  { code: 'CB', meaning: 'Council Board' },
  { code: 'DC', meaning: 'District Committee' },
  { code: 'YA', meaning: 'Young Adult' },
  { code: 'GR', meaning: 'Girl Representative' },
  { code: 'CS', meaning: 'Council Staff' }
] as const

/** Dropdown options for Group Represented — the bare code is what's actually stored/printed
 *  (matching the form), the fuller "code — meaning" is just the on-screen label so staff don't
 *  need the back page open to remember what each one stands for. Preserves `currentValue` as
 *  its own option when set but not one of these codes, same pattern as groupRepresentedOptions'
 *  own sibling option-list helpers elsewhere in this app (e.g. troops.types.ts's
 *  troopLevelOptions). */
export function groupRepresentedOptions(currentValue?: string): { value: string; label: string }[] {
  const codes: string[] = GROUP_REPRESENTED_CODES.map((g) => g.code)
  const options = GROUP_REPRESENTED_CODES.map((g) => ({
    value: g.code,
    label: `${g.code} — ${g.meaning}`
  }))
  if (currentValue && !codes.includes(currentValue)) {
    return [...options, { value: currentValue, label: currentValue }]
  }
  return options
}

/** The printed form's ALLOCATION box. presidentAmount/boardMemberAmount/
 *  standingCommitteeAmount/councilStaffAmount/girlRepresentativeAmount are always computed
 *  (see councilBoardAllocationAmounts) — never hand-typed — from the B. MEMBERSHIP FEE rate
 *  table printed on the form's own back page (girlRepresentativeAmount's own ₱40/annum rate
 *  isn't on the printed form itself — it supersedes the form's stated flat ₱50.00 per the
 *  Council's own more current figure). The other four (Program Development Fund, Mutual
 *  Assistance Fund, Council Fee, Council Quota) have no given formula, so they stay typed.
 *  The *ReReg/*New fields print next to each amount — they default from the board/staff
 *  rows' own Re-reg/New tally (see useCouncilBoardRegistrationForm.ts's own fill effect) but,
 *  unlike the amounts, stay independently editable afterward: once a count holds any value it
 *  no longer re-syncs, so staff can correct it without it snapping back. */
export interface CouncilBoardAllocation {
  presidentAmount: number
  boardMemberAmount: number
  standingCommitteeAmount: number
  councilStaffAmount: number
  girlRepresentativeAmount: number
  programDevelopmentFund: number
  mutualAssistanceFund: number
  councilFee: number
  councilQuota: number
  presidentReReg: number
  presidentNew: number
  boardMemberReReg: number
  boardMemberNew: number
  standingCommitteeReReg: number
  standingCommitteeNew: number
  girlRepresentativeReReg: number
  girlRepresentativeNew: number
  councilStaffReReg: number
  councilStaffNew: number
}

export function emptyAllocation(): CouncilBoardAllocation {
  return {
    presidentAmount: 0,
    boardMemberAmount: 0,
    standingCommitteeAmount: 0,
    councilStaffAmount: 0,
    girlRepresentativeAmount: 0,
    programDevelopmentFund: 0,
    mutualAssistanceFund: 0,
    councilFee: 0,
    councilQuota: 0,
    presidentReReg: 0,
    presidentNew: 0,
    boardMemberReReg: 0,
    boardMemberNew: 0,
    standingCommitteeReReg: 0,
    standingCommitteeNew: 0,
    girlRepresentativeReReg: 0,
    girlRepresentativeNew: 0,
    councilStaffReReg: 0,
    councilStaffNew: 0
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100

/** The form's "Grand Total" — every allocation line added up. */
export function allocationGrandTotal(a: CouncilBoardAllocation): number {
  return round2(
    a.presidentAmount +
      a.boardMemberAmount +
      a.standingCommitteeAmount +
      a.councilStaffAmount +
      a.girlRepresentativeAmount +
      a.programDevelopmentFund +
      a.mutualAssistanceFund +
      a.councilFee +
      a.councilQuota
  )
}

export interface RegStatusCounts {
  reReg: number
  new: number
  /** Every named person in this bucket, regardless of whether Re-reg/New has been ticked yet
   *  — what the ALLOCATION box's own amount is computed from (see
   *  councilBoardAllocationAmounts). Someone with a name and a real position clearly owes that
   *  position's fee whether or not their Re-reg/New status has been filled in (a blank or
   *  NOT_APPLICABLE_POSITION board row is excluded before it ever reaches a bucket, so it
   *  never contributes here); reReg/new stay display-only counts for their own printed
   *  columns. Always >= reReg + new. */
  total: number
}

export const PRESIDENT_POSITION = /^\s*(council\s+)?president\s*$/i
/** Matches "Standing Committee" or "Standing Committee Member" — same anchored-string style as
 *  PRESIDENT_POSITION, not a loose substring match, since `position` is free-typed. */
export const STANDING_COMMITTEE_POSITION = /^\s*standing\s+committee(\s+member)?\s*$/i
/** Matches "Girl Representative" — the one other position billed at its own distinct rate
 *  (₱40/annum, see COUNCIL_BOARD_RATE_PER_YEAR) rather than the shared Board Member rate.
 *  Everything else on the board (Vice President, Secretary, Treasurer, District Committee,
 *  Troop Leaders Representative, Young Adult, a plain Board Member, ...) falls into the Board
 *  Member bucket below, matching the form's own "Other Council Officers/Board members"
 *  combined rate line — these are all just different titles for seats that happen to bill the
 *  same, not individually-rated positions of their own. */
export const GIRL_REPRESENTATIVE_POSITION = /^\s*girl\s+representative\s*$/i
/** Position text that means "doesn't hold a billable board seat" — blank, or some spelling of
 *  N/A — excluded from every ALLOCATION bucket entirely rather than falling through to the
 *  Board Member rate. A named row with a real (even unlisted) title still bills as Board
 *  Member, same as before; this only catches the explicitly-not-applicable case. */
export const NOT_APPLICABLE_POSITION = /^\s*(n\s*\/?\s*a|none)?\s*$/i

/** The exact "N/A" code from GROUP_REPRESENTED_CODES above (not a loose pattern — Group
 *  Represented is a controlled dropdown, so unlike Position, blank here just means "not filled
 *  in yet" and must still bill normally; only the explicit N/A pick means "not a billable
 *  seat"). */
function isGroupRepresentedNotApplicable(groupRepresented?: string): boolean {
  return groupRepresented?.trim().toUpperCase() === 'N/A'
}

/** Re-reg/New headcounts (plus each bucket's own total headcount) for the ALLOCATION box's
 *  President/Board Member/Standing Committee/Girl Representative/Council Staff lines —
 *  derived from the rows (named rows only, minus any marked NOT_APPLICABLE_POSITION or whose
 *  Group Represented is explicitly N/A) rather than typed, so they can never drift from who's
 *  actually on the filing. */
export function allocationHeadcounts(
  board: Pick<
    CouncilBoardRegistrationPerson,
    'name' | 'position' | 'regStatus' | 'groupRepresented'
  >[],
  staff: Pick<CouncilBoardRegistrationPerson, 'name' | 'regStatus'>[]
): {
  president: RegStatusCounts
  boardMember: RegStatusCounts
  standingCommittee: RegStatusCounts
  girlRepresentative: RegStatusCounts
  councilStaff: RegStatusCounts
} {
  const counts = () => ({ reReg: 0, new: 0, total: 0 })
  const result = {
    president: counts(),
    boardMember: counts(),
    standingCommittee: counts(),
    girlRepresentative: counts(),
    councilStaff: counts()
  }
  const tally = (target: RegStatusCounts, regStatus?: 'new' | 're-reg') => {
    target.total++
    if (regStatus === 're-reg') target.reReg++
    else if (regStatus === 'new') target.new++
  }
  for (const p of board) {
    if (!p.name.trim()) continue
    if (NOT_APPLICABLE_POSITION.test(p.position)) continue
    if (isGroupRepresentedNotApplicable(p.groupRepresented)) continue
    const target = PRESIDENT_POSITION.test(p.position)
      ? result.president
      : STANDING_COMMITTEE_POSITION.test(p.position)
        ? result.standingCommittee
        : GIRL_REPRESENTATIVE_POSITION.test(p.position)
          ? result.girlRepresentative
          : result.boardMember
    tally(target, p.regStatus)
  }
  for (const p of staff) {
    if (p.name.trim()) tally(result.councilStaff, p.regStatus)
  }
  return result
}

// B. MEMBERSHIP FEE, from the printed form's own back page — membership is triennial (valid
// for 3 years, non-transferable), and every rate below is the per-annum figure the form prints
// before its own "x 3 years = [total]" line. Re-reg and New cost the same; the form's own rate
// table makes no distinction between them. girlRepresentative is the one rate not on the
// printed form itself — ₱40/annum supersedes the form's own stated flat ₱50.00, per the
// Council's own more current figure.
const MEMBERSHIP_YEARS = 3
export const COUNCIL_BOARD_RATE_PER_YEAR = {
  president: 400,
  boardMember: 175,
  standingCommittee: 50,
  girlRepresentative: 40,
  councilStaff: 50
} as const

/** Headcount × per-annum rate × 3 years for each of the ALLOCATION box's five computed lines —
 *  the form's own "P400/annum x 3 years = P1,200.00" arithmetic, applied to however many
 *  people are actually on the filing instead of a single example member. */
export function councilBoardAllocationAmounts(headcounts: {
  president: RegStatusCounts
  boardMember: RegStatusCounts
  standingCommittee: RegStatusCounts
  girlRepresentative: RegStatusCounts
  councilStaff: RegStatusCounts
}): Pick<
  CouncilBoardAllocation,
  | 'presidentAmount'
  | 'boardMemberAmount'
  | 'standingCommitteeAmount'
  | 'girlRepresentativeAmount'
  | 'councilStaffAmount'
> {
  const total = (c: RegStatusCounts) => c.total
  return {
    presidentAmount:
      total(headcounts.president) * COUNCIL_BOARD_RATE_PER_YEAR.president * MEMBERSHIP_YEARS,
    boardMemberAmount:
      total(headcounts.boardMember) * COUNCIL_BOARD_RATE_PER_YEAR.boardMember * MEMBERSHIP_YEARS,
    standingCommitteeAmount:
      total(headcounts.standingCommittee) *
      COUNCIL_BOARD_RATE_PER_YEAR.standingCommittee *
      MEMBERSHIP_YEARS,
    girlRepresentativeAmount:
      total(headcounts.girlRepresentative) *
      COUNCIL_BOARD_RATE_PER_YEAR.girlRepresentative *
      MEMBERSHIP_YEARS,
    councilStaffAmount:
      total(headcounts.councilStaff) * COUNCIL_BOARD_RATE_PER_YEAR.councilStaff * MEMBERSHIP_YEARS
  }
}

/** The printed page's own fixed row counts — a saved filing with more keeps every row. */
export const BOARD_ROW_COUNT = 37
export const STAFF_ROW_COUNT = 10

export interface CouncilBoardRegistration {
  id: string
  /** The booklet page's own "Nº" control number. */
  controlNo?: string
  /** The booklet's own print-run year ("Series 2025" on the physical form). */
  series?: string
  /** e.g. "2026-2027". */
  schoolYear: string
  dateApplied: string
  region: string
  councilName: string
  councilAddress?: string
  email?: string
  councilBirthdate?: string
  contactNumber?: string
  /** Unticked until someone picks Re-register or New. */
  registrationStatus?: 'new' | 're-registered'
  board: CouncilBoardRegistrationPerson[]
  staff: CouncilBoardRegistrationPerson[]
  allocation: CouncilBoardAllocation
  dccrNo?: string
  dateDeposited?: string
  bankBranchCode?: string
  membershipIdFrom?: string
  membershipIdTo?: string
  /** "REMARKS FROM NATIONAL HEADQUARTERS". */
  remarks?: string
  // Only the Payments module's own "Record Payment" sets these — the ALLOCATION box's own
  // "Date"/"AR no." blanks print them.
  arNumber: string
  arDate: string
  processedByName: string
  receipt?: ReceiptRecord
  createdAt: string
  updatedAt: string
}
