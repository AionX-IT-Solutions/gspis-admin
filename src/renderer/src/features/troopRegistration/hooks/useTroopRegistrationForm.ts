import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { useTrainingProfilesStore } from '@/features/trainingProfiles/store/trainingProfiles.store'
import type { TrainingProfile } from '@/features/trainingProfiles/types/trainingProfiles.types'
import { todayLocalIso } from '@/shared/lib/utils'
import { useTroopRegistrationStore } from '../store/troopRegistration.store'
import {
  emptyRemittance,
  councilRetainedMembershipShare,
  membershipFeeBreakdownTotal,
  PROGRAM_DEVELOPMENT_FUND_PER_MEMBER,
  MUTUAL_ASSISTANCE_FUND_PER_MEMBER,
  MAGAZINE_SUBSCRIPTION_FEE_PER_MEMBER,
  type RegistrationAgeLevel,
  type RegistrationLeader,
  type RegistrationMember,
  type RegistrationRemittance,
  type TroopRegistration
} from '../types/troopRegistration.types'

export interface LeaderFormRow extends RegistrationLeader {
  rowId: string
}
export interface MemberFormRow extends RegistrationMember {
  rowId: string
}

// TROOP_LEVELS and RegistrationAgeLevel share the same taxonomy now, but this stays a
// substring match (not a direct lookup) so an older troop.level value saved before the
// "Scout" suffix was dropped (e.g. "Star Scout") still guesses correctly. Always
// independently editable afterward.
export function guessAgeLevel(troopLevel: string): RegistrationAgeLevel {
  const l = troopLevel.toLowerCase()
  if (l.includes('twinkler')) return 'Twinkler'
  if (l.includes('star')) return 'Star'
  if (l.includes('junior')) return 'Junior'
  if (l.includes('senior')) return 'Senior'
  if (l.includes('cadet')) return 'Cadet'
  return 'Junior'
}

// Reverse lookup — Training Profile is the one that picks a Troop (see
// TrainingProfileFormModal's "Which Troop" field), not the other way around, so finding
// "who leads this troop" means searching Training Profiles for whoever claims it, not
// following a link stored on the Troop itself.
function findLinkedProfile(
  profiles: TrainingProfile[],
  troopId: string,
  role: 'leader' | 'assistant_leader'
): TrainingProfile | undefined {
  return profiles.find((p) => p.troopId === troopId && p.troopRole === role)
}

// "Trained" mirrors the paper form's coarse T/NT column — true once the linked Training
// Profile shows at least one completed training. Training Profile is the registry that
// actually tracks birthdate and completed trainings for a person (see
// features/trainingProfiles/types/trainingProfiles.types.ts), so both are pulled from
// there rather than duplicated as separate Troop fields. A leader with no linked profile
// just starts blank/untrained; both stay directly editable on this form either way.
function isTrained(profile: TrainingProfile | undefined): boolean {
  return (profile?.completedTrainings.length ?? 0) > 0
}

function leadersFromTroop(
  troop: ReturnType<typeof useTroopsStore.getState>['troops'][number],
  profiles: TrainingProfile[]
) {
  const leaderProfile = findLinkedProfile(profiles, troop.id, 'leader')
  const assistantLeaderProfile = findLinkedProfile(profiles, troop.id, 'assistant_leader')
  // Always seed both fixed rows the real paper form pre-prints (Troop Leader, Co-Leader) —
  // same reasoning as troopRegistrationExport.ts's own orderedLeaderRows: a troop with no
  // assistant leader yet should still show a blank, fillable Co-Leader row on this form
  // instead of silently having none at all.
  const rows: LeaderFormRow[] = [
    {
      rowId: crypto.randomUUID(),
      position: 'Troop Leader',
      name: troop.leaderName,
      trained: isTrained(leaderProfile),
      rboStatus: troop.leaderRboStatus ?? 'old',
      birthdate: leaderProfile?.birthday,
      beneficiary: troop.leaderBeneficiary
    },
    {
      rowId: crypto.randomUUID(),
      position: 'Co-Leader',
      name: troop.assistantLeaderName ?? '',
      trained: isTrained(assistantLeaderProfile),
      rboStatus: troop.assistantLeaderRboStatus ?? 'old',
      birthdate: assistantLeaderProfile?.birthday,
      beneficiary: troop.assistantLeaderBeneficiary
    }
  ]
  return rows
}

// Same two fixed rows leadersFromTroop seeds fresh (Troop Leader, Co-Leader) — but applied to
// an already-saved registration's leaders on the edit path too, so reopening an older filing
// saved before this pairing existed (or one where the Co-Leader row got deleted) still shows
// both fixed rows here, matching troopRegistrationExport.ts's own orderedLeaderRows, which
// pads the same way for the printed form.
const FIXED_LEADER_POSITIONS = ['Troop Leader', 'Co-Leader'] as const

function withFixedLeaderRows(leaders: RegistrationLeader[]): LeaderFormRow[] {
  const used = new Set<number>()
  const fixedRows: LeaderFormRow[] = FIXED_LEADER_POSITIONS.map((position) => {
    const idx = leaders.findIndex(
      (l, i) => !used.has(i) && l.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) {
      return { rowId: crypto.randomUUID(), position, name: '', trained: false, rboStatus: 'old' }
    }
    used.add(idx)
    return { ...leaders[idx], rowId: crypto.randomUUID() }
  })
  const extraRows = leaders
    .filter((_, i) => !used.has(i))
    .map((l) => ({ ...l, rowId: crypto.randomUUID() }))
  return [...fixedRows, ...extraRows]
}

function emptyMemberRow(patrol: string): MemberFormRow {
  return {
    rowId: crypto.randomUUID(),
    patrol,
    fullName: '',
    birthdate: '',
    gradeYear: '',
    regStatus: 'new',
    beneficiary: ''
  }
}

// The paper form prints four "Name of Patrol/Cluster" blocks of 8 numbered rows — 32 member
// lines in all — so the Troop Members table always shows every one of them, blank slots
// included, instead of growing one "Add Member" click at a time (same fixed-page idea as
// District Committee's own MEMBER_ROW_COUNT). A blank slot is just an unfilled line: typing a
// name into one is how a member gets added, and handleSave/the remittance headcount both skip
// any row with no name. A troop with more members than that keeps every one of them, padded
// out to a full block of 8.
const PATROL_ROW_COUNT = 8
const MEMBER_ROW_COUNT = PATROL_ROW_COUNT * 4

/** An untouched typed-in slot — nothing entered, not linked to the roster. */
export function isBlankMemberRow(m: MemberFormRow): boolean {
  return (
    !m.scoutMemberId &&
    !m.fullName.trim() &&
    !m.birthdate &&
    !m.gradeYear?.trim() &&
    !m.beneficiary?.trim() &&
    m.regStatus === 'new'
  )
}

function withBlankMemberRows(rows: MemberFormRow[]): MemberFormRow[] {
  const target = Math.max(
    MEMBER_ROW_COUNT,
    Math.ceil(rows.length / PATROL_ROW_COUNT) * PATROL_ROW_COUNT
  )
  return [...rows, ...Array.from({ length: target - rows.length }, () => emptyMemberRow(''))]
}

export function useTroopRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:troopRegistration')

  const isNew = id === 'new'
  // Select the raw, referentially-stable array once and derive with useMemo below — a
  // selector that builds a new array inline (`.filter()`) returns a different reference on
  // every call even when nothing changed, which makes useSyncExternalStore see a "changed"
  // snapshot on every render and loops forever ("Maximum update depth exceeded"). Same
  // pitfall as useTroops.ts's rosterStats/useEmployees.ts's useActiveEmployees avoid.
  const registrations = useTroopRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useTroopRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useTroopRegistrationStore((s) => s.updateRegistration)
  const addScoutMember = useTroopsStore((s) => s.addScoutMember)
  const updateScoutMember = useTroopsStore((s) => s.updateScoutMember)
  const deleteScoutMember = useTroopsStore((s) => s.deleteScoutMember)
  const addTroop = useTroopsStore((s) => s.addTroop)
  const updateTroop = useTroopsStore((s) => s.updateTroop)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)
  const troops = useTroopsStore((s) => s.troops)
  const trainingProfiles = useTrainingProfilesStore((s) => s.profiles)

  const [seeded, setSeeded] = useState(false)
  // There's no standalone Troops list to pick an existing Troop from anymore — this field
  // IS the lookup: typing a Troop # that matches an existing Troop resolves `troop` below
  // (loading its saved info via the effect further down, a re-registration); typing one that
  // matches nothing leaves `troop` undefined, and Save creates a brand new Troop record from
  // whatever's been typed into this form (see handleSave's addTroop branch).
  const [troopNumber, setTroopNumber] = useState('')
  const troopId = isNew ? '' : (existing?.troopId ?? '')
  const troop = useMemo(() => {
    if (!isNew) return troops.find((tr) => tr.id === troopId)
    const q = troopNumber.trim().toLowerCase()
    if (!q) return undefined
    return troops.find((tr) => tr.troopNumber.trim().toLowerCase() === q)
  }, [troops, isNew, troopId, troopNumber])
  const otherRegistrationsForTroop = useMemo(
    () =>
      existing
        ? registrations.filter((r) => r.troopId === existing.troopId && r.id !== existing.id)
        : [],
    [registrations, existing]
  )
  const priorRegistrationsForTroop = useMemo(
    () => (isNew && troop ? registrations.filter((r) => r.troopId === troop.id) : []),
    [registrations, isNew, troop]
  )

  // The linked Troop's own header fields — editable here too (not just on the Troops page),
  // since the real paper form prints all of these on the registration itself. Always reflects
  // and edits the Troop record's CURRENT values (there's no per-filing snapshot of these —
  // unlike everything else in this hook, they aren't part of the TroopRegistration type at
  // all), persisted via addTroop/updateTroop alongside the registration itself on Save.
  const [troopName, setTroopName] = useState('')
  const [troopAddress, setTroopAddress] = useState('')
  const [troopTelNo, setTroopTelNo] = useState('')
  const [district, setDistrict] = useState('')
  const [districtCommitteeName, setDistrictCommitteeName] = useState('')
  const [barangayCommitteeName, setBarangayCommitteeName] = useState('')
  const [sponsoringGroup, setSponsoringGroup] = useState('')
  const [completeMailingAddress, setCompleteMailingAddress] = useState('')
  const [troopBirthday, setTroopBirthday] = useState('')
  const [troopType, setTroopType] = useState<'school' | 'community'>('school')
  const [formNo, setFormNo] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [troopStatus, setTroopStatus] = useState<'new' | 're-registered'>('new')
  const [ageLevel, setAgeLevel] = useState<RegistrationAgeLevel>('Junior')
  const [leaders, setLeaders] = useState<LeaderFormRow[]>([])
  const [members, setMembers] = useState<MemberFormRow[]>(() => withBlankMemberRows([]))
  // Roster members removed on this form — kept out of the roster sync below, and taken off the
  // troop's roster for real only once this registration is saved (see handleSave).
  const [removedScoutMemberIds, setRemovedScoutMemberIds] = useState<string[]>([])
  const [submittedByName, setSubmittedByName] = useState('')
  const [submittedByDate, setSubmittedByDate] = useState('')
  const [notedByName, setNotedByName] = useState('')
  const [notedByDate, setNotedByDate] = useState('')
  const [remittance, setRemittance] = useState<RegistrationRemittance>(emptyRemittance())
  const [troopNo, setTroopNoRaw] = useState('')
  const [cardsIssued, setCardsIssued] = useState<TroopRegistration['cardsIssued']>({})
  const [girlsIdCardSeriesYear, setGirlsIdCardSeriesYear] = useState('')
  const [adultsIdCardSeriesYear, setAdultsIdCardSeriesYear] = useState('')
  const [troopFee, setTroopFee] = useState('')
  const [rorNo, setRorNo] = useState('')
  const [rorDate, setRorDate] = useState('')
  const [dccrNo, setDccrNo] = useState('')
  const [dateOfDeposit, setDateOfDeposit] = useState('')
  const [branchCode, setBranchCode] = useState('')
  const [processedByName, setProcessedByName] = useState('')
  const [processedByDate, setProcessedByDate] = useState('')
  const [approvedByName, setApprovedByName] = useState('')
  const [approvedByDate, setApprovedByDate] = useState('')

  // Seeds once the frozen record is actually available (editing an existing registration).
  // Guarded by `seeded` so it never re-runs and clobbers in-progress edits once the form is
  // live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      setTroopNumber(troop?.troopNumber ?? '')
      setTroopName(troop?.troopName ?? '')
      setTroopAddress(troop?.troopAddress ?? '')
      setTroopTelNo(troop?.troopTelNo ?? '')
      setDistrict(troop?.district ?? '')
      setDistrictCommitteeName(troop?.districtCommitteeName ?? '')
      setBarangayCommitteeName(troop?.barangayCommitteeName ?? '')
      setSponsoringGroup(troop?.sponsoringGroup ?? '')
      setCompleteMailingAddress(troop?.completeMailingAddress ?? '')
      setTroopBirthday(troop?.troopBirthday ?? '')
      setTroopType(troop?.troopType ?? 'school')
      setFormNo(existing.formNo ?? '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setTroopStatus(existing.troopStatus)
      setAgeLevel(existing.ageLevel)
      setLeaders(withFixedLeaderRows(existing.leaders))
      setMembers(
        withBlankMemberRows(existing.members.map((m) => ({ ...m, rowId: crypto.randomUUID() })))
      )
      setSubmittedByName(existing.submittedByName)
      setSubmittedByDate(existing.submittedByDate ?? '')
      setNotedByName(existing.notedByName ?? '')
      setNotedByDate(existing.notedByDate ?? '')
      setRemittance(existing.remittance)
      setTroopNoRaw(existing.troopNo ?? '')
      setCardsIssued(existing.cardsIssued)
      setGirlsIdCardSeriesYear(existing.girlsIdCardSeriesYear ?? '')
      setAdultsIdCardSeriesYear(existing.adultsIdCardSeriesYear ?? '')
      setTroopFee(existing.troopFee != null ? existing.troopFee.toFixed(2) : '')
      setRorNo(existing.rorNo ?? '')
      setRorDate(existing.rorDate ?? '')
      setDccrNo(existing.dccrNo ?? '')
      setDateOfDeposit(existing.dateOfDeposit ?? '')
      setBranchCode(existing.branchCode ?? '')
      setProcessedByName(existing.processedByName ?? '')
      setProcessedByDate(existing.processedByDate ?? '')
      setApprovedByName(existing.approvedByName ?? '')
      setApprovedByDate(existing.approvedByDate ?? '')
      setSeeded(true)
    }
  }, [seeded, isNew, existing, troop])

  // For a NEW registration, there's no picker step anymore — the Troop # field above is the
  // only lookup. Whenever it resolves to a different existing Troop (a re-registration),
  // load that Troop's saved info + its active roster into the rest of the form. Keyed on
  // troop?.id via a ref (not gated by `seeded`, which only tracks the existing-registration
  // load above) so switching from one matched Troop # to another re-seeds correctly, but
  // retyping the SAME Troop # on every keystroke doesn't re-run and clobber other in-progress
  // edits. Leaves everything alone when nothing matches (troop is undefined) — that's the
  // brand-new-Troop case, where the user is expected to type these fields in fresh.
  const lastAutoSeededTroopId = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!isNew) return
    if (!troop) {
      lastAutoSeededTroopId.current = undefined
      return
    }
    if (troop.id === lastAutoSeededTroopId.current) return
    lastAutoSeededTroopId.current = troop.id
    setTroopName(troop.troopName ?? '')
    setTroopAddress(troop.troopAddress ?? '')
    setTroopTelNo(troop.troopTelNo ?? '')
    setDistrict(troop.district ?? '')
    setDistrictCommitteeName(troop.districtCommitteeName ?? '')
    setBarangayCommitteeName(troop.barangayCommitteeName ?? '')
    setSponsoringGroup(troop.sponsoringGroup ?? '')
    setCompleteMailingAddress(troop.completeMailingAddress ?? '')
    setTroopBirthday(troop.troopBirthday ?? '')
    setTroopType(troop.troopType ?? 'school')
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setTroopStatus(priorRegistrationsForTroop.length > 0 ? 're-registered' : 'new')
    setAgeLevel(guessAgeLevel(troop.level))
    setLeaders(leadersFromTroop(troop, trainingProfiles))
    // Troop Members itself is seeded by the roster-sync effect below (keyed on troop/
    // scoutMembers) — it fires right after this sets `troop`-dependent state anyway, so no
    // need to duplicate that seeding here.
    setSubmittedByName(troop.leaderName)
    // Troop Fee and Thinking Day are set by the flat-fee effect below.
  }, [isNew, troop, priorRegistrationsForTroop.length, startMonth, trainingProfiles])

  // A brand new Troop # (isNew, nothing matched yet) still wants sensible defaults instead of
  // sitting blank — same School Year/Date Applied a matched Troop gets above, just
  // without a Troop to seed anything else from. Also seeds the same fixed Troop Leader/Co-Leader
  // rows leadersFromTroop gives a matched Troop above — otherwise the Leaders table would start
  // fully empty with no way to add those rows back (there's no "add leader" button). Runs once,
  // the same "only while nothing's been typed yet" way `seeded` guards the existing-registration
  // effect.
  const [newDefaultsSet, setNewDefaultsSet] = useState(false)
  useEffect(() => {
    if (!isNew || newDefaultsSet) return
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setLeaders(withFixedLeaderRows([]))
    setNewDefaultsSet(true)
  }, [isNew, newDefaultsSet, startMonth])

  // Troop Fee and Thinking Day are once a school year. A troop filing again in a School Year it
  // already filed for (to add members) paid both on that first filing, so they start blank;
  // otherwise they get the Council's standard flat rates (₱7.50, and emptyRemittance()'s
  // Thinking Day). Re-applied only when the matched troop or that answer changes, so a fee
  // typed in by hand stays.
  const filedThisSchoolYear = priorRegistrationsForTroop.some(
    (r) => r.schoolYear === schoolYear.trim()
  )
  const flatFeeKey = isNew ? `${troop?.id ?? ''}|${filedThisSchoolYear}` : ''
  const lastFlatFeeKey = useRef('')
  useEffect(() => {
    if (!flatFeeKey || flatFeeKey === lastFlatFeeKey.current) return
    lastFlatFeeKey.current = flatFeeKey
    setTroopFee(filedThisSchoolYear ? '' : '7.50')
    setRemittance((prev) => ({
      ...prev,
      thinkingDayFee: filedThisSchoolYear ? 0 : emptyRemittance().thinkingDayFee
    }))
  }, [flatFeeKey, filedThisSchoolYear])

  // ── Leaders ──
  // No addLeaderRow/removeLeaderRow — the Troop Leader/Co-Leader rows are the fixed,
  // non-removable slots seeded by leadersFromTroop/withFixedLeaderRows above; this form
  // doesn't support adding or removing leader rows at all, just editing those two in place.
  function updateLeaderRow(rowId: string, patch: Partial<LeaderFormRow>) {
    setLeaders((prev) => prev.map((l) => (l.rowId === rowId ? { ...l, ...patch } : l)))
  }

  function updateMemberRow(rowId: string, patch: Partial<MemberFormRow>) {
    setMembers((prev) => prev.map((m) => (m.rowId === rowId ? { ...m, ...patch } : m)))
  }

  // No addMemberRow — every printed slot is already there (see MEMBER_ROW_COUNT); a member is
  // added by typing into a blank one, which handleSave turns into a real ScoutMember (see "Any
  // member row typed in fresh" below). Removing a typed-in row clears it back to a blank slot
  // in place, same as erasing a line on the paper form. Removing an already-saved (roster-
  // linked) row is the mirror image of that: the member drops off this form now and off the
  // troop's roster once the registration is saved (see handleSave), and the roster sync below
  // leaves them out in the meantime instead of bringing them straight back.
  function removeMemberRow(rowId: string) {
    const scoutMemberId = members.find((m) => m.rowId === rowId)?.scoutMemberId
    if (scoutMemberId) setRemovedScoutMemberIds((prev) => [...prev, scoutMemberId])
    setMembers((prev) => prev.map((m) => (m.rowId === rowId ? emptyMemberRow('') : m)))
  }

  // The paper form only prints one "Troop No." box (in the Processing section further down —
  // see troopRegistrationExport.ts's own comment: "Troop # lives in the Troop No. box"), so
  // that's the one visible field for it. `troopNumber` is the same real-world number, just
  // kept as its own piece of state because it also drives the Troop lookup/match (see `troop`
  // above) and gets validated/saved independently — this wrapper keeps the two in lockstep so
  // typing in the one visible field is enough for both.
  function setTroopNo(value: string) {
    setTroopNoRaw(value)
    setTroopNumber(value)
  }

  // Troop Members stays synced to the Troop's CURRENT active roster rather than frozen at
  // whatever it had when this registration was last saved — a Troop that's grown since filing
  // (e.g. 15 active scouts now vs. 9 when this was first typed) shows all 15 here, not the
  // stale subset (per request: "dapat i-sync sa current full roster ng Troop"). Each active
  // ScoutMember maps to one row; Patrol/Birthdate/Beneficiary are preserved from whatever's
  // already in `members` (typed here — Birthdate stays bound to the roster record too, but an
  // in-form edit wins over it, same "last typed in here wins" treatment as Beneficiary) when
  // that member is already present, REG. STATUS always refreshes from the roster's own
  // lastRegistrationStatus (per request, not preserved). A roster member no longer active drops
  // off the list; a brand-new one joins as 'New' by default. Ad-hoc rows with no linked
  // ScoutMember (no scoutMemberId) are left alone — staff can still type in a member fresh
  // without a roster match. A member removed on this form (removedScoutMemberIds) stays out
  // until the save takes them off the roster for real.
  useEffect(() => {
    if (!troop) return
    const roster = scoutMembers.filter(
      (m) => m.troopId === troop.id && m.isActive && !removedScoutMemberIds.includes(m.id)
    )
    setMembers((prev) => {
      const byScoutMemberId = new Map(
        prev.filter((m) => m.scoutMemberId).map((m) => [m.scoutMemberId as string, m])
      )
      const synced: MemberFormRow[] = roster.map((m) => {
        const existingRow = byScoutMemberId.get(m.id)
        return {
          rowId: existingRow?.rowId ?? crypto.randomUUID(),
          scoutMemberId: m.id,
          patrol: existingRow?.patrol ?? '',
          fullName: m.fullName,
          birthdate: existingRow?.birthdate ?? m.birthdate,
          gradeYear: m.gradeYear,
          regStatus: m.lastRegistrationStatus ?? 'new',
          beneficiary: existingRow?.beneficiary ?? m.beneficiary
        }
      })
      // Blank slots are dropped and re-padded rather than carried over, so a roster that grows
      // doesn't push untouched blanks into an extra 5th block.
      const adHocRows = prev.filter((m) => !m.scoutMemberId && !isBlankMemberRow(m))
      return withBlankMemberRows([...synced, ...adHocRows])
    })
  }, [troop, scoutMembers, removedScoutMemberIds])

  // ── Remittance ──
  // "Total Remittance" on the paper form is the sum of its own lettered A–D lines only.
  // Thinking Day Fee isn't one of them — like Troop Fee, it's a flat per-troop amount fully
  // retained by the Council, printed in its own box rather than folded into this total (see
  // troopRegistrationExport.ts). "A" here is the real Girls/Leader/Co-Leader headcount × rate
  // (membershipFeeBreakdownTotal) — the "A. GSP Membership Fee" line itself is left blank on
  // the form/replica, not a stored figure. Shared by updateRemittance and the roster-sync
  // effect below.
  function withRecomputedTotals(r: RegistrationRemittance): RegistrationRemittance {
    const totalRemittance =
      membershipFeeBreakdownTotal(r) +
      r.programDevelopmentFund +
      r.mutualAssistanceFundContribution +
      r.magazineSubscriptionFee
    return { ...r, totalRemittance }
  }

  function updateRemittance(patch: Partial<RegistrationRemittance>) {
    setRemittance((prev) => withRecomputedTotals({ ...prev, ...patch }))
  }

  // Girls/Leader/Co-Leader Re-Reg/New headcounts auto-fill from the roster above instead of
  // being retyped here — Girls from the Troop Members table's own REG. STATUS checkboxes,
  // Leader/Co-Leader from the two fixed Troop Leader/Co-Leader rows' own RBO STATUS (old →
  // Re-Reg, new → New). Each fixed leader row always counts as 1, even unnamed — it's still
  // that line item on the real form (same reasoning as FIXED_LEADER_POSITIONS elsewhere: an
  // unfilled Co-Leader row is still printed, not omitted).
  // B/C/D auto-fill from this same headcount too, each at its own flat per-member rate —
  // Program Development Fund ₱7, Mutual Assistance Fund ₱4, Magazine Subscription Fee ₱1.25.
  useEffect(() => {
    const leader = leaders.find((l) => l.position === 'Troop Leader')
    const coLeader = leaders.find((l) => l.position === 'Co-Leader')
    // Named rows only — the table's blank slots (see MEMBER_ROW_COUNT) are unfilled lines, not
    // girls, same as handleSave skipping them.
    const namedMembers = members.filter((m) => m.fullName.trim())
    const girlsReReg = namedMembers.filter((m) => m.regStatus === 're-reg').length
    const girlsNew = namedMembers.filter((m) => m.regStatus === 'new').length
    const leaderReReg = leader?.rboStatus === 'old' ? 1 : 0
    const leaderNew = leader?.rboStatus === 'new' ? 1 : 0
    const coLeaderReReg = coLeader?.rboStatus === 'old' ? 1 : 0
    const coLeaderNew = coLeader?.rboStatus === 'new' ? 1 : 0
    const headcount = girlsReReg + girlsNew + leaderReReg + leaderNew + coLeaderReReg + coLeaderNew
    const patch = {
      membershipFeeGirlsReReg: girlsReReg,
      membershipFeeGirlsNew: girlsNew,
      membershipFeeLeaderReReg: leaderReReg,
      membershipFeeLeaderNew: leaderNew,
      membershipFeeCoLeaderReReg: coLeaderReReg,
      membershipFeeCoLeaderNew: coLeaderNew,
      programDevelopmentFund: headcount * PROGRAM_DEVELOPMENT_FUND_PER_MEMBER,
      mutualAssistanceFundContribution: headcount * MUTUAL_ASSISTANCE_FUND_PER_MEMBER,
      magazineSubscriptionFee: headcount * MAGAZINE_SUBSCRIPTION_FEE_PER_MEMBER
    }
    setRemittance((prev) => {
      const unchanged = (Object.keys(patch) as (keyof typeof patch)[]).every(
        (key) => prev[key] === patch[key]
      )
      return unchanged ? prev : withRecomputedTotals({ ...prev, ...patch })
    })
  }, [members, leaders])

  const councilShare = councilRetainedMembershipShare(remittance)

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!troopNumber.trim() || !schoolYear.trim()) {
      toast.error(t('troopRegistration.toast.validationRequired'))
      return
    }

    // No standalone Troops list to create/edit a Troop from anymore — this form does both at
    // once. `troop` resolved (Troop # matched an existing record, see the lookup above):
    // update it, same fields the Troops page used to edit. Nothing resolved: this Troop #
    // is new, so create the Troop record right here, using whatever's been typed into this
    // form as its initial info.
    const troopLeaderRow = leaders.find((l) => l.position === 'Troop Leader')
    const coLeaderRow = leaders.find((l) => l.position === 'Co-Leader')
    const leaderName = troopLeaderRow?.name.trim() || submittedByName.trim()
    const troopPatch = {
      troopNumber: troopNumber.trim(),
      troopName: troopName.trim() || undefined,
      level: ageLevel,
      leaderName,
      assistantLeaderName: coLeaderRow?.name.trim() || undefined,
      troopAddress: troopAddress.trim() || undefined,
      troopTelNo: troopTelNo.trim() || undefined,
      // The paper form itself only has a "District Committee Name" box (see
      // RegistrationTroopInfoGrid), already constrained to the Council's 33 canonical districts
      // via its own dropdown — so the structured `district` field (used for grouping, e.g.
      // Membership Status Report/combined bulk payments) just mirrors that selection instead of
      // needing a second, redundant field nobody would know to fill in separately.
      district: districtCommitteeName.trim() || undefined,
      districtCommitteeName: districtCommitteeName.trim() || undefined,
      barangayCommitteeName: barangayCommitteeName.trim() || undefined,
      sponsoringGroup: sponsoringGroup.trim() || undefined,
      completeMailingAddress: completeMailingAddress.trim() || undefined,
      troopBirthday: troopBirthday || undefined,
      troopType
    }
    const resolvedTroopId = troop?.id ?? crypto.randomUUID()
    if (troop) {
      updateTroop(troop.id, troopPatch)
    } else {
      addTroop({ id: resolvedTroopId, ...troopPatch, isActive: true })
    }

    // Any member row typed in fresh (no scoutMemberId) becomes a real roster entry too —
    // filing a registration is how membership actually gets recorded, so the roster and
    // this filing never drift apart. Existing links are left untouched.
    const resolvedMembers: RegistrationMember[] = members
      .filter((m) => m.fullName.trim())
      .map((m) => {
        if (m.scoutMemberId) {
          const { rowId: _rowId, ...rest } = m
          return rest
        }
        const newMemberId = crypto.randomUUID()
        addScoutMember({
          id: newMemberId,
          troopId: resolvedTroopId,
          fullName: m.fullName.trim(),
          birthdate: m.birthdate,
          patrol: m.patrol,
          gradeYear: m.gradeYear || undefined,
          beneficiary: m.beneficiary || undefined,
          lastRegistrationStatus: m.regStatus,
          membershipYear: schoolYear,
          renewedAt: todayLocalIso(),
          payments: [],
          isActive: true
        })
        return {
          scoutMemberId: newMemberId,
          patrol: m.patrol,
          fullName: m.fullName.trim(),
          birthdate: m.birthdate,
          gradeYear: m.gradeYear || undefined,
          regStatus: m.regStatus,
          beneficiary: m.beneficiary || undefined
        }
      })

    // And the reverse — a saved member removed on this form comes off the troop's roster. One
    // with recorded payments is deactivated rather than deleted (deleteScoutMember refuses it
    // anyway — see its comment), so the Daily Collections/Cash Receipts history built from
    // those payments stays intact; inactive, they're out of the roster sync above all the same.
    for (const scoutMemberId of removedScoutMemberIds) {
      const member = scoutMembers.find((m) => m.id === scoutMemberId)
      if (!member) continue
      if (member.payments?.length) updateScoutMember(scoutMemberId, { isActive: false })
      else deleteScoutMember(scoutMemberId)
    }

    const payload: Omit<TroopRegistration, 'id' | 'createdAt' | 'updatedAt'> = {
      troopId: resolvedTroopId,
      formNo: formNo.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      troopStatus,
      ageLevel,
      leaders: leaders.filter((l) => l.name.trim()).map(({ rowId: _rowId, ...rest }) => rest),
      members: resolvedMembers,
      submittedByName: submittedByName.trim(),
      submittedByDate: submittedByDate || undefined,
      notedByName: notedByName.trim() || undefined,
      notedByDate: notedByDate || undefined,
      remittance,
      troopNo: troopNo.trim() || undefined,
      cardsIssued,
      girlsIdCardSeriesYear: girlsIdCardSeriesYear.trim() || undefined,
      adultsIdCardSeriesYear: adultsIdCardSeriesYear.trim() || undefined,
      troopFee: troopFee.trim() ? parseFloat(troopFee) : undefined,
      rorNo: rorNo.trim() || undefined,
      rorDate: rorDate || undefined,
      dccrNo: dccrNo.trim() || undefined,
      dateOfDeposit: dateOfDeposit || undefined,
      branchCode: branchCode.trim() || undefined,
      processedByName: processedByName.trim() || undefined,
      processedByDate: processedByDate || undefined,
      approvedByName: approvedByName.trim() || undefined,
      approvedByDate: approvedByDate || undefined
    }

    const now = new Date().toISOString()
    const registrationId = isNew ? crypto.randomUUID() : (existing?.id ?? crypto.randomUUID())
    const fullRegistration: TroopRegistration = {
      id: registrationId,
      ...payload,
      linkedVoucherId: existing?.linkedVoucherId,
      createdAt: isNew ? now : (existing?.createdAt ?? now),
      updatedAt: now
    }

    if (isNew) {
      addRegistration(fullRegistration)
      toast.success(t('troopRegistration.toast.created'))
    } else {
      updateRegistration(registrationId, fullRegistration)
      toast.success(t('troopRegistration.toast.updated'))
    }

    // Registrations live as a tab on the Troops page (features/troops/pages/Troops.tsx),
    // not a standalone route — send the user back to that tab specifically.
    navigate('/troops?tab=registrations')
  }

  return {
    canManage,
    isNew,
    troop,
    otherRegistrationsForTroop,
    troopNumber,
    setTroopNumber,
    troopName,
    setTroopName,
    troopAddress,
    setTroopAddress,
    troopTelNo,
    setTroopTelNo,
    district,
    setDistrict,
    districtCommitteeName,
    setDistrictCommitteeName,
    barangayCommitteeName,
    setBarangayCommitteeName,
    sponsoringGroup,
    setSponsoringGroup,
    completeMailingAddress,
    setCompleteMailingAddress,
    troopBirthday,
    setTroopBirthday,
    troopType,
    setTroopType,
    formNo,
    setFormNo,
    schoolYear,
    setSchoolYear,
    dateApplied,
    setDateApplied,
    troopStatus,
    setTroopStatus,
    ageLevel,
    setAgeLevel,
    leaders,
    updateLeaderRow,
    members,
    updateMemberRow,
    removeMemberRow,
    submittedByName,
    setSubmittedByName,
    submittedByDate,
    setSubmittedByDate,
    notedByName,
    setNotedByName,
    notedByDate,
    setNotedByDate,
    remittance,
    updateRemittance,
    troopNo,
    setTroopNo,
    cardsIssued,
    setCardsIssued,
    girlsIdCardSeriesYear,
    setGirlsIdCardSeriesYear,
    adultsIdCardSeriesYear,
    setAdultsIdCardSeriesYear,
    troopFee,
    setTroopFee,
    rorNo,
    setRorNo,
    rorDate,
    setRorDate,
    dccrNo,
    setDccrNo,
    dateOfDeposit,
    setDateOfDeposit,
    branchCode,
    setBranchCode,
    processedByName,
    setProcessedByName,
    processedByDate,
    setProcessedByDate,
    approvedByName,
    setApprovedByName,
    approvedByDate,
    setApprovedByDate,
    councilShare,
    handleSave
  }
}
