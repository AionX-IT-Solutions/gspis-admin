import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { useCouncilBoardStore } from '@/features/councilBoard/store/councilBoard.store'
import { todayLocalIso } from '@/shared/lib/utils'
import { useCouncilBoardRegistrationStore } from '../store/councilBoardRegistration.store'
import {
  BOARD_ROW_COUNT,
  COUNCIL_STAFF_POSITIONS,
  STAFF_ROW_COUNT,
  allocationGrandTotal,
  allocationHeadcounts,
  councilBoardAllocationAmounts,
  emptyAllocation,
  type CouncilBoardAllocation,
  type CouncilBoardRegistration,
  type CouncilBoardRegistrationPerson
} from '../types/councilBoardRegistration.types'

export interface PersonRow extends CouncilBoardRegistrationPerson {
  rowId: string
}

export type AllocationKey = keyof CouncilBoardAllocation
/** Typed as text so a half-typed amount ("12.") survives each keystroke; parsed for totals. */
export type AllocationInputs = Record<AllocationKey, string>

const ALLOCATION_KEYS = Object.keys(emptyAllocation()) as AllocationKey[]
// New directory entries get the directory's own first avatar color (useCouncilBoardFormModal).
const NEW_DIRECTORY_AVATAR = '#6366f1'

/** A name's matching key — its words, any order, ignoring case, punctuation and single-letter
 *  initials — so the form's "SANTOS, ANA M." matches the directory's "Ana Santos". */
function nameKey(name: string): string {
  const words = name.toLowerCase().replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean)
  const full = words.filter((w) => w.length > 1)
  return (full.length ? full : words).sort().join(' ')
}

/** A typed peso amount — thousands separators and a ₱ are fine, blank is 0; anything that isn't
 *  a plain non-negative number comes back undefined. */
function parseAmount(text: string): number | undefined {
  const cleaned = text.replace(/[₱,\s]/g, '')
  if (!cleaned) return 0
  return /^(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Number(cleaned) : undefined
}

function blankRow(): PersonRow {
  return { rowId: crypto.randomUUID(), name: '', position: '' }
}

/** Saved rows first, then blanks out to the printed page's own row count — never truncates. */
function padded(rows: CouncilBoardRegistrationPerson[], count: number): PersonRow[] {
  const filled = rows.map((r) => ({ ...r, rowId: crypto.randomUUID() }))
  return [...filled, ...Array.from({ length: Math.max(0, count - filled.length) }, blankRow)]
}

function toInputs(a: CouncilBoardAllocation): AllocationInputs {
  return Object.fromEntries(
    ALLOCATION_KEYS.map((k) => [k, a[k] ? String(a[k]) : ''])
  ) as AllocationInputs
}

function fromInputs(inputs: AllocationInputs): CouncilBoardAllocation {
  return Object.fromEntries(
    ALLOCATION_KEYS.map((k) => [k, parseAmount(inputs[k]) ?? 0])
  ) as unknown as CouncilBoardAllocation
}

// Full-page paper replica of the printed Council Board Registration Form — same "frozen filing
// edited on its own page" treatment as District Committee's useDistrictCommitteeRegistrationForm.
// A new filing starts completely blank, like a fresh sheet — nothing pre-filled or pre-ticked.
// On Save, each named Council Board row is linked to its HR Council Board directory entry
// (features/councilBoard) by name, and a name that isn't there yet is added to it — but only for
// someone who can manage that directory (its Firestore rule is HR-gated); everyone else's typed
// rows simply stay on the filing. Existing directory entries are never edited from here.
export function useCouncilBoardRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:councilBoardRegistration')
  const canManageDirectory = hasPermission('manage:councilBoard')
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const isNew = id === 'new'
  const registrations = useCouncilBoardRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useCouncilBoardRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useCouncilBoardRegistrationStore((s) => s.updateRegistration)
  const addDirectoryMember = useCouncilBoardStore((s) => s.addMember)

  const [controlNo, setControlNo] = useState('')
  const [series, setSeries] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [region, setRegion] = useState('')
  const [councilName, setCouncilName] = useState('')
  const [councilAddress, setCouncilAddress] = useState('')
  const [email, setEmail] = useState('')
  const [councilBirthdate, setCouncilBirthdate] = useState('')
  const [contactNumber, setContactNumber] = useState('')
  const [registrationStatus, setRegistrationStatus] = useState<'new' | 're-registered'>()
  const [boardRows, setBoardRows] = useState<PersonRow[]>([])
  const [staffRows, setStaffRows] = useState<PersonRow[]>([])
  const [allocationInputs, setAllocationInputs] = useState<AllocationInputs>(
    toInputs(emptyAllocation())
  )
  const [dccrNo, setDccrNo] = useState('')
  const [dateDeposited, setDateDeposited] = useState('')
  const [bankBranchCode, setBankBranchCode] = useState('')
  const [membershipIdFrom, setMembershipIdFrom] = useState('')
  const [membershipIdTo, setMembershipIdTo] = useState('')
  const [remarks, setRemarks] = useState('')

  // Editing an existing filing — seeded once so later store updates never clobber typing.
  const [seeded, setSeeded] = useState(false)
  useEffect(() => {
    if (seeded || isNew || !existing) return
    setControlNo(existing.controlNo ?? '')
    setSeries(existing.series ?? '')
    setSchoolYear(existing.schoolYear)
    setDateApplied(existing.dateApplied)
    setRegion(existing.region)
    setCouncilName(existing.councilName)
    setCouncilAddress(existing.councilAddress ?? '')
    setEmail(existing.email ?? '')
    setCouncilBirthdate(existing.councilBirthdate ?? '')
    setContactNumber(existing.contactNumber ?? '')
    setRegistrationStatus(existing.registrationStatus)
    setBoardRows(padded(existing.board, BOARD_ROW_COUNT))
    setStaffRows(padded(existing.staff, STAFF_ROW_COUNT))
    setAllocationInputs(toInputs(existing.allocation))
    setDccrNo(existing.dccrNo ?? '')
    setDateDeposited(existing.dateDeposited ?? '')
    setBankBranchCode(existing.bankBranchCode ?? '')
    setMembershipIdFrom(existing.membershipIdFrom ?? '')
    setMembershipIdTo(existing.membershipIdTo ?? '')
    setRemarks(existing.remarks ?? '')
    setSeeded(true)
  }, [seeded, isNew, existing])

  // A new filing is a blank sheet — only the school year it's filed for and its (unprinted)
  // filing date are set; every field, row and box on the form starts empty. Runs once.
  const [newDefaultsSet, setNewDefaultsSet] = useState(false)
  useEffect(() => {
    if (!isNew || newDefaultsSet) return
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setBoardRows(padded([], BOARD_ROW_COUNT))
    setStaffRows(padded([], STAFF_ROW_COUNT))
    setNewDefaultsSet(true)
  }, [isNew, newDefaultsSet, startMonth])

  function updateBoardRow(rowId: string, patch: Partial<PersonRow>) {
    setBoardRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r
        // Someone else typed over this row (replacing a departed director) — the old directory
        // link no longer applies; Save links the row again by its new name.
        const renamed = patch.name !== undefined && nameKey(patch.name) !== nameKey(r.name)
        return { ...r, ...patch, ...(renamed ? { councilBoardMemberId: undefined } : {}) }
      })
    )
  }
  function updateStaffRow(rowId: string, patch: Partial<PersonRow>) {
    setStaffRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)))
  }

  // A freshly-named Council Staff row defaults its Position to "Council Staff" — the common
  // case — but, unlike a forced value, doesn't keep overwriting it: the field is free-typed, so
  // a staff member with an actual distinct title can retype it, and it sticks. Only fills in
  // while the position is still blank, so it never fights a real edit.
  useEffect(() => {
    const defaultPosition = COUNCIL_STAFF_POSITIONS[0]
    setStaffRows((prev) => {
      let changed = false
      const next = prev.map((r) => {
        if (r.name.trim() && !r.position.trim()) {
          changed = true
          return { ...r, position: defaultPosition }
        }
        return r
      })
      return changed ? next : prev
    })
  }, [staffRows])

  function setAllocationInput(key: AllocationKey, value: string) {
    setAllocationInputs((prev) => ({ ...prev, [key]: value }))
  }

  const allocation = useMemo(() => fromInputs(allocationInputs), [allocationInputs])
  const invalidAllocationKeys = ALLOCATION_KEYS.filter(
    (k) => parseAmount(allocationInputs[k]) === undefined
  )
  const grandTotal = allocationGrandTotal(allocation)
  // A recorded payment's AR was issued for this Grand Total — the amounts stay as paid until
  // that payment is deleted on the Payments page.
  const allocationLocked = !!existing?.arNumber
  const headcounts = useMemo(
    () => allocationHeadcounts(boardRows, staffRows),
    [boardRows, staffRows]
  )

  // President/Board Member/Standing Committee/Girl Representative/Council Staff amounts
  // default from headcount × the B. MEMBERSHIP FEE rate table printed on the form's own back
  // page (see councilBoardAllocationAmounts), and each bucket's own Re-reg/New count defaults
  // from the same roster tally — but every one of these fields is independently editable
  // afterward: this only fills a field while it's still blank, so neither a later roster
  // change nor the initial zero-count blankness ever overwrites a value staff already typed or
  // that already got auto-filled. Skipped once a payment's AR locks the box, same as the rest
  // of it — a paid filing's figures stay exactly as the AR was issued for.
  useEffect(() => {
    if (allocationLocked) return
    const computedAmounts = councilBoardAllocationAmounts(headcounts)
    const fillable: [AllocationKey, number][] = [
      ...(Object.entries(computedAmounts) as [AllocationKey, number][]),
      ['presidentReReg', headcounts.president.reReg],
      ['presidentNew', headcounts.president.new],
      ['boardMemberReReg', headcounts.boardMember.reReg],
      ['boardMemberNew', headcounts.boardMember.new],
      ['standingCommitteeReReg', headcounts.standingCommittee.reReg],
      ['standingCommitteeNew', headcounts.standingCommittee.new],
      ['girlRepresentativeReReg', headcounts.girlRepresentative.reReg],
      ['girlRepresentativeNew', headcounts.girlRepresentative.new],
      ['councilStaffReReg', headcounts.councilStaff.reReg],
      ['councilStaffNew', headcounts.councilStaff.new]
    ]
    setAllocationInputs((prev) => {
      let changed = false
      const next = { ...prev }
      for (const [key, value] of fillable) {
        if (!next[key] && value) {
          next[key] = String(value)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [headcounts, allocationLocked])

  // Links a named board row to its directory entry — an existing one by name (see nameKey), or,
  // for someone who can manage the directory, a new one created right here. Reads the store
  // fresh each time, so two rows naming the same new person in one Save make one entry.
  function resolveDirectoryLink(row: PersonRow): string | undefined {
    if (row.councilBoardMemberId) return row.councilBoardMemberId
    const key = nameKey(row.name)
    const match = () =>
      useCouncilBoardStore.getState().members.find((m) => nameKey(m.fullName) === key)?.id
    const existingId = match()
    if (existingId || !canManageDirectory) return existingId
    addDirectoryMember({
      fullName: row.name.trim(),
      position: row.position.trim(),
      birthDate: row.birthdate || undefined,
      email: row.email?.trim() || undefined,
      avatarColor: NEW_DIRECTORY_AVATAR
    })
    return match()
  }

  function cleanRow(row: PersonRow, councilBoardMemberId?: string): CouncilBoardRegistrationPerson {
    const { rowId: _rowId, ...rest } = row
    return {
      ...rest,
      councilBoardMemberId,
      name: row.name.trim(),
      position: row.position.trim()
    }
  }

  // The filing as the page shows it — named rows only. Save stores it (board rows linked to the
  // directory first); the export menu prints it, unsaved edits included, like District
  // Committee's own preview.
  function buildRegistration(
    id: string,
    board: CouncilBoardRegistrationPerson[],
    staff: CouncilBoardRegistrationPerson[],
    updatedAt: string
  ): CouncilBoardRegistration {
    return {
      id,
      controlNo: controlNo.trim() || undefined,
      series: series.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      region: region.trim(),
      councilName: councilName.trim(),
      councilAddress: councilAddress.trim() || undefined,
      email: email.trim() || undefined,
      councilBirthdate: councilBirthdate || undefined,
      contactNumber: contactNumber.trim() || undefined,
      registrationStatus,
      board,
      staff,
      allocation,
      dccrNo: dccrNo.trim() || undefined,
      dateDeposited: dateDeposited || undefined,
      bankBranchCode: bankBranchCode.trim() || undefined,
      membershipIdFrom: membershipIdFrom.trim() || undefined,
      membershipIdTo: membershipIdTo.trim() || undefined,
      remarks: remarks.trim() || undefined,
      // Only the Payments module's own "Record Payment" sets these — kept as it last left them.
      arNumber: existing?.arNumber ?? '',
      arDate: existing?.arDate ?? '',
      processedByName: existing?.processedByName ?? '',
      receipt: existing?.receipt,
      createdAt: existing?.createdAt ?? updatedAt,
      updatedAt
    }
  }

  const named = (rows: PersonRow[]) => rows.filter((r) => r.name.trim())
  const liveRegistration = existing
    ? buildRegistration(
        existing.id,
        named(boardRows).map((r) => cleanRow(r, r.councilBoardMemberId)),
        named(staffRows).map((r) => cleanRow(r)),
        existing.updatedAt
      )
    : undefined

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!schoolYear.trim()) {
      toast.error(t('councilBoardRegistration.toast.schoolYearRequired'))
      return
    }
    if (invalidAllocationKeys.length > 0) {
      toast.error(t('councilBoardRegistration.toast.invalidAmount'))
      return
    }

    const board = named(boardRows).map((r) => cleanRow(r, resolveDirectoryLink(r)))
    const staff = named(staffRows).map((r) => cleanRow(r))
    const registration = buildRegistration(
      existing?.id ?? crypto.randomUUID(),
      board,
      staff,
      new Date().toISOString()
    )

    if (existing) {
      updateRegistration(existing.id, registration)
      toast.success(t('councilBoardRegistration.toast.updated'))
    } else {
      addRegistration(registration)
      toast.success(t('councilBoardRegistration.toast.created'))
    }
    navigate('/council-board-registrations')
  }

  return {
    canManage,
    isNew,
    existing,
    controlNo,
    setControlNo,
    series,
    setSeries,
    schoolYear,
    region,
    setRegion,
    councilName,
    setCouncilName,
    councilAddress,
    setCouncilAddress,
    email,
    setEmail,
    councilBirthdate,
    setCouncilBirthdate,
    contactNumber,
    setContactNumber,
    registrationStatus,
    setRegistrationStatus,
    boardRows,
    updateBoardRow,
    staffRows,
    updateStaffRow,
    allocationInputs,
    setAllocationInput,
    invalidAllocationKeys,
    allocationLocked,
    grandTotal,
    dccrNo,
    setDccrNo,
    dateDeposited,
    setDateDeposited,
    bankBranchCode,
    setBankBranchCode,
    membershipIdFrom,
    setMembershipIdFrom,
    membershipIdTo,
    setMembershipIdTo,
    remarks,
    setRemarks,
    liveRegistration,
    handleSave
  }
}
