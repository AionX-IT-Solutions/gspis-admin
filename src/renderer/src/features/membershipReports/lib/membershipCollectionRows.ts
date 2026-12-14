import { toInputDate } from '@/shared/lib/utils'
import type { Troop, ScoutMember } from '@/features/troops/types/troop.types'
import {
  membershipFeeBreakdownTotal,
  type RegistrationRemittance,
  type TroopRegistration
} from '@/features/troopRegistration/types/troopRegistration.types'
import type {
  DistrictCommittee,
  DistrictCommitteeMember
} from '@/features/districtCommittee/types/districtCommittee.types'
import type { DistrictCommitteeRegistration } from '@/features/districtCommittee/types/districtCommitteeRegistration.types'
import type {
  BarangayCommittee,
  BarangayCommitteeMember
} from '@/features/barangayCommittee/types/barangayCommittee.types'
import type { BarangayCommitteeRegistration } from '@/features/barangayCommittee/types/barangayCommitteeRegistration.types'
import type {
  TrefoilGuild,
  TrefoilGuildMember
} from '@/features/trefoilGuild/types/trefoilGuild.types'
import type { TrefoilGuildRegistration } from '@/features/trefoilGuild/types/trefoilGuildRegistration.types'
import type { IccgMember } from '@/features/iccgRegistration/types/iccgMember.types'
import type { IccgRegistration } from '@/features/iccgRegistration/types/iccgRegistration.types'
import type { OavfRegistration } from '@/features/oavf/types/oavf.types'
import type { OavfMember } from '@/features/oavf/types/oavfMember.types'
import type { HonoraryMemberRegistration } from '@/features/honoraryMember/types/honoraryMemberRegistration.types'
import type { HonoraryMember } from '@/features/honoraryMember/types/honoraryMember.types'
import type { AssociateMemberRegistration } from '@/features/associateMember/types/associateMemberRegistration.types'
import type { AssociateMember } from '@/features/associateMember/types/associateMember.types'
import {
  PRESIDENT_POSITION,
  allocationGrandTotal,
  type CouncilBoardRegistration
} from '@/features/councilBoardRegistration/types/councilBoardRegistration.types'
import type { MembershipCollectionRow, PersonTag } from '../types/membershipDailyCollection.types'

/**
 * Builds the Troops & Membership "Daily Cash Collection Report"'s auto-generated rows —
 * mirrors features/scrd/lib/registrationCashReceipts.ts's "walk every registration module,
 * emit one row per collection event" structure, but deliberately diverges from it on two
 * points the accounting report and this one disagree on:
 *
 * 1. Amount is always the ORIGINAL/gross fee actually collected from the payor, never the
 *    council-retained share (registrationCashReceipts.ts's `*CouncilShare` figures) — this
 *    report exists precisely to show the full amount field staff collected, independent of
 *    how much of it the Council keeps versus forwards to National HQ.
 * 2. A row is dated by when the cash was actually receipted to the payor (a payment's own
 *    `date`, or the first member-facing receipt's `date` for the single-applicant modules),
 *    never gated behind a second, internal "Council Share Receipt" the way
 *    `findReceiptedCouncilShares`/`fromOavfRegistrations` etc. gate accounting recognition.
 */
export interface MembershipCollectionSources {
  troops: Troop[]
  scoutMembers: ScoutMember[]
  troopRegistrations: TroopRegistration[]
  districtCommittees: DistrictCommittee[]
  districtCommitteeMembers: DistrictCommitteeMember[]
  districtCommitteeRegistrations: DistrictCommitteeRegistration[]
  barangayCommittees: BarangayCommittee[]
  barangayCommitteeMembers: BarangayCommitteeMember[]
  barangayCommitteeRegistrations: BarangayCommitteeRegistration[]
  trefoilGuilds: TrefoilGuild[]
  trefoilGuildMembers: TrefoilGuildMember[]
  trefoilGuildRegistrations: TrefoilGuildRegistration[]
  iccgMembers: IccgMember[]
  iccgRegistrations: IccgRegistration[]
  oavfRegistrations: OavfRegistration[]
  oavfMembers: OavfMember[]
  honoraryMemberRegistrations: HonoraryMemberRegistration[]
  honoraryMembers: HonoraryMember[]
  associateMemberRegistrations: AssociateMemberRegistration[]
  associateMembers: AssociateMember[]
  councilBoardRegistrations: CouncilBoardRegistration[]
}

// Same taxonomy/order as features/troops/types/troop.types.ts's TROOP_LEVELS.
const LEVEL_TO_GIRL_TAG: Record<string, PersonTag> = {
  Twinkler: 'TW',
  Star: 'ST',
  Junior: 'JR',
  Senior: 'SR',
  Cadet: 'CDT'
}

function addCount(counts: Partial<Record<PersonTag, number>>, tag: PersonTag, n = 1): void {
  counts[tag] = (counts[tag] ?? 0) + n
}

// ───────────────────────── Troops ─────────────────────────

// Mirrors each single-entity hook's own "most recently filed wins" rule (see
// registrationPaymentStatus.ts's own identical helper) — a payment record has no link back to
// a specific registration, so every Troop row below reads R.O.R./Form No. off the troop's
// current latest filing instead. Those fields are filled in by Accounting after the fact (once
// the cash is actually deposited), so a freshly-recorded payment legitimately shows "—" here
// until someone fills them in on the registration — this just makes sure the column reflects
// that filing once it IS filled in, instead of staying blank forever.
function findLatestTroopRegistration(
  registrations: TroopRegistration[],
  troopId: string
): TroopRegistration | undefined {
  return [...registrations]
    .filter((r) => r.troopId === troopId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

// Which Young Girl Scouts column a girl's paid membership fee ticks — her own roster level
// first, falling back to her troop's filed Age Level, then the troop's own level. The roster
// form's Level dropdown is optional, so a girl added without one would otherwise show her fee
// in Amount but never tick any age-level column.
function girlLevelTag(
  member: ScoutMember,
  troops: Troop[],
  registrations: TroopRegistration[]
): PersonTag | undefined {
  return (
    LEVEL_TO_GIRL_TAG[member.level ?? ''] ??
    LEVEL_TO_GIRL_TAG[findLatestTroopRegistration(registrations, member.troopId)?.ageLevel ?? ''] ??
    LEVEL_TO_GIRL_TAG[troops.find((t) => t.id === member.troopId)?.level ?? '']
  )
}

// One row per bulk-payment remittance (falling back to the payment's own id when it predates
// bulkPaymentId) — grouped across every covered member so a single Troop Leader hand-over on
// one date becomes one row, ticking every age level actually covered (a bulk payment can span
// more than one level at once).
function fromTroopMembershipPayments(
  scoutMembers: ScoutMember[],
  troops: Troop[],
  registrations: TroopRegistration[]
): MembershipCollectionRow[] {
  interface Group {
    date: string
    amount: number
    paidByName?: string
    troopId: string
    counts: Partial<Record<PersonTag, number>>
    receiptNumber?: string
  }
  const groups = new Map<string, Group>()
  for (const m of scoutMembers) {
    for (const payment of m.payments ?? []) {
      if (payment.category !== 'membership' || payment.amount <= 0) continue
      const key = payment.bulkPaymentId ?? `single-${payment.id}`
      let g = groups.get(key)
      if (!g) {
        g = {
          date: payment.date,
          amount: 0,
          paidByName: payment.paidByName,
          troopId: m.troopId,
          counts: {},
          receiptNumber: payment.receipt?.receiptNumber
        }
        groups.set(key, g)
      }
      g.amount += payment.amount
      const tag = girlLevelTag(m, troops, registrations)
      if (tag) addCount(g.counts, tag)
    }
  }
  const rows: MembershipCollectionRow[] = []
  for (const [key, g] of groups) {
    const troop = troops.find((t) => t.id === g.troopId)
    const registration = findLatestTroopRegistration(registrations, g.troopId)
    rows.push({
      id: `troop-membership-${key}`,
      date: g.date,
      payor: g.paidByName || troop?.leaderName || '',
      troopNo: troop?.troopNumber,
      district: troop?.district,
      regFormNo: registration?.formNo,
      rorNo: registration?.rorNo,
      rorDate: registration?.rorDate,
      amount: g.amount,
      personCounts: g.counts,
      referenceNumber: g.receiptNumber,
      troopId: g.troopId
    })
  }
  return rows
}

// Also used to tag a leader_membership payment's TL/CL headcount below, since a FlatFeePayment
// record itself has no breakdown of how many of its payors were Troop Leader vs. Co-Leader.
function leaderPersonCounts(
  registration: TroopRegistration | undefined
): Partial<Record<PersonTag, number>> | undefined {
  if (!registration) return undefined
  const counts: Partial<Record<PersonTag, number>> = {}
  for (const leader of registration.leaders) {
    addCount(counts, leader.position.toLowerCase().includes('co-leader') ? 'CL' : 'TL')
  }
  return counts
}

// Leader-Co-Leader Membership Fee only — Troop Fee/Thinking Day Fee are real collections too
// (tracked on troop.flatFeePayments the same way) but aren't a "membership" fee at all (a flat
// troop-wide charge, not a per-person GSP Membership Fee share), so this report — scoped to
// "pure membership" collections only — excludes them. Each kept row is its own actual
// bulk-payment record from the Payments module (see troops.store.ts's addBulkPayment), not
// auto-generated from the filing the moment it's saved — a Troop Leader hands this over as its
// own remittance event, same "only shows up once actually collected" rule every other fee on
// this report follows. Also tags TL/CL headcount from the troop's latest filed registration
// (the payment record itself has no per-leader breakdown to read).
function fromTroopFlatFeePayments(
  troops: Troop[],
  registrations: TroopRegistration[]
): MembershipCollectionRow[] {
  const rows: MembershipCollectionRow[] = []
  for (const troop of troops) {
    const registration = findLatestTroopRegistration(registrations, troop.id)
    for (const payment of troop.flatFeePayments ?? []) {
      if (payment.category !== 'leader_membership' || payment.amount <= 0) continue
      rows.push({
        id: `troop-flat-${payment.id}`,
        date: payment.date,
        payor: payment.paidByName || troop.leaderName,
        troopNo: troop.troopNumber,
        district: troop.district,
        regFormNo: registration?.formNo,
        rorNo: registration?.rorNo,
        rorDate: registration?.rorDate,
        amount: payment.amount,
        personCounts: leaderPersonCounts(registration),
        referenceNumber: payment.receipt?.receiptNumber,
        troopId: troop.id
      })
    }
  }
  return rows
}

// ────────────── District / Barangay / Trefoil Committee ──────────────
// Only each committee/guild's per-member fee — a pure membership pass-through — counts toward
// this report; their flat, fully council-retained Group Fee is a real collection too (see
// registrationCashReceipts.ts, which DOES track it) but isn't a membership fee at all, so this
// "pure membership" report excludes it, same reasoning as Troops' own Troop Fee/Thinking Day
// Fee exclusion (see fromTroopFlatFeePayments above). Three near-identical functions rather
// than one generic helper, mirroring registrationCashReceipts.ts's own reasoning for staying
// duplicated (the entity id field name differs per module).

// Same "most recently filed wins" rule as findLatestTroopRegistration above — the committee's
// Chairman/Dist. Commissioner name (notedByName) lives on its latest filed registration, not on
// the committee record itself.
function findLatestDistrictCommitteeRegistration(
  registrations: DistrictCommitteeRegistration[],
  committeeId: string
): DistrictCommitteeRegistration | undefined {
  return [...registrations]
    .filter((r) => r.districtCommitteeId === committeeId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

function fromDistrictCommitteeMemberPayments(
  members: DistrictCommitteeMember[],
  committees: DistrictCommittee[],
  registrations: DistrictCommitteeRegistration[]
): MembershipCollectionRow[] {
  interface Group {
    date: string
    amount: number
    paidByName?: string
    committeeId: string
    count: number
    receiptNumber?: string
  }
  const groups = new Map<string, Group>()
  for (const m of members) {
    for (const payment of m.payments ?? []) {
      if (payment.amount <= 0) continue
      const key = payment.bulkPaymentId ?? `single-${payment.id}`
      let g = groups.get(key)
      if (!g) {
        g = {
          date: payment.date,
          amount: 0,
          paidByName: payment.paidByName,
          committeeId: m.districtCommitteeId,
          count: 0,
          receiptNumber: payment.receipt?.receiptNumber
        }
        groups.set(key, g)
      }
      g.amount += payment.amount
      g.count += 1
    }
  }
  const rows: MembershipCollectionRow[] = []
  for (const [key, g] of groups) {
    const committee = committees.find((c) => c.id === g.committeeId)
    const registration = committee
      ? findLatestDistrictCommitteeRegistration(registrations, committee.id)
      : undefined
    rows.push({
      id: `dc-member-${key}`,
      date: g.date,
      payor: g.paidByName || registration?.notedByName || committee?.name || '',
      district: committee?.district,
      amount: g.amount,
      personCounts: { DC: g.count },
      referenceNumber: g.receiptNumber,
      districtCommitteeId: g.committeeId
    })
  }
  return rows
}

// Same "most recently filed wins" rule as findLatestTroopRegistration above — the committee's
// Chairman name (submittedByName) lives on its latest filed registration, not on the committee
// record itself.
function findLatestBarangayCommitteeRegistration(
  registrations: BarangayCommitteeRegistration[],
  committeeId: string
): BarangayCommitteeRegistration | undefined {
  return [...registrations]
    .filter((r) => r.barangayCommitteeId === committeeId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

function fromBarangayCommitteeMemberPayments(
  members: BarangayCommitteeMember[],
  committees: BarangayCommittee[],
  registrations: BarangayCommitteeRegistration[]
): MembershipCollectionRow[] {
  interface Group {
    date: string
    amount: number
    paidByName?: string
    committeeId: string
    count: number
    receiptNumber?: string
  }
  const groups = new Map<string, Group>()
  for (const m of members) {
    for (const payment of m.payments ?? []) {
      if (payment.amount <= 0) continue
      const key = payment.bulkPaymentId ?? `single-${payment.id}`
      let g = groups.get(key)
      if (!g) {
        g = {
          date: payment.date,
          amount: 0,
          paidByName: payment.paidByName,
          committeeId: m.barangayCommitteeId,
          count: 0,
          receiptNumber: payment.receipt?.receiptNumber
        }
        groups.set(key, g)
      }
      g.amount += payment.amount
      g.count += 1
    }
  }
  const rows: MembershipCollectionRow[] = []
  for (const [key, g] of groups) {
    const committee = committees.find((c) => c.id === g.committeeId)
    const registration = committee
      ? findLatestBarangayCommitteeRegistration(registrations, committee.id)
      : undefined
    rows.push({
      id: `bc-member-${key}`,
      date: g.date,
      payor: g.paidByName || registration?.submittedByName || committee?.name || '',
      district: committee?.district,
      amount: g.amount,
      personCounts: { BC: g.count },
      referenceNumber: g.receiptNumber,
      barangayCommitteeId: g.committeeId
    })
  }
  return rows
}

// Same "most recently filed wins" rule as findLatestTroopRegistration above — the guild's
// Chairman name (submittedByName) lives on its latest filed registration, not on the guild
// record itself.
function findLatestTrefoilGuildRegistration(
  registrations: TrefoilGuildRegistration[],
  guildId: string
): TrefoilGuildRegistration | undefined {
  return [...registrations]
    .filter((r) => r.trefoilGuildId === guildId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

function fromTrefoilGuildMemberPayments(
  members: TrefoilGuildMember[],
  guilds: TrefoilGuild[],
  registrations: TrefoilGuildRegistration[]
): MembershipCollectionRow[] {
  interface Group {
    date: string
    amount: number
    paidByName?: string
    guildId: string
    count: number
    receiptNumber?: string
  }
  const groups = new Map<string, Group>()
  for (const m of members) {
    for (const payment of m.payments ?? []) {
      if (payment.amount <= 0) continue
      const key = payment.bulkPaymentId ?? `single-${payment.id}`
      let g = groups.get(key)
      if (!g) {
        g = {
          date: payment.date,
          amount: 0,
          paidByName: payment.paidByName,
          guildId: m.trefoilGuildId,
          count: 0,
          receiptNumber: payment.receipt?.receiptNumber
        }
        groups.set(key, g)
      }
      g.amount += payment.amount
      g.count += 1
    }
  }
  const rows: MembershipCollectionRow[] = []
  for (const [key, g] of groups) {
    const guild = guilds.find((gld) => gld.id === g.guildId)
    const registration = guild
      ? findLatestTrefoilGuildRegistration(registrations, guild.id)
      : undefined
    rows.push({
      id: `tg-member-${key}`,
      date: g.date,
      payor: g.paidByName || registration?.submittedByName || guild?.name || '',
      district: guild?.district,
      amount: g.amount,
      personCounts: { TG: g.count },
      referenceNumber: g.receiptNumber,
      trefoilGuildId: g.guildId
    })
  }
  return rows
}

// ───────────────────────── ICCG ─────────────────────────
// One row per bulk payment, like the troops'. Its adults tick the Adult Members' "CG" column;
// its girls tick the Young Girl Scouts column of the troop the ICCG roster was filed under —
// the troop's latest Troop Registration Age Level, else the troop's own level (same fallbacks
// girlLevelTag uses for a troop's own girls).

// Same "most recently filed wins" rule as findLatestTroopRegistration above — mirrors
// useRecordCombinedBulkPaymentModal.ts's own identical helper (that module's own copy isn't
// reachable from here, same reasoning this file already duplicates one near-identical
// find-latest-registration helper per module rather than sharing a generic one).
function findLatestIccgRegistration(
  registrations: IccgRegistration[],
  troopId: string
): IccgRegistration | undefined {
  return [...registrations]
    .filter((r) => r.troopId === troopId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

function fromIccgMemberPayments(
  members: IccgMember[],
  troops: Troop[],
  registrations: TroopRegistration[]
): MembershipCollectionRow[] {
  interface Group {
    date: string
    amount: number
    paidByName?: string
    troopId: string
    counts: Partial<Record<PersonTag, number>>
  }
  const girlTag = (troopId: string): PersonTag | undefined =>
    LEVEL_TO_GIRL_TAG[findLatestTroopRegistration(registrations, troopId)?.ageLevel ?? ''] ??
    LEVEL_TO_GIRL_TAG[troops.find((t) => t.id === troopId)?.level ?? '']
  const groups = new Map<string, Group>()
  for (const m of members) {
    for (const payment of m.payments ?? []) {
      if (payment.amount <= 0) continue
      const key = payment.bulkPaymentId ?? `single-${payment.id}`
      let g = groups.get(key)
      if (!g) {
        g = {
          date: payment.date,
          amount: 0,
          paidByName: payment.paidByName,
          troopId: m.troopId,
          counts: {}
        }
        groups.set(key, g)
      }
      g.amount += payment.amount
      const tag = m.role === 'adult' ? 'CG' : girlTag(m.troopId)
      if (tag) addCount(g.counts, tag)
    }
  }
  const rows: MembershipCollectionRow[] = []
  for (const [key, g] of groups) {
    const troop = troops.find((t) => t.id === g.troopId)
    rows.push({
      id: `iccg-${key}`,
      date: g.date,
      payor: g.paidByName || troop?.leaderName || '',
      troopNo: troop?.troopNumber,
      district: troop?.district,
      amount: g.amount,
      personCounts: Object.keys(g.counts).length > 0 ? g.counts : undefined,
      troopId: g.troopId
    })
  }
  return rows
}

// ────────── OAVF / Honorary Member / Associate Member ──────────
// Single-applicant registrations, one head each in their own Adult Members column (CW for
// OAVF/Career Woman, HM, AM). Gated on the applicant-facing receipt (Record Payment's own AR/SI) rather than the
// second, internal Council Share Receipt accounting waits for — see this file's header comment.
// "Total Amount Deposited" is what's forwarded to National HQ — the fee minus the Council's own
// retained share (e.g. ₱100 collected, ₱25 Council Share → ₱75 deposited), same idea as a
// troop's row depositing its filed Total Remittance rather than everything collected.

function nationalShare(reg: {
  membershipFeeTotal: number
  membershipFeeCouncilShare: number
}): number {
  return Math.max(0, reg.membershipFeeTotal - (reg.membershipFeeCouncilShare || 0))
}

function fromOavfRegistrations(
  registrations: OavfRegistration[],
  members: OavfMember[]
): MembershipCollectionRow[] {
  const rows: MembershipCollectionRow[] = []
  for (const reg of registrations) {
    if (reg.membershipFeeTotal <= 0 || !reg.receipt) continue
    const member = members.find((m) => m.id === reg.oavfMemberId)
    const name = member ? `${member.firstName} ${member.lastName}`.trim() : reg.oavfMemberId
    rows.push({
      id: `oavf-${reg.id}`,
      date: toInputDate(reg.receipt.date),
      payor: name,
      district: member?.district,
      rorNo: reg.arNumber || reg.receipt.receiptNumber,
      amount: reg.membershipFeeTotal,
      personCounts: { CW: 1 },
      depositedAmount: nationalShare(reg)
    })
  }
  return rows
}

function fromHonoraryMemberRegistrations(
  registrations: HonoraryMemberRegistration[],
  members: HonoraryMember[]
): MembershipCollectionRow[] {
  const rows: MembershipCollectionRow[] = []
  for (const reg of registrations) {
    if (reg.membershipFeeTotal <= 0 || !reg.receipt) continue
    const member = members.find((m) => m.id === reg.honoraryMemberId)
    const name = member ? `${member.firstName} ${member.lastName}`.trim() : reg.honoraryMemberId
    rows.push({
      id: `honorary-${reg.id}`,
      date: toInputDate(reg.receipt.date),
      payor: name,
      district: member?.district,
      rorNo: reg.arNumber || reg.receipt.receiptNumber,
      amount: reg.membershipFeeTotal,
      personCounts: { HM: 1 },
      depositedAmount: nationalShare(reg)
    })
  }
  return rows
}

function fromAssociateMemberRegistrations(
  registrations: AssociateMemberRegistration[],
  members: AssociateMember[]
): MembershipCollectionRow[] {
  const rows: MembershipCollectionRow[] = []
  for (const reg of registrations) {
    if (reg.membershipFeeTotal <= 0 || !reg.receipt) continue
    const member = members.find((m) => m.id === reg.associateMemberId)
    const name = member ? `${member.firstName} ${member.lastName}`.trim() : reg.associateMemberId
    rows.push({
      id: `associate-${reg.id}`,
      date: toInputDate(reg.receipt.date),
      payor: name,
      district: member?.district,
      regFormNo: reg.amfNumber,
      rorNo: reg.arNumber || reg.receipt.receiptNumber,
      amount: reg.membershipFeeTotal,
      personCounts: { AM: 1 },
      depositedAmount: nationalShare(reg)
    })
  }
  return rows
}

// ───────────────────────── Council Board ─────────────────────────
// One row per paid yearly filing — the same single-AR shape as the rows just above, ticking
// the form's own "CB" column once per named Council Board/Council Staff row. Amount and
// "Total Amount Deposited" are the filing's ALLOCATION Grand Total (the whole remittance its
// form sends National HQ), "Date Deposited" the ALLOCATION box's own Date Deposited.
function fromCouncilBoardRegistrations(
  registrations: CouncilBoardRegistration[]
): MembershipCollectionRow[] {
  const rows: MembershipCollectionRow[] = []
  for (const reg of registrations) {
    if (!reg.arNumber || !reg.receipt) continue
    const total = allocationGrandTotal(reg.allocation)
    const president = reg.board.find((p) => PRESIDENT_POSITION.test(p.position) && p.name.trim())
    rows.push({
      id: `cb-${reg.id}`,
      date: reg.arDate || toInputDate(reg.receipt.date),
      payor: reg.receipt.payorName?.trim() || president?.name.trim() || reg.councilName,
      regFormNo: reg.controlNo,
      rorNo: reg.arNumber,
      amount: total,
      personCounts: {
        CB: [...reg.board, ...reg.staff].filter((p) => p.name.trim()).length
      },
      depositedAmount: total,
      dateDeposited: reg.dateDeposited ? toInputDate(reg.dateDeposited) : undefined
    })
  }
  return rows
}

function mergeCounts(
  a: Partial<Record<PersonTag, number>> | undefined,
  b: Partial<Record<PersonTag, number>> | undefined
): Partial<Record<PersonTag, number>> | undefined {
  if (!a && !b) return undefined
  const merged: Partial<Record<PersonTag, number>> = { ...a }
  for (const [tag, count] of Object.entries(b ?? {}) as [PersonTag, number][]) {
    merged[tag] = (merged[tag] ?? 0) + count
  }
  return merged
}

/**
 * "Isang resibo, isang entry" (one receipt, one line) — rows sharing the same non-empty
 * `referenceNumber` are the same physical remittance handed over together (e.g. a Troop
 * Leader paying Membership Fee and Troop Fee in one bulk payment, or a District Committee
 * paying its per-member fee and D.C. Group Fee together) and collapse into one row, summing
 * amounts and person counts. Same rule SCRD's own Cash Receipts Journal applies for display
 * (see JournalTab.tsx's groupedRows) — mirrored here since, unlike that Journal, this report
 * has no other consumer that needs the per-category rows kept separate.
 */
function mergeRowsByReference(rows: MembershipCollectionRow[]): MembershipCollectionRow[] {
  const groups = new Map<string, MembershipCollectionRow>()
  for (const r of rows) {
    const key = r.referenceNumber || r.id
    const existing = groups.get(key)
    if (existing) {
      existing.amount += r.amount
      existing.personCounts = mergeCounts(existing.personCounts, r.personCounts)
      existing.troopNo ??= r.troopNo
      existing.district ??= r.district
      existing.regFormNo ??= r.regFormNo
      existing.rorNo ??= r.rorNo
      existing.rorDate ??= r.rorDate
      existing.troopId ??= r.troopId
      existing.districtCommitteeId ??= r.districtCommitteeId
      existing.barangayCommitteeId ??= r.barangayCommitteeId
      existing.trefoilGuildId ??= r.trefoilGuildId
    } else {
      groups.set(key, { ...r, id: r.referenceNumber ? `ref-${r.referenceNumber}` : r.id })
    }
  }
  return [...groups.values()]
}

// The printed form's "Total Remittance" — A+B+C+D only, same rule as
// useTroopRegistrationForm.ts's withRecomputedTotals and troopRegistrationExport.ts's
// computeTotalRemittance (recomputed rather than trusting the stored `totalRemittance`, so a
// record saved before Thinking Day Fee was split out still shows the figure the form does).
function troopTotalRemittance(r: RegistrationRemittance): number {
  return (
    membershipFeeBreakdownTotal(r) +
    r.programDevelopmentFund +
    r.mutualAssistanceFundContribution +
    r.magazineSubscriptionFee
  )
}

/**
 * Pre-fills "Total Amount Deposited" with the troop's filed Total Remittance (the Troop
 * Registration Form's own A–D total) and "Date Deposited" with its Date of Deposit — on ONE
 * row per registration only, since a troop's collections can span several rows (separate
 * receipts) and repeating the same remittance on each would double-count it in the day's
 * Total Deposit. The amount is read-only on the report; the date stays editable (a RowOverride
 * wins over it). That row
 * is the troop's earliest one
 * dated on/after the registration's Date Applied (falling back to its earliest row overall, for
 * a payment recorded before the form was filed) — so a past school year's payment rows, which
 * still link to the troop's latest filing (see findLatestTroopRegistration), don't take it.
 */
function applyTroopRemittanceDeposits(
  rows: MembershipCollectionRow[],
  registrations: TroopRegistration[]
): MembershipCollectionRow[] {
  const rowsByTroop = new Map<string, MembershipCollectionRow[]>()
  for (const r of rows) {
    // ICCG rows share the troop's troopId but deposit their own Fee total (see
    // applyIccgRegistrationDeposits) — picking one here would let that step overwrite the
    // troop's own Total Remittance.
    if (!r.troopId || r.id.startsWith('iccg-')) continue
    rowsByTroop.set(r.troopId, [...(rowsByTroop.get(r.troopId) ?? []), r])
  }
  for (const [troopId, troopRows] of rowsByTroop) {
    const registration = findLatestTroopRegistration(registrations, troopId)
    if (!registration) continue
    const total = troopTotalRemittance(registration.remittance)
    const dateOfDeposit = toInputDate(registration.dateOfDeposit)
    if (total <= 0 && !dateOfDeposit) continue
    const byDate = [...troopRows].sort((a, b) => a.date.localeCompare(b.date))
    const target = byDate.find((r) => r.date >= toInputDate(registration.dateApplied)) ?? byDate[0]
    if (total > 0) target.depositedAmount = total
    if (dateOfDeposit) target.dateDeposited = dateOfDeposit
  }
  return rows
}

// Same idea as applyTroopRemittanceDeposits above, for District Committee — unlike Troops' own
// remittance (which has since grown extra fields like Thinking Day Fee/magazine subscription
// that need recomputing via troopTotalRemittance), District Committee's own
// `remittance.totalRemittance` is already exactly the A+B+C figure the printed form prints, so
// it's read as-is instead of recomputed.
function applyDistrictCommitteeRemittanceDeposits(
  rows: MembershipCollectionRow[],
  registrations: DistrictCommitteeRegistration[]
): MembershipCollectionRow[] {
  const rowsByCommittee = new Map<string, MembershipCollectionRow[]>()
  for (const r of rows) {
    if (!r.districtCommitteeId) continue
    rowsByCommittee.set(r.districtCommitteeId, [
      ...(rowsByCommittee.get(r.districtCommitteeId) ?? []),
      r
    ])
  }
  for (const [committeeId, committeeRows] of rowsByCommittee) {
    const registration = findLatestDistrictCommitteeRegistration(registrations, committeeId)
    if (!registration) continue
    const total = registration.remittance.totalRemittance
    const dateOfDeposit = toInputDate(registration.dateOfDeposit)
    if (total <= 0 && !dateOfDeposit) continue
    const byDate = [...committeeRows].sort((a, b) => a.date.localeCompare(b.date))
    const target = byDate.find((r) => r.date >= toInputDate(registration.dateApplied)) ?? byDate[0]
    if (total > 0) target.depositedAmount = total
    if (dateOfDeposit) target.dateDeposited = dateOfDeposit
  }
  return rows
}

// Same idea for Barangay Committee.
function applyBarangayCommitteeRemittanceDeposits(
  rows: MembershipCollectionRow[],
  registrations: BarangayCommitteeRegistration[]
): MembershipCollectionRow[] {
  const rowsByCommittee = new Map<string, MembershipCollectionRow[]>()
  for (const r of rows) {
    if (!r.barangayCommitteeId) continue
    rowsByCommittee.set(r.barangayCommitteeId, [
      ...(rowsByCommittee.get(r.barangayCommitteeId) ?? []),
      r
    ])
  }
  for (const [committeeId, committeeRows] of rowsByCommittee) {
    const registration = findLatestBarangayCommitteeRegistration(registrations, committeeId)
    if (!registration) continue
    const total = registration.remittance.totalRemittance
    const dateOfDeposit = toInputDate(registration.dateOfDeposit)
    if (total <= 0 && !dateOfDeposit) continue
    const byDate = [...committeeRows].sort((a, b) => a.date.localeCompare(b.date))
    const target = byDate.find((r) => r.date >= toInputDate(registration.dateApplied)) ?? byDate[0]
    if (total > 0) target.depositedAmount = total
    if (dateOfDeposit) target.dateDeposited = dateOfDeposit
  }
  return rows
}

// Same idea for Trefoil Guild.
function applyTrefoilGuildRemittanceDeposits(
  rows: MembershipCollectionRow[],
  registrations: TrefoilGuildRegistration[]
): MembershipCollectionRow[] {
  const rowsByGuild = new Map<string, MembershipCollectionRow[]>()
  for (const r of rows) {
    if (!r.trefoilGuildId) continue
    rowsByGuild.set(r.trefoilGuildId, [...(rowsByGuild.get(r.trefoilGuildId) ?? []), r])
  }
  for (const [guildId, guildRows] of rowsByGuild) {
    const registration = findLatestTrefoilGuildRegistration(registrations, guildId)
    if (!registration) continue
    const total = registration.remittance.totalRemittance
    const dateOfDeposit = toInputDate(registration.dateOfDeposit)
    if (total <= 0 && !dateOfDeposit) continue
    const byDate = [...guildRows].sort((a, b) => a.date.localeCompare(b.date))
    const target = byDate.find((r) => r.date >= toInputDate(registration.dateApplied)) ?? byDate[0]
    if (total > 0) target.depositedAmount = total
    if (dateOfDeposit) target.dateDeposited = dateOfDeposit
  }
  return rows
}

// Same idea as applyTroopRemittanceDeposits above, for ICCG — unlike Troops' own A+B+C+D
// remittance, ICCG's Fee box has no separate remittance breakdown, just its own Total (headcount
// × the standard per-member rate, same auto-compute useIccgRegistrationForm.ts/
// mergeIccgSubmission.ts both apply), so that Total IS the deposit figure, applied to one
// representative row per troop exactly like Troops/DC/BC/TG — never the per-row council share
// split (that's a Payments-module-only concern for Council Budget recognition, not what gets
// physically deposited). Filtered to `iccg-` rows specifically since a troop can also have its
// own Troop-membership rows sharing the same troopId.
function applyIccgRegistrationDeposits(
  rows: MembershipCollectionRow[],
  registrations: IccgRegistration[]
): MembershipCollectionRow[] {
  const rowsByTroop = new Map<string, MembershipCollectionRow[]>()
  for (const r of rows) {
    if (!r.troopId || !r.id.startsWith('iccg-')) continue
    rowsByTroop.set(r.troopId, [...(rowsByTroop.get(r.troopId) ?? []), r])
  }
  for (const [troopId, troopRows] of rowsByTroop) {
    const registration = findLatestIccgRegistration(registrations, troopId)
    if (!registration || registration.fee.total <= 0) continue
    const byDate = [...troopRows].sort((a, b) => a.date.localeCompare(b.date))
    const target = byDate.find((r) => r.date >= toInputDate(registration.dateApplied)) ?? byDate[0]
    target.depositedAmount = registration.fee.total
  }
  return rows
}

export function buildMembershipCollectionRows(
  sources: MembershipCollectionSources
): MembershipCollectionRow[] {
  const merged = mergeRowsByReference([
    ...fromTroopMembershipPayments(
      sources.scoutMembers,
      sources.troops,
      sources.troopRegistrations
    ),
    ...fromTroopFlatFeePayments(sources.troops, sources.troopRegistrations),
    ...fromDistrictCommitteeMemberPayments(
      sources.districtCommitteeMembers,
      sources.districtCommittees,
      sources.districtCommitteeRegistrations
    ),
    ...fromBarangayCommitteeMemberPayments(
      sources.barangayCommitteeMembers,
      sources.barangayCommittees,
      sources.barangayCommitteeRegistrations
    ),
    ...fromTrefoilGuildMemberPayments(
      sources.trefoilGuildMembers,
      sources.trefoilGuilds,
      sources.trefoilGuildRegistrations
    ),
    ...fromIccgMemberPayments(sources.iccgMembers, sources.troops, sources.troopRegistrations),
    ...fromOavfRegistrations(sources.oavfRegistrations, sources.oavfMembers),
    ...fromHonoraryMemberRegistrations(
      sources.honoraryMemberRegistrations,
      sources.honoraryMembers
    ),
    ...fromAssociateMemberRegistrations(
      sources.associateMemberRegistrations,
      sources.associateMembers
    ),
    ...fromCouncilBoardRegistrations(sources.councilBoardRegistrations)
  ])
  const withTroopDeposits = applyTroopRemittanceDeposits(merged, sources.troopRegistrations)
  const withDcDeposits = applyDistrictCommitteeRemittanceDeposits(
    withTroopDeposits,
    sources.districtCommitteeRegistrations
  )
  const withBcDeposits = applyBarangayCommitteeRemittanceDeposits(
    withDcDeposits,
    sources.barangayCommitteeRegistrations
  )
  const withTgDeposits = applyTrefoilGuildRemittanceDeposits(
    withBcDeposits,
    sources.trefoilGuildRegistrations
  )
  return applyIccgRegistrationDeposits(withTgDeposits, sources.iccgRegistrations)
}
