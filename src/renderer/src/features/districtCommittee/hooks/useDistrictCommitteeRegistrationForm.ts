import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { todayLocalIso } from '@/shared/lib/utils'
import { orgHeader } from '@/shared/data/signatories.data'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { useDistrictCommitteeStore } from '../store/districtCommittee.store'
import { useDistrictCommitteeRegistrationStore } from '../store/districtCommitteeRegistration.store'
import { DISTRICT_COMMITTEE_POSITIONS } from '../types/districtCommittee.types'
import {
  emptyRemittance,
  remittanceForHeadcount,
  type RegistrationMember,
  type RegistrationRemittance,
  type DistrictCommitteeRegistration
} from '../types/districtCommitteeRegistration.types'

export interface MemberFormRow extends RegistrationMember {
  rowId: string
}

// The real paper form pre-prints these 8 rows (Chairman through DFA) before any "Member" rows
// — same "fixed, always-present slots" treatment as Troops' own Troop Leader/Co-Leader rows
// (see useTroopRegistrationForm.ts's FIXED_LEADER_POSITIONS).
const FIXED_COMMITTEE_POSITIONS = DISTRICT_COMMITTEE_POSITIONS.filter((p) => p !== 'Member')
// The real paper form prints exactly 9 blank "Member" rows below the 8 fixed ones — a fixed
// 17-row page, not an open-ended roster, so there's no Add/Remove Member affordance here at
// all (unlike Troops' own patrol-chunked Members table, which repeats indefinitely).
const MEMBER_ROW_COUNT = 9

function emptyMemberRow(position = 'Member'): MemberFormRow {
  return {
    rowId: crypto.randomUUID(),
    position,
    fullName: '',
    birthdate: '',
    groupRepresented: '',
    regStatus: 'new',
    beneficiary: ''
  }
}

// Ensures every one of the 8 fixed positions has a row (existing or blank), in the printed
// form's own order, then pads the remaining "Member" rows out to MEMBER_ROW_COUNT — same shape
// as useTroopRegistrationForm.ts's withFixedLeaderRows, but for a fixed-size page rather than
// an open-ended table. A registration that already has MORE than 9 real Member entries (e.g.
// an older filing saved before this fixed-count rule) keeps every one of them — this only ever
// adds blanks, never truncates real data.
function withFixedPositionRows(members: RegistrationMember[]): MemberFormRow[] {
  const used = new Set<number>()
  const fixedRows: MemberFormRow[] = FIXED_COMMITTEE_POSITIONS.map((position) => {
    const idx = members.findIndex(
      (m, i) => !used.has(i) && m.position.trim().toLowerCase() === position.toLowerCase()
    )
    if (idx === -1) return emptyMemberRow(position)
    used.add(idx)
    return { ...members[idx], rowId: crypto.randomUUID() }
  })
  const extraRows = members
    .filter((_, i) => !used.has(i))
    .map((m) => ({ ...m, rowId: crypto.randomUUID() }))
  const blankRows = Array.from({ length: Math.max(0, MEMBER_ROW_COUNT - extraRows.length) }, () =>
    emptyMemberRow()
  )
  return [...fixedRows, ...extraRows, ...blankRows]
}

export function useDistrictCommitteeRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:districtCommittee')

  const isNew = id === 'new'
  // Select the raw, referentially-stable array once and derive with useMemo below — see
  // useTroopRegistrationForm.ts's identical comment for why (Zustand selector infinite-loop
  // pitfall).
  const registrations = useDistrictCommitteeRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useDistrictCommitteeRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useDistrictCommitteeRegistrationStore((s) => s.updateRegistration)
  const addCommittee = useDistrictCommitteeStore((s) => s.addCommittee)
  const updateCommittee = useDistrictCommitteeStore((s) => s.updateCommittee)
  const addMember = useDistrictCommitteeStore((s) => s.addMember)
  const members = useDistrictCommitteeStore((s) => s.members)
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)
  const committees = useDistrictCommitteeStore((s) => s.committees)

  const [seeded, setSeeded] = useState(false)
  // There's no standalone Committees list to pick an existing District Committee from anymore
  // — this field IS the lookup, same "match or create" pattern as Troops' own troopNumber (see
  // useTroopRegistrationForm.ts). The name is picked from the Council's districts (see
  // DistrictCommitteeInfoGrid) — one committee per district/municipality — so it doubles as
  // the committee's `district` too. A pick that matches an existing committee resolves
  // `committee` below (a re-registration) — by name first, then by the district it's filed
  // under, so a committee saved back when the name was free text (e.g. "Sinait District
  // Committee") is still found instead of duplicated. One that matches nothing leaves
  // `committee` undefined, and Save creates a brand new committee from this form.
  const [committeeName, setCommitteeName] = useState('')
  const committeeId = isNew ? '' : (existing?.districtCommitteeId ?? '')
  const committee = useMemo(() => {
    if (!isNew) return committees.find((c) => c.id === committeeId)
    const q = committeeName.trim().toLowerCase()
    if (!q) return undefined
    return (
      committees.find((c) => c.name.trim().toLowerCase() === q) ??
      committees.find((c) => c.district?.trim().toLowerCase() === q)
    )
  }, [committees, isNew, committeeId, committeeName])
  const priorRegistrationsForCommittee = useMemo(
    () =>
      isNew && committee ? registrations.filter((r) => r.districtCommitteeId === committee.id) : [],
    [registrations, isNew, committee]
  )

  // The linked committee's own header fields — editable here too (not just on a separate
  // Committees page, which no longer exists), since the real paper form prints all of these
  // on the registration itself. Always reflects and edits the committee record's CURRENT
  // values, persisted via addCommittee/updateCommittee alongside the registration on Save.
  // Region/Council aren't among them — the paper form prints the Council's own fixed region/
  // council in its letterhead (see orgHeader), not a per-committee field to retype.
  const [committeeAddress, setCommitteeAddress] = useState('')
  const [committeeTelNo, setCommitteeTelNo] = useState('')
  const [controlNo, setControlNo] = useState('')
  const [series, setSeries] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [registrationStatus, setRegistrationStatus] = useState<'new' | 're-registered'>('new')
  const [memberRows, setMemberRows] = useState<MemberFormRow[]>([])
  const [submittedByName, setSubmittedByName] = useState('')
  const [submittedByDate, setSubmittedByDate] = useState('')
  const [notedByName, setNotedByName] = useState('')
  const [notedByDate, setNotedByDate] = useState('')
  // The saved/default remittance — its three amount lines and total are recomputed from the
  // member headcount below (`remittance`), so only its other fields (e.g. memberFeePerMember)
  // actually carry through from here.
  const [savedRemittance, setRemittance] = useState<RegistrationRemittance>(emptyRemittance())
  const [dcGroupFee, setDcGroupFee] = useState('22.50')
  const [rorNo, setRorNo] = useState('')
  const [rorDate, setRorDate] = useState('')
  const [dccrNo, setDccrNo] = useState('')
  const [dateOfDeposit, setDateOfDeposit] = useState('')
  const [dccrSumNo, setDccrSumNo] = useState('')
  const [branchCode, setBranchCode] = useState('')
  const [adultsFrom, setAdultsFrom] = useState('')
  const [adultsTo, setAdultsTo] = useState('')
  const [processedByName, setProcessedByName] = useState('')
  const [approvedByName, setApprovedByName] = useState('')

  // Seeds once the frozen record is actually available (editing an existing registration).
  // Guarded by `seeded` so it never re-runs and clobbers in-progress edits once the form is
  // live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      setCommitteeName(committee?.name ?? '')
      setCommitteeAddress(committee?.address ?? '')
      setCommitteeTelNo(committee?.telNo ?? '')
      setControlNo(existing.controlNo ?? '')
      setSeries(existing.series ?? '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setRegistrationStatus(existing.registrationStatus)
      setMemberRows(withFixedPositionRows(existing.members))
      setSubmittedByName(existing.submittedByName)
      setSubmittedByDate(existing.submittedByDate ?? '')
      setNotedByName(existing.notedByName ?? '')
      setNotedByDate(existing.notedByDate ?? '')
      setRemittance(existing.remittance)
      setDcGroupFee(existing.dcGroupFee != null ? String(existing.dcGroupFee) : '22.50')
      setRorNo(existing.rorNo ?? '')
      setRorDate(existing.rorDate ?? '')
      setDccrNo(existing.dccrNo ?? '')
      setDateOfDeposit(existing.dateOfDeposit ?? '')
      setDccrSumNo(existing.dccrSumNo ?? '')
      setBranchCode(existing.branchCode ?? '')
      setAdultsFrom(existing.cardsIssued.adultsFrom ?? '')
      setAdultsTo(existing.cardsIssued.adultsTo ?? '')
      setProcessedByName(existing.processedByName ?? '')
      setApprovedByName(existing.approvedByName ?? '')
      setSeeded(true)
    }
  }, [seeded, isNew, existing, committee])

  // For a NEW registration, whenever the typed name resolves to a different existing
  // committee (a re-registration), load that committee's saved info + its active roster into
  // the rest of the form — same ref-keyed-on-id pattern as useTroopRegistrationForm.ts's
  // lastAutoSeededTroopId, so retyping the SAME name on every keystroke doesn't re-run and
  // clobber other in-progress edits. Leaves everything alone when nothing matches — that's the
  // brand-new-committee case, where the user types these fields in fresh.
  const lastAutoSeededCommitteeId = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!isNew) return
    if (!committee) {
      lastAutoSeededCommitteeId.current = undefined
      return
    }
    if (committee.id === lastAutoSeededCommitteeId.current) return
    lastAutoSeededCommitteeId.current = committee.id
    setCommitteeAddress(committee.address ?? '')
    setCommitteeTelNo(committee.telNo ?? '')
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setRegistrationStatus(priorRegistrationsForCommittee.length > 0 ? 're-registered' : 'new')
    const roster = members.filter((m) => m.districtCommitteeId === committee.id && m.isActive)
    setMemberRows(
      withFixedPositionRows(
        roster.map((m) => ({
          memberId: m.id,
          position: m.position,
          fullName: m.fullName,
          birthdate: m.birthdate,
          groupRepresented: m.groupRepresented,
          regStatus: m.lastRegistrationStatus ?? 'new',
          beneficiary: m.beneficiary
        }))
      )
    )
  }, [isNew, committee, priorRegistrationsForCommittee.length, members, startMonth])

  // A brand new committee name (isNew, nothing matched yet) still wants sensible defaults
  // instead of sitting blank — same School Year/Date Applied a matched committee gets above,
  // plus the same 8 fixed position rows a matched committee gets. Runs once, same "only while
  // nothing's been typed yet" guard as the existing-registration effect's `seeded`.
  const [newDefaultsSet, setNewDefaultsSet] = useState(false)
  useEffect(() => {
    if (!isNew || newDefaultsSet) return
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setMemberRows(withFixedPositionRows([]))
    setNewDefaultsSet(true)
  }, [isNew, newDefaultsSet, startMonth])

  // The Group Fee is once a school year. A committee filing again in a School Year it already
  // filed for (to add members) paid it on that first filing, so it starts blank, and goes back
  // to the standard rate once the name or School Year moves off it. Changed only when that
  // answer changes, so a fee typed in by hand stays.
  const filedThisSchoolYear = priorRegistrationsForCommittee.some(
    (r) => r.schoolYear === schoolYear.trim()
  )
  const lastFiledThisSchoolYear = useRef(false)
  useEffect(() => {
    if (!isNew || filedThisSchoolYear === lastFiledThisSchoolYear.current) return
    lastFiledThisSchoolYear.current = filedThisSchoolYear
    setDcGroupFee(filedThisSchoolYear ? '' : '22.50')
  }, [isNew, filedThisSchoolYear])

  // No addMemberRow/removeMemberRow — this is a fixed 17-row page (8 positions + 9 Member
  // slots, see MEMBER_ROW_COUNT above), not an open-ended roster, so there's nothing to add or
  // remove here at all, just rows to fill in.
  function updateMemberRow(rowId: string, patch: Partial<MemberFormRow>) {
    setMemberRows((prev) => prev.map((m) => (m.rowId === rowId ? { ...m, ...patch } : m)))
  }

  // Re-Reg/New headcounts for the "Members" remittance line — the printed form's own blanks
  // for these are just for hand-counting off the roster above; here they're always derived
  // live from memberRows rather than tracked as separate stored fields, so they can never
  // drift out of sync with who's actually on the filing.
  const memberCounts = useMemo(() => {
    let reReg = 0
    let newCount = 0
    for (const m of memberRows) {
      if (!m.fullName.trim()) continue
      if (m.regStatus === 're-reg') reReg++
      else newCount++
    }
    return { reReg, new: newCount }
  }, [memberRows])

  // The Members fee, Program Development Fund, and Mutual Assistance Fund lines are computed
  // from the member headcount at their own per-member rates (see remittanceForHeadcount), never
  // typed — so they always match who's actually on the filing. "Total Remittance" is A + B + C
  // only, matching the printed form; the D.C. Group Fee is a separate, council-retained figure
  // tracked in its own field (dcGroupFee), not folded in here.
  const remittance = useMemo(
    () => remittanceForHeadcount(savedRemittance, memberCounts.reReg + memberCounts.new),
    [savedRemittance, memberCounts]
  )

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!committeeName.trim() || !schoolYear.trim()) {
      toast.error(t('districtCommitteeRegistration.toast.validationRequired'))
      return
    }

    // No standalone Committees list to create/edit a committee from anymore — this form does
    // both at once. `committee` resolved (the typed name matched an existing record): update
    // it, same fields the old Committees tab used to edit. Nothing resolved: this name is new,
    // so create the committee record right here, using whatever's been typed into this form.
    // The picked district name IS the committee's district too — mirrored into `district` for
    // the Membership Status Report's own grouping. A name saved before that pick existed that
    // isn't one of the Council's districts keeps whatever district the committee already had.
    const name = committeeName.trim()
    const committeePatch = {
      name,
      address: committeeAddress.trim() || undefined,
      telNo: committeeTelNo.trim() || undefined,
      region: orgHeader.region,
      council: orgHeader.council,
      district: (ILOCOS_SUR_DISTRICTS as readonly string[]).includes(name)
        ? name
        : committee?.district
    }
    const resolvedCommitteeId = committee?.id ?? crypto.randomUUID()
    if (committee) {
      updateCommittee(committee.id, committeePatch)
    } else {
      addCommittee({ id: resolvedCommitteeId, ...committeePatch, isActive: true })
    }

    // Any member row typed in fresh (no memberId) becomes a real roster entry too — filing a
    // registration is how membership actually gets recorded, so the roster and this filing
    // never drift apart. Existing links are left untouched.
    const resolvedMembers: RegistrationMember[] = memberRows
      .filter((m) => m.fullName.trim())
      .map((m) => {
        if (m.memberId) {
          const { rowId: _rowId, ...rest } = m
          return rest
        }
        const newMemberId = crypto.randomUUID()
        addMember({
          id: newMemberId,
          districtCommitteeId: resolvedCommitteeId,
          position: m.position,
          fullName: m.fullName.trim(),
          birthdate: m.birthdate,
          groupRepresented: m.groupRepresented,
          beneficiary: m.beneficiary,
          lastRegistrationStatus: m.regStatus,
          payments: [],
          isActive: true
        })
        return {
          memberId: newMemberId,
          position: m.position,
          fullName: m.fullName.trim(),
          birthdate: m.birthdate,
          groupRepresented: m.groupRepresented,
          regStatus: m.regStatus,
          beneficiary: m.beneficiary
        }
      })

    const payload: Omit<DistrictCommitteeRegistration, 'id' | 'createdAt' | 'updatedAt'> = {
      districtCommitteeId: resolvedCommitteeId,
      controlNo: controlNo.trim() || undefined,
      series: series.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      registrationStatus,
      members: resolvedMembers,
      submittedByName: submittedByName.trim(),
      submittedByDate: submittedByDate || undefined,
      notedByName: notedByName.trim() || undefined,
      notedByDate: notedByDate || undefined,
      remittance,
      dcGroupFee: dcGroupFee.trim() ? parseFloat(dcGroupFee) : undefined,
      rorNo: rorNo.trim() || undefined,
      rorDate: rorDate || undefined,
      dccrNo: dccrNo.trim() || undefined,
      dateOfDeposit: dateOfDeposit || undefined,
      dccrSumNo: dccrSumNo.trim() || undefined,
      branchCode: branchCode.trim() || undefined,
      cardsIssued: {
        adultsFrom: adultsFrom.trim() || undefined,
        adultsTo: adultsTo.trim() || undefined
      },
      processedByName: processedByName.trim() || undefined,
      approvedByName: approvedByName.trim() || undefined
    }

    const now = new Date().toISOString()
    const registrationId = isNew ? crypto.randomUUID() : (existing?.id ?? crypto.randomUUID())
    const fullRegistration: DistrictCommitteeRegistration = {
      id: registrationId,
      ...payload,
      linkedVoucherId: existing?.linkedVoucherId,
      createdAt: isNew ? now : (existing?.createdAt ?? now),
      updatedAt: now
    }

    if (isNew) {
      addRegistration(fullRegistration)
      toast.success(t('districtCommitteeRegistration.toast.created'))
    } else {
      updateRegistration(registrationId, fullRegistration)
      toast.success(t('districtCommitteeRegistration.toast.updated'))
    }

    navigate('/district-committee')
  }

  return {
    canManage,
    isNew,
    committee,
    committeeName,
    setCommitteeName,
    committeeAddress,
    setCommitteeAddress,
    committeeTelNo,
    setCommitteeTelNo,
    controlNo,
    setControlNo,
    series,
    setSeries,
    schoolYear,
    setSchoolYear,
    dateApplied,
    setDateApplied,
    registrationStatus,
    setRegistrationStatus,
    memberRows,
    updateMemberRow,
    submittedByName,
    setSubmittedByName,
    submittedByDate,
    setSubmittedByDate,
    notedByName,
    setNotedByName,
    notedByDate,
    setNotedByDate,
    remittance,
    memberCounts,
    dcGroupFee,
    setDcGroupFee,
    rorNo,
    setRorNo,
    rorDate,
    setRorDate,
    dccrNo,
    setDccrNo,
    dateOfDeposit,
    setDateOfDeposit,
    dccrSumNo,
    setDccrSumNo,
    branchCode,
    setBranchCode,
    adultsFrom,
    setAdultsFrom,
    adultsTo,
    setAdultsTo,
    processedByName,
    setProcessedByName,
    approvedByName,
    setApprovedByName,
    handleSave
  }
}
