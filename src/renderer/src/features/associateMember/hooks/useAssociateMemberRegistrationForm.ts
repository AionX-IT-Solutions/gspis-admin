import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/app/hooks/useToast'
import { usePermissions } from '@/app/hooks/usePermissions'
import { useOrgSettingsStore } from '@/app/store/orgSettings.store'
import { getMembershipYearLabel } from '@/features/troops/lib/membershipYear'
import { todayLocalIso } from '@/shared/lib/utils'
import { useAssociateMemberRegistrationStore } from '../store/associateMemberRegistration.store'
import { useAssociateMemberStore } from '../store/associateMember.store'
import type {
  AssociateMember,
  AssociateMemberCivilStatus,
  AssociateMemberSex
} from '../types/associateMember.types'
import type { AssociateMemberRegistration } from '../types/associateMemberRegistration.types'

// Full-page paper replica of the printed Associate Member Registration Form (AMF) — same "the
// form IS the lookup, match or create" pattern as Honorary Member's own
// useHonoraryMemberRegistrationForm.ts (and OAVF/Career Woman's before it): the applicant's own
// Last Name/First Name is the lookup key, and there's no separate Members tab to edit a profile
// from any more — this page edits the AssociateMember profile fields and the
// AssociateMemberRegistration filing fields together, exactly like the printed form combines
// them onto one page.
export function useAssociateMemberRegistrationForm() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const toast = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('manage:associateMember')
  const startMonth = useOrgSettingsStore((s) => s.membershipYearStartMonth)

  const isNew = id === 'new'
  const registrations = useAssociateMemberRegistrationStore((s) => s.registrations)
  const existing = useMemo(() => registrations.find((r) => r.id === id), [registrations, id])
  const addRegistration = useAssociateMemberRegistrationStore((s) => s.addRegistration)
  const updateRegistration = useAssociateMemberRegistrationStore((s) => s.updateRegistration)
  const members = useAssociateMemberStore((s) => s.members)
  const addMember = useAssociateMemberStore((s) => s.addMember)
  const updateMember = useAssociateMemberStore((s) => s.updateMember)

  const [seeded, setSeeded] = useState(false)

  // Profile fields (AssociateMember) — a typed (lastName, firstName) pair that matches an
  // existing applicant resolves `member` below (a re-registration); one that matches nothing
  // leaves `member` undefined, and Save creates a brand new applicant from whatever's been typed.
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [middleInitial, setMiddleInitial] = useState('')
  const [civilStatus, setCivilStatus] = useState<AssociateMemberCivilStatus | ''>('')
  const [sex, setSex] = useState<AssociateMemberSex | ''>('')
  const [council, setCouncil] = useState('')
  const [region, setRegion] = useState('')
  const [district, setDistrict] = useState('')
  const [homeAddress, setHomeAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [businessAddress, setBusinessAddress] = useState('')
  const [businessPhone, setBusinessPhone] = useState('')
  const [profession, setProfession] = useState('')
  const [occupation, setOccupation] = useState('')
  const [beneficiary, setBeneficiary] = useState('')

  // Filing fields (AssociateMemberRegistration). The AMF has no Date or School Year blank of its
  // own — both are set automatically on a new filing and kept as filed from then on. Payment
  // isn't part of this form either: the printed AMF has no payment box, so only the Payments
  // module's own "Record Payment" ever writes the fee/AR fields (carried over untouched below).
  const [amfNumber, setAmfNumber] = useState('')
  const [series, setSeries] = useState('')
  const [schoolYear, setSchoolYear] = useState('')
  const [dateApplied, setDateApplied] = useState('')
  const [wasGirlScout, setWasGirlScout] = useState(false)
  const [dateLastRegistered, setDateLastRegistered] = useState('')
  const [position, setPosition] = useState('')

  const memberId = isNew ? '' : (existing?.associateMemberId ?? '')
  const member = useMemo(() => {
    if (!isNew) return members.find((m) => m.id === memberId)
    const ln = lastName.trim().toLowerCase()
    const fn = firstName.trim().toLowerCase()
    if (!ln || !fn) return undefined
    return members.find(
      (m) => m.lastName.trim().toLowerCase() === ln && m.firstName.trim().toLowerCase() === fn
    )
  }, [members, isNew, memberId, lastName, firstName])

  // Every profile field except the name itself (which is what found this applicant).
  const loadProfile = useCallback((m: AssociateMember) => {
    setMiddleInitial(m.middleInitial)
    setCivilStatus(m.civilStatus)
    setSex(m.sex)
    setCouncil(m.council)
    setRegion(m.region)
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

  // Seeds once the frozen registration + its linked applicant are actually available (editing
  // an existing registration). Guarded by `seeded` so it never re-runs and clobbers in-progress
  // edits once the form is live.
  useEffect(() => {
    if (seeded) return
    if (!isNew && existing) {
      const m = members.find((mb) => mb.id === existing.associateMemberId)
      if (m) {
        setLastName(m.lastName)
        setFirstName(m.firstName)
        loadProfile(m)
      }
      setAmfNumber(existing.amfNumber)
      setSeries(existing.series)
      setSchoolYear(existing.schoolYear)
      setDateApplied(existing.dateApplied)
      setWasGirlScout(existing.wasGirlScout)
      setDateLastRegistered(existing.dateLastRegistered)
      setPosition(existing.position)
      setSeeded(true)
    }
  }, [seeded, isNew, existing, members, loadProfile])

  // For a NEW registration, whenever the typed (Last Name, First Name) resolves to a different
  // existing applicant (a re-registration), load that applicant's saved profile into the rest of
  // the form — same ref-keyed-on-id pattern as useHonoraryMemberRegistrationForm.ts, so retyping
  // the SAME name on every keystroke doesn't re-run and clobber other in-progress edits. Leaves
  // everything alone when nothing matches — that's the brand-new-applicant case.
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

  // A brand new applicant (isNew, nothing matched yet) still gets the same School Year/Date
  // Applied a matched applicant does above. Runs once.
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
      toast.error(t('associateMember.toast.missingFields'))
      return
    }
    if (!schoolYear.trim()) {
      toast.error(t('associateMember.registration.toast.schoolYearRequired'))
      return
    }

    // No standalone Members list to create/edit an applicant from any more — this form does both
    // at once. `member` resolved (the typed name matched an existing record): update it.
    // Nothing resolved: this name is new, so create the applicant right here.
    const memberPatch: Omit<AssociateMember, 'id'> = {
      lastName: lastName.trim(),
      firstName: firstName.trim(),
      middleInitial: middleInitial.trim(),
      civilStatus,
      sex,
      council: council.trim(),
      region: region.trim(),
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

    const payload: Omit<AssociateMemberRegistration, 'id' | 'createdAt' | 'createdBy'> = {
      associateMemberId: resolvedMemberId,
      amfNumber: amfNumber.trim(),
      series: series.trim(),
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
      toast.success(t('associateMember.registration.toast.created'))
    } else if (existing) {
      updateRegistration(existing.id, payload)
      toast.success(t('associateMember.registration.toast.updated'))
    }

    navigate('/associate-members')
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
    amfNumber,
    setAmfNumber,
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
