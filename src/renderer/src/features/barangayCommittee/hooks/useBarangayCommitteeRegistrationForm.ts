import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { useDistrictCommitteeStore } from '@/features/districtCommittee/store/districtCommittee.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { orgHeader } from '@/shared/data/signatories.data'
import { ILOCOS_SUR_DISTRICTS } from '@/shared/data/districts.data'
import { useBarangayCommitteeStore } from '../store/barangayCommittee.store'
import { useBarangayCommitteeRegistrationStore } from '../store/barangayCommitteeRegistration.store'
import { BARANGAY_COMMITTEE_POSITIONS } from '../types/barangayCommittee.types'
import {
  emptyRemittance,
  remittanceForHeadcount,
  type RegistrationMember,
  type RegistrationRemittance,
  type BarangayCommitteeRegistration
} from '../types/barangayCommitteeRegistration.types'

export interface MemberFormRow extends RegistrationMember {
  rowId: string
}

// The real paper form pre-prints these 4 rows (Chairman through Treasurer) before any "Member"
// rows — same "fixed, always-present slots" treatment as District Committee's own
// FIXED_COMMITTEE_POSITIONS (see useDistrictCommitteeRegistrationForm.ts).
const FIXED_COMMITTEE_POSITIONS = BARANGAY_COMMITTEE_POSITIONS.filter((p) => p !== 'Member')
// ...then exactly 9 blank "Member" rows below them — a fixed 13-row page, not an open-ended
// roster, so there's no Add/Remove Member affordance here at all.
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

// Every one of the 4 fixed positions gets a row (existing or blank), in the printed form's own
// order, then the remaining "Member" rows pad out to MEMBER_ROW_COUNT — same shape as District
// Committee's own withFixedPositionRows. A registration that already has MORE than 9 Member
// entries (an older filing saved back when this was an open-ended list) keeps every one of
// them — this only ever adds blanks, never truncates real data.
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

export function useBarangayCommitteeRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:barangayCommittee')

  const isNew = id === 'new'
  // Select the raw, referentially-stable array once and derive with useMemo below — see
  // useTroopRegistrationForm.ts's identical comment for why (Zustand selector infinite-loop
  // pitfall).
  const registrations = useBarangayCommitteeRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useBarangayCommitteeRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useBarangayCommitteeRegistrationStore((s) => s.updateRegistration)
  const addCommittee = useBarangayCommitteeStore((s) => s.addCommittee)
  const updateCommittee = useBarangayCommitteeStore((s) => s.updateCommittee)
  const addMember = useBarangayCommitteeStore((s) => s.addMember)
  const members = useBarangayCommitteeStore((s) => s.members)
  const committees = useBarangayCommitteeStore((s) => s.committees)
  const districtCommittees = useDistrictCommitteeStore((s) => s.committees)
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const [seeded, setSeeded] = useState(false)
  // There's no standalone Committees list to pick an existing Barangay Committee from anymore
  // — this field IS the lookup, same "type it, match or create" pattern as Troops' own
  // troopNumber and District Committee's own committee name. Typing a name that matches an
  // existing committee resolves `committee` below (a re-registration); typing one that matches
  // nothing leaves `committee` undefined, and Save creates a brand new committee from whatever's
  // been typed into this form.
  const [committeeName, setCommitteeName] = useState('')
  const committeeId = isNew ? '' : (existing?.barangayCommitteeId ?? '')
  const committee = useMemo(() => {
    if (!isNew) return committees.find((c) => c.id === committeeId)
    const q = committeeName.trim().toLowerCase()
    if (!q) return undefined
    return committees.find((c) => c.name.trim().toLowerCase() === q)
  }, [committees, isNew, committeeId, committeeName])
  const priorRegistrationsForCommittee = useMemo(
    () =>
      isNew && committee ? registrations.filter((r) => r.barangayCommitteeId === committee.id) : [],
    [registrations, isNew, committee]
  )
  /** Existing committees' names, for the name field's own suggestions. */
  const committeeNameOptions = useMemo(
    () =>
      committees
        .filter((c) => c.isActive)
        .map((c) => c.name)
        .sort((a, b) => a.localeCompare(b)),
    [committees]
  )

  // The linked committee's own header fields — edited here (there's no separate Committees page
  // anymore) and persisted via addCommittee/updateCommittee alongside the registration on Save.
  const [committeeAddress, setCommitteeAddress] = useState('')
  const [committeeTelNo, setCommitteeTelNo] = useState('')
  /** The parent District Committee — picked from the Council's districts (one District
   *  Committee per district/municipality), so it doubles as this committee's own `district`. */
  const [districtCommitteeName, setDistrictCommitteeName] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [registrationStatus, setRegistrationStatus] = useState<'new' | 're-registered'>('new')
  const [memberRows, setMemberRows] = useState<MemberFormRow[]>([])
  const [submittedByName, setSubmittedByName] = useState('')
  const [submittedByDate, setSubmittedByDate] = useState('')
  // The saved/default remittance — its three amount lines and total are recomputed from the
  // member headcount below (`remittance`), so only its other fields (e.g. memberFeePerMember)
  // actually carry through from here.
  const [savedRemittance, setRemittance] = useState<RegistrationRemittance>(emptyRemittance())
  const [bcGroupFee, setBcGroupFee] = useState('15.00')
  const [rorNo, setRorNo] = useState('')
  const [rorDate, setRorDate] = useState('')
  const [dccrNo, setDccrNo] = useState('')
  const [dateOfDeposit, setDateOfDeposit] = useState('')
  const [branchCode, setBranchCode] = useState('')
  const [adultsFrom, setAdultsFrom] = useState('')
  const [adultsTo, setAdultsTo] = useState('')
  const [idCardSeriesYear, setIdCardSeriesYear] = useState('')
  const [processedByName, setProcessedByName] = useState('')
  const [approvedByName, setApprovedByName] = useState('')

  // The parent District Committee's own Address/Tel. No. — printed beside this committee's on
  // the paper form, read straight off that committee's own record (by name, then by the district
  // it's filed under) rather than retyped here.
  const parentCommittee = useMemo(() => {
    const q = districtCommitteeName.trim().toLowerCase()
    if (!q) return undefined
    return (
      districtCommittees.find((c) => c.name.trim().toLowerCase() === q) ??
      districtCommittees.find((c) => c.district?.trim().toLowerCase() === q)
    )
  }, [districtCommittees, districtCommitteeName])

  // Seeds once the frozen record is actually available (editing an existing registration).
  // Guarded by `seeded` so it never re-runs and clobbers in-progress edits once the form is live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      setCommitteeName(committee?.name ?? '')
      setCommitteeAddress(committee?.address ?? '')
      setCommitteeTelNo(committee?.telNo ?? '')
      setDistrictCommitteeName(committee?.district || committee?.districtCommitteeName || '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setRegistrationStatus(existing.registrationStatus)
      setMemberRows(withFixedPositionRows(existing.members))
      setSubmittedByName(existing.submittedByName)
      setSubmittedByDate(existing.submittedByDate ?? '')
      setRemittance(existing.remittance)
      setBcGroupFee(existing.bcGroupFee != null ? String(existing.bcGroupFee) : '15.00')
      setRorNo(existing.rorNo ?? '')
      setRorDate(existing.rorDate ?? '')
      setDccrNo(existing.dccrNo ?? '')
      setDateOfDeposit(existing.dateOfDeposit ?? '')
      setBranchCode(existing.branchCode ?? '')
      setAdultsFrom(existing.cardsIssued.adultsFrom ?? '')
      setAdultsTo(existing.cardsIssued.adultsTo ?? '')
      setIdCardSeriesYear(existing.idCardSeriesYear ?? '')
      setProcessedByName(existing.processedByName ?? '')
      setApprovedByName(existing.approvedByName ?? '')
      setSeeded(true)
    }
  }, [seeded, isNew, existing, committee])

  // For a NEW registration, whenever the typed name resolves to a different existing committee
  // (a re-registration), load that committee's saved info + its active roster into the rest of
  // the form — same ref-keyed-on-id pattern as District Committee's own
  // lastAutoSeededCommitteeId, so retyping the SAME name on every keystroke doesn't re-run and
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
    setDistrictCommitteeName(committee.district || committee.districtCommitteeName || '')
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setRegistrationStatus(priorRegistrationsForCommittee.length > 0 ? 're-registered' : 'new')
    const roster = members.filter((m) => m.barangayCommitteeId === committee.id && m.isActive)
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
  // plus the same 4 fixed position rows. Runs once.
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
    setBcGroupFee(filedThisSchoolYear ? '' : '15.00')
  }, [isNew, filedThisSchoolYear])

  // No addMemberRow/removeMemberRow — this is a fixed 13-row page (4 positions + 9 Member
  // slots, see MEMBER_ROW_COUNT above), just rows to fill in.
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
  // only, matching the printed form; the B.C. Group Fee is a separate, council-retained figure
  // tracked in its own field (bcGroupFee), not folded in here.
  const remittance = useMemo(
    () => remittanceForHeadcount(savedRemittance, memberCounts.reReg + memberCounts.new),
    [savedRemittance, memberCounts]
  )

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!committeeName.trim() || !schoolYear.trim()) {
      toast.error(t('barangayCommitteeRegistration.toast.validationRequired'))
      return
    }

    // No standalone Committees list to create/edit a committee from anymore — this form does
    // both at once. `committee` resolved (the typed name matched an existing record): update
    // it. Nothing resolved: this name is new, so create the committee record right here, using
    // whatever's been typed into this form. The parent District Committee picked here IS one of
    // the Council's districts — mirrored into `district` for the Membership Status Report's own
    // grouping; a legacy free-typed parent name that isn't keeps whatever district the
    // committee already had.
    const parent = districtCommitteeName.trim()
    const committeePatch = {
      name: committeeName.trim(),
      address: committeeAddress.trim() || undefined,
      telNo: committeeTelNo.trim() || undefined,
      region: orgHeader.region,
      council: orgHeader.council,
      districtCommitteeName: parent || undefined,
      district: (ILOCOS_SUR_DISTRICTS as readonly string[]).includes(parent)
        ? parent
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
          barangayCommitteeId: resolvedCommitteeId,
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

    const payload: Omit<BarangayCommitteeRegistration, 'id' | 'createdAt' | 'updatedAt'> = {
      barangayCommitteeId: resolvedCommitteeId,
      schoolYear: schoolYear.trim(),
      dateApplied,
      registrationStatus,
      members: resolvedMembers,
      submittedByName: submittedByName.trim(),
      submittedByDate: submittedByDate || undefined,
      remittance,
      bcGroupFee: bcGroupFee.trim() ? parseFloat(bcGroupFee) : undefined,
      rorNo: rorNo.trim() || undefined,
      rorDate: rorDate || undefined,
      dccrNo: dccrNo.trim() || undefined,
      dateOfDeposit: dateOfDeposit || undefined,
      branchCode: branchCode.trim() || undefined,
      cardsIssued: {
        adultsFrom: adultsFrom.trim() || undefined,
        adultsTo: adultsTo.trim() || undefined
      },
      idCardSeriesYear: idCardSeriesYear.trim() || undefined,
      processedByName: processedByName.trim() || undefined,
      approvedByName: approvedByName.trim() || undefined
    }

    const now = new Date().toISOString()
    const registrationId = isNew ? crypto.randomUUID() : (existing?.id ?? crypto.randomUUID())
    const fullRegistration: BarangayCommitteeRegistration = {
      id: registrationId,
      ...payload,
      linkedVoucherId: existing?.linkedVoucherId,
      createdAt: isNew ? now : (existing?.createdAt ?? now),
      updatedAt: now
    }

    if (isNew) {
      addRegistration(fullRegistration)
      toast.success(t('barangayCommitteeRegistration.toast.created'))
    } else {
      updateRegistration(registrationId, fullRegistration)
      toast.success(t('barangayCommitteeRegistration.toast.updated'))
    }

    navigate('/barangay-committee')
  }

  return {
    canManage,
    isNew,
    committee,
    committeeName,
    setCommitteeName,
    committeeNameOptions,
    committeeAddress,
    setCommitteeAddress,
    committeeTelNo,
    setCommitteeTelNo,
    districtCommitteeName,
    setDistrictCommitteeName,
    parentCommitteeAddress: parentCommittee?.address ?? '',
    parentCommitteeTelNo: parentCommittee?.telNo ?? '',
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
    remittance,
    memberCounts,
    bcGroupFee,
    setBcGroupFee,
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
    adultsFrom,
    setAdultsFrom,
    adultsTo,
    setAdultsTo,
    idCardSeriesYear,
    setIdCardSeriesYear,
    processedByName,
    setProcessedByName,
    approvedByName,
    setApprovedByName,
    handleSave
  }
}
