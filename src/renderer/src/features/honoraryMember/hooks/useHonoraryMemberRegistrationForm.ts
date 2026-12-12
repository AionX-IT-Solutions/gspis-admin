import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { todayLocalIso } from '@/shared/lib/utils'
import { useHonoraryMemberRegistrationStore } from '../store/honoraryMemberRegistration.store'
import { useHonoraryMemberStore } from '../store/honoraryMember.store'
import type {
  HonoraryMember,
  HonoraryMemberCivilStatus,
  HonoraryMemberSex
} from '../types/honoraryMember.types'
import type { HonoraryMemberRegistration } from '../types/honoraryMemberRegistration.types'

// Full-page paper replica of the printed Honorary Member Registration Form (HMF) — same "the
// form IS the lookup, match or create" pattern as OAVF/Career Woman's own
// useOavfRegistrationForm.ts: the honoree's own Last Name/First Name is the lookup key, and
// there's no separate Members tab to edit a profile from any more — this page edits the
// HonoraryMember profile fields and the HonoraryMemberRegistration filing fields together, exactly
// like the printed form combines them onto one page.
export function useHonoraryMemberRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:honoraryMember')
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const isNew = id === 'new'
  const registrations = useHonoraryMemberRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useHonoraryMemberRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useHonoraryMemberRegistrationStore((s) => s.updateRegistration)
  const members = useHonoraryMemberStore((s) => s.members)
  const addMember = useHonoraryMemberStore((s) => s.addMember)
  const updateMember = useHonoraryMemberStore((s) => s.updateMember)

  const [seeded, setSeeded] = useState(false)

  // Profile fields (HonoraryMember) — a typed (lastName, firstName) pair that matches an
  // existing honoree resolves `member` below (a re-registration); one that matches nothing leaves
  // `member` undefined, and Save creates a brand new honoree from whatever's been typed here.
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [middleInitial, setMiddleInitial] = useState('')
  const [civilStatus, setCivilStatus] = useState<HonoraryMemberCivilStatus | ''>('')
  const [sex, setSex] = useState<HonoraryMemberSex | ''>('')
  const [council, setCouncil] = useState('')
  const [region, setRegion] = useState('')
  const [nhq, setNhq] = useState('')
  const [district, setDistrict] = useState('')
  const [homeAddress, setHomeAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [businessAddress, setBusinessAddress] = useState('')
  const [businessPhone, setBusinessPhone] = useState('')
  const [profession, setProfession] = useState('')
  const [occupation, setOccupation] = useState('')
  const [beneficiary, setBeneficiary] = useState('')

  // Filing fields (HonoraryMemberRegistration). The HMF has no Date or School Year blank of its
  // own — both are set automatically on a new filing (same as Barangay Committee/Trefoil Guild's
  // own forms) and kept as filed from then on. Payment isn't part of this form either: the
  // printed HMF has no payment box, so only the Payments module's own "Record Payment" ever
  // writes the fee/AR fields (they're carried over untouched on save below).
  const [controlNo, setControlNo] = useState('')
  const [series, setSeries] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [wasGirlScout, setWasGirlScout] = useState(false)
  const [dateLastRegistered, setDateLastRegistered] = useState('')
  const [position, setPosition] = useState('')

  const memberId = isNew ? '' : (existing?.honoraryMemberId ?? '')
  const member = useMemo(() => {
    if (!isNew) return members.find((m) => m.id === memberId)
    const ln = lastName.trim().toLowerCase()
    const fn = firstName.trim().toLowerCase()
    if (!ln || !fn) return undefined
    return members.find(
      (m) => m.lastName.trim().toLowerCase() === ln && m.firstName.trim().toLowerCase() === fn
    )
  }, [members, isNew, memberId, lastName, firstName])

  // Every profile field except the name itself (which is what found this honoree).
  const loadProfile = useCallback((m: HonoraryMember) => {
    setMiddleInitial(m.middleInitial)
    setCivilStatus(m.civilStatus)
    setSex(m.sex)
    setCouncil(m.council)
    setRegion(m.region)
    setNhq(m.nhq)
    setDistrict(m.district ?? '')
    setHomeAddress(m.homeAddress)
    setPhone(m.phone)
    setEmail(m.email)
    setBusinessAddress(m.businessAddress)
    setBusinessPhone(m.businessPhone)
    setProfession(m.profession)
    setOccupation(m.occupation)
    setBeneficiary(m.beneficiary)
  }, [])

  // Seeds once the frozen registration + its linked honoree are actually available (editing an
  // existing registration). Guarded by `seeded` so it never re-runs and clobbers in-progress
  // edits once the form is live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      const m = members.find((mb) => mb.id === existing.honoraryMemberId)
      if (m) {
        setLastName(m.lastName)
        setFirstName(m.firstName)
        loadProfile(m)
      }
      setControlNo(existing.controlNo ?? '')
      setSeries(existing.series ?? '')
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setWasGirlScout(existing.wasGirlScout)
      setDateLastRegistered(existing.dateLastRegistered)
      setPosition(existing.position)
      setSeeded(true)
    }
  }, [seeded, isNew, existing, members, loadProfile])

  // For a NEW registration, whenever the typed (Last Name, First Name) resolves to a different
  // existing honoree (a re-registration), load that honoree's saved profile into the rest of the
  // form — same ref-keyed-on-id pattern as useOavfRegistrationForm.ts's lastAutoSeededMemberId,
  // so retyping the SAME name on every keystroke doesn't re-run and clobber other in-progress
  // edits. Leaves everything alone when nothing matches — that's the brand-new-honoree case.
  const lastAutoSeededMemberId = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!isNew) return
    if (!member) {
      lastAutoSeededMemberId.current = undefined
      return
    }
    if (member.id === lastAutoSeededMemberId.current) return
    lastAutoSeededMemberId.current = member.id
    loadProfile(member)
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
  }, [isNew, member, startMonth, loadProfile])

  // A brand new honoree (isNew, nothing matched yet) still gets the same School Year/Date
  // Applied a matched honoree does above. Runs once.
  const [newDefaultsSet, setNewDefaultsSet] = useState(false)
  useEffect(() => {
    if (!isNew || newDefaultsSet) return
    setSchoolYear(getMembershipYearLabel(startMonth))
    setDateApplied(todayLocalIso())
    setNewDefaultsSet(true)
  }, [isNew, newDefaultsSet, startMonth])

  function handleSave() {
    if (!canManage) return
    if (!isNew && !existing) return
    if (!lastName.trim() || !firstName.trim()) {
      toast.error(t('honoraryMember.toast.missingFields'))
      return
    }
    if (!schoolYear.trim()) {
      toast.error(t('honoraryMember.registration.toast.schoolYearRequired'))
      return
    }

    // No standalone Members list to create/edit an honoree from any more — this form does both
    // at once. `member` resolved (the typed name matched an existing record): update it.
    // Nothing resolved: this name is new, so create the honoree right here.
    const memberPatch: Omit<HonoraryMember, 'id'> = {
      lastName: lastName.trim(),
      firstName: firstName.trim(),
      middleInitial: middleInitial.trim(),
      civilStatus,
      sex,
      council: council.trim(),
      region: region.trim(),
      nhq: nhq.trim(),
      district: district || undefined,
      homeAddress: homeAddress.trim(),
      phone: phone.trim(),
      email: email.trim(),
      businessAddress: businessAddress.trim(),
      businessPhone: businessPhone.trim(),
      profession: profession.trim(),
      occupation: occupation.trim(),
      beneficiary: beneficiary.trim(),
      isActive: member?.isActive ?? true
    }
    const resolvedMemberId = member ? member.id : addMember(memberPatch)
    if (member) updateMember(member.id, memberPatch)

    const payload: Omit<HonoraryMemberRegistration, 'id' | 'createdAt' | 'createdBy'> = {
      honoraryMemberId: resolvedMemberId,
      controlNo: controlNo.trim() || undefined,
      series: series.trim() || undefined,
      schoolYear: schoolYear.trim(),
      dateApplied,
      // Always saved as typed, regardless of wasGirlScout — these blanks are always printed on
      // the paper form, so silently discarding them under "No" would just be invisible data loss.
      wasGirlScout,
      dateLastRegistered,
      position: position.trim(),
      // Only the Payments module's own "Record Payment" sets these — kept as it last left them.
      membershipFeeTotal: existing?.membershipFeeTotal ?? 0,
      membershipFeeCouncilShare: existing?.membershipFeeCouncilShare ?? 0,
      arNumber: existing?.arNumber ?? '',
      arDate: existing?.arDate ?? '',
      processedByName: existing?.processedByName ?? '',
      linkedVoucherId: existing?.linkedVoucherId,
      receipt: existing?.receipt,
      councilShareReceipt: existing?.councilShareReceipt
    }

    if (isNew) {
      addRegistration(payload)
      toast.success(t('honoraryMember.registration.toast.created'))
    } else if (existing) {
      updateRegistration(existing.id, payload)
      toast.success(t('honoraryMember.registration.toast.updated'))
    }

    navigate('/honorary-members')
  }

  return {
    canManage,
    isNew,
    member,
    lastName,
    setLastName,
    firstName,
    setFirstName,
    middleInitial,
    setMiddleInitial,
    civilStatus,
    setCivilStatus,
    sex,
    setSex,
    council,
    setCouncil,
    region,
    setRegion,
    nhq,
    setNhq,
    district,
    setDistrict,
    homeAddress,
    setHomeAddress,
    phone,
    setPhone,
    email,
    setEmail,
    businessAddress,
    setBusinessAddress,
    businessPhone,
    setBusinessPhone,
    profession,
    setProfession,
    occupation,
    setOccupation,
    beneficiary,
    setBeneficiary,
    controlNo,
    setControlNo,
    series,
    setSeries,
    wasGirlScout,
    setWasGirlScout,
    dateLastRegistered,
    setDateLastRegistered,
    position,
    setPosition,
    existing,
    handleSave
  }
}
