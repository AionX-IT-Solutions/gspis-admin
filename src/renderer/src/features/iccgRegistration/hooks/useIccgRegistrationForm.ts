import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { useTroopsStore } from '@/features/troops/store/troops.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { useTroopRegistrationStore } from '@/features/troopRegistration/store/troopRegistration.store'
import type { TroopRegistration } from '@/features/troopRegistration/types/troopRegistration.types'
import { todayLocalIso } from '@/shared/lib/utils'
import { useIccgRegistrationStore } from '../store/iccgRegistration.store'
import { useIccgMemberStore } from '../store/iccgMember.store'
import {
  emptyFee,
  type IccgAdultMember,
  type IccgFee,
  type IccgGirlMember,
  type IccgRegistration
} from '../types/iccgRegistration.types'

export interface GirlFormRow extends IccgGirlMember {
  rowId: string
}
export interface AdultFormRow extends IccgAdultMember {
  rowId: string
}

function emptyGirlRow(): GirlFormRow {
  return { rowId: crypto.randomUUID(), fullName: '', gradeYear: '', email: '' }
}
function emptyAdultRow(): AdultFormRow {
  return { rowId: crypto.randomUUID(), fullName: '', email: '' }
}

// The printed form has exactly 40 numbered girl rows and 2 numbered adult rows — these are the
// DEFAULT counts shown, not a hard cap: a troop with more than 40 active girls keeps every one
// of them (extra numbered rows beyond 40), it just never pads below that printed minimum. Same
// "pad to a minimum, never truncate real data" shape as District Committee's own
// withFixedPositionRows, minus DC's fixed-position concept (every ICCG row is a uniform blank).
const GIRL_ROW_COUNT = 40
const ADULT_ROW_COUNT = 2

function withFixedGirlRows(girls: GirlFormRow[]): GirlFormRow[] {
  const blanks = Array.from({ length: Math.max(0, GIRL_ROW_COUNT - girls.length) }, emptyGirlRow)
  return [...girls, ...blanks]
}
function withFixedAdultRows(adults: AdultFormRow[]): AdultFormRow[] {
  const blanks = Array.from({ length: Math.max(0, ADULT_ROW_COUNT - adults.length) }, emptyAdultRow)
  return [...adults, ...blanks]
}

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

// Same "most recently filed wins" rule as every other module's own copy of this helper (see
// membershipCollectionRows.ts) — the troop's current Troop Leader/Co-Leader names live on its
// latest filed Troop Registration, not on the Troop record itself.
function findLatestTroopRegistration(
  registrations: TroopRegistration[],
  troopId: string
): TroopRegistration | undefined {
  return [...registrations]
    .filter((r) => r.troopId === troopId)
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied))[0]
}

export function useIccgRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:iccgRegistration')

  const isNew = id === 'new'
  // Select the raw, referentially-stable array once and derive with useMemo below — a
  // selector that builds a new array inline returns a different reference on every call,
  // which makes useSyncExternalStore see a "changed" snapshot every render and loops
  // forever. Same pitfall useTroopRegistrationForm.ts avoids.
  const registrations = useIccgRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useIccgRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useIccgRegistrationStore((s) => s.updateRegistration)
  const addMember = useIccgMemberStore((s) => s.addMember)
  const iccgMembers = useIccgMemberStore((s) => s.members)
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)
  const troops = useTroopsStore((s) => s.troops)
  const scoutMembers = useTroopsStore((s) => s.scoutMembers)
  const troopRegistrations = useTroopRegistrationStore((s) => s.registrations)

  const troopIdParam = searchParams.get('troopId') ?? ''
  const troopId = isNew ? troopIdParam : (existing?.troopId ?? '')
  const troop = useMemo(() => troops.find((tr) => tr.id === troopId), [troops, troopId])

  const [seeded, setSeeded] = useState(false)
  const [school, setSchool] = useState('')
  const [ageLevel, setAgeLevel] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [formNo, setFormNo] = useState('')
  const [seriesYear, setSeriesYear] = useState('')
  const [girls, setGirls] = useState<GirlFormRow[]>([])
  const [adults, setAdults] = useState<AdultFormRow[]>([])
  const [submittedByName, setSubmittedByName] = useState('')
  const [submittedByDate, setSubmittedByDate] = useState('')
  const [notedByName, setNotedByName] = useState('')
  const [notedByDate, setNotedByDate] = useState('')
  const [processedByName, setProcessedByName] = useState('')
  const [processedByDate, setProcessedByDate] = useState('')
  const [approvedByName, setApprovedByName] = useState('')
  const [fee, setFee] = useState<IccgFee>(emptyFee())

  // Seeds once data is actually available — from the frozen record when editing, or from the
  // Troop when starting fresh. Guarded by `seeded` so it never re-runs and clobbers
  // in-progress edits once the form is live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      setSchool(existing.school)
      setAgeLevel(existing.ageLevel ?? '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setFormNo(existing.formNo ?? '')
      setSeriesYear(existing.seriesYear ?? '')
      setGirls(withFixedGirlRows(existing.girls.map((g) => ({ ...g, rowId: crypto.randomUUID() }))))
      setAdults(
        withFixedAdultRows(existing.adults.map((a) => ({ ...a, rowId: crypto.randomUUID() })))
      )
      setSubmittedByName(existing.submittedByName)
      setSubmittedByDate(existing.submittedByDate ?? '')
      setNotedByName(existing.notedByName ?? '')
      setNotedByDate(existing.notedByDate ?? '')
      setProcessedByName(existing.processedByName ?? '')
      setProcessedByDate(existing.processedByDate ?? '')
      setApprovedByName(existing.approvedByName ?? '')
      setFee(existing.fee)
      setSeeded(true)
    } else if (isNew && troop) {
      setSchool(troop.sponsoringGroup ?? '')
      setSchoolYear(getMembershipYearLabel(startMonth))
      setDateApplied(todayLocalIso())

      // Girls/adults seed from the troop's OWN current roster — its scoutMembers, and its
      // latest filed Troop Registration's Leader/Co-Leader — not ICCG's own roster, which is
      // always empty on a troop's first filing. Each one is still resolved against any
      // existing ICCG roster entry by name first, so a returning troop's already-established
      // CGS members keep their own memberId instead of getting duplicated on save (same "form
      // IS the lookup" match-or-create pattern mergeIccgSubmission.ts already uses).
      const existingIccgRoster = iccgMembers.filter((m) => m.troopId === troop.id && m.isActive)
      const findIccgMatch = (fullName: string, role: 'girl' | 'adult') =>
        existingIccgRoster.find((m) => m.role === role && norm(m.fullName) === norm(fullName))

      const troopGirls = scoutMembers.filter((m) => m.troopId === troop.id && m.isActive)
      setGirls(
        withFixedGirlRows(
          troopGirls.map((m) => {
            const match = findIccgMatch(m.fullName, 'girl')
            return {
              rowId: crypto.randomUUID(),
              memberId: match?.id,
              fullName: m.fullName,
              gradeYear: match?.gradeYear ?? m.gradeYear,
              email: match?.email
            }
          })
        )
      )

      const latestTroopReg = findLatestTroopRegistration(troopRegistrations, troop.id)
      const troopLeaders = (latestTroopReg?.leaders ?? []).filter((l) => l.name.trim())
      setAdults(
        withFixedAdultRows(
          troopLeaders.map((l) => {
            const match = findIccgMatch(l.name, 'adult')
            return {
              rowId: crypto.randomUUID(),
              memberId: match?.id,
              fullName: l.name.trim(),
              email: match?.email
            }
          })
        )
      )
      setSubmittedByName(troop.leaderName)
      setSeeded(true)
    }
  }, [seeded, isNew, existing, troop, startMonth, iccgMembers, scoutMembers, troopRegistrations])

  // No per-row delete (or an "Add" button for the normal case) — this is a fixed 40/2-row page
  // (see GIRL_ROW_COUNT/ADULT_ROW_COUNT above), not an open-ended roster, so there's nothing to
  // remove and the usual 40/2 rows need no explicit "Add" either. addExtraGirlRow/
  // addExtraAdultRow exist only for the rare troop that genuinely has more than 40 active
  // girls (or needs a 3rd+ adult) — appends exactly one more blank row beyond the printed
  // minimum, surfaced as a small link below the table rather than a per-row control, matching
  // the paper form's own "blank rows aren't deletable, they're just unused" convention.
  function updateGirlRow(rowId: string, patch: Partial<GirlFormRow>) {
    setGirls((prev) => prev.map((g) => (g.rowId === rowId ? { ...g, ...patch } : g)))
  }
  function addExtraGirlRow() {
    setGirls((prev) => [...prev, emptyGirlRow()])
  }
  function updateAdultRow(rowId: string, patch: Partial<AdultFormRow>) {
    setAdults((prev) => prev.map((a) => (a.rowId === rowId ? { ...a, ...patch } : a)))
  }
  function addExtraAdultRow() {
    setAdults((prev) => [...prev, emptyAdultRow()])
  }

  // ── Fee ──
  function updateFee(patch: Partial<IccgFee>) {
    setFee((prev) => ({ ...prev, ...patch }))
  }

  const girlsCount = useMemo(() => girls.filter((g) => g.fullName.trim()).length, [girls])
  const adultsCount = useMemo(() => adults.filter((a) => a.fullName.trim()).length, [adults])

  // amountGirls/amountAdults/total are never hand-typed — always headcount × the per-member
  // rate NET of the Council's own retained share (feePerMemberTotal - feePerMemberCouncilShare,
  // e.g. ₱20 - ₱5 = ₱15/member), same auto-compute mergeIccgSubmission.ts does for a mobile-app
  // filing. This box's own AR No./Date Deposited/DCCR No. fields confirm it's a DEPOSIT record,
  // not a "fee charged" one — the Council keeps its ₱5 share immediately (recognized separately
  // via the Payments module's own bulk-payment flow), so only the remaining ₱15/member is what
  // actually gets walked to the bank and deposited, which is what this box's Total prints and
  // what the Membership Daily Collection Report reads as that troop's Total Amount Deposited
  // (see membershipCollectionRows.ts's applyIccgRegistrationDeposits).
  useEffect(() => {
    setFee((prev) => {
      const depositRate = prev.feePerMemberTotal - prev.feePerMemberCouncilShare
      const amountGirls = girlsCount * depositRate
      const amountAdults = adultsCount * depositRate
      if (prev.amountGirls === amountGirls && prev.amountAdults === amountAdults) return prev
      return { ...prev, amountGirls, amountAdults, total: amountGirls + amountAdults }
    })
  }, [girlsCount, adultsCount])

  function handleSave() {
    if (!canManage || !troop) return
    if (!isNew && !existing) return
    if (!school.trim()) {
      toast.error(t('iccgRegistration.toast.validationRequired'))
      return
    }

    // Any girl/adult row typed in fresh (no memberId) becomes a real ICCG roster entry too —
    // filing a registration is how membership actually gets recorded, so the persistent
    // roster (and its Payment tab ledger) never drifts apart from the filing. Existing links
    // are left untouched, same "resolve or create" pattern as useTroopRegistrationForm.ts.
    const resolvedGirls: IccgGirlMember[] = girls
      .filter((g) => g.fullName.trim())
      .map((g) => {
        if (g.memberId) {
          const { rowId: _rowId, ...rest } = g
          return rest
        }
        const newMemberId = crypto.randomUUID()
        addMember({
          id: newMemberId,
          troopId: troop.id,
          role: 'girl',
          fullName: g.fullName.trim(),
          gradeYear: g.gradeYear || undefined,
          email: g.email || undefined,
          isActive: true
        })
        return {
          memberId: newMemberId,
          fullName: g.fullName.trim(),
          gradeYear: g.gradeYear || undefined,
          email: g.email || undefined
        }
      })
    const resolvedAdults: IccgAdultMember[] = adults
      .filter((a) => a.fullName.trim())
      .map((a) => {
        if (a.memberId) {
          const { rowId: _rowId, ...rest } = a
          return rest
        }
        const newMemberId = crypto.randomUUID()
        addMember({
          id: newMemberId,
          troopId: troop.id,
          role: 'adult',
          fullName: a.fullName.trim(),
          email: a.email || undefined,
          isActive: true
        })
        return { memberId: newMemberId, fullName: a.fullName.trim(), email: a.email || undefined }
      })

    const payload: Omit<IccgRegistration, 'id' | 'createdAt' | 'updatedAt'> = {
      troopId: troop.id,
      school: school.trim(),
      ageLevel: ageLevel.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      formNo: formNo.trim() || undefined,
      seriesYear: seriesYear.trim() || undefined,
      girls: resolvedGirls,
      adults: resolvedAdults,
      submittedByName: submittedByName.trim(),
      submittedByDate: submittedByDate || undefined,
      notedByName: notedByName.trim() || undefined,
      notedByDate: notedByDate || undefined,
      processedByName: processedByName.trim() || undefined,
      processedByDate: processedByDate || undefined,
      approvedByName: approvedByName.trim() || undefined,
      fee
    }

    const now = new Date().toISOString()
    const registrationId = isNew ? crypto.randomUUID() : (existing?.id ?? crypto.randomUUID())
    const fullRegistration: IccgRegistration = {
      id: registrationId,
      ...payload,
      linkedVoucherId: existing?.linkedVoucherId,
      createdAt: isNew ? now : (existing?.createdAt ?? now),
      updatedAt: now
    }

    if (isNew) {
      addRegistration(fullRegistration)
      toast.success(t('iccgRegistration.toast.created'))
    } else {
      updateRegistration(registrationId, fullRegistration)
      toast.success(t('iccgRegistration.toast.updated'))
    }

    navigate('/iccg-registrations')
  }

  return {
    canManage,
    isNew,
    troop,
    school,
    setSchool,
    ageLevel,
    setAgeLevel,
    schoolYear,
    setSchoolYear,
    dateApplied,
    setDateApplied,
    formNo,
    setFormNo,
    seriesYear,
    setSeriesYear,
    girls,
    updateGirlRow,
    addExtraGirlRow,
    adults,
    updateAdultRow,
    addExtraAdultRow,
    girlsCount,
    adultsCount,
    submittedByName,
    setSubmittedByName,
    submittedByDate,
    setSubmittedByDate,
    notedByName,
    setNotedByName,
    notedByDate,
    setNotedByDate,
    processedByName,
    setProcessedByName,
    processedByDate,
    setProcessedByDate,
    approvedByName,
    setApprovedByName,
    fee,
    updateFee,
    handleSave
  }
}
